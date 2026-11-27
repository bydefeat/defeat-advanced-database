import { defineEntity, p } from '@mikro-orm/postgresql';

export const ORDER_STATUS = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];

export const Order = defineEntity({
  name: 'Order',
  tableName: 'orders',
  properties: {
    regionId: p.smallint().primary(),
    id: p.integer().primary().autoincrement(),
    customerId: p.integer(),
    orderDate: p.datetime().onCreate(() => new Date()),
    status: p.enum(ORDER_STATUS),
    totalVnd: p.decimal('number'),
  },
});

export const OrderItem = defineEntity({
  name: 'OrderItem',
  properties: {
    regionId: p.smallint().primary(),
    orderId: p.integer().primary(),
    batchRegionId: p.smallint().primary(),
    batchId: p.integer().primary(),
    qtyKg: p.decimal('number'),
    pricePerKg: p.decimal('number'),
  },
});
