import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync, mkdtempSync, mkdirSync, existsSync, cpSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { parse } from 'csv-parse/sync';
import { REGIONS, config } from '../src/config.ts';

const ROOT = resolve(import.meta.dirname, '..');
const SOURCE = resolve(ROOT, process.argv[2] ?? '../N1_Data_Engineering/data/06_export');
const TOOLS = resolve(ROOT, config.binariesRoot);
const exe = (dir: string, name: string) => join(TOOLS, dir, process.platform === 'win32' ? `${name}.exe` : name);
const TZ = '+07:00';

type Row = Record<string, string>;
const csv = (name: string): Row[] => parse(readFileSync(join(SOURCE, 'postgresql', `${name}.csv`), 'utf8'), { columns: true, skip_empty_lines: true, bom: true });
const jsonl = (name: string): any[] =>
  readFileSync(join(SOURCE, 'mongodb', `${name}.jsonl`), 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));

const PROVINCES = [
  { id: 1, gso: '01', name: 'Hà Nội', region: 1 },
  { id: 31, gso: '31', name: 'Hải Phòng', region: 1 },
  { id: 24, gso: '24', name: 'Bắc Giang', region: 1 },
  { id: 14, gso: '14', name: 'Sơn La', region: 1 },
  { id: 33, gso: '33', name: 'Hưng Yên', region: 1 },
  { id: 48, gso: '48', name: 'Đà Nẵng', region: 2 },
  { id: 46, gso: '46', name: 'Thừa Thiên Huế', region: 2 },
  { id: 66, gso: '66', name: 'Đắk Lắk', region: 2 },
  { id: 56, gso: '56', name: 'Khánh Hòa', region: 2 },
  { id: 51, gso: '51', name: 'Quảng Ngãi', region: 2 },
  { id: 79, gso: '79', name: 'TP. Hồ Chí Minh', region: 3 },
  { id: 82, gso: '82', name: 'Tiền Giang', region: 3 },
  { id: 83, gso: '83', name: 'Bến Tre', region: 3 },
  { id: 86, gso: '86', name: 'Vĩnh Long', region: 3 },
  { id: 87, gso: '87', name: 'Đồng Tháp', region: 3 },
];

const POS: Record<number, [lat: number, lng: number]> = {
  1: [21.03, 105.85], 31: [20.86, 106.68], 24: [21.27, 106.2], 14: [21.33, 103.91], 33: [20.65, 106.06],
  48: [16.05, 108.2], 46: [16.46, 107.59], 66: [12.67, 108.04], 56: [12.24, 109.19], 51: [15.12, 108.8],
  79: [10.78, 106.7], 82: [10.36, 106.36], 83: [10.24, 106.37], 86: [10.25, 105.97], 87: [10.46, 105.63],
};
// quốc lộ 1, bắc xuống nam: chuyến dài đi qua các điểm này thay vì cắt thẳng qua Lào hoặc ra biển
const HIGHWAY: [number, number][] = [[20.25, 105.97], [18.67, 105.69], [16.46, 107.59], [16.05, 108.2], [15.12, 108.8], [13.77, 109.22], [12.24, 109.19], [10.93, 108.1]];

const CUSTOMER_TYPE: Record<string, string> = { 'Đại lý sỉ': 'wholesaler', 'Nhà xuất khẩu': 'exporter', 'Siêu thị': 'supermarket', 'Cửa hàng bán lẻ': 'retailer' };
const CERTIFICATION: Record<string, string> = { VietGAP: 'VietGAP', GlobalGAP: 'GlobalGAP', Organic: 'Organic', None: 'Basic', Basic: 'Basic' };
const GRADE: Record<string, string> = { 'Loại 1': 'A', 'Loại 2': 'B', 'Loại 3': 'C' };
const RESULT: Record<string, string> = { 'Đạt': 'pass', 'Từ chối': 'fail' };
const ORDER_STATUS: Record<string, string> = { Pending: 'pending', Processing: 'processing', Shipped: 'shipped', Delivered: 'delivered', Cancelled: 'cancelled' };
const SHIPMENT_STATUS: Record<string, string> = { Planned: 'planned', 'In Transit': 'in_transit', Delivered: 'delivered', Failed: 'failed' };

function mapped(table: Record<string, string>, value: string, what: string) {
  const out = table[value];
  if (!out) throw new Error(`unknown ${what}: "${value}"`);
  return out;
}

const FARM_SLOTS = [82, 83, 87, 86, 82, 83, 87, 79, 66, 56, 24, 14];
const MARKET_SLOTS = [79, 79, 79, 82, 83, 1, 1, 31, 48, 46];
const province = (id: number) => PROVINCES.find((p) => p.id === id)!;
const slotOf = (slots: number[], id: number) => province(slots[(id - 1) % slots.length]);
const num = (value: string) => (value === '' ? null : Number(value));
const bool = (value: string) => value.toLowerCase() === 'true';
const HOUR = 3600_000;
const NOW = Date.now();
const local = (value: string) => Date.parse(`${value.replace(' ', 'T').replace('Z', '')}${TZ}`);
// N1 xuất dữ liệu tại một thời điểm cố định: dời giao dịch theo số ngày chẵn để bộ dữ liệu kết thúc ở hiện tại. Ngày thu hoạch giữ nguyên vì nằm trong mã lô.
const SHIFT = Math.floor((NOW - Math.max(...csv('shipment').map((r) => local(r.depart_at)))) / (24 * HOUR)) * 24 * HOUR;
const iso = (ms: number) => new Date(ms).toISOString();
const stamp = (value: string) => iso(local(value) + SHIFT);
const spread = (n: number) => ((n * 2654435761) % 2 ** 32) / 2 ** 32;
const sum = (rows: { batch_id: number; qty_kg: number }[]) => {
  const out = new Map<number, number>();
  for (const r of rows) out.set(r.batch_id, (out.get(r.batch_id) ?? 0) + r.qty_kg);
  return out;
};
const regionCode = (region: number) => REGIONS.find((r) => r.id === region)!.code;

const farms = csv('farm').map((r) => {
  const p = slotOf(FARM_SLOTS, Number(r.id));
  return { region_id: p.region, id: Number(r.id), name: r.name, owner: r.owner || null, province_id: p.id, certification: mapped(CERTIFICATION, r.certification, 'certification'), area_ha: num(r.area_ha) };
});
const farmById = new Map(farms.map((f) => [f.id, f]));

const warehouses = csv('warehouse').map((r) => {
  const p = slotOf(MARKET_SLOTS, Number(r.id));
  return { region_id: p.region, id: Number(r.id), name: r.name, province_id: p.id, capacity_kg: num(r.capacity_kg), cold_storage: bool(r.cold_storage) };
});
const warehouseById = new Map(warehouses.map((w) => [w.id, w]));

const oldCode = new Map<string, string>();
const firstUse = new Map<number, string>();
const used = (batchId: string, day: string) => {
  const id = Number(batchId);
  if (day && (!firstUse.has(id) || day < firstUse.get(id)!)) firstUse.set(id, day);
};
const orderDay = new Map(csv('orders').map((r) => [Number(r.id), r.order_date.slice(0, 10)]));
const departDay = new Map(csv('shipment').map((r) => [Number(r.id), (r.depart_at ?? '').slice(0, 10)]));
for (const r of csv('order_item')) used(r.batch_id, orderDay.get(Number(r.order_id)) ?? '');
for (const r of csv('shipment_item')) used(r.batch_id, departDay.get(Number(r.shipment_id)) ?? '');
const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

let harvestFixed = 0;
const batches = csv('batch').map((r) => {
  const farm = farmById.get(Number(r.farm_id))!;
  const id = Number(r.id);
  const first = firstUse.get(id);
  const harvest_date = first && first <= r.harvest_date ? dayBefore(first) : r.harvest_date;
  if (harvest_date !== r.harvest_date) harvestFixed++;
  const batch_code = `LOT-${regionCode(farm.region_id)}-${harvest_date.replaceAll('-', '')}-${String(id).padStart(6, '0')}`;
  oldCode.set(r.batch_code, batch_code);
  return { region_id: farm.region_id, id, batch_code, fruit_id: Number(r.fruit_id), farm_id: farm.id, harvest_date, qty_kg: Number(r.qty_kg), cost_per_kg: num(r.cost_per_kg) };
});
console.log(`batch: ${harvestFixed} harvest dates moved before their first order or shipment`);
const batchById = new Map(batches.map((b) => [b.id, b]));
const batchByCode = new Map(batches.map((b) => [b.batch_code, b]));

const customers = csv('customer').map((r) => {
  const p = slotOf(MARKET_SLOTS, Number(r.id));
  const street = r.address.split(',').slice(0, -1).join(',').trim();
  return { region_id: p.region, id: Number(r.id), name: r.name, type: mapped(CUSTOMER_TYPE, r.type, 'customer type'), phone: r.phone || null, address: street ? `${street}, ${p.name}` : p.name, province_id: p.id };
});
const customerById = new Map(customers.map((c) => [c.id, c]));

const orderItemsRaw = csv('order_item');
const orderTotals = new Map<number, number>();
for (const r of orderItemsRaw) orderTotals.set(Number(r.order_id), (orderTotals.get(Number(r.order_id)) ?? 0) + Number(r.qty_kg) * Number(r.price_per_kg));

const orders = csv('orders').map((r) => {
  const customer = customerById.get(Number(r.customer_id))!;
  const id = Number(r.id);
  return { region_id: customer.region_id, id, customer_id: customer.id, order_date: stamp(r.order_date), status: mapped(ORDER_STATUS, r.status, 'order status'), total_vnd: Math.round(orderTotals.get(id) ?? Number(r.total_vnd)) };
});
const orderById = new Map(orders.map((o) => [o.id, o]));

const orderItems = orderItemsRaw.map((r) => {
  const order = orderById.get(Number(r.order_id))!;
  const batch = batchById.get(Number(r.batch_id))!;
  return { region_id: order.region_id, order_id: order.id, batch_region_id: batch.region_id, batch_id: batch.id, qty_kg: Number(r.qty_kg), price_per_kg: Number(r.price_per_kg) };
});

const near = (provinceId: number, seed: number): [number, number] => [POS[provinceId][0] + (spread(seed) - 0.5) * 0.12, POS[provinceId][1] + (spread(seed + 7919) - 0.5) * 0.12];
const km = (a: [number, number], b: [number, number]) => 111 * Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180));
function route(warehouse: (typeof warehouses)[number], customer: (typeof customers)[number]) {
  const from = near(warehouse.province_id, warehouse.id);
  const to = near(customer.province_id, customer.id + 1000);
  const [north, south] = from[0] > to[0] ? [from, to] : [to, from];
  const via = north[0] - south[0] > 1.5 ? HIGHWAY.filter((p) => p[0] < north[0] - 0.3 && p[0] > south[0] + 0.3) : [];
  return [from, ...(from === north ? via : [...via].reverse()), to];
}
const roadKm = (path: [number, number][]) => path.slice(1).reduce((s, p, i) => s + km(path[i], p), 0);
const KMH = 50;

const vehicles = csv('vehicle').map((r) => ({ id: Number(r.id), plate: r.plate, capacity_kg: Number(r.capacity_kg), refrigerated: bool(r.refrigerated) }));
const itemsOf = Map.groupBy(orderItems, (it) => it.order_id);
function ship(id: number, order: (typeof orders)[number], warehouse: (typeof warehouses)[number], vehicle_id: number, depart: number) {
  const path = route(warehouse, customerById.get(order.customer_id)!);
  const arrive = depart + (1 + roadKm(path) / KMH) * HOUR;
  const done = arrive <= NOW;
  order.status = done ? 'delivered' : 'shipped';
  return { region_id: warehouse.region_id, id, order_region_id: order.region_id, order_id: order.id, vehicle_id, from_warehouse_id: warehouse.id, depart_at: iso(depart), arrive_at: done ? iso(arrive) : null, status: done ? 'delivered' : 'in_transit' };
}
const shipments = csv('shipment').map((r) => ship(Number(r.id), orderById.get(Number(r.order_id))!, warehouseById.get(Number(r.from_warehouse_id))!, Number(r.vehicle_id), local(r.depart_at) + SHIFT));
const shipmentItems = csv('shipment_item').map((r) => {
  const batch = batchById.get(Number(r.batch_id))!;
  return { region_id: shipments.find((s) => s.id === Number(r.shipment_id))!.region_id, shipment_id: Number(r.shipment_id), batch_region_id: batch.region_id, batch_id: batch.id, qty_kg: Number(r.qty_kg) };
});
// đơn còn mở quá 3 ngày coi như đã được giao, để mục "Cần xử lý" chỉ còn việc thật sự mới
let nextShipment = Math.max(...shipments.map((s) => s.id)) + 1;
for (const o of orders) {
  if ((o.status !== 'pending' && o.status !== 'processing') || NOW - Date.parse(o.order_date) < 72 * HOUR) continue;
  const items = itemsOf.get(o.id);
  if (!items) continue;
  const depots = warehouses.filter((w) => w.region_id === o.region_id);
  const kg = items.reduce((s, it) => s + it.qty_kg, 0);
  const fits = vehicles.filter((v) => v.capacity_kg >= kg);
  const s = ship(nextShipment++, o, depots[o.id % depots.length], fits[o.id % fits.length].id, Date.parse(o.order_date) + (6 + spread(o.id) * 30) * HOUR);
  shipments.push(s);
  for (const it of items) shipmentItems.push({ region_id: s.region_id, shipment_id: s.id, batch_region_id: it.batch_region_id, batch_id: it.batch_id, qty_kg: it.qty_kg });
}
const shipmentById = new Map(shipments.map((s) => [s.id, s]));

const shipped = sum(shipmentItems);
const reserved = sum(orderItems.filter((it) => ['pending', 'processing'].includes(orderById.get(it.order_id)!.status)));
const sellable = (batchId: number) => shipped.has(batchId) || reserved.has(batchId);

const harvestSource = new Map(csv('batch').map((r) => [Number(r.id), r.harvest_date]));
const inspections = csv('quality_inspection').map((r) => {
  const batch = batchById.get(Number(r.batch_id))!;
  // lô đã dời ngày thu hoạch thì dời ngày kiểm định theo
  const moved = Date.parse(batch.harvest_date) - Date.parse(harvestSource.get(batch.id)!);
  const result = mapped(RESULT, r.result, 'result');
  const grade = mapped(GRADE, r.grade, 'grade');
  // ứng dụng quy định hạng C là không đạt
  return { region_id: batch.region_id, id: Number(r.id), batch_id: batch.id, inspected_at: iso(local(`${r.inspected_at.slice(0, 10)} 09:00:00`) + moved), grade: result === 'pass' && grade === 'C' ? 'B' : grade, brix: num(r.brix), defect_pct: num(r.defect_pct), result };
});
// lô bị từ chối nhưng đã bán: phân loại lại, bỏ quả lỗi rồi kiểm định lại. Lô bị từ chối chưa bán thì không nhập kho.
const rejected = new Set(inspections.filter((q) => q.result === 'fail' && !sellable(q.batch_id)).map((q) => q.batch_id));
let nextInspection = Math.max(...inspections.map((q) => q.id)) + 1;
for (const q of inspections.filter((x) => x.result === 'fail' && !rejected.has(x.batch_id)))
  inspections.push({ ...q, id: nextInspection++, inspected_at: iso(Date.parse(q.inspected_at) + 6 * HOUR), grade: 'B', defect_pct: Math.min(9, Math.round((q.defect_pct ?? 0) * 4) / 10), result: 'pass' });

const FILL_LIMIT = 0.85;
const load = new Map<number, number>();
const room = (w: (typeof warehouses)[number]) => (w.capacity_kg ?? 0) * FILL_LIMIT - (load.get(w.id) ?? 0);
const inventory = csv('inventory').flatMap((r) => {
  const batch = batchById.get(Number(r.batch_id))!;
  const left = batch.qty_kg - (shipped.get(batch.id) ?? 0);
  const qty_kg = Math.round(Math.max(Math.min(Number(r.qty_kg), left), reserved.get(batch.id) ?? 0) * 100) / 100;
  if (rejected.has(batch.id) || qty_kg <= 0) return [];
  const planned = warehouseById.get(Number(r.warehouse_id))!;
  const warehouse = room(planned) >= qty_kg ? planned : warehouses.filter((w) => w.region_id === planned.region_id).sort((a, b) => room(b) - room(a))[0];
  load.set(warehouse.id, (load.get(warehouse.id) ?? 0) + qty_kg);
  return [{ region_id: warehouse.region_id, warehouse_id: warehouse.id, batch_region_id: batch.region_id, batch_id: batch.id, qty_kg, updated_at: stamp(r.updated_at) }];
});

const regions = REGIONS.map((r) => ({ id: r.id, code: r.code, name: r.name }));
const provinces = PROVINCES.map((p) => ({ id: p.id, gso_code: p.gso, name: p.name, region_id: p.region }));
const fruits = csv('fruit').map((r) => ({ id: Number(r.id), name_vi: r.name_vi, name_en: r.name_en || null, hs_code: r.hs_code || null, fao_code: r.fao_code || null, shelf_life_days: num(r.shelf_life_days), opt_temp_c: num(r.opt_temp_c) }));

const literal = (value: unknown): string => {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`bad number ${value}`);
    return String(value);
  }
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  return `'${String(value).replaceAll("'", "''")}'`;
};

function insert(table: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const out: string[] = [];
  for (let i = 0; i < rows.length; i += 500)
    out.push(`INSERT INTO ${table} (${cols.join(', ')}) VALUES\n${rows.slice(i, i + 500).map((row) => `(${cols.map((c) => literal(row[c])).join(', ')})`).join(',\n')};`);
  return out.join('\n');
}

const SEQUENCED: [string, { id: number }[]][] = [['farm', farms], ['warehouse', warehouses], ['batch', batches], ['quality_inspection', inspections], ['customer', customers], ['orders', orders], ['shipment', shipments]];

function shardSql(region: number) {
  const own = <T extends { region_id: number }>(rows: T[]) => rows.filter((row) => row.region_id === region);
  return [
    'BEGIN;',
    'TRUNCATE shipment_item, shipment, order_item, orders, customer, inventory, quality_inspection, batch, warehouse, farm, vehicle, fruit, province, region, outbox RESTART IDENTITY;',
    insert('region', regions),
    insert('province', provinces),
    insert('fruit', fruits),
    insert('vehicle', vehicles),
    insert('farm', own(farms)),
    insert('warehouse', own(warehouses)),
    insert('batch', own(batches)),
    insert('quality_inspection', own(inspections)),
    insert('inventory', own(inventory)),
    insert('customer', own(customers)),
    insert('orders', own(orders)),
    insert('order_item', own(orderItems)),
    insert('shipment', own(shipments)),
    insert('shipment_item', own(shipmentItems)),
    ...SEQUENCED.map(([table, rows]) => `SELECT setval(pg_get_serial_sequence('${table}', 'id'), ${Math.max(1, ...rows.map((row) => row.id))});`),
    'COMMIT;',
  ].join('\n');
}

function run(cmd: string, args: string[], input?: string) {
  const r = spawnSync(cmd, args, { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000 });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} failed\n${r.stderr || r.stdout}`);
  return r.stdout;
}

const date = (value: string) => ({ $date: new Date(value).toISOString() });
const warehouseRegion = (id: number) => warehouseById.get(id)?.region_id;

// giữ khớp với TEMP_LIMIT_C và HUMIDITY_MIN_PCT trong sensor.service.ts
const TEMP_LIMIT_C = 8;
const HUMIDITY_MIN_PCT = 80;
let readingNo = 0;
// nguồn Fruit Spoilage đo ở nhiệt độ phòng (21-27°C): quy về dải kho lạnh, giữ nguyên thứ tự nóng lạnh
const chilled = (r: any) => ({ ...r, t: iso(local(r.t) + SHIFT), temp_c: Math.round(((r.temp_c - 20) * 1.1 + spread(++readingNo) * 1.6) * 10) / 10 });
const alertsOf = (r: any) => [
  ...(r.temp_c > TEMP_LIMIT_C ? [{ t: r.t, type: 'temp_high', threshold_c: TEMP_LIMIT_C, value: r.temp_c }] : []),
  ...(r.humidity_pct < HUMIDITY_MIN_PCT ? [{ t: r.t, type: 'humidity_low', value: r.humidity_pct }] : []),
];

const BUCKET_MS = 60 * 60 * 1000;
const buckets = new Map<string, { _id: string; region_id: number; source: any; window_start: Date; readings: any[]; alerts: any[] }>();
for (const d of jsonl('sensor_readings')) {
  const region_id = d.source.type === 'warehouse' ? warehouseRegion(d.source.warehouse_id) : shipmentById.get(d.source.shipment_id)?.region_id;
  if (!region_id) throw new Error(`sensor ${d._id}: unknown source`);
  for (const reading of d.readings.map(chilled)) {
    const start = new Date(Math.floor(new Date(reading.t).getTime() / BUCKET_MS) * BUCKET_MS);
    const key = `SR-${region_id}-${d.source.type === 'warehouse' ? `W${d.source.warehouse_id}` : `S${d.source.shipment_id}`}-${start.toISOString().slice(0, 13)}`;
    const bucket = buckets.get(key) ?? { _id: key, region_id, source: d.source, window_start: start, readings: [], alerts: [] };
    bucket.readings.push(reading);
    bucket.alerts.push(...alertsOf(reading));
    buckets.set(key, bucket);
  }
}
const sensors = [...buckets.values()].map((b) => ({ ...b, readings: b.readings.sort((x, y) => x.t.localeCompare(y.t)), window_start: { $date: b.window_start.toISOString() } }));
const plateOf = new Map(vehicles.map((v) => [v.id, v.plate]));
const gps = shipments.map((s) => {
  const path = route(warehouseById.get(s.from_warehouse_id)!, customerById.get(orderById.get(s.order_id)!.customer_id)!);
  const depart = Date.parse(s.depart_at);
  const total = roadKm(path);
  const hours = 1 + total / KMH;
  const progress = Math.min(1, (NOW - depart) / (hours * HOUR));
  const steps = Math.max(6, Math.min(24, Math.ceil(hours)));
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const f = (progress * i) / steps;
    let rest = f * total;
    let k = 1;
    while (k < path.length - 1 && rest > km(path[k - 1], path[k])) rest -= km(path[k - 1], path[k++]);
    const part = Math.min(1, rest / (km(path[k - 1], path[k]) || 1));
    const at = (axis: 0 | 1) => Math.round((path[k - 1][axis] + (path[k][axis] - path[k - 1][axis]) * part) * 1e5) / 1e5;
    return { t: iso(depart + f * hours * HOUR), loc: { type: 'Point', coordinates: [at(1), at(0)] }, speed_kmh: i === 0 || f === 1 ? 0 : Math.round(KMH - 8 + spread(s.id * 31 + i) * 16) };
  });
  return { _id: `GPS-SHP-${s.id}`, region_id: s.region_id, shipment_id: s.id, vehicle_plate: plateOf.get(s.vehicle_id), points };
});
const storedOf = new Map<number, { warehouse_id: number; region_id: number }[]>();
for (const i of inventory) storedOf.set(i.batch_id, [...(storedOf.get(i.batch_id) ?? []), { warehouse_id: i.warehouse_id, region_id: i.region_id }]);
const shippedOf = new Map<number, (typeof shipments)[number][]>();
for (const it of shipmentItems) {
  const s = shipmentById.get(it.shipment_id)!;
  shippedOf.set(it.batch_id, [...(shippedOf.get(it.batch_id) ?? []), s]);
}
const imagesOf = (d: any, harvestDate: string) =>
  (d.images ?? []).map((im: Record<string, unknown>, i: number) => ({ ...im, taken_at: iso(local(`${harvestDate} ${String(9 + i).padStart(2, '0')}:00:00`)) }));

const fruitById = new Map(fruits.map((f) => [f.id, f]));
const trace = jsonl('traceability').map((d) => {
  const code = oldCode.get(d.batch_code);
  const batch = code ? batchByCode.get(code) : undefined;
  if (!batch) throw new Error(`trace ${d._id}: unknown batch`);
  const farm = farmById.get(batch.farm_id)!;
  const timeline = [
    ...d.timeline.map((e: any) => (e.event === 'harvested' ? { ...e, t: iso(local(`${batch.harvest_date} 07:00:00`)) } : e)),
    ...(storedOf.get(batch.id) ?? []).map((w) => ({ t: iso(local(`${batch.harvest_date} 08:00:00`)), event: 'stored', warehouse_id: w.warehouse_id, region_id: w.region_id })),
    ...(shippedOf.get(batch.id) ?? []).flatMap((s) => [{ t: s.depart_at, event: 'shipped', shipment_id: s.id, region_id: s.region_id }, ...(s.arrive_at ? [{ t: s.arrive_at, event: 'delivered', shipment_id: s.id, region_id: s.region_id }] : [])]),
  ].sort((a, b) => a.t.localeCompare(b.t));
  return { ...d, _id: batch.batch_code, batch_code: batch.batch_code, region_id: batch.region_id, fruit: { ...d.fruit, hs_code: fruitById.get(batch.fruit_id)!.hs_code }, harvest: { ...d.harvest, date: batch.harvest_date }, farm: { ...d.farm, province: province(farm.province_id).name, certification: farm.certification }, timeline, images: imagesOf(d, batch.harvest_date) };
});
// chỉ giữ đánh giá tiếng Việt: 1.000 đánh giá Amazon nói về bánh kẹo, mì, cà phê chứ không phải trái cây tươi. Mỗi đánh giá gắn với một lô khách đã nhận.
const received = shipmentItems.flatMap((it) => {
  const s = shipmentById.get(it.shipment_id)!;
  return s.arrive_at ? [{ batch: batchById.get(it.batch_id)!, order: orderById.get(s.order_id)!, at: Date.parse(s.arrive_at) }] : [];
});
const reviews = jsonl('reviews').filter((d) => d.lang === 'vi').map((d, i, all) => {
  const { batch, order, at } = received[Math.floor((i * received.length) / all.length)];
  return { ...d, region_id: order.region_id, customer_id: order.customer_id, order_id: order.id, batch_code: batch.batch_code, rating: Number(d.rating), created_at: date(iso(at + (0.1 + spread(i) * 0.9) * Math.min(120 * HOUR, NOW - at))) };
});

// kiểm tra tính hợp lý trước khi ghi đè database
{
  const stock = sum(inventory);
  for (const b of batches) assert((shipped.get(b.id) ?? 0) + (stock.get(b.id) ?? 0) <= b.qty_kg + 0.02, `lô ${b.id}: xuất và tồn vượt thu hoạch`);
  for (const w of warehouses) assert((load.get(w.id) ?? 0) <= (w.capacity_kg ?? 0), `kho ${w.id} vượt sức chứa`);
  for (const s of shipments) {
    const o = orderById.get(s.order_id)!;
    assert(s.depart_at >= o.order_date && Date.parse(s.depart_at) <= NOW, `chuyến ${s.id}: sai giờ xuất`);
    assert.equal(o.status, s.status === 'delivered' ? 'delivered' : 'shipped');
  }
  assert.equal(new Set(shipments.map((s) => s.order_id)).size, shipments.length);
  const withShipment = new Set(shipments.map((s) => s.order_id));
  for (const o of orders) assert(withShipment.has(o.id) === ['shipped', 'delivered'].includes(o.status), `đơn ${o.id}: trạng thái không khớp chuyến`);
  const latest = new Map(inspections.map((q) => [q.batch_id, q]));
  for (const it of [...shipmentItems, ...inventory]) assert(latest.get(it.batch_id)?.result !== 'fail', `lô ${it.batch_id} không đạt mà vẫn bán hoặc còn tồn`);
  for (const it of shipmentItems) assert((latest.get(it.batch_id)?.inspected_at ?? '') <= shipmentById.get(it.shipment_id)!.depart_at, `lô ${it.batch_id}: xuất trước khi kiểm định đạt`);
  for (const g of gps) assert.equal(g.points[0].t, shipmentById.get(g.shipment_id)!.depart_at);
}

function placeholderPdf(title: string, file: string) {
  const text = [title, `File: ${file}`, 'Tep minh hoa - du lieu gia lap cho do an PeakData, khong phai chung nhan that.'].map((line) => line.replace(/[^ -~]/g, '?').replace(/[()\\]/g, '\\$&'));
  const stream = `BT /F1 14 Tf 60 780 Td ${text.map((line, i) => `${i ? '0 -24 Td ' : ''}(${line}) Tj`).join(' ')} ET`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const at = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return pdf;
}

const storageRoot = resolve(ROOT, config.storageDir);
let placeholders = 0;
for (const doc of trace.flatMap((t) => t.documents ?? [])) {
  const target = resolve(storageRoot, doc.file);
  if (!target.startsWith(storageRoot) || existsSync(target)) continue;
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, placeholderPdf(`${doc.type} certificate (sample)`, doc.file), 'latin1');
  placeholders++;
}
console.log(`storage: ${placeholders} placeholder documents written to ${storageRoot}`);
const imageSource = join(SOURCE, 'images');
if (existsSync(imageSource)) cpSync(imageSource, join(storageRoot, 'img'), { recursive: true, filter: (src) => !src.endsWith('.csv') });
console.log(`images: ${trace.reduce((n, t) => n + t.images.length, 0)} image links across ${trace.filter((t) => t.images.length).length} batches, files from ${imageSource}`);

const dir = mkdtempSync(join(tmpdir(), 'peakdata-seed-'));
try {
  for (const r of REGIONS) {
    run(exe('pgsql/bin', 'psql'), ['-h', config.pgHost, '-p', String(r.pgPort), '-U', config.pgUser, '-d', config.dbName, '-v', 'ON_ERROR_STOP=1', '-q', '-f', '-'], shardSql(r.id));
    const counts = run(exe('pgsql/bin', 'psql'), ['-h', config.pgHost, '-p', String(r.pgPort), '-U', config.pgUser, '-d', config.dbName, '-At', '-c', "select string_agg(t || '=' || n, ' ') from (select 'farm' t, count(*) n from farm union all select 'batch', count(*) from batch union all select 'customer', count(*) from customer union all select 'orders', count(*) from orders union all select 'shipment', count(*) from shipment) s"]);
    console.log(`pg ${r.shard}: ${counts.trim()}`);
  }

  const collections = { sensor_readings: sensors, gps_tracks: gps, traceability: trace, reviews };
  const files: Record<string, string> = {};
  for (const [name, docs] of Object.entries(collections)) {
    files[name] = join(dir, `${name}.json`).replaceAll('\\', '/');
    writeFileSync(files[name], JSON.stringify(docs));
  }
  const script = join(dir, 'load.js');
  writeFileSync(
    script,
    `const files = ${JSON.stringify(files)};
const d = db.getSiblingDB(${JSON.stringify(config.dbName)});
for (const [name, file] of Object.entries(files)) {
  const docs = EJSON.parse(require('fs').readFileSync(file, 'utf8'));
  d[name].deleteMany({});
  for (let i = 0; i < docs.length; i += 1000) d[name].insertMany(docs.slice(i, i + 1000), { ordered: false });
  const per = d[name].aggregate([{ $group: { _id: '$region_id', n: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray().map((x) => x._id + '=' + x.n).join(' ');
  print('mongo ' + name + ': ' + d[name].countDocuments() + ' (' + per + ')');
}`,
  );
  process.stdout.write(run(exe('mongosh/bin', 'mongosh'), [config.mongosUrl, '--quiet', '--file', script]));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
