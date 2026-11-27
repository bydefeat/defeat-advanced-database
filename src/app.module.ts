import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { DatabaseModule } from './core/database/database.module.js';
import { OutboxModule } from './core/outbox/outbox.module.js';
import { StorageModule } from './core/storage/storage.service.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { FarmModule } from './modules/farm/farm.module.js';
import { BatchModule } from './modules/batch/batch.module.js';
import { QualityModule } from './modules/quality/quality.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { CustomerModule } from './modules/customer/customer.module.js';
import { OrderModule } from './modules/order/order.module.js';
import { ShipmentModule } from './modules/shipment/shipment.module.js';
import { TraceabilityModule } from './modules/traceability/traceability.module.js';
import { SensorModule } from './modules/sensor/sensor.module.js';
import { ReviewModule } from './modules/review/review.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { OpsModule } from './modules/ops/ops.module.js';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    DatabaseModule,
    OutboxModule,
    StorageModule,
    CatalogModule,
    FarmModule,
    BatchModule,
    QualityModule,
    InventoryModule,
    CustomerModule,
    OrderModule,
    ShipmentModule,
    TraceabilityModule,
    SensorModule,
    ReviewModule,
    DashboardModule,
    OpsModule,
  ],
})
export class AppModule {}
