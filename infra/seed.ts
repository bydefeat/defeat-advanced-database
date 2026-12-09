import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync, mkdtempSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { parse } from 'csv-parse/sync';
import { REGIONS, config } from '../src/config.ts';
import { readManifest } from './images.ts';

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
const stamp = (value: string) => (value ? `${value.replace(' ', 'T')}${TZ}` : null);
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

const inspections = csv('quality_inspection').map((r) => {
  const batch = batchById.get(Number(r.batch_id))!;
  return { region_id: batch.region_id, id: Number(r.id), batch_id: batch.id, inspected_at: stamp(r.inspected_at), grade: mapped(GRADE, r.grade, 'grade'), brix: num(r.brix), defect_pct: num(r.defect_pct), result: mapped(RESULT, r.result, 'result') };
});

const inventory = csv('inventory').map((r) => {
  const warehouse = warehouseById.get(Number(r.warehouse_id))!;
  const batch = batchById.get(Number(r.batch_id))!;
  return { region_id: warehouse.region_id, warehouse_id: warehouse.id, batch_region_id: batch.region_id, batch_id: batch.id, qty_kg: Number(r.qty_kg), updated_at: stamp(r.updated_at) };
});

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

const shipments = csv('shipment').map((r) => {
  const warehouse = warehouseById.get(Number(r.from_warehouse_id))!;
  const order = orderById.get(Number(r.order_id))!;
  return { region_id: warehouse.region_id, id: Number(r.id), order_region_id: order.region_id, order_id: order.id, vehicle_id: num(r.vehicle_id), from_warehouse_id: warehouse.id, depart_at: stamp(r.depart_at), arrive_at: stamp(r.arrive_at), status: mapped(SHIPMENT_STATUS, r.status, 'shipment status') };
});
const shipmentById = new Map(shipments.map((s) => [s.id, s]));

const shipmentItems = csv('shipment_item').map((r) => {
  const shipment = shipmentById.get(Number(r.shipment_id))!;
  const batch = batchById.get(Number(r.batch_id))!;
  return { region_id: shipment.region_id, shipment_id: shipment.id, batch_region_id: batch.region_id, batch_id: batch.id, qty_kg: Number(r.qty_kg) };
});

const regions = REGIONS.map((r) => ({ id: r.id, code: r.code, name: r.name }));
const provinces = PROVINCES.map((p) => ({ id: p.id, gso_code: p.gso, name: p.name, region_id: p.region }));
const fruits = csv('fruit').map((r) => ({ id: Number(r.id), name_vi: r.name_vi, name_en: r.name_en || null, hs_code: r.hs_code || null, fao_code: r.fao_code || null, shelf_life_days: num(r.shelf_life_days), opt_temp_c: num(r.opt_temp_c) }));
const vehicles = csv('vehicle').map((r) => ({ id: Number(r.id), plate: r.plate, capacity_kg: num(r.capacity_kg), refrigerated: bool(r.refrigerated) }));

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

const BUCKET_MS = 60 * 60 * 1000;
const buckets = new Map<string, { _id: string; region_id: number; source: any; window_start: Date; readings: any[]; alerts: any[] }>();
for (const d of jsonl('sensor_readings')) {
  const region_id = d.source.type === 'warehouse' ? warehouseRegion(d.source.warehouse_id) : shipmentById.get(d.source.shipment_id)?.region_id;
  if (!region_id) throw new Error(`sensor ${d._id}: unknown source`);
  for (const reading of d.readings) {
    const start = new Date(Math.floor(new Date(reading.t).getTime() / BUCKET_MS) * BUCKET_MS);
    const key = `SR-${region_id}-${d.source.type === 'warehouse' ? `W${d.source.warehouse_id}` : `S${d.source.shipment_id}`}-${start.toISOString().slice(0, 13)}`;
    const bucket = buckets.get(key) ?? { _id: key, region_id, source: d.source, window_start: start, readings: [], alerts: [] };
    bucket.readings.push(reading);
    bucket.alerts.push(...d.alerts.filter((a: any) => a.t === reading.t));
    buckets.set(key, bucket);
  }
}
const sensors = [...buckets.values()].map((b) => ({ ...b, readings: b.readings.sort((x, y) => x.t.localeCompare(y.t)), window_start: { $date: b.window_start.toISOString() } }));
const gps = jsonl('gps_tracks').map((d) => {
  const shipment = shipmentById.get(d.shipment_id);
  if (!shipment) throw new Error(`gps ${d._id}: unknown shipment`);
  return { ...d, region_id: shipment.region_id };
});
const storedOf = new Map<number, { warehouse_id: number; region_id: number }[]>();
for (const i of inventory) storedOf.set(i.batch_id, [...(storedOf.get(i.batch_id) ?? []), { warehouse_id: i.warehouse_id, region_id: i.region_id }]);
const shippedOf = new Map<number, (typeof shipments)[number][]>();
for (const it of shipmentItems) {
  const s = shipmentById.get(it.shipment_id)!;
  if (s.depart_at) shippedOf.set(it.batch_id, [...(shippedOf.get(it.batch_id) ?? []), s]);
}
const gallery = readManifest();
const fruitEn = new Map(fruits.map((f) => [f.id, f.name_en]));
const failed = new Set(inspections.filter((q) => q.result === 'fail').map((q) => q.batch_id));
const imagesFor = (batch: (typeof batches)[number]) => {
  const pool = gallery.filter((g) => g.fruit_en === fruitEn.get(batch.fruit_id));
  const fresh = pool.filter((g) => g.label === 'fresh');
  const rotten = pool.filter((g) => g.label === 'rotten');
  const picks = [
    ...(failed.has(batch.id) && rotten.length ? [rotten[batch.id % rotten.length]] : []),
    ...fresh.length ? Array.from({ length: 1 + (batch.id % 3) }, (_, i) => fresh[(batch.id + i) % fresh.length]) : [],
  ];
  return [...new Map(picks.map((g) => [g.file, g])).values()].slice(0, 3).map((g, i) => ({
    file: g.file,
    taken_at: `${batch.harvest_date}T${String(9 + i).padStart(2, '0')}:00:00Z`,
    label: g.label,
    source: g.source,
    license: g.license,
    author: g.author,
  }));
};

const trace = jsonl('traceability').map((d) => {
  const code = oldCode.get(d.batch_code);
  const batch = code ? batchByCode.get(code) : undefined;
  if (!batch) throw new Error(`trace ${d._id}: unknown batch`);
  const farm = farmById.get(batch.farm_id)!;
  const timeline = [
    ...d.timeline.map((e: any) => (e.event === 'harvested' ? { ...e, t: `${batch.harvest_date}T07:00:00Z` } : e)),
    ...(storedOf.get(batch.id) ?? []).map((w) => ({ t: `${batch.harvest_date}T08:00:00Z`, event: 'stored', warehouse_id: w.warehouse_id, region_id: w.region_id })),
    ...(shippedOf.get(batch.id) ?? []).map((s) => ({ t: new Date(s.depart_at!).toISOString(), event: 'shipped', shipment_id: s.id, region_id: s.region_id })),
  ].sort((a, b) => a.t.localeCompare(b.t));
  return { ...d, _id: batch.batch_code, batch_code: batch.batch_code, region_id: batch.region_id, harvest: { ...d.harvest, date: batch.harvest_date }, farm: { ...d.farm, province: province(farm.province_id).name, certification: farm.certification }, timeline, images: imagesFor(batch) };
});
const reviews = jsonl('reviews').map((d) => {
  const customer = customerById.get(d.customer_id);
  const code = oldCode.get(d.batch_code);
  if (!customer || !code) throw new Error(`review ${d._id}: unknown customer or batch`);
  return { ...d, region_id: customer.region_id, batch_code: code, rating: Number(d.rating), created_at: date(d.created_at) };
});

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
console.log(`images: ${trace.reduce((n, t) => n + t.images.length, 0)} image links across ${trace.filter((t) => t.images.length).length} batches (${gallery.length} files in manifest)`);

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
