import { defineEntity, p } from '@mikro-orm/postgresql';

export const Outbox = defineEntity({
  name: 'Outbox',
  properties: {
    id: p.bigint('number').primary().autoincrement(),
    aggregate: p.string(),
    aggregateId: p.string(),
    eventType: p.string(),
    payload: p.json<Record<string, unknown>>(),
    createdAt: p.datetime().onCreate(() => new Date()),
    processedAt: p.datetime().nullable(),
    attempts: p.integer().default(0),
    lastError: p.text().nullable(),
  },
});
