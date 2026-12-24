import { Controller, Get, Post } from '@nestjs/common';
import { fragment, page } from '@/core/views/layout.js';
import { Banner, Card, Icon, More, Table, btn, fmtNum, regionName } from '@/core/views/ui.js';
import { REGIONS } from '@/config.js';
import { OpsService } from './ops.service.js';

const TABLE_LABEL: Record<string, string> = { farm: 'Vườn', warehouse: 'Kho', batch: 'Lô', inventory: 'Dòng tồn', customer: 'Khách', orders: 'Đơn', shipment: 'Chuyến' };
const COLLECTION_LABEL: Record<string, string> = { sensor_readings: 'Cảm biến', gps_tracks: 'GPS', traceability: 'Truy xuất', reviews: 'Đánh giá' };

const Node = (p: { label: string; up: boolean; detail?: string }) => (
  <li class="flex items-center gap-2.5 text-sm">
    <span class={`size-2 shrink-0 rounded-full ${p.up ? 'bg-emerald-500' : 'bg-rose-500'}`} aria-hidden="true"></span>
    <span class="flex-1">{p.label}</span>
    <span class={`text-xs tabular-nums ${p.up ? 'text-muted' : 'font-medium text-rose-700'}`}>{p.up ? p.detail ?? 'Hoạt động' : 'Mất kết nối'}</span>
  </li>
);

@Controller()
export class OpsController {
  constructor(private readonly ops: OpsService) {}

  @Get('api/ops')
  api() {
    return this.ops.all();
  }

  @Post('api/ops/reconcile')
  reconcile() {
    return this.ops.reconcile();
  }

  @Post('ops/reconcile')
  async reconcileFragment() {
    const report = await this.ops.reconcile();
    const requeued = report.reduce((s, r) => s + r.requeued, 0);
    return fragment(
      <Banner tone="info">
        {requeued ? `Đã đưa lại ${fmtNum(requeued)} lô vào hàng đồng bộ.` : 'PostgreSQL và MongoDB khớp nhau.'}{' '}
        {report.map((r) => `${regionName(r.region_id)}: ${fmtNum(r.pg)} lô / ${fmtNum(r.mongo)} hồ sơ`).join(' · ')}
      </Banner>,
    );
  }

  @Get('ops')
  async page() {
    const { pg, mongo, outbox } = await this.ops.all();
    const mongoError = 'error' in mongo ? String(mongo.error) : null;
    const counts = [
      ...Object.entries(TABLE_LABEL).map(([t, label]) => ({ label, store: 'PostgreSQL', n: REGIONS.map((r) => (pg.find((n) => n.region_id === r.id)?.rows as Record<string, number> | undefined)?.[t]) })),
      ...mongo.dist.map((c) => ({ label: COLLECTION_LABEL[c.name] ?? c.name, store: 'MongoDB', n: REGIONS.map((r) => c.perShard.find((s) => s.shard === `sh_${r.shard}`)?.count ?? 0) })),
    ];
    return page('Hệ phân tán', '/ops', (
      <>
        <div class="flex flex-wrap items-center gap-3">
          <p class="flex-1 text-sm text-muted">Mỗi miền có một shard PostgreSQL (primary và replica) và một shard MongoDB. Tự cập nhật mỗi 10 giây.</p>
          <button class={btn.outline} hx-post="/ops/reconcile" hx-target="#reconcile-result" hx-select="unset"><Icon name="RefreshCw" />Đối soát PG và Mongo</button>
        </div>
        <div id="reconcile-result"></div>
        {/* one poll updates the cards and, out of band, the table: the open/closed state around it survives */}
        <div id="ops-live" class="flex flex-col gap-4" hx-get="/ops" hx-trigger="every 10s" hx-select="#ops-live" hx-select-oob="#ops-data" hx-swap="outerHTML">
          {mongoError && <Banner tone="danger">Không đọc được cụm MongoDB: {mongoError}</Banner>}
          <div class="grid gap-4 lg:grid-cols-3">
            {REGIONS.map((r) => {
              const node = pg.find((n) => n.region_id === r.id);
              const shard = mongo.shards.find((s) => s._id === `sh_${r.shard}`);
              const ob = outbox.rows.find((o) => o.region_id === r.id);
              return (
                <Card title={r.name} flush>
                  <div class="flex flex-col gap-4 p-4 sm:p-5">
                    <section>
                      <h3 class="mb-2 text-xs font-medium tracking-wide text-muted uppercase">Nút</h3>
                      <ul class="flex flex-col gap-2">
                        <Node label={`PostgreSQL primary :${r.pgPort}`} up={!!node?.primary} />
                        <Node label={`PostgreSQL replica :${r.pgReplicaPort}`} up={!!node?.replica} detail={node?.lag_s ? `trễ ${fmtNum(node.lag_s, 1)} giây` : 'Đã bắt kịp'} />
                        <Node label={`MongoDB ${shard?._id ?? `sh_${r.shard}`} :${r.mongoPort}`} up={!!shard} detail={shard?.tags?.length ? `zone ${shard.tags.join(', ')}` : undefined} />
                      </ul>
                    </section>
                    <section>
                      <h3 class="mb-2 text-xs font-medium tracking-wide text-muted uppercase">Đồng bộ sang MongoDB</h3>
                      <div class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        <span><span class="tabular-nums">{fmtNum(ob?.done ?? 0)}</span> <span class="text-muted">đã đồng bộ</span></span>
                        <span class={ob?.pending ? 'text-amber-700' : ''}><span class="tabular-nums">{fmtNum(ob?.pending ?? 0)}</span> <span class="text-muted">đang chờ</span></span>
                        {(ob?.failed ?? 0) > 0 && <span class="font-medium text-rose-700">{fmtNum(ob!.failed)} lỗi</span>}
                      </div>
                    </section>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
        <Card flush>
          <More label="Xem số bản ghi từng miền">
            <div id="ops-data" class="border-t border-border">
              <Table rows={counts} cols={[
                { head: 'Dữ liệu', cell: (c) => c.label },
                { head: 'Lưu ở', cell: (c) => <span class="text-muted">{c.store}</span> },
                ...REGIONS.map((r, i) => ({ head: r.name, align: 'right' as const, cell: (c: (typeof counts)[number]) => fmtNum(c.n[i]) })),
              ]} />
            </div>
          </More>
        </Card>
      </>
    ));
  }
}
