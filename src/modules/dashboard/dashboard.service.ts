import { Injectable } from '@nestjs/common';
import { DataRouter } from '@/core/database/data-router.service.js';
import { cached } from '@/core/cache.js';
import { HUMIDITY_MIN_PCT, SensorService, TEMP_LIMIT_C } from '@/modules/sensor/sensor.service.js';

export const STALE_ORDER_DAYS = 2;
export const LATE_SHIPMENT_HOURS = 24;

type ShardKpi = {
  stock_kg: number;
  batches: number;
  by_status: Record<string, number>;
  revenue: { month: string; vnd: number }[];
  stale: { id: number; customer: string; status: string; order_date: string; total_vnd: number }[];
  late: { id: number; warehouse: string; plate: string | null; depart_at: string }[];
};

const KPI_SQL = `
  select
    (select coalesce(sum(qty_kg), 0)::float from inventory) stock_kg,
    (select count(*)::int from batch) batches,
    (select coalesce(json_object_agg(status, n), '{}') from (select status, count(*)::int n from orders group by status) x) by_status,
    (select coalesce(json_agg(x order by x.month), '[]') from (
      select to_char(date_trunc('month', order_date), 'YYYY-MM') as month, sum(total_vnd)::float vnd
      from orders where status <> 'cancelled' and order_date > now() - interval '12 months' group by 1) x) revenue,
    (select coalesce(json_agg(x), '[]') from (
      select o.id, c.name customer, o.status, o.order_date, o.total_vnd from orders o
      join customer c on c.region_id = o.region_id and c.id = o.customer_id
      where o.status in ('pending','processing') and o.order_date < now() - interval '${STALE_ORDER_DAYS} days'
      order by o.order_date limit 5) x) stale,
    (select coalesce(json_agg(x), '[]') from (
      select s.id, w.name warehouse, v.plate, s.depart_at from shipment s
      join warehouse w on w.region_id = s.region_id and w.id = s.from_warehouse_id
      left join vehicle v on v.id = s.vehicle_id
      where s.status = 'in_transit' and s.depart_at < now() - interval '${LATE_SHIPMENT_HOURS} hours'
      order by s.depart_at limit 5) x) late`;

@Injectable()
export class DashboardService {
  constructor(private readonly router: DataRouter, private readonly sensors: SensorService) {}

  kpis() {
    return cached('dashboard.kpis', 5_000, () => this.computeKpis());
  }

  private async computeKpis() {
    const [shards, tiles, rating] = await Promise.all([
      this.router.readAll<ShardKpi>(KPI_SQL),
      this.sensors.tiles().catch(() => []),
      this.router.collection('reviews').aggregate<{ avg: number; n: number }>([{ $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]).toArray().catch(() => []),
    ]);
    const statusTotals: Record<string, number> = {};
    for (const r of shards.rows) for (const [s, n] of Object.entries(r.by_status)) statusTotals[s] = (statusTotals[s] ?? 0) + n;
    const tag = <T,>(pick: (r: ShardKpi) => T[]) => shards.rows.flatMap((r) => pick(r).map((x) => ({ ...x, region_id: r.region_id })));
    const hotWarehouses = tiles.filter((t) => t.last && (t.last.temp_c > TEMP_LIMIT_C || t.last.humidity_pct < HUMIDITY_MIN_PCT));
    return {
      failed: shards.failed,
      stockKg: shards.rows.reduce((s, r) => s + r.stock_kg, 0),
      stockByRegion: shards.rows.map((r) => ({ region_id: r.region_id, kg: r.stock_kg })),
      batches: shards.rows.reduce((s, r) => s + r.batches, 0),
      ordersByStatus: statusTotals,
      revenue: tag((r) => r.revenue),
      staleOrders: tag((r) => r.stale).sort((a, b) => +new Date(a.order_date) - +new Date(b.order_date)).slice(0, 5),
      lateShipments: tag((r) => r.late).sort((a, b) => +new Date(a.depart_at) - +new Date(b.depart_at)).slice(0, 5),
      hotWarehouses,
      avgRating: rating[0]?.avg ?? null,
      reviews: rating[0]?.n ?? 0,
    };
  }
}
