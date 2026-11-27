import { defineEntity, p } from '@mikro-orm/postgresql';

export const SHIPMENT_STATUS = ['planned', 'in_transit', 'delivered', 'failed'] as const;

export const Shipment = defineEntity({
  name: 'Shipment',
  properties: {
    regionId: p.smallint().primary(),
    id: p.integer().primary().autoincrement(),
    orderRegionId: p.smallint(),
    orderId: p.integer(),
    vehicleId: p.integer().nullable(),
    fromWarehouseId: p.integer(),
    departAt: p.datetime().nullable(),
    arriveAt: p.datetime().nullable(),
    status: p.enum(SHIPMENT_STATUS),
  },
});

export const ShipmentItem = defineEntity({
  name: 'ShipmentItem',
  properties: {
    regionId: p.smallint().primary(),
    shipmentId: p.integer().primary(),
    batchRegionId: p.smallint().primary(),
    batchId: p.integer().primary(),
    qtyKg: p.decimal('number'),
  },
});
