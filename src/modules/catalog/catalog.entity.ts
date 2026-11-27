import { defineEntity, p } from '@mikro-orm/postgresql';

export const Region = defineEntity({
  name: 'Region',
  properties: { id: p.smallint().primary(), code: p.string(), name: p.string() },
});

export const Province = defineEntity({
  name: 'Province',
  properties: { id: p.integer().primary(), gsoCode: p.string(), name: p.string(), regionId: p.smallint() },
});

export const Fruit = defineEntity({
  name: 'Fruit',
  properties: {
    id: p.integer().primary(),
    nameVi: p.string(),
    nameEn: p.string().nullable(),
    hsCode: p.string().nullable(),
    faoCode: p.string().nullable(),
    shelfLifeDays: p.integer().nullable(),
    optTempC: p.decimal('number').nullable(),
  },
});

export const Vehicle = defineEntity({
  name: 'Vehicle',
  properties: {
    id: p.integer().primary(),
    plate: p.string(),
    capacityKg: p.decimal('number'),
    refrigerated: p.boolean(),
  },
});
