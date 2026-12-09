import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { StorageService } from '@/core/storage/storage.service.js';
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
    private readonly storage: StorageService,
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

  async addImages(code: string, files: UploadedImage[]) {
    if (!files.length) throw new BadRequestException('Chưa chọn ảnh nào');
    const batch = await this.batches.byCode(code);
    const kinds = files.map((f) => ({ file: f, ext: imageExt(f.buffer) }));
    const bad = kinds.find((k) => !k.ext);
    if (bad) throw new BadRequestException(`${bad.file.originalname} không phải ảnh JPG, PNG hoặc WebP`);
    const now = new Date();
    const stamp = now.getTime();
    const images = [];
    for (const [i, k] of kinds.entries()) {
      const file = await this.storage.save(`img/uploads/${code}/${stamp}-${i + 1}.${k.ext}`, k.file.buffer);
      images.push({ file, taken_at: now.toISOString(), label: 'upload' });
    }
    const res = await this.router.collection('traceability').updateOne(
      { region_id: batch.region_id, batch_code: code },
      { $push: { images: { $each: images } } } as never,
    );
    if (!res.matchedCount) throw new BadRequestException('Hồ sơ truy xuất của lô chưa đồng bộ xong, thử lại sau vài giây');
    return { batch_code: code, added: images.length };
  }
}

export type UploadedImage = { buffer: Buffer; originalname: string; size: number; mimetype: string };

export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_MAX_FILES = 6;

function imageExt(b: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}
