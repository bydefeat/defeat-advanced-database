import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Observable, share } from 'rxjs';
import { DataRouter } from '@/core/database/data-router.service.js';
import { cached } from '@/core/cache.js';
import type { Alert, Reading } from './sensor.entity.js';

export const TEMP_LIMIT_C = 8;
export const HUMIDITY_MIN_PCT = 80;
const BUCKET_MS = 60 * 60 * 1000;

export type LiveAlert = { region_id: number; source: Record<string, unknown>; alert: Alert };

@Injectable()
export class SensorService implements OnModuleDestroy {
  private alerts$?: Observable<LiveAlert>;
  private closeStream?: () => Promise<void>;

  constructor(private readonly router: DataRouter) {}

  private col() {
    return this.router.collection('sensor_readings');
  }

  sources() {
    return this.col().aggregate<{ _id: { region_id: number; warehouse_id: number }; docs: number }>([
      { $match: { 'source.type': 'warehouse' } },
      { $group: { _id: { region_id: '$region_id', warehouse_id: '$source.warehouse_id' }, docs: { $sum: 1 } } },
      { $sort: { '_id.region_id': 1, '_id.warehouse_id': 1 } },
    ]).toArray();
  }

  tiles() {
    return cached('sensor.tiles', 5_000, () => this.computeTiles());
  }

  private async computeTiles() {
    const since = new Date(Date.now() - 86400_000);
    const [latest, alerts] = await Promise.all([
      this.col().aggregate<{ _id: { region_id: number; warehouse_id: number }; readings: Reading[]; at: Date }>([
        { $match: { 'source.type': 'warehouse' } },
        { $sort: { 'source.type': 1, region_id: 1, 'source.warehouse_id': 1, window_start: -1 } },
        { $group: { _id: { region_id: '$region_id', warehouse_id: '$source.warehouse_id' }, readings: { $first: '$readings' }, at: { $first: '$window_start' } } },
      ]).toArray(),
      this.col().aggregate<{ _id: { region_id: number; warehouse_id: number }; n: number }>([
        { $match: { 'alerts.0': { $exists: true }, window_start: { $gte: since }, 'source.type': 'warehouse' } },
        { $group: { _id: { region_id: '$region_id', warehouse_id: '$source.warehouse_id' }, n: { $sum: { $size: '$alerts' } } } },
      ]).toArray(),
    ]);
    const counts = new Map(alerts.map((a) => [`${a._id.region_id}:${a._id.warehouse_id}`, a.n]));
    return latest.map((t) => ({ _id: t._id, at: t.at, last: t.readings?.at(-1) ?? null, alerts24: counts.get(`${t._id.region_id}:${t._id.warehouse_id}`) ?? 0 }));
  }

  series(regionId: number, warehouseId: number, from: Date, to: Date) {
    return this.col().aggregate<{ t: Date; temp_c: number; humidity_pct: number }>([
      { $match: { region_id: regionId, 'source.warehouse_id': warehouseId, window_start: { $gte: new Date(from.getTime() - BUCKET_MS), $lte: to } } },
      { $unwind: '$readings' },
      { $project: { _id: 0, t: { $toDate: '$readings.t' }, temp_c: '$readings.temp_c', humidity_pct: '$readings.humidity_pct' } },
      { $match: { t: { $gte: from, $lte: to } } },
      { $sort: { t: 1 } },
      { $limit: 5000 },
    ]).toArray();
  }

  recentAlerts(limit = 50) {
    return this.col().aggregate<{ region_id: number; source: Record<string, number | string>; alert: Alert }>([
      { $match: { 'alerts.0': { $exists: true } } },
      { $sort: { window_start: -1 } },
      { $limit: limit },
      { $unwind: '$alerts' },
      { $project: { _id: 0, region_id: 1, source: 1, alert: '$alerts' } },
      { $sort: { 'alert.t': -1 } },
      { $limit: limit },
    ]).toArray();
  }

  async ingest(input: { regionId: number; source: { type: 'warehouse' | 'vehicle'; warehouse_id?: number; shipment_id?: number }; reading: Reading }) {
    const t = new Date(input.reading.t);
    const windowStart = new Date(Math.floor(t.getTime() / BUCKET_MS) * BUCKET_MS);
    const alerts: Alert[] = [];
    if (input.reading.temp_c > TEMP_LIMIT_C) alerts.push({ t: input.reading.t, type: 'temp_high', threshold_c: TEMP_LIMIT_C, value: input.reading.temp_c });
    if (input.reading.humidity_pct < HUMIDITY_MIN_PCT) alerts.push({ t: input.reading.t, type: 'humidity_low', value: input.reading.humidity_pct });
    const srcKey = input.source.type === 'warehouse' ? `W${input.source.warehouse_id}` : `S${input.source.shipment_id}`;
    const _id = `SR-${input.regionId}-${srcKey}-${windowStart.toISOString().slice(0, 13)}`;
    await this.col().updateOne(
      { region_id: input.regionId, 'source.warehouse_id': input.source.warehouse_id ?? null, window_start: windowStart, _id },
      { $setOnInsert: { source: input.source }, $push: { readings: input.reading, ...(alerts.length ? { alerts: { $each: alerts } } : {}) } as never },
      { upsert: true },
    );
    return { _id, alerts };
  }

  alertStream(): Observable<LiveAlert> {
    this.alerts$ ??= new Observable<LiveAlert>((sub) => {
      const stream = this.col().watch([{ $match: { operationType: { $in: ['insert', 'update'] } } }], { fullDocument: 'updateLookup' });
      this.closeStream = () => stream.close();
      stream.on('change', (ch: any) => {
        const doc = ch.fullDocument;
        const last = doc?.alerts?.at(-1);
        if (last) sub.next({ region_id: doc.region_id, source: doc.source, alert: last });
      });
      stream.on('error', (e) => sub.error(e));
      return () => void stream.close();
    }).pipe(share());
    return this.alerts$;
  }

  async onModuleDestroy() {
    await this.closeStream?.();
  }
}
