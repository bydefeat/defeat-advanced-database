import { Controller, Get } from '@nestjs/common';
import { CatalogService } from './catalog.service.js';

@Controller('api/catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  async all() {
    const [regions, provinces, fruits, vehicles] = await Promise.all([this.catalog.regions(), this.catalog.provinces(), this.catalog.fruits(), this.catalog.vehicles()]);
    return { regions, provinces, fruits, vehicles };
  }
}
