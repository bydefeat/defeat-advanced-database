import { Injectable } from '@nestjs/common';
import { DataRouter } from '@/core/database/data-router.service.js';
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
    return this.router.collection('reviews').aggregate<{ _id: number; n: number }>([
      { $group: { _id: { $round: ['$rating', 0] }, n: { $sum: 1 } } },
      { $sort: { _id: -1 } },
    ]).toArray();
  }

  ratingByFruit() {
    return this.router.collection('reviews').aggregate<{ _id: string; avg: number; count: number }>([
      { $lookup: { from: 'traceability', localField: 'batch_code', foreignField: 'batch_code', as: 'trace' } },
      { $unwind: '$trace' },
      { $group: { _id: '$trace.fruit.name_vi', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
      { $sort: { avg: 1 } },
    ]).toArray();
  }

  ratingByRegion() {
    return this.router.collection('reviews').aggregate<{ _id: number; avg: number; count: number }>([
      { $group: { _id: '$region_id', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]).toArray();
  }
}
