import { Global, Module } from '@nestjs/common';
import { ReviewService } from './review.service.js';
import { ReviewController } from './review.controller.js';

@Global()
@Module({ providers: [ReviewService], controllers: [ReviewController], exports: [ReviewService] })
export class ReviewModule {}
