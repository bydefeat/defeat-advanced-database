import { Global, Module } from '@nestjs/common';
import { OrderService } from './order.service.js';
import { OrderController } from './order.controller.js';

@Global()
@Module({ providers: [OrderService], controllers: [OrderController], exports: [OrderService] })
export class OrderModule {}
