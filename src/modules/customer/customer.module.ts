import { Global, Module } from '@nestjs/common';
import { CustomerService } from './customer.service.js';
import { CustomerController } from './customer.controller.js';

@Global()
@Module({ providers: [CustomerService], controllers: [CustomerController], exports: [CustomerService] })
export class CustomerModule {}
