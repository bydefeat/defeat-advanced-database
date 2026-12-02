import { Injectable, NotFoundException } from '@nestjs/common';
import { DataRouter } from '@/core/database/data-router.service.js';
import { OutboxService } from '@/core/outbox/outbox.service.js';
import { REGIONS } from '@/config.js';
import { Batch } from './batch.entity.js';

export type BatchRow = {
  region_id: number; id: number; batch_code: string; fruit: string; farm: string; province: string;
  harvest_date: string; qty_kg: number; cost_per_kg: number; grade: 'A' | 'B' | 'C' | null;
};

const BATCH_SELECT = `
  select b.id, b.batch_code, f.name_vi fruit, fa.name farm, p.name province, b.harvest_date, b.qty_kg, b.cost_per_kg,
    (select q.grade from quality_inspection q where q.region_id = b.region_id and q.batch_id = b.id order by q.inspected_at desc limit 1) grade
  from batch b
  join fruit f on f.id = b.fruit_id
  join farm fa on fa.region_id = b.region_id and fa.id = b.farm_id
  join province p on p.id = fa.province_id`;

@Injectable()
export class BatchService {
  constructor(private readonly router: DataRouter, private readonly outbox: OutboxService) {}

  async list(filter: { fruitId?: number; q?: string; regionId?: number; limit?: number }) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filter.fruitId) (where.push('b.fruit_id = ?'), params.push(filter.fruitId));
    if (filter.q) (where.push('b.batch_code ilike ?'), params.push(`%${filter.q.replace(/[\\%_]/g, '\\$&')}%`));
    const limit = Math.min(filter.limit ?? 50, 200);
    const sql = `${BATCH_SELECT} ${where.length ? 'where ' + where.join(' and ') : ''} order by b.harvest_date desc, b.id desc limit ${limit}`;
    const res = filter.regionId
      ? { rows: (await this.router.read<BatchRow>(filter.regionId, sql, params)).map((r) => ({ ...r, region_id: filter.regionId! })), failed: [] }
      : await this.router.readAll<BatchRow>(sql, params);
    res.rows.sort((a, b) => String(b.harvest_date).localeCompare(String(a.harvest_date))).splice(limit);
    return res;
  }

  async suggest(q: string) {
    if (q.length < 2) return [];
    const { rows } = await this.router.readAll<{ batch_code: string; fruit: string; qty_kg: number; harvest_date: string }>(
      `select b.batch_code, f.name_vi fruit, b.qty_kg, b.harvest_date from batch b join fruit f on f.id = b.fruit_id where b.batch_code ilike ? order by b.harvest_date desc limit 8`,
      [`%${q.replace(/[\\%_]/g, '\\$&')}%`],
    );
    return rows.sort((a, b) => String(b.harvest_date).localeCompare(String(a.harvest_date))).slice(0, 12);
  }

  async refOf(code: string) {
    const b = await this.byCode(code);
    return { regionId: b.region_id, id: b.id };
  }

  async byCode(code: string): Promise<BatchRow> {
    const sql = `${BATCH_SELECT} where b.batch_code = ?`;
    const regionId = REGIONS.find((r) => code.startsWith(`LOT-${r.code}-`))?.id;
    const routed = regionId ? (await this.router.read<BatchRow>(regionId, sql, [code])).map((r) => ({ ...r, region_id: regionId })) : [];
    const rows = routed.length ? routed : (await this.router.readAll<BatchRow>(sql, [code])).rows;
    if (!rows[0]) throw new NotFoundException(`Không tìm thấy lô ${code}`);
    return rows[0];
  }

  async codes(refs: { batch_region_id: number; batch_id: number }[]) {
    const byRegion = Map.groupBy(refs, (r) => Number(r.batch_region_id));
    const out = new Map<string, { batch_code: string; fruit: string }>();
    await Promise.all(
      [...byRegion].map(async ([regionId, list]) => {
        const rows = await this.router.read<{ id: number; batch_code: string; fruit: string }>(
          regionId,
          'select b.id, b.batch_code, f.name_vi fruit from batch b join fruit f on f.id = b.fruit_id where b.region_id = ? and b.id in (?)',
          [regionId, list.map((r) => Number(r.batch_id))],
        );
        for (const r of rows) out.set(`${regionId}:${r.id}`, { batch_code: r.batch_code, fruit: r.fruit });
      }),
    );
    return out;
  }

  async harvest(input: { farmRegionId: number; farmId: number; fruitId: number; harvestDate: Date; qtyKg: number; costPerKg?: number }) {
    const regionId = input.farmRegionId;
    const region = REGIONS.find((r) => r.id === regionId)!;
    return this.router.em(regionId).transactional(async (em) => {
      const [farm] = await em.execute<{ id: number; name: string; province: string; certification: string }[]>(
        `select fa.id, fa.name, p.name province, fa.certification from farm fa join province p on p.id = fa.province_id where fa.region_id = ? and fa.id = ?`,
        [regionId, input.farmId],
      );
      if (!farm) throw new NotFoundException(`Không tìm thấy vườn ${regionId}:${input.farmId}`);
      const [fruit] = await em.execute<{ id: number; name_vi: string; hs_code: string }[]>('select id, name_vi, hs_code from fruit where id = ?', [input.fruitId]);
      if (!fruit) throw new NotFoundException(`Không có loại quả mã ${input.fruitId}`);

      const [{ id }] = await em.execute<{ id: number }[]>(`select nextval(pg_get_serial_sequence('batch', 'id'))::int id`);
      const day = input.harvestDate.toISOString().slice(0, 10);
      const batchCode = `LOT-${region.code}-${day.replaceAll('-', '')}-${String(id).padStart(6, '0')}`;

      em.create(Batch, { regionId, id, batchCode, fruitId: fruit.id, farmId: farm.id, harvestDate: day, qtyKg: input.qtyKg, costPerKg: input.costPerKg ?? null });
      this.outbox.enqueue(em, 'batch', batchCode, 'batch.created', {
        region_id: regionId,
        batch_code: batchCode,
        fruit,
        farm,
        harvest: { date: day, qty_kg: input.qtyKg, method: 'hái tay' },
      });
      return { region_id: regionId, id, batch_code: batchCode };
    });
  }
}
