import { defineEntity, p } from '@mikro-orm/postgresql';

export const Warehouse = defineEntity({
  name: 'Warehouse',
  properties: {
    regionId: p.smallint().primary(),
    id: p.integer().primary().autoincrement(),
    name: p.string(),
    provinceId: p.integer(),
    capacityKg: p.decimal('number'),
    coldStorage: p.boolean(),
  },
});

export const Inventory = defineEntity({
  name: 'Inventory',
  properties: {
    regionId: p.smallint().primary(),
    warehouseId: p.integer().primary(),
    batchRegionId: p.smallint().primary(),
    batchId: p.integer().primary(),
    qtyKg: p.decimal('number'),
    updatedAt: p.datetime().onCreate(() => new Date()).onUpdate(() => new Date()),
  },
});
