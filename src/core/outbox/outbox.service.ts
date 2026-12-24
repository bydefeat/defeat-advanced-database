import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression, Interval } from '@nestjs/schedule';
import { DataRouter, type Sql } from '@/core/database/data-router.service.js';
import { Outbox } from './outbox.entity.js';
import { config } from '@/config.js';

const MAX_ATTEMPTS = 10;

type OutboxRow = { id: string; aggregate: string; aggregate_id: string; event_type: string; payload: Record<string, any>; created_at: string };

@Injectable()
export class OutboxService {
  private readonly log = new Logger(OutboxService.name);
  private draining = false;

  constructor(private readonly router: DataRouter) {}

  enqueue(em: Sql, aggregate: string, aggregateId: string, eventType: string, payload: Record<string, unknown>) {
    em.create(Outbox, { aggregate, aggregateId, eventType, payload, processedAt: null, lastError: null });
  }

  @Interval(config.outboxIntervalMs)
  async drain() {
    if (this.draining) return;
    this.draining = true;
    try {
      await Promise.all(this.router.regionIds().map((r) => this.drainShard(r).catch((e) => this.log.warn(`outbox shard ${r}: ${e}`))));
    } finally {
      this.draining = false;
    }
  }

  async drainShard(regionId: number) {
    const [{ pending }] = await this.router.em(regionId).execute<{ pending: boolean }[]>(
      'select exists(select 1 from outbox where processed_at is null and attempts < ?) pending',
      [MAX_ATTEMPTS],
    );
    if (!pending) return;
    await this.router.em(regionId).transactional(async (em) => {
      const rows = await em.execute<OutboxRow[]>(
        `select * from outbox where processed_at is null and attempts < ? order by id limit 100 for update skip locked`,
        [MAX_ATTEMPTS],
      );
      for (const row of rows) {
        try {
          await this.apply(row);
          await em.execute('update outbox set processed_at = now() where id = ?', [row.id]);
        } catch (e) {
          await em.execute('update outbox set attempts = attempts + 1, last_error = ? where id = ?', [String(e), row.id]);
        }
      }
    });
  }

  private async apply(row: OutboxRow) {
    const trace = this.router.collection('traceability');
    const p = row.payload;
    if (row.event_type === 'batch.created') {
      await trace.updateOne(
        { region_id: p.region_id, batch_code: p.batch_code },
        {
          $setOnInsert: { _id: p.batch_code, documents: [], images: [], inspection_notes: null, timeline: [{ t: p.harvest.date, event: 'harvested', by: `farm ${p.farm.id}`, outbox_id: row.id }] },
          $set: { fruit: p.fruit, farm: p.farm, harvest: p.harvest },
        },
        { upsert: true },
      );
      return;
    }
    const res = await trace.updateOne(
      { region_id: p.batch_region_id, batch_code: p.batch_code },
      { $addToSet: { timeline: { t: new Date(row.created_at).toISOString(), event: row.event_type, ...p.timeline, outbox_id: row.id } } },
    );
    if (res.matchedCount === 0) throw new Error(`traceability ${p.batch_code} missing (will retry)`);
  }

  @Cron(CronExpression.EVERY_HOUR)
  async reconcile() {
    const report: { region_id: number; pg: number; mongo: number; requeued: number }[] = [];
    for (const regionId of this.router.regionIds()) {
      await this.router.em(regionId).execute('update outbox set attempts = 0 where processed_at is null and attempts >= ?', [MAX_ATTEMPTS]);
      const batches = await this.router.read<{ batch_code: string }>(regionId, 'select batch_code from batch');
      const docs = await this.router.collection('traceability').find({ region_id: regionId }, { projection: { batch_code: 1 } }).toArray();
      const have = new Set(docs.map((d) => d.batch_code));
      const missing = batches.filter((b) => !have.has(b.batch_code)).map((b) => b.batch_code);
      if (missing.length) {
        await this.router.em(regionId).execute(
          `insert into outbox (aggregate, aggregate_id, event_type, payload)
           select 'batch', b.batch_code, 'batch.created', jsonb_build_object(
             'region_id', b.region_id, 'batch_code', b.batch_code,
             'fruit', jsonb_build_object('id', f.id, 'name_vi', f.name_vi, 'hs_code', f.hs_code),
             'farm', jsonb_build_object('id', fa.id, 'name', fa.name, 'province', pr.name, 'certification', fa.certification),
             'harvest', jsonb_build_object('date', b.harvest_date, 'qty_kg', b.qty_kg))
           from batch b join fruit f on f.id = b.fruit_id
           join farm fa on fa.region_id = b.region_id and fa.id = b.farm_id
           join province pr on pr.id = fa.province_id
           where b.batch_code in (?)
             and not exists (select 1 from outbox o where o.processed_at is null and o.event_type = 'batch.created' and o.aggregate_id = b.batch_code)`,
          [missing],
        );
      }
      report.push({ region_id: regionId, pg: batches.length, mongo: docs.length, requeued: missing.length });
    }
    this.log.log(`reconcile ${JSON.stringify(report)}`);
    return report;
  }

  stats() {
    return this.router.readAll<{ pending: number; failed: number; done: number }>(
      `select count(*) filter (where processed_at is null and attempts < ${MAX_ATTEMPTS})::int pending,
              count(*) filter (where processed_at is null and attempts >= ${MAX_ATTEMPTS})::int failed,
              count(*) filter (where processed_at is not null)::int done from outbox`,
    );
  }
}
