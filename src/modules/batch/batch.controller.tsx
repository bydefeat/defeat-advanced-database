import { Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { date, int, num, ref, str } from '@/core/http/validate.js';
import { fragment, page } from '@/core/views/layout.js';
import { Badge, Card, ComboOption, DatePicker, Drawer, Field, Icon, NumberInput, RegionTag, Segmented, Select, ShardWarning, Table, btn, fmtDate, fmtNum, fmtVnd, formButton, openDrawer, regionSegments } from '@/core/views/ui.js';
import { CatalogService } from '@/modules/catalog/catalog.service.js';
import { FarmService } from '@/modules/farm/farm.service.js';
import { BatchService, type BatchRow } from './batch.service.js';

const parseHarvest = (b: Record<string, unknown>) => {
  const farm = ref(b, 'farm');
  return { farmRegionId: farm.regionId, farmId: farm.id, fruitId: int(b, 'fruit_id'), harvestDate: date(b, 'harvest_date'), qtyKg: num(b, 'qty_kg', { min: 0.01 }), costPerKg: num(b, 'cost_per_kg', { optional: true }) };
};

const listFilter = (q: Record<string, unknown>) => ({
  fruitId: int(q, 'fruit_id', { optional: true }),
  regionId: int(q, 'region_id', { optional: true }),
  q: str(q, 'q', { optional: true, max: 40 }),
});

const BatchTable = (p: { rows: BatchRow[]; failed: number[] }) => (
  <>
    <ShardWarning failed={p.failed} />
    <Table
      rows={p.rows}
      empty="Không có lô nào khớp bộ lọc"
      cols={[
        { head: 'Mã lô', cell: (r) => <a class="font-mono text-[13px] font-medium text-foreground hover:text-primary" href={`/trace/${r.batch_code}`}>{r.batch_code}</a> },
        { head: 'Loại quả', cell: (r) => r.fruit },
        { head: 'Vườn', cell: (r) => <span class="block max-w-56 truncate" data-tip={`${r.farm} · ${r.province}`}>{r.farm}<span class="text-muted"> · {r.province}</span></span> },
        { head: 'Miền', cell: (r) => <RegionTag id={r.region_id} /> },
        { head: 'Thu hoạch', cell: (r) => fmtDate(r.harvest_date) },
        { head: 'Kiểm định', cell: (r) => (r.grade ? <Badge value={r.grade} /> : <span class="text-muted">—</span>) },
        { head: 'Khối lượng', align: 'right', cell: (r) => `${fmtNum(r.qty_kg, 1)} kg` },
        { head: 'Giá vốn/kg', align: 'right', cell: (r) => fmtVnd(r.cost_per_kg) },
      ]}
    />
  </>
);

@Controller()
export class BatchController {
  constructor(private readonly batches: BatchService, private readonly farms: FarmService, private readonly catalog: CatalogService) {}

  @Get('api/batches')
  list(@Query() q: Record<string, unknown>) {
    return this.batches.list(listFilter(q));
  }

  @Get('api/batches/by-code')
  byCode(@Query('code') code: string) {
    return this.batches.byCode(str({ code }, 'code', { max: 40 }));
  }

  @Post('api/batches')
  create(@Body() b: Record<string, unknown>) {
    return this.batches.harvest(parseHarvest(b));
  }

  @Get('lookup/batches')
  async lookup(@Query() q: Record<string, unknown>) {
    const term = String(q.code ?? q.batch ?? q.q ?? '').trim().slice(0, 40);
    const rows = await this.batches.suggest(term);
    if (term.length < 2) return '';
    if (!rows.length) return fragment(<li class="px-3 py-3 text-sm text-muted">Không có lô nào khớp</li>);
    return fragment(<>{rows.map((r) => <ComboOption value={r.batch_code} label={r.batch_code} meta={`${r.fruit} · ${fmtNum(r.qty_kg)} kg`} />)}</>);
  }

  @Get('batches')
  async page(@Query() q: Record<string, unknown>) {
    const f = listFilter(q);
    const [res, farms, fruits] = await Promise.all([this.batches.list(f), this.farms.list(), this.catalog.fruits()]);
    return page('Lô hàng', '/batches', (
      <>
        <div class="flex flex-wrap items-center gap-3">
          <Segmented items={regionSegments('/batches', f.regionId)} />
          <form class="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-1" hx-get="/batches/rows" hx-target="#batch-rows" hx-trigger="input changed delay:300ms from:input, change" hx-push-url="false">
            {f.regionId && <input type="hidden" name="region_id" value={String(f.regionId)} />}
            <div class="relative w-full sm:w-64">
              <span class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"><Icon name="Search" /></span>
              <input name="q" value={f.q ?? ''} class="h-9 w-full rounded-lg border border-border-strong bg-surface pr-3 pl-9 text-sm outline-none placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus" placeholder="Tìm theo mã lô" aria-label="Tìm theo mã lô" />
            </div>
            <Select id="filter-fruit" name="fruit_id" toolbar label="Loại quả" value={f.fruitId ? String(f.fruitId) : ''} options={[{ value: '', label: 'Mọi loại quả' }, ...fruits.map((fr) => ({ value: String(fr.id), label: fr.nameVi }))]} />
          </form>
          <button type="button" class={`${btn.primary} ml-auto`} onclick={openDrawer('harvest')}><Icon name="Plus" />Ghi nhận thu hoạch</button>
        </div>
        <Card flush>
          <div id="batch-rows"><BatchTable rows={res.rows} failed={res.failed} /></div>
        </Card>
        <Drawer id="harvest" title="Ghi nhận thu hoạch">
          <form method="post" action="/batches" class="flex flex-col gap-4" data-success="Đã tạo lô mới">
            <Field label="Vườn" for="harvest-farm">
              <Select id="harvest-farm" name="farm" required label="Vườn" placeholder="Chọn vườn" options={farms.rows.map((fa) => ({ value: `${fa.region_id}:${fa.id}`, label: `${fa.name} · ${fa.province}` }))} />
            </Field>
            <Field label="Loại quả" for="harvest-fruit">
              <Select id="harvest-fruit" name="fruit_id" required label="Loại quả" placeholder="Chọn loại quả" options={fruits.map((fr) => ({ value: String(fr.id), label: fr.nameVi }))} />
            </Field>
            <Field label="Ngày thu hoạch" for="harvest-date">
              <DatePicker id="harvest-date" name="harvest_date" required label="Ngày thu hoạch" max="today" />
            </Field>
            <div class="grid grid-cols-2 gap-3">
              <Field label="Khối lượng" for="harvest-qty"><NumberInput id="harvest-qty" name="qty_kg" min={0.01} required label="Khối lượng" suffix="kg" /></Field>
              <Field label="Giá vốn/kg" for="harvest-cost"><NumberInput id="harvest-cost" name="cost_per_kg" min={0} step="1" suffix="đ" /></Field>
            </div>
            <button class={formButton}>Tạo lô</button>
            <p class="text-xs text-muted">Mã lô được cấp tự động theo miền của vườn.</p>
          </form>
        </Drawer>
      </>
    ));
  }

  @Get('batches/rows')
  async rows(@Query() q: Record<string, unknown>) {
    const res = await this.batches.list(listFilter(q));
    return fragment(<BatchTable rows={res.rows} failed={res.failed} />);
  }

  @Post('batches')
  async createFromForm(@Body() b: Record<string, unknown>, @Res() res: Response) {
    const created = await this.batches.harvest(parseHarvest(b));
    res.redirect(303, `/trace/${created.batch_code}`);
  }
}

