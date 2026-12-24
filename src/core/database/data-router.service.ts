import { BadRequestException, Injectable, Logger, NotFoundException, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { MikroORM, type EntityManager } from '@mikro-orm/postgresql';
import { MikroORM as MongoORM, type EntityManager as MongoEntityManager } from '@mikro-orm/mongodb';
import { REGIONS, config, type RegionId } from '@/config.js';
import { PG_ENTITIES, MONGO_ENTITIES } from '@/entities.js';

export type Sql = EntityManager;
export type ShardResult<T> = { rows: (T & { region_id: number })[]; failed: number[] };

@Injectable()
export class DataRouter implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger(DataRouter.name);
  private readonly shards = new Map<number, MikroORM>();
  private mongoOrm!: MongoORM;
  private provinceRegion = new Map<number, number>();

  async onModuleInit() {
    for (const r of REGIONS) {
      const orm = await MikroORM.init({
        name: r.shard,
        // each ORM needs its own context: with the shared default, any em used inside a transaction resolves to that transaction's shard
        contextName: r.shard,
        entities: PG_ENTITIES,
        host: config.pgHost,
        port: r.pgPort,
        user: config.pgUser,
        password: config.pgPassword,
        dbName: config.dbName,
        replicas: [{ name: `${r.shard}-replica`, host: config.pgHost, port: r.pgReplicaPort }],
        pool: { min: 0, max: 10 },
      });
      this.shards.set(r.id, orm);
    }
    this.mongoOrm = await MongoORM.init({ contextName: 'mongo', entities: MONGO_ENTITIES, clientUrl: config.mongosUrl, dbName: config.dbName });
    await this.loadProvinces();
    this.log.log(`connected: ${REGIONS.length} PG shards (+replicas), mongos ${config.mongosUrl}`);
  }

  async onApplicationShutdown() {
    await Promise.all([...this.shards.values()].map((o) => o.close()));
    await this.mongoOrm?.close();
  }

  async loadProvinces() {
    const rows = await this.em(REGIONS[0].id).execute<{ id: number; region_id: number }[]>('select id, region_id from province', [], { connectionType: 'read' });
    this.provinceRegion = new Map(rows.map((r) => [r.id, r.region_id]));
  }

  regionIds(): RegionId[] {
    return REGIONS.map((r) => r.id);
  }

  em(regionId: number): Sql {
    const orm = this.shards.get(Number(regionId));
    if (!orm) throw new BadRequestException(`Không có miền ${regionId}`);
    return orm.em.fork();
  }

  read<T extends object>(regionId: number, sql: string, params: unknown[] = []): Promise<T[]> {
    return this.em(regionId).execute<T[]>(sql, params, { connectionType: 'read' });
  }

  async all<T extends object>(fn: (em: Sql, regionId: number) => Promise<T[]>): Promise<ShardResult<T>> {
    const ids = this.regionIds();
    const settled = await Promise.allSettled(ids.map((id) => fn(this.em(id), id)));
    const out: ShardResult<T> = { rows: [], failed: [] };
    settled.forEach((s, i) => {
      if (s.status === 'fulfilled') out.rows.push(...s.value.map((r) => ({ region_id: ids[i], ...r })));
      else {
        out.failed.push(ids[i]);
        this.log.warn(`shard ${ids[i]} failed: ${s.reason}`);
      }
    });
    return out;
  }

  readAll<T extends object>(sql: string, params: unknown[] = []): Promise<ShardResult<T>> {
    return this.all((em) => em.execute<T[]>(sql, params, { connectionType: 'read' }));
  }

  async broadcast(sql: string, params: unknown[] = []) {
    const res = await this.all(async (em) => [await em.execute(sql, params, 'run')]);
    if (res.failed.length) throw new Error(`broadcast failed on regions ${res.failed.join(',')}`);
  }

  regionOfProvince(provinceId: number): number {
    const r = this.provinceRegion.get(Number(provinceId));
    if (!r) throw new BadRequestException(`Không có tỉnh mã ${provinceId}`);
    return r;
  }

  async assertExists(table: 'batch' | 'orders' | 'warehouse' | 'customer', regionId: number, id: number) {
    const [row] = await this.read(regionId, `select 1 from ${table} where region_id = ? and id = ?`, [regionId, id]);
    if (!row) throw new NotFoundException(`Không tìm thấy ${({ batch: "lô", orders: "đơn hàng", warehouse: "kho", customer: "khách hàng" } as const)[table]} ${regionId}:${id}`);
  }

  mongo(): MongoEntityManager {
    return this.mongoOrm.em.fork();
  }

  collection(name: string) {
    return this.mongo().getCollection<any>(name);
  }
}
