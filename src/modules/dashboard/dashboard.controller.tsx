import { Controller, Get } from '@nestjs/common';
import { page } from '@/core/views/layout.js';
import { Card, Chart, Icon, More, ProgressBar, REGION_SHADES, RegionTag, ShardWarning, StatRow, ageDays, fmtMoneyShort, fmtNum, fmtVnd, regionName } from '@/core/views/ui.js';
import { REGIONS } from '@/config.js';
import { DashboardService } from './dashboard.service.js';

@Controller()
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('api/dashboard')
  api() {
    return this.dashboard.kpis();
  }

  @Get()
  async page() {
    const k = await this.dashboard.kpis();
    const months = [...new Set(k.revenue.map((r) => r.month))].sort();
    const open = (k.ordersByStatus.pending ?? 0) + (k.ordersByStatus.processing ?? 0);
    const todo = k.hotWarehouses.length + k.staleOrders.length + k.lateShipments.length;
    const maxRegionKg = Math.max(1, ...k.stockByRegion.map((r) => r.kg));
    const groups = [
      k.hotWarehouses.map((t) => (
        <li>
          <a href="/sensors" class="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-hover sm:px-5">
            <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-red-50 text-red-700"><Icon name="ThermometerSun" /></span>
            <span class="min-w-0 flex-1"><span class="font-medium">Kho {t._id.warehouse_id} vượt ngưỡng</span><span class="block text-xs text-muted">{regionName(t._id.region_id)} · {fmtNum(t.last?.temp_c, 1)}°C, ẩm {fmtNum(t.last?.humidity_pct)}%</span></span>
            <Icon name="ChevronRight" class="size-4 text-muted" />
          </a>
        </li>
      )),
      k.staleOrders.map((o) => (
        <li>
          <a href={`/orders/${o.region_id}/${o.id}`} class="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-hover sm:px-5">
            <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-700"><Icon name="Clock" /></span>
            <span class="min-w-0 flex-1"><span class="font-medium">Đơn DH-{o.region_id}-{o.id} chờ {ageDays(o.order_date)} ngày</span><span class="block truncate text-xs text-muted">{o.customer} · {fmtVnd(o.total_vnd)}</span></span>
            <Icon name="ChevronRight" class="size-4 text-muted" />
          </a>
        </li>
      )),
      k.lateShipments.map((s) => (
        <li>
          <a href={`/shipments/${s.region_id}/${s.id}`} class="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-hover sm:px-5">
            <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-700"><Icon name="Truck" /></span>
            <span class="min-w-0 flex-1"><span class="font-medium">Chuyến CH-{s.region_id}-{s.id} chạy {Math.floor((Date.now() - new Date(s.depart_at).getTime()) / 3600_000)} giờ</span><span class="block truncate text-xs text-muted">{s.warehouse} · {s.plate ?? 'chưa gán xe'}</span></span>
            <Icon name="ChevronRight" class="size-4 text-muted" />
          </a>
        </li>
      )),
    ].filter((g) => g.length);
    return page('Tổng quan', '/', (
      <>
        <ShardWarning failed={k.failed} />
        <StatRow items={[
          { label: 'Tồn kho', value: `${fmtNum(k.stockKg / 1000, 1)} tấn` },
          { label: 'Lô hàng', value: fmtNum(k.batches) },
          { label: 'Đơn đang mở', value: fmtNum(open), hint: `${fmtNum(k.ordersByStatus.shipped ?? 0)} đơn đang giao` },
          { label: 'Đánh giá trung bình', value: k.avgRating ? `${fmtNum(k.avgRating, 2)} / 5` : '—', hint: `${fmtNum(k.reviews)} đánh giá` },
        ]} />
        <div class="grid items-start gap-4 xl:grid-cols-3">
          <Card title={todo ? `Cần xử lý · ${todo}` : 'Cần xử lý'} flush>
            {todo === 0 ? (
              <p class="flex items-center gap-2 px-4 py-4 text-sm text-muted sm:px-5"><Icon name="CircleCheck" class="size-4 text-emerald-600" />Không có kho vượt ngưỡng, đơn chờ lâu hay chuyến chạy quá {24} giờ.</p>
            ) : (
              <>
                <ul class="divide-y divide-border">{groups.map((g) => g[0])}</ul>
                {todo > groups.length && <div class="border-t border-border"><More label={`Xem tất cả ${todo} mục`}><ul class="max-h-80 divide-y divide-border overflow-y-auto border-t border-border">{groups.flatMap((g) => g.slice(1))}</ul></More></div>}
              </>
            )}
          </Card>
          <Card title="Doanh thu 12 tháng (tỷ đồng)">
            {months.length === 0 ? (
              <p class="py-16 text-center text-sm text-muted">Chưa có đơn hàng nào trong 12 tháng qua.</p>
            ) : (
              <Chart
                id="revenue"
                height={260}
                options={{
                  chart: { type: 'bar', stacked: true },
                  colors: REGION_SHADES,
                  plotOptions: { bar: { columnWidth: '55%', borderRadius: 3, borderRadiusApplication: 'end' } },
                  xaxis: { categories: months.map((m) => `${m.slice(5)}/${m.slice(2, 4)}`) },
                  series: REGIONS.map((r) => ({ name: r.name, data: months.map((m) => Number(((k.revenue.find((x) => x.region_id === r.id && x.month === m)?.vnd ?? 0) / 1e9).toFixed(2))) })),
                  yaxis: { labels: { style: { colors: '#707070', fontSize: '12px' } }, tickAmount: 4 },
                }}
              />
            )}
          </Card>
          <Card title="Tồn kho theo miền">
            <ul class="flex flex-col gap-4">
              {REGIONS.map((r) => {
                const kg = k.stockByRegion.find((x) => x.region_id === r.id)?.kg ?? 0;
                return (
                  <li class="flex flex-col gap-2">
                    <div class="flex items-center justify-between gap-2"><RegionTag id={r.id} /><span class="text-sm tabular-nums">{fmtNum(kg / 1000, 1)} tấn</span></div>
                    <ProgressBar value={(100 * kg) / maxRegionKg} label={`Tồn kho ${r.name}`} />
                  </li>
                );
              })}
            </ul>
            <p class="mt-4 text-xs text-muted">Doanh thu 12 tháng: {fmtMoneyShort(k.revenue.reduce((s, r) => s + Number(r.vnd), 0))} đ</p>
          </Card>
        </div>
      </>
    ));
  }
}
