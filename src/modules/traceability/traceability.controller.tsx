import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { str } from '@/core/http/validate.js';
import { PageHeader, page } from '@/core/views/layout.js';
import { Badge, Banner, Card, Drawer, Empty, Field, Icon, NumberInput, RegionTag, Select, btn, fmtDate, fmtDateTime, fmtNum, fmtVnd, formButton, openDrawer, statusLabel } from '@/core/views/ui.js';
import { StorageService } from '@/core/storage/storage.service.js';
import { TraceabilityService } from './traceability.service.js';

const EVENT: Record<string, { label: string; icon: Parameters<typeof Icon>[0]['name'] }> = {
  harvested: { label: 'Thu hoạch', icon: 'Sprout' },
  stored: { label: 'Nhập kho', icon: 'Warehouse' },
  inspected: { label: 'Kiểm định', icon: 'ClipboardCheck' },
  shipped: { label: 'Xuất hàng', icon: 'Truck' },
  delivered: { label: 'Đã giao', icon: 'PackageCheck' },
};

const DETAIL_LABEL: Record<string, string> = {
  by: 'Bởi', grade: 'Hạng', defect_pct: 'Tỉ lệ lỗi (%)', result: 'Kết quả', qty_kg: 'Khối lượng (kg)',
  warehouse_id: 'Kho', warehouse_region_id: 'Miền kho', shipment_id: 'Chuyến', shipment_region_id: 'Miền chuyến',
};

const eventDetail = (e: Record<string, unknown>) =>
  Object.entries(e)
    .filter(([k]) => !['t', 'event', 'outbox_id', 'warehouse_region_id', 'shipment_region_id'].includes(k))
    .map(([k, v]) => `${DETAIL_LABEL[k] ?? k}: ${k === 'result' || k === 'grade' ? statusLabel(String(v)) : k === 'qty_kg' ? fmtNum(v, 1) : v}`)
    .join(' · ');

@Controller()
export class TraceabilityController {
  constructor(private readonly trace: TraceabilityService, private readonly storage: StorageService) {}

  @Get('api/trace/:code')
  api(@Param('code') code: string) {
    return this.trace.byCode(str({ code }, 'code', { max: 40 }));
  }

  @Get('trace')
  search(@Query('code') code: string | undefined, @Res() res: Response) {
    res.redirect(303, code?.trim() ? `/trace/${encodeURIComponent(code.trim())}` : '/batches');
  }

  @Get('trace/:code')
  async page(@Param('code') code: string) {
    const t = await this.trace.byCode(str({ code }, 'code', { max: 40 }));
    const b = t.batch;
    const latest = t.inspections[0];
    return page(b.batch_code, '/batches', (
      <>
        <PageHeader
          title={<span class="font-mono">{b.batch_code}</span>}
          meta={<><RegionTag id={b.region_id} /><span>{b.fruit}</span><span>· {b.farm}, {b.province}</span>{latest && <Badge value={latest.grade} />}{t.doc?.farm.certification && <Badge tone="info" label={t.doc.farm.certification} />}</>}
          actions={<button type="button" class={btn.primary} onclick={openDrawer('inspect')}><Icon name="ClipboardCheck" />Ghi kiểm định</button>}
        />
        <div class="grid gap-4 @container xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div class="flex min-w-0 flex-col gap-4">
            <Card title="Hành trình của lô">
              {!t.synced && <div class="mb-4"><Banner tone="info">Hồ sơ hành trình đang được đồng bộ. Tải lại trang sau vài giây.</Banner></div>}
              {t.timeline.length === 0 ? (
                <Empty>Chưa có sự kiện nào.</Empty>
              ) : (
                <ol class="flex flex-col">
                  {t.timeline.map((e, i) => {
                    const ev = EVENT[e.event] ?? { label: e.event, icon: 'Circle' as const };
                    const last = i === t.timeline.length - 1;
                    return (
                      <li class="relative flex gap-3 pb-5 last:pb-0">
                        {!last && <span class="absolute top-9 bottom-0 left-4 w-px bg-border-strong" aria-hidden="true"></span>}
                        <span class={`relative grid size-8 shrink-0 place-items-center rounded-full ${last ? 'bg-primary text-primary-foreground' : 'bg-background text-foreground/70'}`}><Icon name={ev.icon} /></span>
                        <div class="min-w-0 flex-1 pt-1">
                          <div class="flex flex-wrap items-baseline gap-x-2">
                            <span class="font-medium">{ev.label}</span>
                            <span class="text-xs text-muted">{fmtDateTime(e.t)}</span>
                          </div>
                          {eventDetail(e) && <p class="mt-0.5 text-sm text-muted">{eventDetail(e)}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Card>
            <Card title="Các chuyến đã chở lô" flush>
              {t.shipments.rows.length === 0 ? (
                <Empty>Lô chưa được xuất đi.</Empty>
              ) : (
                <ul class="divide-y divide-border">
                  {t.shipments.rows.map((s) => (
                    <li class="flex items-center gap-3 px-4 py-3 sm:px-5">
                      <a class="font-mono text-[13px] font-medium hover:text-primary" href={`/shipments/${s.region_id}/${s.id}`}>CH-{s.region_id}-{s.id}</a>
                      <Badge value={s.status} />
                      <span class="min-w-0 flex-1 truncate text-muted">{s.warehouse}</span>
                      <span class="tabular-nums">{fmtNum(s.qty_kg, 1)} kg</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          <div class="flex flex-col gap-4">
            <Card title="Thông tin lô">
              <dl class="flex flex-col gap-2.5 text-sm">
                <div class="flex justify-between gap-3"><dt class="text-muted">Thu hoạch</dt><dd>{fmtDate(b.harvest_date)}</dd></div>
                <div class="flex justify-between gap-3"><dt class="text-muted">Khối lượng</dt><dd class="tabular-nums">{fmtNum(b.qty_kg, 1)} kg</dd></div>
                <div class="flex justify-between gap-3"><dt class="text-muted">Giá vốn</dt><dd class="tabular-nums">{fmtVnd(b.cost_per_kg)}/kg</dd></div>
                <div class="flex justify-between gap-3"><dt class="text-muted">Vườn</dt><dd class="truncate text-right">{b.farm}</dd></div>
              </dl>
            </Card>
            <Card title="Đang nằm ở kho">
              {t.stock.rows.length === 0 ? (
                <p class="text-sm text-muted">Không còn tồn ở kho nào.</p>
              ) : (
                <ul class="flex flex-col gap-2.5 text-sm">
                  {t.stock.rows.map((s) => <li class="flex items-center justify-between gap-3"><span class="truncate">{s.warehouse}</span><span class="shrink-0 tabular-nums">{fmtNum(s.qty_kg, 1)} kg</span></li>)}
                </ul>
              )}
            </Card>
            <Card title="Kiểm định chất lượng">
              {t.inspections.length === 0 ? (
                <p class="text-sm text-muted">Chưa kiểm định lần nào.</p>
              ) : (
                <ul class="flex flex-col gap-2.5 text-sm">
                  {t.inspections.map((q) => (
                    <li class="flex items-center gap-2">
                      <Badge value={q.grade} />
                      <Badge value={q.result} />
                      <span class="ml-auto text-xs text-muted">{fmtDate(q.inspected_at)} · lỗi {fmtNum(q.defect_pct, 1)}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            {((t.doc?.documents.length ?? 0) > 0 || (t.doc?.images.length ?? 0) > 0) && (
              <Card title="Chứng nhận và hình ảnh">
                <ul class="flex flex-col gap-2 text-sm">
                  {(t.doc?.documents ?? []).map((d) => (
                    <li class="flex items-center gap-2">
                      <Icon name="FileText" class="size-4 text-muted" />
                      <a class="font-medium hover:text-primary" href={this.storage.url(d.file)}>{d.type}</a>
                      {d.valid_until && <span class="ml-auto text-xs text-muted">hạn {fmtDate(d.valid_until)}</span>}
                    </li>
                  ))}
                </ul>
                {(t.doc?.images.length ?? 0) > 0 && (
                  <div class="mt-3 grid grid-cols-3 gap-2">
                    {t.doc!.images.map((im) => <img src={this.storage.url(im.file)} alt={im.label ?? `Ảnh lô ${b.batch_code}`} class="aspect-square rounded-lg object-cover" loading="lazy" />)}
                  </div>
                )}
                {t.doc?.inspection_notes && <p class="mt-3 text-sm text-muted">{t.doc.inspection_notes}</p>}
              </Card>
            )}
          </div>
        </div>
        <Drawer id="inspect" title="Ghi kiểm định">
          <form method="post" action={`/batches/${b.region_id}/${b.id}/inspections`} class="flex flex-col gap-4" data-success="Đã lưu kiểm định">
            <input type="hidden" name="back" value={`/trace/${b.batch_code}`} />
            <Field label="Hạng" for="inspect-grade">
              <Select id="inspect-grade" name="grade" required label="Hạng" placeholder="Chọn hạng" options={[{ value: 'A', label: 'Hạng A' }, { value: 'B', label: 'Hạng B' }, { value: 'C', label: 'Hạng C' }]} />
            </Field>
            <div class="grid grid-cols-2 gap-3">
              <Field label="Độ Brix" for="inspect-brix"><NumberInput id="inspect-brix" name="brix" min={0} max={40} /></Field>
              <Field label="Tỉ lệ lỗi" for="inspect-defect"><NumberInput id="inspect-defect" name="defect_pct" min={0} max={100} required label="Tỉ lệ lỗi" suffix="%" /></Field>
            </div>
            <button class={formButton}>Lưu kiểm định</button>
            <p class="text-xs text-muted">Hạng C hoặc lỗi trên 10% được ghi là Không đạt.</p>
          </form>
        </Drawer>
      </>
    ), { parent: { href: '/batches', label: 'Lô hàng' } });
  }
}
