import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DataRouter } from '@/core/database/data-router.service.js';
import { OutboxService } from '@/core/outbox/outbox.service.js';
import { InventoryService } from '@/modules/inventory/inventory.service.js';
import { OrderService } from '@/modules/order/order.service.js';
import { BatchService } from '@/modules/batch/batch.service.js';
import { Shipment, ShipmentItem, SHIPMENT_STATUS } from './shipment.entity.js';
import type { GpsPoint } from './gps.entity.js';

export type ShipmentRow = {
  id: number; order_region_id: number; order_id: number; plate: string | null; warehouse: string;
  depart_at: string | null; arrive_at: string | null; status: (typeof SHIPMENT_STATUS)[number];
};
export type ShipmentItemRow = { batch_region_id: number; batch_id: number; qty_kg: number };

const SHIPMENT_SELECT = `
  select s.id, s.order_region_id, s.order_id, v.plate, w.name warehouse, s.depart_at, s.arrive_at, s.status
  from shipment s
  left join vehicle v on v.id = s.vehicle_id
  join warehouse w on w.region_id = s.region_id and w.id = s.from_warehouse_id`;

@Injectable()
export class ShipmentService {
  private readonly log = new Logger(ShipmentService.name);

  constructor(
    private readonly router: DataRouter,
    private readonly outbox: OutboxService,
    private readonly inventory: InventoryService,
    private readonly orders: OrderService,
    private readonly batches: BatchService,
  ) {}

  async list(status?: string) {
    const res = await this.router.readAll<ShipmentRow>(`${SHIPMENT_SELECT} ${status ? 'where s.status = ?' : ''} order by s.depart_at desc nulls last limit 100`, status ? [status] : []);
    res.rows.sort((a, b) => +new Date(b.depart_at ?? 0) - +new Date(a.depart_at ?? 0));
    return res;
  }

  async get(regionId: number, id: number) {
    const [[s], items] = await Promise.all([
      this.router.read<ShipmentRow>(regionId, `${SHIPMENT_SELECT} where s.region_id = ? and s.id = ?`, [regionId, id]),
      this.router.read<ShipmentItemRow>(regionId, 'select batch_region_id, batch_id, qty_kg from shipment_item where region_id = ? and shipment_id = ?', [regionId, id]),
    ]);
    if (!s) throw new NotFoundException(`Không tìm thấy chuyến CH-${regionId}-${id}`);
    return { ...s, region_id: regionId, items };
  }

  forBatch(batchRegionId: number, batchId: number) {
    return this.router.readAll<ShipmentRow & { qty_kg: number }>(
      `${SHIPMENT_SELECT.replace('select ', 'select si.qty_kg, ')} join shipment_item si on si.region_id = s.region_id and si.shipment_id = s.id
       where si.batch_region_id = ? and si.batch_id = ? order by s.depart_at desc`,
      [batchRegionId, batchId],
    );
  }

  async track(regionId: number, shipmentId: number) {
    const doc = await this.router.collection('gps_tracks').findOne({ region_id: regionId, shipment_id: shipmentId });
    return (doc?.points ?? []) as GpsPoint[];
  }

  private async batchCodes(items: { batch_region_id: number; batch_id: number }[]) {
    const found = await this.batches.codes(items);
    const codes = new Map<string, string>();
    for (const it of items) {
      const b = found.get(`${it.batch_region_id}:${it.batch_id}`);
      if (!b) throw new BadRequestException(`Không tìm thấy lô ${it.batch_region_id}:${it.batch_id}`);
      codes.set(`${it.batch_region_id}:${it.batch_id}`, b.batch_code);
    }
    return codes;
  }

  async dispatch(input: { orderRegionId: number; orderId: number; warehouseRegionId: number; warehouseId: number; vehicleId?: number }) {
    const [order] = await Promise.all([this.orders.get(input.orderRegionId, input.orderId), this.router.assertExists('warehouse', input.warehouseRegionId, input.warehouseId)]);
    if (order.status !== 'processing') throw new BadRequestException(`Chỉ tạo chuyến cho đơn đang chuẩn bị`);
    const codes = new Map(order.items.map((it) => [`${it.batch_region_id}:${it.batch_id}`, it.batch_code]));
    if ([...codes.values()].some((c) => !c)) throw new BadRequestException('Đơn có lô không còn tồn tại');

    const shipment = await this.router.em(input.warehouseRegionId).transactional(async (em) => {
      const s = em.create(Shipment, {
        regionId: input.warehouseRegionId,
        orderRegionId: input.orderRegionId,
        orderId: input.orderId,
        vehicleId: input.vehicleId ?? null,
        fromWarehouseId: input.warehouseId,
        departAt: new Date(),
        arriveAt: null,
        status: 'in_transit',
      });
      await em.flush();
      for (const it of order.items) {
        await this.inventory.take(em, input.warehouseRegionId, input.warehouseId, it.batch_region_id, it.batch_id, Number(it.qty_kg));
        em.create(ShipmentItem, { regionId: input.warehouseRegionId, shipmentId: s.id, batchRegionId: it.batch_region_id, batchId: it.batch_id, qtyKg: Number(it.qty_kg) });
        this.outbox.enqueue(em, 'batch', codes.get(`${it.batch_region_id}:${it.batch_id}`)!, 'shipped', {
          batch_region_id: it.batch_region_id,
          batch_code: codes.get(`${it.batch_region_id}:${it.batch_id}`),
          timeline: { shipment_region_id: input.warehouseRegionId, shipment_id: s.id, qty_kg: Number(it.qty_kg) },
        });
      }
      return { region_id: input.warehouseRegionId, id: s.id };
    });

    try {
      await this.orders.setStatus(input.orderRegionId, input.orderId, 'shipped');
    } catch (e) {
      this.log.error(`saga: order update failed, compensating shipment ${shipment.region_id}:${shipment.id}: ${e}`);
      await this.compensate(shipment.region_id, shipment.id, input.warehouseId);
      throw e;
    }
    return shipment;
  }

  private async compensate(regionId: number, shipmentId: number, warehouseId: number) {
    await this.router.em(regionId).transactional(async (em) => {
      await em.execute(
        `update inventory i set qty_kg = i.qty_kg + si.qty_kg, updated_at = now()
         from shipment_item si
         where si.region_id = ? and si.shipment_id = ?
           and i.region_id = si.region_id and i.warehouse_id = ? and i.batch_region_id = si.batch_region_id and i.batch_id = si.batch_id`,
        [regionId, shipmentId, warehouseId],
      );
      await em.execute(`update shipment set status = 'failed' where region_id = ? and id = ?`, [regionId, shipmentId]);
    });
  }

  async deliver(regionId: number, id: number) {
    const s = await this.get(regionId, id);
    if (s.status !== 'in_transit') throw new BadRequestException(`Chuyến không còn chạy nên không xác nhận giao được`);
    const codes = await this.batchCodes(s.items);
    await this.router.em(regionId).transactional(async (em) => {
      await em.execute(`update shipment set status = 'delivered', arrive_at = now() where region_id = ? and id = ?`, [regionId, id]);
      for (const it of s.items)
        this.outbox.enqueue(em, 'batch', codes.get(`${it.batch_region_id}:${it.batch_id}`)!, 'delivered', {
          batch_region_id: it.batch_region_id,
          batch_code: codes.get(`${it.batch_region_id}:${it.batch_id}`),
          timeline: { shipment_region_id: regionId, shipment_id: id },
        });
    });
    await this.orders.setStatus(s.order_region_id, s.order_id, 'delivered');
    return { region_id: regionId, id, status: 'delivered' };
  }
}
