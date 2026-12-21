import type { DataOrigin } from './enums.ts';
import type { OverlapResolutionMetaDto, SivStatus } from './water-intelligence.ts';

export interface OverlapResolutionResult<T> {
  selected: T[];
  meta: OverlapResolutionMetaDto;
}

export interface SivClassification {
  sivKl: number | null;
  status: SivStatus;
  diagnosticFlags: string[];
}

export interface ConsumptionAnalysisInputSnapshot {
  zoneId: string;
  periodStart: string;
  periodEnd: string;
  billedMeteredKl: number;
  billedUnmeteredKl: number;
  unbilledMeteredKl: number;
  unbilledUnmeteredKl: number;
  billingLagAdjustmentKl: number;
  dataOrigin: DataOrigin;
}
