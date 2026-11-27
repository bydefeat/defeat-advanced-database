import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { int, num, oneOf, ref, str } from '@/core/http/validate.js';
import { PageHeader, fragment, page } from '@/core/views/layout.js';
import { Badge, Card, Combobox, Drawer, Field, Icon, NumberInput, RegionTag, Select, ShardWarning, Segmented, Table, ageDays, btn, confirmAttrs, fmtDate, fmtDateTime, fmtNum, fmtVnd, formButton, openDrawer, statusLabel } from '@/core/views/ui.js';
import { BatchService } from '@/modules/batch/batch.service.js';
import { CustomerService } from '@/modules/customer/customer.service.js';
import { ORDER_STATUS, type OrderStatus } from './order.entity.js';
import { OrderService, type NewItem, type OrderRow } from './order.service.js';

const STALE_DAYS = 2;
const isStale = (o: { status: OrderStatus; order_date: string }) => (o.status === 'pending' || o.status === 'processing') && ageDays(o.order_date) >= STALE_DAYS;

const listFilter = (q: Record<string, unknown>) => ({
  status: q.status ? oneOf(q, 'status', ORDER_STATUS) : undefined,
  regionId: int(q, 'region_id', { optional: true }),
  page: int(q, 'page', { optional: true }),
});

type Listed = Awaited<ReturnType<OrderService['list']>>;

const OrderRows = (p: { res: Listed; status?: string }) => (
  <>
    <ShardWarning failed={p.res.failed} />
    <Table
      rows={p.res.rows}
      empty={p.status ? `Không có đơn nào ở trạng thái "${statusLabel(p.status)}"` : 'Chưa có đơn hàng nào'}
      cols={[
        { head: 'Mã đơn', cell: (o: OrderRow & { region_id: number }) => <a class="font-mono text-[13px] font-medium hover:text-primary" href={`/orders/${o.region_id}/${o.id}`}>DH-{o.region_id}-{o.id}</a> },
        { head: 'Khách hàng', cell: (o) => <span class="block max-w-64 truncate" data-tip={o.customer}>{o.customer}</span> },
        { head: 'Miền', cell: (o) => <RegionTag id={o.region_id} /> },
        { head: 'Ngày đặt', cell: (o) => (isStale(o) ? <span class="font-medium text-amber-700">Chờ {ageDays(o.order_date)} ngày</span> : fmtDate(o.order_date)) },
        { head: 'Trạng thái', cell: (o) => <Badge value={o.status} /> },
        { head: 'Số dòng', align: 'right', cell: (o) => o.items },
        { head: 'Tổng tiền', align: 'right', cell: (o) => fmtVnd(o.total_vnd) },
      ]}
    />
    {(p.res.page > 1 || p.res.rows.length === 30) && (
      <footer class="flex items-center justify-between border-t border-border px-4 py-3 text-sm text-muted sm:px-5">
        <span>Trang {p.res.page}</span>
        <div class="flex gap-1">
          <button class={`${btn.ghost} w-9 px-0`} disabled={p.res.page <= 1} aria-label="Trang trước" hx-get={`/orders/rows?page=${p.res.page - 1}&status=${p.status ?? ''}`} hx-target="#order-rows"><Icon name="ChevronLeft" /></button>
          <button class={`${btn.ghost} w-9 px-0`} disabled={p.res.rows.length < 30} aria-label="Trang sau" hx-get={`/orders/rows?page=${p.res.page + 1}&status=${p.status ?? ''}`} hx-target="#order-rows"><Icon name="ChevronRight" /></button>
        </div>
      </footer>
    )}
  </>
);

const STEPS: OrderStatus[] = ['pending', 'processing', 'shipped', 'delivered'];

@Controller()
export class OrderController {
  constructor(private readonly orders: OrderService, private readonly customers: CustomerService, private readonly batches: BatchService) {}

  private async parseItems(b: Record<string, unknown>): Promise<NewItem[]> {
    const raw = Array.isArray(b.items) ? (b.items as Record<string, unknown>[]) : [b];
    return Promise.all(
      raw.map(async (it) => {
        const batch = typeof it.batch === 'string' && /^\d+:\d+$/.test(it.batch) ? ref(it, 'batch') : await this.batches.refOf(str(it, 'batch', { max: 40 }));
        return { batchRegionId: batch.regionId, batchId: batch.id, qtyKg: num(it, 'qty_kg', { min: 0.01 }), pricePerKg: num(it, 'price_per_kg') };
      }),
    );
  }

  @Get('api/orders')
  list(@Query() q: Record<string, unknown>) {
    return this.orders.list(listFilter(q));
  }

  @Get('api/orders/:region/:id')
  get(@Param('region', ParseIntPipe) region: number, @Param('id', ParseIntPipe) id: number) {
    return this.orders.get(region, id);
  }

  @Post('api/orders')
  async create(@Body() b: Record<string, unknown>) {
    const customer = ref(b, 'customer');
    return this.orders.create({ customerRegionId: customer.regionId, customerId: customer.id, items: await this.parseItems(b) });
  }

  @Post('api/orders/:region/:id/status')
  status(@Param('region', ParseIntPipe) region: number, @Param('id', ParseIntPipe) id: number, @Body() b: Record<string, unknown>) {
    return this.orders.setStatus(region, id, oneOf(b, 'status', ORDER_STATUS));
  }

  @Get('orders')
  async page(@Query() q: Record<string, unknown>) {
    const f = listFilter(q);
    const [res, counts, customers] = await Promise.all([this.orders.list(f), this.orders.counts(), this.customers.list(300)]);
    const total = Object.values(counts).reduce((s, n) => s + n, 0);
    return page('Đơn hàng', '/orders', (
      <>
        <div class="flex flex-wrap items-center gap-3">
          <div class="min-w-0 flex-1">
            <Segmented items={[{ href: '/orders', label: 'Tất cả', count: total, active: !f.status }, ...ORDER_STATUS.map((s) => ({ href: `/orders?status=${s}`, label: statusLabel(s), count: counts[s] ?? 0, active: f.status === s }))]} />
          </div>
          <button type="button" class={btn.primary} onclick={openDrawer('new-order')}><Icon name="Plus" />Tạo đơn</button>
        </div>
        <Card flush>
          <div id="order-rows"><OrderRows res={res} status={f.status} /></div>
        </Card>
        <Drawer id="new-order" title="Tạo đơn hàng">
          <form method="post" action="/orders" class="flex flex-col gap-4" data-success="Đã tạo đơn hàng">
            <Field label="Khách hàng" for="order-customer">
              <Select id="order-customer" name="customer" required label="Khách hàng" placeholder="Chọn khách hàng" options={customers.rows.map((c) => ({ value: `${c.region_id}:${c.id}`, label: `${c.name} · ${c.province}` }))} />
            </Field>
            <Field label="Mã lô" for="order-batch" hint="Tồn của lô được kiểm trên cả ba miền trước khi tạo đơn.">
              <Combobox id="order-batch" name="batch" source="/lookup/batches" placeholder="Gõ mã lô" required label="Mã lô" />
            </Field>
            <div class="grid grid-cols-2 gap-3">
              <Field label="Khối lượng" for="order-qty"><NumberInput id="order-qty" name="qty_kg" min={0.01} required label="Khối lượng" suffix="kg" /></Field>
              <Field label="Giá bán/kg" for="order-price"><NumberInput id="order-price" name="price_per_kg" min={0} step="1" required label="Giá bán" suffix="đ" /></Field>
            </div>
            <button class={formButton}>Tạo đơn</button>
          </form>
        </Drawer>
      </>
    ));
  }

  @Get('orders/rows')
  async rows(@Query() q: Record<string, unknown>) {
    return fragment(<OrderRows res={await this.orders.list(listFilter(q))} status={q.status ? String(q.status) : undefined} />);
  }

  @Get('orders/:region/:id')
  async detail(@Param('region', ParseIntPipe) region: number, @Param('id', ParseIntPipe) id: number) {
    const o = await this.orders.get(region, id);
    const next = this.orders.allowedNext(o.status).filter((s) => s !== 'shipped' && s !== 'delivered');
    const stepIndex = STEPS.indexOf(o.status);
    return page(`Đơn DH-${region}-${id}`, '/orders', (
      <>
        <PageHeader
          title={<span class="font-mono">DH-{region}-{id}</span>}
          meta={<><Badge value={o.status} /><RegionTag id={region} /><span>{o.customer}</span><span>· {fmtDateTime(o.order_date)}</span>{isStale(o) && <Badge tone="warning" label={`Chờ ${ageDays(o.order_date)} ngày`} />}</>}
          actions={
            <>
              {next.includes('cancelled') && (
                <form method="post" action={`/orders/${region}/${id}/status`} data-success={`Đã huỷ đơn DH-${region}-${id}`} {...confirmAttrs({ title: 'Huỷ đơn hàng?', body: `Đơn DH-${region}-${id} của ${o.customer} sẽ chuyển sang Đã huỷ và không xử lý tiếp được.`, action: 'Huỷ đơn', danger: true })}><input type="hidden" name="status" value="cancelled" /><button class={btn.danger}>Huỷ đơn</button></form>
              )}
              {next.includes('processing') && (
                <form method="post" action={`/orders/${region}/${id}/status`} data-success="Đã xác nhận đơn"><input type="hidden" name="status" value="processing" /><button class={btn.primary}><Icon name="Check" />Xác nhận đơn</button></form>
              )}
              {o.status === 'processing' && <a class={btn.primary} href={`/shipments?order=${region}:${id}`}><Icon name="Truck" />Tạo chuyến giao</a>}
            </>
          }
        />
        {o.status !== 'cancelled' && (
          <ol class="grid grid-cols-4 gap-2" aria-label="Tiến trình đơn">
            {STEPS.map((s, i) => (
              <li class="flex flex-col gap-2">
                <span class={`h-1.5 rounded-full ${i <= stepIndex ? 'bg-primary' : 'bg-border-strong'}`}></span>
                <span class={`text-xs ${i === stepIndex ? 'font-medium text-foreground' : 'text-muted'}`}>{statusLabel(s)}</span>
              </li>
            ))}
          </ol>
        )}
        <Card title="Hàng trong đơn" flush>
          <Table
            rows={o.items}
            cols={[
              { head: 'Mã lô', cell: (i) => (i.batch_code ? <a class="font-mono text-[13px] font-medium hover:text-primary" href={`/trace/${i.batch_code}`}>{i.batch_code}</a> : <span class="text-muted">—</span>) },
              { head: 'Loại quả', cell: (i) => i.fruit ?? '—' },
              { head: 'Miền của lô', cell: (i) => <RegionTag id={i.batch_region_id} /> },
              { head: 'Khối lượng', align: 'right', cell: (i) => `${fmtNum(i.qty_kg, 2)} kg` },
              { head: 'Giá/kg', align: 'right', cell: (i) => fmtVnd(i.price_per_kg) },
              { head: 'Thành tiền', align: 'right', cell: (i) => fmtVnd(Number(i.qty_kg) * Number(i.price_per_kg)) },
            ]}
          />
          <div class="flex justify-end gap-6 border-t border-border px-4 py-3 text-sm sm:px-5">
            <span class="text-muted">Tổng</span>
            <span class="font-semibold tabular-nums">{fmtVnd(o.total_vnd)}</span>
          </div>
        </Card>
      </>
    ), { parent: { href: '/orders', label: 'Đơn hàng' } });
  }

  @Post('orders')
  async createFromForm(@Body() b: Record<string, unknown>, @Res() res: Response) {
    const customer = ref(b, 'customer');
    const o = await this.orders.create({ customerRegionId: customer.regionId, customerId: customer.id, items: await this.parseItems(b) });
    res.redirect(303, `/orders/${o.region_id}/${o.id}`);
  }

  @Post('orders/:region/:id/status')
  async statusFromForm(@Param('region', ParseIntPipe) region: number, @Param('id', ParseIntPipe) id: number, @Body() b: Record<string, unknown>, @Res() res: Response) {
    await this.orders.setStatus(region, id, oneOf(b, 'status', ORDER_STATUS) as OrderStatus);
    res.redirect(303, `/orders/${region}/${id}`);
  }
}
