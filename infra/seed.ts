import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { join, resolve } from 'node:path';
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

const provinceOf = (id: number) => PROVINCES[(id - 1) % PROVINCES.length];
const num = (value: string) => (value === '' ? null : Number(value));
const bool = (value: string) => value.toLowerCase() === 'true';
const stamp = (value: string) => (value ? `${value.replace(' ', 'T')}${TZ}` : null);
const regionCode = (region: number) => REGIONS.find((r) => r.id === region)!.code;

const farms = csv('farm').map((r) => {
  const p = provinceOf(Number(r.id));
  return { region_id: p.region, id: Number(r.id), name: r.name, owner: r.owner || null, province_id: p.id, certification: mapped(CERTIFICATION, r.certification, 'certification'), area_ha: num(r.area_ha) };
});
const farmById = new Map(farms.map((f) => [f.id, f]));

const warehouses = csv('warehouse').map((r) => {
  const p = provinceOf(Number(r.id));
  return { region_id: p.region, id: Number(r.id), name: r.name, province_id: p.id, capacity_kg: num(r.capacity_kg), cold_storage: bool(r.cold_storage) };
});
const warehouseById = new Map(warehouses.map((w) => [w.id, w]));

const oldCode = new Map<string, string>();
const batches = csv('batch').map((r) => {
  const farm = farmById.get(Number(r.farm_id))!;
  const id = Number(r.id);
  const batch_code = `LOT-${regionCode(farm.region_id)}-${r.harvest_date.replaceAll('-', '')}-${String(id).padStart(6, '0')}`;
  oldCode.set(r.batch_code, batch_code);
  return { region_id: farm.region_id, id, batch_code, fruit_id: Number(r.fruit_id), farm_id: farm.id, harvest_date: r.harvest_date, qty_kg: Number(r.qty_kg), cost_per_kg: num(r.cost_per_kg) };
});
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
  const p = provinceOf(Number(r.id));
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
const trace = jsonl('traceability').map((d) => {
  const code = oldCode.get(d.batch_code);
  const batch = code ? batchByCode.get(code) : undefined;
  if (!batch) throw new Error(`trace ${d._id}: unknown batch`);
  const farm = farmById.get(batch.farm_id)!;
  const province = PROVINCES.find((p) => p.id === farm.province_id)!;
  return { ...d, _id: batch.batch_code, batch_code: batch.batch_code, region_id: batch.region_id, farm: { ...d.farm, province: province.name, certification: farm.certification } };
});
const reviews = jsonl('reviews').map((d) => {
  const customer = customerById.get(d.customer_id);
  const code = oldCode.get(d.batch_code);
  if (!customer || !code) throw new Error(`review ${d._id}: unknown customer or batch`);
  return { ...d, region_id: customer.region_id, batch_code: code, rating: Number(d.rating), created_at: date(d.created_at) };
});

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
