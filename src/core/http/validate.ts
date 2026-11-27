import { BadRequestException } from '@nestjs/common';

type Src = Record<string, unknown>;

const LABEL: Record<string, string> = {
  qty_kg: 'Khối lượng', price_per_kg: 'Giá bán', cost_per_kg: 'Giá vốn', fruit_id: 'Loại quả', farm: 'Vườn',
  harvest_date: 'Ngày thu hoạch', batch: 'Lô', warehouse: 'Kho', customer: 'Khách hàng', order: 'Đơn hàng',
  vehicle_id: 'Xe', grade: 'Hạng', brix: 'Độ Brix', defect_pct: 'Tỉ lệ lỗi', status: 'Trạng thái', name: 'Tên',
  province_id: 'Tỉnh', region_id: 'Miền', code: 'Mã lô', certification: 'Chứng nhận', type: 'Loại khách',
};
const label = (key: string) => LABEL[key] ?? key;

export function int(src: Src, key: string, opts: { min?: number; optional?: boolean } = {}): number {
  const raw = src?.[key];
  if ((raw === undefined || raw === '') && opts.optional) return undefined as unknown as number;
  const v = Number(raw);
  if (!Number.isInteger(v) || v < (opts.min ?? 1)) throw new BadRequestException(`${label(key)}: cần là số nguyên từ ${opts.min ?? 1}`);
  return v;
}

export function num(src: Src, key: string, opts: { min?: number; max?: number; optional?: boolean } = {}): number {
  const raw = src?.[key];
  if ((raw === undefined || raw === '') && opts.optional) return undefined as unknown as number;
  const v = Number(raw);
  if (!Number.isFinite(v) || v < (opts.min ?? 0) || v > (opts.max ?? Number.MAX_SAFE_INTEGER))
    throw new BadRequestException(`${label(key)}: cần là số từ ${opts.min ?? 0}${opts.max != null ? ` tới ${opts.max}` : ""}`);
  return v;
}

export function str(src: Src, key: string, opts: { max?: number; optional?: boolean } = {}): string {
  const raw = src?.[key];
  if ((raw === undefined || raw === '') && opts.optional) return undefined as unknown as string;
  if (typeof raw !== 'string' || !raw.trim() || raw.length > (opts.max ?? 200)) throw new BadRequestException(`${label(key)}: chưa nhập hoặc dài quá ${opts.max ?? 200} ký tự`);
  return raw.trim();
}

export function oneOf<T extends string>(src: Src, key: string, allowed: readonly T[]): T {
  const raw = src?.[key];
  if (!allowed.includes(raw as T)) throw new BadRequestException(`${label(key)}: giá trị không hợp lệ`);
  return raw as T;
}

export function date(src: Src, key: string, opts: { optional?: boolean } = {}): Date {
  const raw = src?.[key];
  if ((raw === undefined || raw === '') && opts.optional) return undefined as unknown as Date;
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`${label(key)}: ngày không hợp lệ`);
  return d;
}

export function ref(src: Src, key: string): { regionId: number; id: number } {
  const m = /^(\d+):(\d+)$/.exec(String(src?.[key] ?? ''));
  if (!m) throw new BadRequestException(`${label(key)}: chưa chọn`);
  return { regionId: Number(m[1]), id: Number(m[2]) };
}
