import { Global, Module } from '@nestjs/common';
import { ShipmentService } from './shipment.service.js';
import { ShipmentController } from './shipment.controller.js';

@Global()
@Module({ providers: [ShipmentService], controllers: [ShipmentController], exports: [ShipmentService] })
export class ShipmentModule {}
