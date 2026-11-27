import { Controller, Get, Query } from '@nestjs/common';
import { int, str } from '@/core/http/validate.js';
import { fragment, page } from '@/core/views/layout.js';
import { Card, Empty, Icon, ProgressBar, RegionTag, Segmented, fmtDate, fmtNum } from '@/core/views/ui.js';
import { ReviewService } from './review.service.js';

const filterOf = (q: Record<string, unknown>) => ({
  batchCode: str(q, 'batch_code', { optional: true, max: 40 }),
  regionId: int(q, 'region_id', { optional: true }),
  customerId: int(q, 'customer_id', { optional: true }),
  lang: q.lang === 'vi' || q.lang === 'en' ? q.lang : undefined,
  low: q.low === '1',
});

type ReviewDoc = Awaited<ReturnType<ReviewService['list']>>[number];

const Stars = (p: { value: number }) => {
  const v = Math.round(Number(p.value));
  return (
    <span class="inline-flex text-amber-500" aria-label={`${v} trên 5 sao`}>
      {[1, 2, 3, 4, 5].map((i) => <Icon name="Star" class={`size-3.5 ${i <= v ? 'fill-current' : 'text-border-strong'}`} />)}
    </span>
  );
};

const ReviewList = (p: { rows: ReviewDoc[]; low: boolean }) =>
  p.rows.length === 0 ? (
    <Empty>{p.low ? 'Không có đánh giá 1–2 sao nào.' : 'Chưa có đánh giá nào.'}</Empty>
  ) : (
    <ul class="divide-y divide-border">
      {p.rows.map((r) => (
        <li class="flex flex-col gap-1.5 px-4 py-4 sm:px-5">
          <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
            <Stars value={Number(r.rating)} />
            <a class="font-mono font-medium text-foreground hover:text-primary" href={`/trace/${r.batch_code}`}>{r.batch_code}</a>
            <RegionTag id={r.region_id} />
            <span class="ml-auto">{fmtDate(r.created_at)}</span>
          </div>
          <p class="max-w-[75ch] text-sm text-pretty" lang={r.lang}>{r.text}</p>
        </li>
      ))}
    </ul>
  );

@Controller()
export class ReviewController {
  constructor(private readonly reviews: ReviewService) {}

  @Get('api/reviews')
  list(@Query() q: Record<string, unknown>) {
    return this.reviews.list(filterOf(q));
  }

  @Get('api/reviews/stats')
  async stats() {
    const [byFruit, byRegion, distribution] = await Promise.all([this.reviews.ratingByFruit(), this.reviews.ratingByRegion(), this.reviews.distribution()]);
    return { byFruit, byRegion, distribution };
  }

  @Get('reviews')
  async page(@Query() q: Record<string, unknown>) {
    const f = filterOf(q);
    const [rows, byFruit, dist] = await Promise.all([this.reviews.list(f), this.reviews.ratingByFruit(), this.reviews.distribution()]);
    const total = dist.reduce((s, d) => s + d.n, 0);
    const avg = total ? dist.reduce((s, d) => s + d._id * d.n, 0) / total : 0;
    return page('Đánh giá', '/reviews', (
      <div class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div class="flex min-w-0 flex-col gap-4">
          <div class="flex flex-wrap items-center gap-3">
            <Segmented items={[
              { href: '/reviews', label: 'Tất cả', active: !f.low && !f.lang },
              { href: '/reviews?low=1', label: '1–2 sao', active: f.low },
              { href: '/reviews?lang=vi', label: 'Tiếng Việt', active: f.lang === 'vi' && !f.low },
            ]} />
            <form class="relative w-full sm:ml-auto sm:w-64" hx-get="/reviews/rows" hx-target="#review-rows" hx-trigger="input changed delay:300ms from:input">
              {f.low && <input type="hidden" name="low" value="1" />}
              <span class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"><Icon name="Search" /></span>
              <input name="batch_code" aria-label="Lọc theo mã lô" placeholder="Lọc theo mã lô" class="h-9 w-full rounded-lg border border-border-strong bg-surface pr-3 pl-9 text-sm outline-none placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus" />
            </form>
          </div>
          <Card flush>
            <div id="review-rows"><ReviewList rows={rows} low={f.low} /></div>
          </Card>
        </div>
        <div class="flex flex-col gap-4">
          <Card title="Phân bố điểm">
            <div class="mb-4 flex items-baseline gap-2">
              <span class="text-2xl font-semibold tabular-nums">{total ? fmtNum(avg, 2) : '—'}</span>
              <span class="text-sm text-muted">trên 5 · {fmtNum(total)} đánh giá</span>
            </div>
            <ul class="flex flex-col gap-2">
              {[5, 4, 3, 2, 1].map((star) => {
                const n = dist.find((d) => d._id === star)?.n ?? 0;
                return (
                  <li class="grid grid-cols-[2.5rem_minmax(0,1fr)_3rem] items-center gap-3 text-sm">
                    <span class="text-muted">{star} sao</span>
                    <ProgressBar value={total ? (100 * n) / total : 0} tone={star <= 2 ? 'warning' : undefined} label={`${star} sao`} />
                    <span class="text-right tabular-nums text-muted">{fmtNum(n)}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
          <Card title="Theo loại quả">
            {byFruit.length === 0 ? (
              <p class="text-sm text-muted">Chưa đủ dữ liệu.</p>
            ) : (
              <ul class="flex flex-col gap-2.5 text-sm">
                {byFruit.map((fr) => (
                  <li class="flex items-center gap-3">
                    <span class="min-w-0 flex-1 truncate">{fr._id}</span>
                    <span class="text-xs text-muted tabular-nums">{fmtNum(fr.count)}</span>
                    <span class={`w-10 text-right font-medium tabular-nums ${fr.avg < 3 ? 'text-amber-700' : ''}`}>{fmtNum(fr.avg, 1)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    ));
  }

  @Get('reviews/rows')
  async rows(@Query() q: Record<string, unknown>) {
    const f = filterOf(q);
    return fragment(<ReviewList rows={await this.reviews.list(f)} low={f.low} />);
  }
}
