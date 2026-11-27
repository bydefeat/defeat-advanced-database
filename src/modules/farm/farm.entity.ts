import { defineEntity, p } from '@mikro-orm/postgresql';

export const Farm = defineEntity({
  name: 'Farm',
  properties: {
    regionId: p.smallint().primary(),
    id: p.integer().primary().autoincrement(),
    name: p.string(),
    owner: p.string().nullable(),
    provinceId: p.integer(),
    certification: p.string().nullable(),
    areaHa: p.decimal('number').nullable(),
  },
});
