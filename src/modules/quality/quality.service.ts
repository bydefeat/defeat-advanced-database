import { Injectable, NotFoundException } from '@nestjs/common';
import { DataRouter } from '@/core/database/data-router.service.js';
import { OutboxService } from '@/core/outbox/outbox.service.js';
import { QualityInspection } from './quality.entity.js';

export type InspectionRow = { id: number; inspected_at: string; grade: 'A' | 'B' | 'C'; brix: number; defect_pct: number; result: 'pass' | 'fail' };

@Injectable()
export class QualityService {
  constructor(private readonly router: DataRouter, private readonly outbox: OutboxService) {}

  forBatch(regionId: number, batchId: number) {
    return this.router.read<InspectionRow>(
      regionId,
      'select id, inspected_at, grade, brix, defect_pct, result from quality_inspection where region_id = ? and batch_id = ? order by inspected_at desc',
      [regionId, batchId],
    );
  }

  async inspect(input: { batchRegionId: number; batchId: number; grade: 'A' | 'B' | 'C'; brix?: number; defectPct: number }) {
    const result = input.grade !== 'C' && input.defectPct <= 10 ? 'pass' : 'fail';
    return this.router.em(input.batchRegionId).transactional(async (em) => {
      const [batch] = await em.execute<{ batch_code: string }[]>('select batch_code from batch where region_id = ? and id = ?', [input.batchRegionId, input.batchId]);
      if (!batch) throw new NotFoundException(`Không tìm thấy lô ${input.batchRegionId}:${input.batchId}`);
      const qi = em.create(QualityInspection, {
        regionId: input.batchRegionId,
        batchId: input.batchId,
        inspectedAt: new Date(),
        grade: input.grade,
        brix: input.brix ?? null,
        defectPct: input.defectPct,
        result,
      });
      this.outbox.enqueue(em, 'batch', batch.batch_code, 'inspected', {
        batch_region_id: input.batchRegionId,
        batch_code: batch.batch_code,
        timeline: { grade: input.grade, defect_pct: input.defectPct, result },
      });
      return qi;
    });
  }
}
