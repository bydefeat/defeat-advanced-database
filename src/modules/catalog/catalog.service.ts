import { Injectable } from '@nestjs/common';
import { DataRouter } from '@/core/database/data-router.service.js';
import { Fruit, Province, Region, Vehicle } from './catalog.entity.js';
import { REGIONS } from '@/config.js';

@Injectable()
export class CatalogService {
  constructor(private readonly router: DataRouter) {}
  private em = () => this.router.em(REGIONS[0].id);

  regions = () => this.em().find(Region, {}, { orderBy: { id: 'asc' } });
  provinces = () => this.em().find(Province, {}, { orderBy: { regionId: 'asc', name: 'asc' } });
  fruits = () => this.em().find(Fruit, {}, { orderBy: { id: 'asc' } });
  vehicles = () => this.em().find(Vehicle, {}, { orderBy: { id: 'asc' } });
}
