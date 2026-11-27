import { Global, Module } from '@nestjs/common';
import { FarmModule } from '@/modules/farm/farm.module.js';
import { BatchService } from './batch.service.js';
import { BatchController } from './batch.controller.js';

@Global()
@Module({ imports: [FarmModule], providers: [BatchService], controllers: [BatchController], exports: [BatchService] })
export class BatchModule {}
