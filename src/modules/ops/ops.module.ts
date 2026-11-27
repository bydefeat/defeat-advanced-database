import { Module } from '@nestjs/common';
import { OpsService } from './ops.service.js';
import { OpsController } from './ops.controller.js';

@Module({ providers: [OpsService], controllers: [OpsController] })
export class OpsModule {}
