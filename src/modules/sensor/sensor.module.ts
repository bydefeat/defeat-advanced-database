import { Global, Module } from '@nestjs/common';
import { SensorService } from './sensor.service.js';
import { SensorController } from './sensor.controller.js';

@Global()
@Module({ providers: [SensorService], controllers: [SensorController], exports: [SensorService] })
export class SensorModule {}
