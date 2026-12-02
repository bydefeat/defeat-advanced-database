const existing = db.adminCommand({ listShards: 1 }).shards.map((s) => s._id);
for (const s of SHARDS) {
  if (!existing.includes(s.rs)) sh.addShard(`${s.rs}/127.0.0.1:${s.port}`);
  sh.addShardToZone(s.rs, s.zone);
}

sh.enableSharding(DB);
const d = db.getSiblingDB(DB);

const collections = {
  sensor_readings: { key: { region_id: 1, 'source.warehouse_id': 1, window_start: 1 } },
  gps_tracks: { key: { region_id: 1, shipment_id: 1 } },
  traceability: { key: { region_id: 1, batch_code: 1 }, unique: true },
  reviews: { key: { region_id: 1, customer_id: 1, created_at: 1 } },
};

for (const [name, { key, unique }] of Object.entries(collections)) {
  const ns = `${DB}.${name}`;
  if (!db.getSiblingDB('config').collections.findOne({ _id: ns })) sh.shardCollection(ns, key, !!unique);
  const rest = Object.keys(key).slice(1);
  const bound = (region) => Object.fromEntries([['region_id', region], ...rest.map((k) => [k, MinKey])]);
  for (const s of SHARDS) sh.updateZoneKeyRange(ns, bound(s.region), bound(s.region + 1), s.zone);
}

d.sensor_readings.createIndex({ region_id: 1, 'source.shipment_id': 1, window_start: 1 });
d.sensor_readings.createIndex({ window_start: -1 }, { partialFilterExpression: { 'alerts.0': { $exists: true } } });
d.sensor_readings.createIndex({ 'source.type': 1, region_id: 1, 'source.warehouse_id': 1, window_start: -1 });
d.gps_tracks.createIndex({ 'points.loc': '2dsphere' });
d.traceability.createIndex({ 'timeline.shipment_id': 1 });
d.reviews.createIndex({ batch_code: 1, created_at: -1 });
d.reviews.createIndex({ created_at: -1 });
d.reviews.createIndex({ region_id: 1, created_at: -1 });
d.traceability.createIndex({ batch_code: 1 });

print('mongo: shards=' + db.adminCommand({ listShards: 1 }).shards.map((s) => `${s._id}[${s.tags}]`).join(', '));
