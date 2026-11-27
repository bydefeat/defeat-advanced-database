import { Module } from '@nestjs/common';
import { BatchModule } from '@/modules/batch/batch.module.js';
import { TraceabilityService } from './traceability.service.js';
import { TraceabilityController } from './traceability.controller.js';

@Module({ imports: [BatchModule], providers: [TraceabilityService], controllers: [TraceabilityController] })
export class TraceabilityModule {}
