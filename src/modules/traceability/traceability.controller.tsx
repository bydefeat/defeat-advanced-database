import { Controller, Get, Param, Post, Query, Res, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { str } from '@/core/http/validate.js';
import { PageHeader, page } from '@/core/views/layout.js';
import { Badge, Banner, Card, Drawer, Dropzone, Empty, Field, Icon, More, NumberInput, RegionTag, Select, Stars, btn, fmtDate, fmtDateTime, fmtNum, fmtVnd, formButton, openDrawer, regionName, statusLabel } from '@/core/views/ui.js';
import { ReviewService } from '@/modules/review/review.service.js';
import { StorageService } from '@/core/storage/storage.service.js';
import { IMAGE_MAX_BYTES, IMAGE_MAX_FILES, TraceabilityService, type UploadedImage } from './traceability.service.js';

const uploadImages = () => FilesInterceptor('images', IMAGE_MAX_FILES, { limits: { fileSize: IMAGE_MAX_BYTES, files: IMAGE_MAX_FILES } });

const EVENT: Record<string, { label: string; icon: Parameters<typeof Icon>[0]['name'] }> = {
  harvested: { label: 'Thu hoạch', icon: 'Sprout' },
  stored: { label: 'Nhập kho', icon: 'Warehouse' },
  inspected: { label: 'Kiểm định', icon: 'ClipboardCheck' },
  shipped: { label: 'Xuất hàng', icon: 'Truck' },
  delivered: { label: 'Đã giao', icon: 'PackageCheck' },
};

const SHOWN_EVENTS = 4;
const IMAGE_GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3';
const IMAGE_LABEL: Record<string, string> = { ripe: 'Quả chín', ripening: 'Đang chín', young: 'Quả non', flower: 'Hoa', fresh: 'Quả tươi', rotten: 'Quả hỏng', upload: 'Tải lên' };
const IMAGE_TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = { ripe: 'success', fresh: 'success', ripening: 'warning', young: 'neutral', flower: 'neutral', rotten: 'danger' };

const DETAIL_LABEL: Record<string, string> = {
  by: 'Bởi', grade: 'Hạng', defect_pct: 'Tỉ lệ lỗi (%)', result: 'Kết quả', qty_kg: 'Khối lượng (kg)',
  warehouse_id: 'Kho', region_id: 'Miền', warehouse_region_id: 'Miền kho', shipment_id: 'Chuyến', shipment_region_id: 'Miền chuyến',
};

const eventDetail = (e: Record<string, unknown>) =>
  Object.entries(e)
    .filter(([k]) => !['t', 'event', 'outbox_id', 'warehouse_region_id', 'shipment_region_id'].includes(k))
    .map(([k, v]) => `${DETAIL_LABEL[k] ?? k}: ${k === 'result' || k === 'grade' ? statusLabel(String(v)) : k === 'qty_kg' ? fmtNum(v, 1) : k === 'region_id' ? regionName(Number(v)) : v}`)
    .join(' · ');

@Controller()
export class TraceabilityController {
  constructor(private readonly trace: TraceabilityService, private readonly storage: StorageService, private readonly reviews: ReviewService) {}

  @Get('api/trace/:code')
  api(@Param('code') code: string) {
    return this.trace.byCode(str({ code }, 'code', { max: 40 }));
  }

  @Get('trace')
  search(@Query('code') code: string | undefined, @Res() res: Response) {
    res.redirect(303, code?.trim() ? `/trace/${encodeURIComponent(code.trim())}` : '/batches');
  }

  @Post('api/trace/:code/images')
  @UseInterceptors(uploadImages())
  addImagesApi(@Param('code') code: string, @UploadedFiles() files: UploadedImage[] = []) {
    return this.trace.addImages(str({ code }, 'code', { max: 40 }), files);
  }

  @Post('trace/:code/images')
  @UseInterceptors(uploadImages())
  async addImages(@Param('code') code: string, @UploadedFiles() files: UploadedImage[] = [], @Res() res: Response) {
    const clean = str({ code }, 'code', { max: 40 });
    await this.trace.addImages(clean, files);
    res.redirect(303, `/trace/${encodeURIComponent(clean)}`);
  }

  @Get('trace/:code')
  async page(@Param('code') code: string) {
    const t = await this.trace.byCode(str({ code }, 'code', { max: 40 }));
    const b = t.batch;
    const reviews = await this.reviews.list({ batchCode: b.batch_code });
    const latest = t.inspections[0];
    const images = (t.doc?.images ?? []) as { file: string; taken_at?: string; label?: string; source?: string; license?: string; author?: string }[];
    const events = t.timeline.map((e, i) => {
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
    });
    const pictures = images.map((im) => (
      <li class="flex flex-col gap-1.5">
        <a href={this.storage.url(im.file)} target="_blank" class="block overflow-hidden rounded-lg bg-background" data-tip={im.author ? `${im.author} · ${im.license}` : undefined} data-tip-always={im.author ? '' : undefined}>
          <img src={this.storage.url(im.file)} alt={`${IMAGE_LABEL[im.label ?? 'upload'] ?? 'Ảnh'} · ${b.fruit} · lô ${b.batch_code}`} class="aspect-[4/3] w-full object-cover transition-transform duration-300 hover:scale-[1.03]" loading="lazy" />
        </a>
        <div class="flex items-center justify-between gap-2 text-xs text-muted">
          <Badge tone={IMAGE_TONE[im.label ?? ''] ?? 'neutral'} label={IMAGE_LABEL[im.label ?? 'upload'] ?? 'Ảnh'} />
          <span class="truncate">{im.source ? <a class="hover:text-foreground" href={im.source} target="_blank" rel="noopener">Nguồn</a> : fmtDateTime(im.taken_at)}</span>
        </div>
      </li>
    ));
    const trips = t.shipments.rows.map((s) => (
      <li class="flex items-center gap-3 px-4 py-3 sm:px-5">
        <a class="font-mono text-[13px] font-medium hover:text-primary" href={`/shipments/${s.region_id}/${s.id}`}>CH-{s.region_id}-{s.id}</a>
        <Badge value={s.status} />
        <span class="min-w-0 flex-1 truncate text-muted">{s.warehouse}</span>
        <span class="tabular-nums">{fmtNum(s.qty_kg, 1)} kg</span>
      </li>
    ));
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
                <>
                  {events.length > SHOWN_EVENTS && <More label={`Xem ${events.length - SHOWN_EVENTS} sự kiện trước`}><ol class="flex flex-col pb-5">{events.slice(0, -SHOWN_EVENTS)}</ol></More>}
                  <ol class="flex flex-col">{events.slice(-SHOWN_EVENTS)}</ol>
                </>
              )}
            </Card>
            <Card title={`Hình ảnh lô${images.length ? ` · ${images.length}` : ''}`} action={t.synced && <button type="button" class={btn.outline} onclick={openDrawer('upload')}><Icon name="ImagePlus" />Tải ảnh lên</button>}>
              {images.length === 0 ? (
                <Empty>Lô chưa có ảnh nào.</Empty>
              ) : (
                <>
                  <ul class={IMAGE_GRID}>{pictures.slice(0, 3)}</ul>
                  {pictures.length > 3 && <More label={`Xem tất cả ${pictures.length} ảnh`}><ul class={IMAGE_GRID}>{pictures.slice(3)}</ul></More>}
                </>
              )}
            </Card>
            <Card title="Các chuyến đã chở lô" flush>
              {t.shipments.rows.length === 0 ? (
                <Empty>Lô chưa được xuất đi.</Empty>
              ) : (
                <>
                  <ul class="divide-y divide-border">{trips.slice(0, 3)}</ul>
                  {trips.length > 3 && <div class="border-t border-border"><More label={`Xem tất cả ${trips.length} chuyến`}><ul class="divide-y divide-border border-t border-border">{trips.slice(3)}</ul></More></div>}
                </>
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
            <Card title={`Đánh giá của khách${reviews.length ? ` · ${reviews.length}` : ''}`}>
              {reviews.length === 0 ? (
                <p class="text-sm text-muted">Lô chưa có đánh giá nào.</p>
              ) : (
                <ul class="flex max-h-60 flex-col gap-3 overflow-y-auto text-sm">
                  {reviews.map((r) => (
                    <li class="flex flex-col gap-1">
                      <span class="flex items-center justify-between gap-2 text-xs text-muted"><Stars value={Number(r.rating)} />{fmtDate(r.created_at)}</span>
                      <p class="text-pretty" lang={r.lang}>{r.text}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            {((t.doc?.documents.length ?? 0) > 0 || t.doc?.inspection_notes) && (
              <Card title="Chứng nhận">
                <ul class="flex flex-col gap-2 text-sm">
                  {(t.doc?.documents ?? []).map((d) => (
                    <li class="flex items-center gap-2">
                      <Icon name="FileText" class="size-4 text-muted" />
                      <a class="font-medium hover:text-primary" href={this.storage.url(d.file)} target="_blank">{d.type}</a>
                      {d.valid_until && <span class="ml-auto text-xs text-muted">hạn {fmtDate(d.valid_until)}</span>}
                    </li>
                  ))}
                </ul>
                {t.doc?.inspection_notes && <p class="mt-3 text-sm text-muted">{t.doc.inspection_notes}</p>}
              </Card>
            )}
          </div>
        </div>
        <Drawer id="upload" title="Tải ảnh lô lên">
          <form method="post" action={`/trace/${b.batch_code}/images`} enctype="multipart/form-data" class="flex flex-col gap-4" data-success="Đã tải ảnh lên">
            <Dropzone id="upload-images" name="images" accept="image/jpeg,image/png,image/webp" hint={`JPG, PNG hoặc WebP. Tối đa ${IMAGE_MAX_FILES} ảnh, mỗi ảnh ${IMAGE_MAX_BYTES / 1024 / 1024} MB`} maxBytes={IMAGE_MAX_BYTES} maxFiles={IMAGE_MAX_FILES} />
            <button class={formButton}>Tải lên</button>
          </form>
        </Drawer>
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
