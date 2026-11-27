import { defineEntity, p } from '@mikro-orm/postgresql';

export const QualityInspection = defineEntity({
  name: 'QualityInspection',
  properties: {
    regionId: p.smallint().primary(),
    id: p.integer().primary().autoincrement(),
    batchId: p.integer(),
    inspectedAt: p.datetime(),
    grade: p.enum(['A', 'B', 'C']),
    brix: p.decimal('number').nullable(),
    defectPct: p.decimal('number').nullable(),
    result: p.enum(['pass', 'fail']),
  },
});
