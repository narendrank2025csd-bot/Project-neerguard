import { deterministicUuid } from './constants.ts';
import { SEED_ZONES } from './zones.ts';

export interface SeedMeter {
  id: string;
  meterCode: string;
  zoneId: string;
  pipelineSegmentId: string | null;
  meterType:
    | 'BULK_INLET'
    | 'BULK_OUTLET'
    | 'DMA_INLET'
    | 'DMA_OUTLET'
    | 'CONSUMER_MASTER'
    | 'PRESSURE_SENSOR';
  uncertaintyPct: string;
  status: 'ACTIVE' | 'CALIBRATION_DUE' | 'FAULTY' | 'DECOMMISSIONED';
  lastCalibratedAt: string;
  lat: number;
  lng: number;
}

export const SEED_METERS: readonly SeedMeter[] = SEED_ZONES.flatMap((zone, index) => {
  const inletCode = `MTR-${zone.code}-IN`;
  const outletCode = `MTR-${zone.code}-OUT`;
  const pressureCode = `MTR-${zone.code}-PRS`;

  return [
    {
      id: deterministicUuid('meter', inletCode),
      meterCode: inletCode,
      zoneId: zone.id,
      pipelineSegmentId: deterministicUuid('pipeline', `PIPE-${zone.code}-MAIN`),
      meterType: 'DMA_INLET',
      // Intentionally give Tiruchirappalli zone an older calibration to demo uncertainty flagging
      uncertaintyPct: zone.code === 'DMA-TRY-01' ? '6.50' : '2.00',
      status: zone.code === 'DMA-TRY-01' ? 'CALIBRATION_DUE' : 'ACTIVE',
      lastCalibratedAt: zone.code === 'DMA-TRY-01' ? '2023-03-15' : '2026-06-10',
      lat: zone.centerLat,
      lng: zone.centerLng - 0.005,
    },
    {
      id: deterministicUuid('meter', outletCode),
      meterCode: outletCode,
      zoneId: zone.id,
      pipelineSegmentId: deterministicUuid('pipeline', `PIPE-${zone.code}-DIST-B`),
      meterType: 'DMA_OUTLET',
      uncertaintyPct: '2.50',
      status: 'ACTIVE',
      lastCalibratedAt: '2026-05-20',
      lat: zone.centerLat + 0.001,
      lng: zone.centerLng + 0.005,
    },
    {
      id: deterministicUuid('meter', pressureCode),
      meterCode: pressureCode,
      zoneId: zone.id,
      pipelineSegmentId: deterministicUuid('pipeline', `PIPE-${zone.code}-DIST-A`),
      meterType: 'PRESSURE_SENSOR',
      uncertaintyPct: index === 0 ? '1.50' : '2.00',
      status: 'ACTIVE',
      lastCalibratedAt: '2026-07-01',
      lat: zone.centerLat - 0.003,
      lng: zone.centerLng,
    },
  ];
});
