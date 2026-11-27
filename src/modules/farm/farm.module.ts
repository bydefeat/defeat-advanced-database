import { Module } from '@nestjs/common';
import { FarmService } from './farm.service.js';
import { FarmController } from './farm.controller.js';

@Module({ providers: [FarmService], controllers: [FarmController], exports: [FarmService] })
export class FarmModule {}
