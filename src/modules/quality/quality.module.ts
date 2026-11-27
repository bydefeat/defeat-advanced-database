import { Global, Module } from '@nestjs/common';
import { QualityService } from './quality.service.js';
import { QualityController } from './quality.controller.js';

@Global()
@Module({ providers: [QualityService], controllers: [QualityController], exports: [QualityService] })
export class QualityModule {}
