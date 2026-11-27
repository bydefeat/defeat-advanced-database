import { Injectable } from '@nestjs/common';
import { DataRouter } from '@/core/database/data-router.service.js';
import { Customer, CUSTOMER_TYPES } from './customer.entity.js';

export type CustomerRow = { id: number; name: string; type: string; phone: string; province: string };

@Injectable()
export class CustomerService {
  constructor(private readonly router: DataRouter) {}

  list(limit = 500) {
    return this.router.readAll<CustomerRow>(
      `select c.id, c.name, c.type, c.phone, p.name province from customer c join province p on p.id = c.province_id order by c.name limit ${Math.min(limit, 2000)}`,
    );
  }

  async create(input: { name: string; type: (typeof CUSTOMER_TYPES)[number]; phone?: string; address?: string; provinceId: number }) {
    const regionId = this.router.regionOfProvince(input.provinceId);
    const em = this.router.em(regionId);
    const c = em.create(Customer, { regionId, ...input, phone: input.phone ?? null, address: input.address ?? null });
    await em.flush();
    return c;
  }
}
