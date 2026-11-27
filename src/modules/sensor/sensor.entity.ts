import { defineEntity, p } from '@mikro-orm/mongodb';

export type Reading = { t: string; temp_c: number; humidity_pct: number; co2_ppm?: number; ethylene_ppm?: number };
export type Alert = { t: string; type: string; threshold_c?: number; value?: number };

export const SensorReading = defineEntity({
  name: 'SensorReading',
  collection: 'sensor_readings',
  properties: {
    _id: p.string().primary(),
    region_id: p.integer(),
    source: p.json<{ type: 'warehouse' | 'vehicle'; warehouse_id?: number; shipment_id?: number }>(),
    window_start: p.datetime(),
    readings: p.json<Reading[]>(),
    alerts: p.json<Alert[]>(),
  },
});
