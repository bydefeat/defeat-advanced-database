import { Global, Module } from '@nestjs/common';
import { CatalogService } from './catalog.service.js';
import { CatalogController } from './catalog.controller.js';

@Global()
@Module({ providers: [CatalogService], controllers: [CatalogController], exports: [CatalogService] })
export class CatalogModule {}
