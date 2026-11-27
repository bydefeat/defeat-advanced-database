import { Body, Controller, Get, Param, ParseIntPipe, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { num, oneOf } from '@/core/http/validate.js';
import { QualityService } from './quality.service.js';

const parse = (b: Record<string, unknown>) => ({
  grade: oneOf(b, 'grade', ['A', 'B', 'C'] as const),
  brix: num(b, 'brix', { optional: true, max: 40 }),
  defectPct: num(b, 'defect_pct', { max: 100 }),
});

const safeBack = (v: unknown) => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : '/batches');

@Controller()
export class QualityController {
  constructor(private readonly quality: QualityService) {}

  @Get('api/batches/:region/:id/inspections')
  list(@Param('region', ParseIntPipe) region: number, @Param('id', ParseIntPipe) id: number) {
    return this.quality.forBatch(region, id);
  }

  @Post('api/batches/:region/:id/inspections')
  create(@Param('region', ParseIntPipe) region: number, @Param('id', ParseIntPipe) id: number, @Body() b: Record<string, unknown>) {
    return this.quality.inspect({ batchRegionId: region, batchId: id, ...parse(b) });
  }

  @Post('batches/:region/:id/inspections')
  async createFromForm(@Param('region', ParseIntPipe) region: number, @Param('id', ParseIntPipe) id: number, @Body() b: Record<string, unknown>, @Res() res: Response) {
    await this.quality.inspect({ batchRegionId: region, batchId: id, ...parse(b) });
    res.redirect(303, safeBack(b.back));
  }
}
