import { Injectable, NotFoundException } from '@nestjs/common';
import { DataRouter } from '@/core/database/data-router.service.js';
import { BatchService } from '@/modules/batch/batch.service.js';
import { InventoryService } from '@/modules/inventory/inventory.service.js';
import { QualityService } from '@/modules/quality/quality.service.js';
import { ShipmentService } from '@/modules/shipment/shipment.service.js';
import { Traceability } from './traceability.entity.js';

@Injectable()
export class TraceabilityService {
  constructor(
    private readonly router: DataRouter,
    private readonly batches: BatchService,
    private readonly quality: QualityService,
    private readonly inventory: InventoryService,
    private readonly shipments: ShipmentService,
  ) {}

  async byCode(code: string) {
    const batch = await this.batches.byCode(code);
    const [doc, inspections, stock, shipments] = await Promise.all([
      this.router.mongo().findOne(Traceability, { region_id: batch.region_id, batch_code: code }),
      this.quality.forBatch(batch.region_id, batch.id),
      this.inventory.stockOfBatch(batch.region_id, batch.id),
      this.shipments.forBatch(batch.region_id, batch.id),
    ]);
    if (!doc && !batch) throw new NotFoundException(`Không tìm thấy lô ${code}`);
    const timeline = [...(doc?.timeline ?? [])].sort((a, b) => String(a.t).localeCompare(String(b.t)));
    return { batch, doc, timeline, inspections, stock, shipments, synced: !!doc };
  }
}
