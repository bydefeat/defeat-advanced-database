import { Injectable } from '@nestjs/common';
import { DataRouter } from '@/core/database/data-router.service.js';
import { Farm } from './farm.entity.js';

export type FarmRow = { id: number; name: string; province: string; certification: string };

@Injectable()
export class FarmService {
  constructor(private readonly router: DataRouter) {}

  list() {
    return this.router.readAll<FarmRow>(`select f.id, f.name, p.name province, f.certification from farm f join province p on p.id = f.province_id order by f.id`);
  }

  async create(input: { name: string; owner?: string; provinceId: number; certification: string; areaHa?: number }) {
    const regionId = this.router.regionOfProvince(input.provinceId);
    const em = this.router.em(regionId);
    const farm = em.create(Farm, { regionId, ...input, owner: input.owner ?? null, areaHa: input.areaHa ?? null });
    await em.flush();
    return farm;
  }
}
