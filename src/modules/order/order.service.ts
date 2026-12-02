import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataRouter } from '@/core/database/data-router.service.js';
import { InventoryService } from '@/modules/inventory/inventory.service.js';
import { BatchService } from '@/modules/batch/batch.service.js';
import { Order, OrderItem, type OrderStatus } from './order.entity.js';

export type OrderRow = { id: number; customer_id: number; customer: string; order_date: string; status: OrderStatus; total_vnd: number; items: number };
export type OrderItemRow = { batch_region_id: number; batch_id: number; qty_kg: number; price_per_kg: number };
export type NewItem = { batchRegionId: number; batchId: number; qtyKg: number; pricePerKg: number };

const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

@Injectable()
export class OrderService {
  constructor(private readonly router: DataRouter, private readonly inventory: InventoryService, private readonly batches: BatchService) {}

  async list(filter: { status?: OrderStatus; regionId?: number; page?: number }) {
    const size = 30;
    const offset = Math.max(0, (filter.page ?? 1) - 1) * size;
    const params: unknown[] = [];
    let where = '';
    if (filter.status) (where = 'where o.status = ?'), params.push(filter.status);
    const sql = `
      select o.id, o.customer_id, c.name customer, o.order_date, o.status, o.total_vnd,
             (select count(*)::int from order_item i where i.region_id = o.region_id and i.order_id = o.id) items
      from orders o join customer c on c.region_id = o.region_id and c.id = o.customer_id
      ${where} order by o.order_date desc limit ${size + offset}`;
    const res = filter.regionId
      ? { rows: (await this.router.read<OrderRow>(filter.regionId, sql, params)).map((r) => ({ ...r, region_id: filter.regionId! })), failed: [] as number[] }
      : await this.router.readAll<OrderRow>(sql, params);
    res.rows.sort((a, b) => +new Date(b.order_date) - +new Date(a.order_date));
    return { rows: res.rows.slice(offset, offset + size), failed: res.failed, page: filter.page ?? 1 };
  }

  async counts() {
    const res = await this.router.readAll<{ status: OrderStatus; n: number }>('select status, count(*)::int n from orders group by status');
    const out: Record<string, number> = {};
    for (const r of res.rows) out[r.status] = (out[r.status] ?? 0) + r.n;
    return out;
  }

  async get(regionId: number, id: number) {
    const [[order], items] = await Promise.all([
      this.router.read<OrderRow>(regionId,
        `select o.id, o.customer_id, c.name customer, o.order_date, o.status, o.total_vnd, 0 items
         from orders o join customer c on c.region_id = o.region_id and c.id = o.customer_id where o.region_id = ? and o.id = ?`, [regionId, id]),
      this.router.read<OrderItemRow>(regionId, 'select batch_region_id, batch_id, qty_kg, price_per_kg from order_item where region_id = ? and order_id = ?', [regionId, id]),
    ]);
    if (!order) throw new NotFoundException(`Không tìm thấy đơn DH-${regionId}-${id}`);
    const codes = await this.batches.codes(items).catch(() => new Map<string, { batch_code: string; fruit: string }>());
    const withCodes = items.map((it) => {
      const b = codes.get(`${it.batch_region_id}:${it.batch_id}`);
      return { ...it, batch_code: b?.batch_code ?? null, fruit: b?.fruit ?? null };
    });
    return { ...order, region_id: regionId, items: withCodes };
  }

  async create(input: { customerRegionId: number; customerId: number; items: NewItem[] }) {
    if (!input.items.length) throw new BadRequestException('Đơn cần ít nhất một lô hàng');
    const [, stock] = await Promise.all([this.router.assertExists('customer', input.customerRegionId, input.customerId), this.inventory.availableKg(input.items)]);
    for (const it of input.items) {
      const available = stock.get(`${it.batchRegionId}:${it.batchId}`) ?? 0;
      if (available < it.qtyKg) throw new BadRequestException(`Lô chỉ còn ${available} kg trong kho, đơn cần ${it.qtyKg} kg`);
    }
    const total = Math.round(input.items.reduce((s, it) => s + it.qtyKg * it.pricePerKg, 0));
    return this.router.em(input.customerRegionId).transactional(async (em) => {
      const order = em.create(Order, { regionId: input.customerRegionId, customerId: input.customerId, status: 'pending', totalVnd: total, orderDate: new Date() });
      await em.flush();
      for (const it of input.items) em.create(OrderItem, { regionId: input.customerRegionId, orderId: order.id, ...it });
      return { region_id: input.customerRegionId, id: order.id, total_vnd: total };
    });
  }

  async setStatus(regionId: number, id: number, next: OrderStatus) {
    const em = this.router.em(regionId);
    return em.transactional(async (tem) => {
      const [row] = await tem.execute<{ status: OrderStatus }[]>('select status from orders where region_id = ? and id = ? for update', [regionId, id]);
      if (!row) throw new NotFoundException(`Không tìm thấy đơn DH-${regionId}-${id}`);
      if (!TRANSITIONS[row.status].includes(next)) throw new BadRequestException(`Đơn đang ở trạng thái ${row.status}, không chuyển sang ${next} được`);
      await tem.execute('update orders set status = ? where region_id = ? and id = ?', [next, regionId, id]);
      return { region_id: regionId, id, status: next };
    });
  }

  allowedNext(status: OrderStatus) {
    return TRANSITIONS[status];
  }
}
