import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { raw } from 'hono/html';
import { int, ref } from '@/core/http/validate.js';
import { fragment, page } from '@/core/views/layout.js';
import { Badge, Card, Drawer, Empty, Field, Icon, RegionTag, Segmented, Select, ShardWarning, btn, confirmAttrs, fmtDateTime, fmtNum, formButton, openDrawer } from '@/core/views/ui.js';
import { CatalogService } from '@/modules/catalog/catalog.service.js';
import { InventoryService } from '@/modules/inventory/inventory.service.js';
import { OrderService } from '@/modules/order/order.service.js';
import { ShipmentService, type ShipmentRow } from './shipment.service.js';

const LATE_HOURS = 24;
const hoursRunning = (s: ShipmentRow) => (s.depart_at ? Math.floor((Date.now() - new Date(s.depart_at).getTime()) / 3600_000) : 0);
const isLate = (s: ShipmentRow) => s.status === 'in_transit' && hoursRunning(s) >= LATE_HOURS;

const parseDispatch = (b: Record<string, unknown>) => {
  const order = ref(b, 'order');
  const wh = ref(b, 'warehouse');
  return { orderRegionId: order.regionId, orderId: order.id, warehouseRegionId: wh.regionId, warehouseId: wh.id, vehicleId: int(b, 'vehicle_id', { optional: true }) };
};

@Controller()
export class ShipmentController {
  constructor(
    private readonly shipments: ShipmentService,
    private readonly inventory: InventoryService,
    private readonly catalog: CatalogService,
    private readonly orders: OrderService,
  ) {}

  @Get('api/shipments')
  list(@Query('status') status?: string) {
    return this.shipments.list(status);
  }

  @Get('api/shipments/:region/:id')
  get(@Param('region', ParseIntPipe) region: number, @Param('id', ParseIntPipe) id: number) {
    return this.shipments.get(region, id);
  }

  @Get('api/shipments/:region/:id/track')
  track(@Param('region', ParseIntPipe) region: number, @Param('id', ParseIntPipe) id: number) {
    return this.shipments.track(region, id);
  }

  @Post('api/shipments')
  dispatch(@Body() b: Record<string, unknown>) {
    return this.shipments.dispatch(parseDispatch(b));
  }

  @Post('api/shipments/:region/:id/deliver')
  deliver(@Param('region', ParseIntPipe) region: number, @Param('id', ParseIntPipe) id: number) {
    return this.shipments.deliver(region, id);
  }

  private async panel(region: number, id: number) {
    const [s, points] = await Promise.all([this.shipments.get(region, id), this.shipments.track(region, id)]);
    const path = points.map((p) => [p.loc.coordinates[1], p.loc.coordinates[0]]);
    return (
      <Card flush>
        <header class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 sm:px-5">
          <h2 class="font-mono text-base font-semibold">CH-{region}-{id}</h2>
          <Badge value={s.status} />
          {isLate(s) && <Badge tone="warning" label={`Đã chạy ${hoursRunning(s)} giờ`} />}
          {s.status === 'in_transit' && (
            <form method="post" action={`/shipments/${region}/${id}/deliver`} class="ml-auto" data-success="Đã xác nhận giao hàng" {...confirmAttrs({ title: 'Xác nhận chuyến đã giao?', body: `Chuyến CH-${region}-${id} và đơn DH-${s.order_region_id}-${s.order_id} sẽ chuyển sang Đã giao.`, action: 'Xác nhận đã giao' })}>
              <button class={btn.primary}><Icon name="PackageCheck" />Xác nhận đã giao</button>
            </form>
          )}
        </header>
        {/* no id on the map: htmx restores the attributes of elements whose id was on the previous page, which strips Leaflet's own class and style */}
        <div class="relative isolate h-72 overflow-hidden bg-background sm:h-96"></div>
        <script>{raw(`(() => {
          const el = document.currentScript.previousElementSibling;
          const path = ${JSON.stringify(path)};
          const map = L.map(el, { zoomControl: true, attributionControl: true }).setView(path[0] ?? [10.77, 106.7], 9);
          L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map);
          if (path.length) { const line = L.polyline(path, { color: '#0f766e', weight: 4 }).addTo(map); map.fitBounds(line.getBounds(), { padding: [24, 24] });
            L.circleMarker(path[0], { radius: 5, color: '#707070', fillOpacity: 1 }).addTo(map); L.circleMarker(path.at(-1), { radius: 7, color: '#0f766e', fillOpacity: 1 }).addTo(map); }
        })();`)}</script>
        {path.length === 0 && <p class="border-b border-border px-5 py-2 text-xs text-muted">Chuyến này chưa có dữ liệu GPS.</p>}
        <dl class="grid grid-cols-2 gap-x-6 gap-y-3 p-4 text-sm sm:p-5">
          <div><dt class="text-muted">Đơn hàng</dt><dd><a class="font-mono font-medium hover:text-primary" href={`/orders/${s.order_region_id}/${s.order_id}`}>DH-{s.order_region_id}-{s.order_id}</a></dd></div>
          <div><dt class="text-muted">Kho xuất</dt><dd class="truncate">{s.warehouse}</dd></div>
          <div><dt class="text-muted">Xe</dt><dd>{s.plate ?? '—'}</dd></div>
          <div><dt class="text-muted">Điểm GPS</dt><dd class="tabular-nums">{fmtNum(points.length)}</dd></div>
          <div><dt class="text-muted">Xuất lúc</dt><dd>{fmtDateTime(s.depart_at)}</dd></div>
          <div><dt class="text-muted">Đến lúc</dt><dd>{fmtDateTime(s.arrive_at)}</dd></div>
        </dl>
        <div class="border-t border-border px-4 py-3 sm:px-5">
          <h3 class="mb-2 text-sm font-medium">Hàng trên xe</h3>
          <ul class="flex flex-col gap-1.5 text-sm">
            {s.items.map((i) => <li class="flex justify-between gap-3"><span class="text-muted">Lô {i.batch_region_id}:{i.batch_id}</span><span class="tabular-nums">{fmtNum(i.qty_kg, 1)} kg</span></li>)}
          </ul>
        </div>
      </Card>
    );
  }

  @Get('shipments')
  async page(@Query('status') status?: string, @Query('order') order?: string) {
    const filter = status === 'in_transit' || status === 'delivered' || status === 'failed' ? status : undefined;
    const [res, warehouses, vehicles, processing] = await Promise.all([
      this.shipments.list(filter),
      this.inventory.warehouses(),
      this.catalog.vehicles(),
      this.orders.list({ status: 'processing' }),
    ]);
    const first = res.rows[0];
    return page('Vận chuyển', '/shipments', (
      <>
        <div class="flex flex-wrap items-center gap-3">
          <Segmented items={[
            { href: '/shipments', label: 'Tất cả', active: !filter },
            { href: '/shipments?status=in_transit', label: 'Đang chạy', active: filter === 'in_transit' },
            { href: '/shipments?status=delivered', label: 'Đã giao', active: filter === 'delivered' },
            { href: '/shipments?status=failed', label: 'Thất bại', active: filter === 'failed' },
          ]} />
          <button type="button" class={`${btn.primary} ml-auto`} onclick={openDrawer('dispatch')}><Icon name="Plus" />Tạo chuyến</button>
        </div>
        <ShardWarning failed={res.failed} />
        <div class="grid gap-4 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <Card flush>
            {res.rows.length === 0 ? (
              <Empty>Không có chuyến nào.</Empty>
            ) : (
              <ul class="max-h-[calc(100dvh-12rem)] divide-y divide-border overflow-y-auto">
                {res.rows.map((s) => (
                  <li>
                    <button type="button" class="flex w-full cursor-pointer flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-surface-hover sm:px-5" hx-get={`/shipments/${s.region_id}/${s.id}/panel`} hx-target="#ship-panel" hx-swap="innerHTML">
                      <span class="flex items-center gap-2">
                        <span class="font-mono text-[13px] font-medium">CH-{s.region_id}-{s.id}</span>
                        <Badge value={s.status} />
                        {isLate(s) && <Badge tone="warning" label={`${hoursRunning(s)} giờ`} />}
                        <span class="ml-auto text-xs text-muted">{fmtDateTime(s.depart_at)}</span>
                      </span>
                      <span class="flex items-center gap-2 text-sm text-muted">
                        <RegionTag id={s.region_id} />
                        <span class="truncate">{s.warehouse} · {s.plate ?? 'chưa gán xe'}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div id="ship-panel">{first ? await this.panel(first.region_id, first.id) : <Card><Empty>Chọn một chuyến để xem hành trình.</Empty></Card>}</div>
        </div>
        <Drawer id="dispatch" title="Tạo chuyến giao">
          <form method="post" action="/shipments" class="flex flex-col gap-4" data-success="Đã xuất hàng">
            <Field label="Đơn hàng" for="dispatch-order" hint="Chỉ hiện đơn đang chuẩn bị.">
              <Select id="dispatch-order" name="order" required label="Đơn hàng" placeholder={processing.rows.length ? 'Chọn đơn hàng' : 'Không có đơn nào đang chuẩn bị'} value={order} options={processing.rows.map((o) => ({ value: `${o.region_id}:${o.id}`, label: `DH-${o.region_id}-${o.id} · ${o.customer}` }))} />
            </Field>
            <Field label="Kho xuất" for="dispatch-warehouse">
              <Select id="dispatch-warehouse" name="warehouse" required label="Kho xuất" placeholder="Chọn kho" options={warehouses.rows.map((w) => ({ value: `${w.region_id}:${w.id}`, label: w.name }))} />
            </Field>
            <Field label="Xe" for="dispatch-vehicle">
              <Select id="dispatch-vehicle" name="vehicle_id" placeholder="Chưa gán xe" options={vehicles.map((v) => ({ value: String(v.id), label: `${v.plate}${v.refrigerated ? ' · xe lạnh' : ''}` }))} />
            </Field>
            <button class={formButton}>Xuất hàng</button>
            <p class="text-xs text-muted">Kho bị trừ khi xuất. Nếu không cập nhật được đơn, kho được hoàn lại.</p>
          </form>
        </Drawer>
        {order && <script>{raw(`document.getElementById('dispatch').showModal()`)}</script>}
      </>
    ));
  }

  @Get('shipments/:region/:id/panel')
  async panelFragment(@Param('region', ParseIntPipe) region: number, @Param('id', ParseIntPipe) id: number) {
    return fragment(await this.panel(region, id));
  }

  @Get('shipments/:region/:id')
  async detail(@Param('region', ParseIntPipe) region: number, @Param('id', ParseIntPipe) id: number) {
    return page(`Chuyến CH-${region}-${id}`, '/shipments', await this.panel(region, id), { parent: { href: '/shipments', label: 'Vận chuyển' } });
  }

  @Post('shipments')
  async dispatchFromForm(@Body() b: Record<string, unknown>, @Res() res: Response) {
    const s = await this.shipments.dispatch(parseDispatch(b));
    res.redirect(303, `/shipments/${s.region_id}/${s.id}`);
  }

  @Post('shipments/:region/:id/deliver')
  async deliverFromForm(@Param('region', ParseIntPipe) region: number, @Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    await this.shipments.deliver(region, id);
    res.redirect(303, `/shipments/${region}/${id}`);
  }
}
