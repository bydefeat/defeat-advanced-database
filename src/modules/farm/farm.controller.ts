import { Body, Controller, Get, Post } from '@nestjs/common';
import { int, num, oneOf, str } from '@/core/http/validate.js';
import { FarmService } from './farm.service.js';

@Controller('api/farms')
export class FarmController {
  constructor(private readonly farms: FarmService) {}

  @Get()
  list() {
    return this.farms.list();
  }

  @Post()
  create(@Body() b: Record<string, unknown>) {
    return this.farms.create({
      name: str(b, 'name'),
      owner: str(b, 'owner', { optional: true }),
      provinceId: int(b, 'province_id'),
      certification: oneOf(b, 'certification', ['VietGAP', 'GlobalGAP', 'Organic', 'Basic'] as const),
      areaHa: num(b, 'area_ha', { optional: true }),
    });
  }
}
