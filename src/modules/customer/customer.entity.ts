import { defineEntity, p } from '@mikro-orm/postgresql';

export const CUSTOMER_TYPES = ['retailer', 'wholesaler', 'exporter', 'supermarket'] as const;

export const Customer = defineEntity({
  name: 'Customer',
  properties: {
    regionId: p.smallint().primary(),
    id: p.integer().primary().autoincrement(),
    name: p.string(),
    type: p.enum(CUSTOMER_TYPES),
    phone: p.string().nullable(),
    address: p.string().nullable(),
    provinceId: p.integer(),
  },
});
