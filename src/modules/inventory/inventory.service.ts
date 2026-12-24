import { BadRequestException, Injectable } from '@nestjs/common';
import { DataRouter, type Sql } from '@/core/database/data-router.service.js';
import { OutboxService } from '@/core/outbox/outbox.service.js';

export type WarehouseRow = { id: number; name: string; province: string; capacity_kg: number; cold_storage: boolean; stock_kg: number };
export type StockRow = { warehouse_id: number; warehouse: string; batch_region_id: number; batch_id: number; qty_kg: number; updated_at: string };

@Injectable()
export class InventoryService {
  constructor(private readonly router: DataRouter, private readonly outbox: OutboxService) {}

  warehouses() {
    return this.router.readAll<WarehouseRow>(`
      select w.id, w.name, p.name province, w.capacity_kg, w.cold_storage, coalesce(sum(i.qty_kg), 0)::float stock_kg
      from warehouse w join province p on p.id = w.province_id
      left join inventory i on i.region_id = w.region_id and i.warehouse_id = w.id
      group by w.region_id, w.id, p.name order by w.id`);
  }

  stockOfBatch(batchRegionId: number, batchId: number) {
    return this.router.readAll<StockRow>(
      `select i.warehouse_id, w.name warehouse, i.batch_region_id, i.batch_id, i.qty_kg, i.updated_at
       from inventory i join warehouse w on w.region_id = i.region_id and w.id = i.warehouse_id
       where i.batch_region_id = ? and i.batch_id = ? and i.qty_kg > 0`,
      [batchRegionId, batchId],
    );
  }

  async availableKg(refs: { batchRegionId: number; batchId: number }[]) {
    const tuples = refs.map((r) => `(${Number(r.batchRegionId)}, ${Number(r.batchId)})`).join(', ');
    const { rows, failed } = await this.router.readAll<{ batch_region_id: number; batch_id: number; kg: number }>(
      `select batch_region_id, batch_id, sum(qty_kg)::float kg from inventory where (batch_region_id, batch_id) in (${tuples}) group by 1, 2`,
    );
    if (failed.length) throw new BadRequestException(`Chưa kiểm được tồn kho: mất kết nối miền ${failed.join(", ")}`);
    const out = new Map<string, number>();
    for (const r of rows) out.set(`${r.batch_region_id}:${r.batch_id}`, (out.get(`${r.batch_region_id}:${r.batch_id}`) ?? 0) + Number(r.kg));
    return out;
  }

  async receive(input: { warehouseRegionId: number; warehouseId: number; batchRegionId: number; batchId: number; qtyKg: number }) {
    await this.router.assertExists('warehouse', input.warehouseRegionId, input.warehouseId);
    const [batch] = await this.router.read<{ batch_code: string }>(input.batchRegionId, 'select batch_code from batch where region_id = ? and id = ?', [input.batchRegionId, input.batchId]);
    if (!batch) throw new BadRequestException(`Không tìm thấy lô ${input.batchRegionId}:${input.batchId}`);
    return this.router.em(input.warehouseRegionId).transactional(async (em) => {
      // row lock: two receipts at once must not both pass the capacity check
      const [w] = await em.execute<{ capacity_kg: number | null }[]>('select capacity_kg from warehouse where region_id = ? and id = ? for update', [input.warehouseRegionId, input.warehouseId]);
      const [{ kg }] = await em.execute<{ kg: number }[]>('select coalesce(sum(qty_kg), 0)::float kg from inventory where region_id = ? and warehouse_id = ?', [input.warehouseRegionId, input.warehouseId]);
      if (w.capacity_kg != null && kg + input.qtyKg > Number(w.capacity_kg)) throw new BadRequestException(`Kho chỉ còn chỗ cho ${Math.max(0, Math.floor(Number(w.capacity_kg) - kg)).toLocaleString('vi-VN')} kg`);
      await em.execute(
        `insert into inventory (region_id, warehouse_id, batch_region_id, batch_id, qty_kg) values (?, ?, ?, ?, ?)
         on conflict (region_id, warehouse_id, batch_region_id, batch_id)
         do update set qty_kg = inventory.qty_kg + excluded.qty_kg, updated_at = now()`,
        [input.warehouseRegionId, input.warehouseId, input.batchRegionId, input.batchId, input.qtyKg],
      );
      this.outbox.enqueue(em, 'batch', batch.batch_code, 'stored', {
        batch_region_id: input.batchRegionId,
        batch_code: batch.batch_code,
        timeline: { warehouse_region_id: input.warehouseRegionId, warehouse_id: input.warehouseId, qty_kg: input.qtyKg },
      });
      return { ok: true };
    });
  }

  async take(em: Sql, warehouseRegionId: number, warehouseId: number, batchRegionId: number, batchId: number, qtyKg: number) {
    const res = await em.execute<{ affectedRows: number }>(
      `update inventory set qty_kg = qty_kg - ?, updated_at = now()
       where region_id = ? and warehouse_id = ? and batch_region_id = ? and batch_id = ? and qty_kg >= ?`,
      [qtyKg, warehouseRegionId, warehouseId, batchRegionId, batchId, qtyKg],
      'run',
    );
    if (!res.affectedRows) throw new BadRequestException(`Kho ${warehouseRegionId}:${warehouseId} không đủ hàng của lô ${batchRegionId}:${batchId}`);
  }
}
