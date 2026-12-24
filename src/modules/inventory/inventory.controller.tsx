import { Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { int, num, ref, str } from '@/core/http/validate.js';
import { page } from '@/core/views/layout.js';
import { Badge, Card, Combobox, Drawer, Empty, Field, Icon, More, NumberInput, ProgressBar, RegionTag, Segmented, Select, ShardWarning, btn, fmtNum, formButton, openDrawer, regionName, regionSegments } from '@/core/views/ui.js';
import { BatchService } from '@/modules/batch/batch.service.js';
import { InventoryService, type WarehouseRow } from './inventory.service.js';

const FIRST = 6;
const GRID = 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3';

const WarehouseCard = ({ w }: { w: WarehouseRow & { region_id: number; fill: number } }) => (
  <article class="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4 sm:p-5">
    <div class="flex items-start gap-3">
      <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-background text-foreground/70"><Icon name={w.cold_storage ? 'Snowflake' : 'Warehouse'} /></span>
      <div class="min-w-0 flex-1">
        <h3 class="truncate text-base font-semibold" data-tip={w.name}>{w.name}</h3>
        <p class="truncate text-sm text-muted">{w.province}</p>
      </div>
      <RegionTag id={w.region_id} />
    </div>
    <div class="flex flex-col gap-2">
      <div class="flex items-baseline justify-between gap-2">
        <span class={`text-xl font-semibold tabular-nums ${w.fill > 100 ? 'text-rose-700' : w.fill >= 90 ? 'text-amber-700' : ''}`}>{fmtNum(w.fill, 0)}%</span>
        <span class="text-sm text-muted tabular-nums">{fmtNum(w.stock_kg)} / {fmtNum(w.capacity_kg)} kg</span>
      </div>
      <ProgressBar value={w.fill} tone={w.fill > 100 ? 'danger' : w.fill >= 90 ? 'warning' : undefined} label={`Lấp đầy ${w.name}`} />
    </div>
    <div class="flex flex-wrap gap-2">
      {w.cold_storage && <Badge tone="info" label="Kho lạnh" />}
      {w.fill > 100 ? <Badge tone="danger" label="Vượt sức chứa" /> : w.fill >= 90 && <Badge tone="warning" label="Sắp đầy" />}
      {Number(w.stock_kg) === 0 && <Badge tone="neutral" label="Đang trống" />}
    </div>
  </article>
);

@Controller()
export class InventoryController {
  constructor(private readonly inventory: InventoryService, private readonly batches: BatchService) {}

  private async parse(b: Record<string, unknown>) {
    const w = ref(b, 'warehouse');
    const batch = typeof b.batch === 'string' && /^\d+:\d+$/.test(b.batch) ? ref(b, 'batch') : await this.batches.refOf(str(b, 'batch', { max: 40 }));
    return { warehouseRegionId: w.regionId, warehouseId: w.id, batchRegionId: batch.regionId, batchId: batch.id, qtyKg: num(b, 'qty_kg', { min: 0.01 }) };
  }

  @Get('api/warehouses')
  warehouses() {
    return this.inventory.warehouses();
  }

  @Post('api/inventory/receive')
  async receive(@Body() b: Record<string, unknown>) {
    return this.inventory.receive(await this.parse(b));
  }

  @Get('inventory')
  async page(@Query() q: Record<string, unknown>) {
    const regionId = int(q, 'region_id', { optional: true });
    const res = await this.inventory.warehouses();
    const all = res.rows.map((w) => ({ ...w, fill: Number(w.capacity_kg) ? (100 * Number(w.stock_kg)) / Number(w.capacity_kg) : 0 }));
    const shown = all.filter((w) => !regionId || w.region_id === regionId).sort((a, b) => b.fill - a.fill);
    const full = all.filter((w) => w.fill >= 90).length;
    return page('Kho & tồn', '/inventory', (
      <>
        <div class="flex flex-wrap items-center gap-3">
          <Segmented items={regionSegments('/inventory', regionId)} />
          <span class="text-sm text-muted">{shown.length} kho{full ? ` · ${full} kho trên 90%` : ''}</span>
          <button type="button" class={`${btn.primary} ml-auto`} onclick={openDrawer('receive')}><Icon name="PackagePlus" />Nhập kho</button>
        </div>
        <ShardWarning failed={res.failed} />
        {shown.length === 0 ? (
          <Card><Empty>Chưa có kho nào ở miền này.</Empty></Card>
        ) : (
          <div>
            <div class={GRID}>{shown.slice(0, FIRST).map((w) => <WarehouseCard w={w} />)}</div>
            {shown.length > FIRST && <More label={`Xem tất cả ${shown.length} kho`}><div class={GRID}>{shown.slice(FIRST).map((w) => <WarehouseCard w={w} />)}</div></More>}
          </div>
        )}
        <Drawer id="receive" title="Nhập kho">
          <form method="post" action="/inventory/receive" class="flex flex-col gap-4" data-success="Đã nhập kho">
            <Field label="Kho nhận" for="receive-warehouse">
              <Select id="receive-warehouse" name="warehouse" required label="Kho nhận" placeholder="Chọn kho" options={all.map((w) => ({ value: `${w.region_id}:${w.id}`, label: `${w.name} · ${regionName(w.region_id)}` }))} />
            </Field>
            <Field label="Mã lô" for="receive-batch" hint="Gõ vài ký tự của mã lô rồi chọn trong danh sách.">
              <Combobox id="receive-batch" name="batch" source="/lookup/batches" placeholder="LOT-NAM-…" required label="Mã lô" />
            </Field>
            <Field label="Khối lượng" for="receive-qty"><NumberInput id="receive-qty" name="qty_kg" min={0.01} required label="Khối lượng" suffix="kg" /></Field>
            <button class={formButton}>Nhập kho</button>
          </form>
        </Drawer>
      </>
    ));
  }

  @Post('inventory/receive')
  async receiveFromForm(@Body() b: Record<string, unknown>, @Res() res: Response) {
    await this.inventory.receive(await this.parse(b));
    res.redirect(303, '/inventory');
  }
}
