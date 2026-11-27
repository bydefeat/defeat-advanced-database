import { defineEntity, p } from '@mikro-orm/mongodb';

export type GpsPoint = { t: string; loc: { type: 'Point'; coordinates: [number, number] }; speed_kmh: number };

export const GpsTrack = defineEntity({
  name: 'GpsTrack',
  collection: 'gps_tracks',
  properties: {
    _id: p.string().primary(),
    region_id: p.integer(),
    shipment_id: p.integer(),
    vehicle_plate: p.string(),
    points: p.json<GpsPoint[]>(),
  },
});
