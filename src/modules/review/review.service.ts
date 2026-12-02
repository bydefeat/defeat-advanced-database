import { Injectable } from '@nestjs/common';
import { DataRouter } from '@/core/database/data-router.service.js';
import { cached } from '@/core/cache.js';
import { Review } from './review.entity.js';

@Injectable()
export class ReviewService {
  constructor(private readonly router: DataRouter) {}

  list(filter: { batchCode?: string; regionId?: number; customerId?: number; lang?: string; low?: boolean; limit?: number }) {
    const where: Record<string, unknown> = {};
    if (filter.batchCode) where.batch_code = filter.batchCode;
    if (filter.regionId) where.region_id = filter.regionId;
    if (filter.customerId) where.customer_id = filter.customerId;
    if (filter.lang) where.lang = filter.lang;
    if (filter.low) where.rating = { $lte: 2 };
    return this.router.mongo().find(Review, where, { orderBy: { created_at: 'desc' }, limit: Math.min(filter.limit ?? 30, 200) });
  }

  distribution() {
    return cached('review.distribution', 30_000, () => this.router.collection('reviews').aggregate<{ _id: number; n: number }>([
      { $group: { _id: { $round: ['$rating', 0] }, n: { $sum: 1 } } },
      { $sort: { _id: -1 } },
    ]).toArray());
  }

  ratingByFruit() {
    return cached('review.byFruit', 30_000, () => this.computeByFruit());
  }

  private async computeByFruit() {
    const perBatch = await this.router.collection('reviews').aggregate<{ _id: string; sum: number; n: number }>([
      { $group: { _id: '$batch_code', sum: { $sum: '$rating' }, n: { $sum: 1 } } },
    ]).toArray();
    if (!perBatch.length) return [];
    const traces = await this.router.collection('traceability')
      .find({ batch_code: { $in: perBatch.map((b) => b._id) } }, { projection: { _id: 0, batch_code: 1, 'fruit.name_vi': 1 } })
      .toArray();
    const fruitOf = new Map(traces.map((t) => [t.batch_code as string, t.fruit?.name_vi as string]));
    const byFruit = new Map<string, { sum: number; count: number }>();
    for (const b of perBatch) {
      const fruit = fruitOf.get(b._id);
      if (!fruit) continue;
      const acc = byFruit.get(fruit) ?? { sum: 0, count: 0 };
      acc.sum += b.sum;
      acc.count += b.n;
      byFruit.set(fruit, acc);
    }
    return [...byFruit].map(([_id, a]) => ({ _id, avg: a.sum / a.count, count: a.count })).sort((a, b) => a.avg - b.avg);
  }

  ratingByRegion() {
    return cached('review.byRegion', 30_000, () => this.router.collection('reviews').aggregate<{ _id: number; avg: number; count: number }>([
      { $group: { _id: '$region_id', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]).toArray());
  }
}
