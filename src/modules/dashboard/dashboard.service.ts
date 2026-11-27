import { Injectable } from '@nestjs/common';
import { DataRouter } from '@/core/database/data-router.service.js';
import { HUMIDITY_MIN_PCT, SensorService, TEMP_LIMIT_C } from '@/modules/sensor/sensor.service.js';

export const STALE_ORDER_DAYS = 2;
export const LATE_SHIPMENT_HOURS = 24;

@Injectable()
export class DashboardService {
  constructor(private readonly router: DataRouter, private readonly sensors: SensorService) {}

  async kpis() {
    const [stock, orders, revenue, batches, staleOrders, lateShipments, tiles, rating] = await Promise.all([
      this.router.readAll<{ kg: number }>('select coalesce(sum(qty_kg), 0)::float kg from inventory'),
      this.router.readAll<{ status: string; n: number }>('select status, count(*)::int n from orders group by status'),
      this.router.readAll<{ month: string; vnd: number }>(
        `select to_char(date_trunc('month', order_date), 'YYYY-MM') as month, sum(total_vnd)::float vnd
         from orders where status <> 'cancelled' and order_date > now() - interval '12 months' group by 1 order by 1`,
      ),
      this.router.readAll<{ n: number }>('select count(*)::int n from batch'),
      this.router.readAll<{ id: number; customer: string; status: string; order_date: string; total_vnd: number }>(
        `select o.id, c.name customer, o.status, o.order_date, o.total_vnd from orders o
         join customer c on c.region_id = o.region_id and c.id = o.customer_id
         where o.status in ('pending','processing') and o.order_date < now() - interval '${STALE_ORDER_DAYS} days'
         order by o.order_date limit 5`,
      ),
      this.router.readAll<{ id: number; warehouse: string; plate: string | null; depart_at: string }>(
        `select s.id, w.name warehouse, v.plate, s.depart_at from shipment s
         join warehouse w on w.region_id = s.region_id and w.id = s.from_warehouse_id
         left join vehicle v on v.id = s.vehicle_id
         where s.status = 'in_transit' and s.depart_at < now() - interval '${LATE_SHIPMENT_HOURS} hours'
         order by s.depart_at limit 5`,
      ),
      this.sensors.tiles().catch(() => []),
      this.router.collection('reviews').aggregate<{ avg: number; n: number }>([{ $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]).toArray().catch(() => []),
    ]);
    const statusTotals: Record<string, number> = {};
    for (const r of orders.rows) statusTotals[r.status] = (statusTotals[r.status] ?? 0) + r.n;
    const hotWarehouses = tiles.filter((t) => t.last && (t.last.temp_c > TEMP_LIMIT_C || t.last.humidity_pct < HUMIDITY_MIN_PCT));
    return {
      failed: [...new Set([stock, orders, revenue, batches, staleOrders, lateShipments].flatMap((r) => r.failed))],
      stockKg: stock.rows.reduce((s, r) => s + Number(r.kg), 0),
      stockByRegion: stock.rows.map((r) => ({ region_id: r.region_id, kg: Number(r.kg) })),
      batches: batches.rows.reduce((s, r) => s + r.n, 0),
      ordersByStatus: statusTotals,
      revenue: revenue.rows,
      staleOrders: staleOrders.rows.sort((a, b) => +new Date(a.order_date) - +new Date(b.order_date)).slice(0, 5),
      lateShipments: lateShipments.rows.sort((a, b) => +new Date(a.depart_at) - +new Date(b.depart_at)).slice(0, 5),
      hotWarehouses,
      avgRating: rating[0]?.avg ?? null,
      reviews: rating[0]?.n ?? 0,
    };
  }
}
