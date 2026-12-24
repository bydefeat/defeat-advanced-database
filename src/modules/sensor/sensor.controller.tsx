import { Body, Controller, Get, MessageEvent, Post, Query, Sse } from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { date, int, num, oneOf } from '@/core/http/validate.js';
import { fragment, page } from '@/core/views/layout.js';
import { Card, Chart, Empty, Icon, More, RegionTag, fmtDateTime, fmtNum, regionName } from '@/core/views/ui.js';
import { HUMIDITY_MIN_PCT, SensorService, TEMP_LIMIT_C, type LiveAlert } from './sensor.service.js';

const FIRST = 6;
const GRID = 'grid grid-cols-2 gap-3 md:grid-cols-3';
const ALERT_LABEL: Record<string, string> = { temp_high: 'Nhiệt độ cao', humidity_low: 'Độ ẩm thấp' };

const AlertItem = (p: { a: LiveAlert }) => (
  <li class="flex items-start gap-3 px-4 py-3 sm:px-5">
    <span class="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-red-50 text-red-700"><Icon name={p.a.alert.type === 'temp_high' ? 'ThermometerSun' : 'Droplets'} /></span>
    <div class="min-w-0 flex-1">
      <p class="text-sm"><span class="font-medium">{ALERT_LABEL[p.a.alert.type] ?? p.a.alert.type}</span>{p.a.alert.value != null && <span class="tabular-nums"> · {fmtNum(p.a.alert.value, 1)}{p.a.alert.type === 'temp_high' ? '°C' : '%'}</span>}</p>
      <p class="truncate text-xs text-muted">{p.a.source.type === 'warehouse' ? `Kho ${p.a.source.warehouse_id}` : `Chuyến ${p.a.source.shipment_id}`} · {regionName(p.a.region_id)} · {fmtDateTime(p.a.alert.t)}</p>
    </div>
  </li>
);

const SeriesChart = (p: { series: { t: Date; temp_c: number; humidity_pct: number }[]; title: string }) => (
  <Card title={p.title}>
    {p.series.length === 0 ? (
      <Empty>Kho này chưa có số đo trong 60 ngày qua.</Empty>
    ) : (
      <Chart
        id="sensor-series"
        height={300}
        options={{
          chart: { type: 'line', zoom: { enabled: true } },
          colors: ['#0f766e', '#94a3b8'],
          stroke: { width: [2, 1.5], curve: 'straight' },
          xaxis: { type: 'datetime', labels: { datetimeUTC: false } },
          yaxis: [{ title: { text: '°C' }, decimalsInFloat: 1 }, { opposite: true, title: { text: '% độ ẩm' }, decimalsInFloat: 0 }],
          annotations: { yaxis: [{ y: TEMP_LIMIT_C, borderColor: '#e11d48', strokeDashArray: 4, label: { text: `Ngưỡng ${TEMP_LIMIT_C}°C`, borderWidth: 0, style: { color: '#c70036', background: 'transparent' } } }] },
          series: [
            { name: 'Nhiệt độ', data: p.series.map((r) => [new Date(r.t).getTime(), r.temp_c]) },
            { name: 'Độ ẩm', data: p.series.map((r) => [new Date(r.t).getTime(), r.humidity_pct]) },
          ],
        }}
      />
    )}
  </Card>
);

@Controller()
export class SensorController {
  constructor(private readonly sensors: SensorService) {}

  @Get('api/sensors/sources')
  sources() {
    return this.sensors.sources();
  }

  @Get('api/sensors/series')
  series(@Query() q: Record<string, unknown>) {
    const to = date(q, 'to', { optional: true }) ?? new Date();
    const from = date(q, 'from', { optional: true }) ?? new Date(to.getTime() - 30 * 86400_000);
    return this.sensors.series(int(q, 'region_id'), int(q, 'warehouse_id'), from, to);
  }

  @Get('api/sensors/alerts')
  alerts() {
    return this.sensors.recentAlerts();
  }

  @Post('api/sensors/ingest')
  ingest(@Body() b: Record<string, any>) {
    const type = oneOf(b, 'source_type', ['warehouse', 'vehicle'] as const);
    return this.sensors.ingest({
      regionId: int(b, 'region_id'),
      source: type === 'warehouse' ? { type, warehouse_id: int(b, 'warehouse_id') } : { type, shipment_id: int(b, 'shipment_id') },
      reading: {
        t: (date(b, 't', { optional: true }) ?? new Date()).toISOString(),
        temp_c: num(b, 'temp_c', { min: -40, max: 80 }),
        humidity_pct: num(b, 'humidity_pct', { max: 100 }),
        co2_ppm: num(b, 'co2_ppm', { optional: true, max: 100000 }),
        ethylene_ppm: num(b, 'ethylene_ppm', { optional: true, max: 1000 }),
      },
    });
  }

  @Sse('sensors/stream')
  stream(): Observable<MessageEvent> {
    return this.sensors.alertStream().pipe(map((a) => ({ type: 'alert', data: fragment(<AlertItem a={a} />) })));
  }

  @Get('sensors/chart')
  async chart(@Query() q: Record<string, unknown>) {
    const region = int(q, 'region_id');
    const wh = int(q, 'warehouse_id');
    const series = await this.sensors.series(region, wh, new Date(Date.now() - 60 * 86400_000), new Date());
    return fragment(<SeriesChart series={series} title={`Kho ${wh} · ${regionName(region)}`} />);
  }

  @Get('sensors')
  async page() {
    const [tiles, alerts] = await Promise.all([this.sensors.tiles(), this.sensors.recentAlerts(20)]);
    const over = (t: (typeof tiles)[number]) => !!t.last && (t.last.temp_c > TEMP_LIMIT_C || t.last.humidity_pct < HUMIDITY_MIN_PCT);
    const sorted = [...tiles].sort((a, b) => Number(over(b)) - Number(over(a)) || b.alerts24 - a.alerts24 || a._id.region_id - b._id.region_id || a._id.warehouse_id - b._id.warehouse_id);
    const first = sorted[0];
    const series = first ? await this.sensors.series(first._id.region_id, first._id.warehouse_id, new Date(Date.now() - 60 * 86400_000), new Date()) : [];
    const overCount = sorted.filter(over).length;
    const tile = (t: (typeof tiles)[number]) => {
      const bad = over(t);
      return (
        <button
          type="button"
          class={`flex cursor-pointer flex-col gap-2 rounded-xl border bg-surface p-4 text-left transition-colors hover:bg-surface-hover ${bad ? 'border-rose-300' : 'border-border'}`}
          hx-get={`/sensors/chart?region_id=${t._id.region_id}&warehouse_id=${t._id.warehouse_id}`}
          hx-target="#sensor-chart"
        >
          <span class="flex items-center justify-between gap-2">
            <span class="text-sm font-medium">Kho {t._id.warehouse_id}</span>
            <RegionTag id={t._id.region_id} />
          </span>
          <span class={`text-2xl font-semibold tabular-nums ${bad ? 'text-rose-700' : ''}`}>{t.last ? `${fmtNum(t.last.temp_c, 1)}°C` : '—'}</span>
          <span class="flex items-center justify-between gap-2 text-xs text-muted">
            <span class="tabular-nums">Ẩm {t.last ? `${fmtNum(t.last.humidity_pct)}%` : '—'}</span>
            <span class={t.alerts24 || bad ? 'font-medium text-rose-700' : ''}>{t.alerts24 ? `${t.alerts24} cảnh báo/24h` : bad ? 'Vượt ngưỡng' : 'Ổn định'}</span>
          </span>
        </button>
      );
    };
    return page('Cảm biến kho', '/sensors', (
      <>
        <p class="text-sm text-muted">
          {sorted.length} kho có cảm biến{overCount ? <> · <span class="font-medium text-rose-700">{overCount} kho đang vượt ngưỡng</span></> : ' · không kho nào vượt ngưỡng'}. Ngưỡng: trên {TEMP_LIMIT_C}°C hoặc độ ẩm dưới {HUMIDITY_MIN_PCT}%.
        </p>
        <div class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div class="flex min-w-0 flex-col gap-4">
            {sorted.length === 0 ? (
              <Card><Empty>Chưa có kho nào gửi số đo.</Empty></Card>
            ) : (
              <div>
                <div class={GRID}>{sorted.slice(0, FIRST).map(tile)}</div>
                {sorted.length > FIRST && <More label={`Xem tất cả ${sorted.length} kho`}><div class={GRID}>{sorted.slice(FIRST).map(tile)}</div></More>}
              </div>
            )}
            <div id="sensor-chart">{first && <SeriesChart series={series} title={`Kho ${first._id.warehouse_id} · ${regionName(first._id.region_id)}`} />}</div>
          </div>
          <Card title="Cảnh báo mới" action={<span class="inline-flex items-center gap-1.5 text-xs text-muted"><span class="size-1.5 animate-pulse rounded-full bg-primary"></span>Trực tiếp</span>} flush>
            <div hx-ext="sse" sse-connect="/sensors/stream">
              <ul class="max-h-[calc(100dvh-14rem)] divide-y divide-border overflow-y-auto" sse-swap="alert" hx-swap="afterbegin">
                {alerts.length === 0 ? <li><Empty>Chưa có cảnh báo nào.</Empty></li> : alerts.map((a) => <AlertItem a={a} />)}
              </ul>
            </div>
          </Card>
        </div>
      </>
    ));
  }
}
