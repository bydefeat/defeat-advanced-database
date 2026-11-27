import { defineEntity, p } from '@mikro-orm/mongodb';

export type TimelineEvent = { t: string; event: string; [k: string]: unknown };

export const Traceability = defineEntity({
  name: 'Traceability',
  collection: 'traceability',
  properties: {
    _id: p.string().primary(),
    region_id: p.integer(),
    batch_code: p.string(),
    fruit: p.json<{ id: number; name_vi: string; hs_code?: string }>(),
    farm: p.json<{ id: number; name: string; province: string; certification?: string }>(),
    harvest: p.json<{ date: string; qty_kg: number; method?: string }>(),
    timeline: p.json<TimelineEvent[]>(),
    documents: p.json<{ type: string; file: string; valid_until?: string }[]>(),
    images: p.json<{ file: string; taken_at?: string; label?: string }[]>(),
    inspection_notes: p.string().nullable(),
  },
});
