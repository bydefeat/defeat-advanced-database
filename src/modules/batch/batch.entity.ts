import { defineEntity, p } from '@mikro-orm/postgresql';

export const Batch = defineEntity({
  name: 'Batch',
  properties: {
    regionId: p.smallint().primary(),
    id: p.integer().primary().autoincrement(),
    batchCode: p.string(),
    fruitId: p.integer(),
    farmId: p.integer(),
    harvestDate: p.date(),
    qtyKg: p.decimal('number'),
    costPerKg: p.decimal('number').nullable(),
  },
});
