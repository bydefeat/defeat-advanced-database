import { Body, Controller, Get, Post } from '@nestjs/common';
import { int, oneOf, str } from '@/core/http/validate.js';
import { CUSTOMER_TYPES } from './customer.entity.js';
import { CustomerService } from './customer.service.js';

@Controller('api/customers')
export class CustomerController {
  constructor(private readonly customers: CustomerService) {}

  @Get()
  list() {
    return this.customers.list();
  }

  @Post()
  create(@Body() b: Record<string, unknown>) {
    return this.customers.create({
      name: str(b, 'name'),
      type: oneOf(b, 'type', CUSTOMER_TYPES),
      phone: str(b, 'phone', { optional: true, max: 20 }),
      address: str(b, 'address', { optional: true }),
      provinceId: int(b, 'province_id'),
    });
  }
}
