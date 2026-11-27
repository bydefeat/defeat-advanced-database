import { Global, Module } from '@nestjs/common';
import { DataRouter } from './data-router.service.js';

@Global()
@Module({ providers: [DataRouter], exports: [DataRouter] })
export class DatabaseModule {}
