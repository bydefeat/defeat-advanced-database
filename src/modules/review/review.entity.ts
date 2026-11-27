import { defineEntity, p } from '@mikro-orm/mongodb';

export const Review = defineEntity({
  name: 'Review',
  collection: 'reviews',
  properties: {
    _id: p.string().primary(),
    region_id: p.integer(),
    customer_id: p.integer(),
    order_id: p.integer().nullable(),
    batch_code: p.string(),
    rating: p.double(),
    text: p.text(),
    lang: p.string(),
    created_at: p.datetime(),
  },
});
