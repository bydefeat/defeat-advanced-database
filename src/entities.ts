import { Region, Province, Fruit, Vehicle } from './modules/catalog/catalog.entity.js';
import { Farm } from './modules/farm/farm.entity.js';
import { Batch } from './modules/batch/batch.entity.js';
import { QualityInspection } from './modules/quality/quality.entity.js';
import { Warehouse, Inventory } from './modules/inventory/inventory.entity.js';
import { Customer } from './modules/customer/customer.entity.js';
import { Order, OrderItem } from './modules/order/order.entity.js';
import { Shipment, ShipmentItem } from './modules/shipment/shipment.entity.js';
import { Outbox } from './core/outbox/outbox.entity.js';
import { Traceability } from './modules/traceability/traceability.entity.js';
import { SensorReading } from './modules/sensor/sensor.entity.js';
import { Review } from './modules/review/review.entity.js';
import { GpsTrack } from './modules/shipment/gps.entity.js';

export const PG_ENTITIES = [Region, Province, Fruit, Vehicle, Farm, Batch, QualityInspection, Warehouse, Inventory, Customer, Order, OrderItem, Shipment, ShipmentItem, Outbox];
export const MONGO_ENTITIES = [Traceability, SensorReading, Review, GpsTrack];
