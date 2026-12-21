import type {
  AnomalyStatus,
  AnomalyType,
  LossCauseCategory,
  SeverityLevel,
} from '../../../shared/enums.ts';
import { SEED_ANCHOR_DATE, deterministicUuid } from './constants.ts';

export interface SeedAnomalyEvent {
  id: string;
  zoneId: string;
  pipelineSegmentId: string | null;
  meterId: string | null;
  anomalyType: AnomalyType;
  severity: SeverityLevel;
  status: AnomalyStatus;
  observedValue: string;
  baselineValue: string;
  deviationScore: string;
  unit: string;
  estimatedExcessKl: string | null;
  causeHypothesis: LossCauseCategory;
  evidenceSummary: string;
}

/**
 * Representative anomalies intentionally mixing candidate physical leaks,
 * meter calibration drift, authorised unmetered demand, and false positives.
 */
export const SEED_ANOMALIES: readonly SeedAnomalyEvent[] = [
  {
    id: deterministicUuid('anomaly', 'ANOM-CHE-01'),
    zoneId: deterministicUuid('zone', 'DMA-CHE-01'),
    pipelineSegmentId: deterministicUuid('pipeline', 'PIPE-DMA-CHE-01-DIST-A'),
    meterId: deterministicUuid('meter', 'MTR-DMA-CHE-01-IN'),
    anomalyType: 'NIGHT_FLOW_SPIKE',
    severity: 'HIGH',
    status: 'UNDER_REVIEW',
    observedValue: '18.4000',
    baselineValue: '10.9000',
    deviationScore: '3.6500',
    unit: 'LPS',
    estimatedExcessKl: '648.000',
    causeHypothesis: 'PHYSICAL_LEAKAGE',
    evidenceSummary:
      'Sustained minimum-night-flow rise between 01:00–04:00 across 3 consecutive synthetic nights. Field inspection required before confirming leakage.',
  },
  {
    id: deterministicUuid('anomaly', 'ANOM-TRY-01'),
    zoneId: deterministicUuid('zone', 'DMA-TRY-01'),
    pipelineSegmentId: null,
    meterId: deterministicUuid('meter', 'MTR-DMA-TRY-01-IN'),
    anomalyType: 'METER_DRIFT_SUSPECTED',
    severity: 'MEDIUM',
    status: 'METER_FAULT_SUSPECTED',
    observedValue: '89000.0000',
    baselineValue: '81500.0000',
    deviationScore: '2.1000',
    unit: 'kL',
    estimatedExcessKl: null,
    causeHypothesis: 'METER_INACCURACY',
    evidenceSummary:
      'Inlet meter calibration overdue; wide uncertainty band prevents classifying balance gap as physical leakage.',
  },
  {
    id: deterministicUuid('anomaly', 'ANOM-CBE-01'),
    zoneId: deterministicUuid('zone', 'DMA-CBE-01'),
    pipelineSegmentId: null,
    meterId: deterministicUuid('meter', 'MTR-DMA-CBE-01-IN'),
    anomalyType: 'DEMAND_PATTERN_SHIFT',
    severity: 'LOW',
    status: 'AUTHORIZED_UNMETERED',
    observedValue: '3120.0000',
    baselineValue: '2850.0000',
    deviationScore: '1.8500',
    unit: 'kL/day',
    estimatedExcessKl: null,
    causeHypothesis: 'UNBILLED_AUTHORIZED',
    evidenceSummary:
      'Temporary increase coincides with scheduled synthetic line-flushing and municipal standpost maintenance.',
  },
  {
    id: deterministicUuid('anomaly', 'ANOM-MDU-01'),
    zoneId: deterministicUuid('zone', 'DMA-MDU-01'),
    pipelineSegmentId: deterministicUuid('pipeline', 'PIPE-DMA-MDU-01-DIST-A'),
    meterId: deterministicUuid('meter', 'MTR-DMA-MDU-01-IN'),
    anomalyType: 'MASS_BALANCE_GAP',
    severity: 'MEDIUM',
    status: 'FALSE_POSITIVE',
    observedValue: '102000.0000',
    baselineValue: '96000.0000',
    deviationScore: '1.9200',
    unit: 'kL',
    estimatedExcessKl: null,
    causeHypothesis: 'BILLING_LAG',
    evidenceSummary:
      'Reconciled after applying delayed monthly billing adjustment; illustrates why raw NRW is not automatically leakage.',
  },
];

export const SEED_ANOMALY_WINDOW_END = new Date(SEED_ANCHOR_DATE);
export const SEED_ANOMALY_WINDOW_START = new Date(
  new Date(SEED_ANCHOR_DATE).getTime() - 3 * 86_400_000,
);
