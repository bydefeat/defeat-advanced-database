import { Injectable } from '@nestjs/common';
import { DataRouter } from '@/core/database/data-router.service.js';
import { OutboxService } from '@/core/outbox/outbox.service.js';
import { REGIONS } from '@/config.js';

export type PgNodeHealth = { region_id: number; shard: string; primary: boolean; replica: boolean; lag_s: number | null; rows: Record<string, number> };

const COUNTED = ['farm', 'warehouse', 'batch', 'inventory', 'customer', 'orders', 'shipment'] as const;

@Injectable()
export class OpsService {
  constructor(private readonly router: DataRouter, private readonly outbox: OutboxService) {}

  async pg(): Promise<PgNodeHealth[]> {
    return Promise.all(
      REGIONS.map(async (r) => {
        const em = this.router.em(r.id);
        const [primary, replica] = await Promise.all([
          em.execute<{ rows: Record<string, number> }[]>(
            `select json_build_object(${COUNTED.map((t) => `'${t}', (select count(*) from ${t})`).join(', ')}) rows`,
          ).then((x) => x[0], () => null),
          em
            .execute<{ lag: number | null }[]>(`select case when pg_last_wal_receive_lsn() = pg_last_wal_replay_lsn() then 0 else extract(epoch from now() - pg_last_xact_replay_timestamp()) end::float lag`, [], { connectionType: 'read' })
            .then((x) => x[0], () => null),
        ]);
        return { region_id: r.id, shard: r.shard, primary: !!primary, replica: !!replica, lag_s: replica?.lag ?? null, rows: primary?.rows ?? {} };
      }),
    );
  }

  async mongo() {
    const db = this.router.collection('traceability').db;
    const shards = await db.admin().command({ listShards: 1 });
    const dist = await Promise.all(
      ['sensor_readings', 'gps_tracks', 'traceability', 'reviews'].map(async (name) => {
        const stats = await db.collection(name).aggregate<{ shard: string; storageStats: { count: number } }>([{ $collStats: { storageStats: {} } }]).toArray();
        return { name, perShard: stats.map((s) => ({ shard: s.shard, count: s.storageStats.count })) };
      }),
    );
    return { shards: shards.shards as { _id: string; host: string; tags: string[]; state: number }[], dist };
  }

  async all() {
    const [pg, mongo, outbox] = await Promise.all([this.pg(), this.mongo().catch((e) => ({ error: String(e), shards: [], dist: [] })), this.outbox.stats()]);
    return { pg, mongo, outbox };
  }

  reconcile() {
    return this.outbox.reconcile();
  }
}
