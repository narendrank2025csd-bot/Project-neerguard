import { randomBytes } from 'node:crypto';
import type { DataOrigin, SeverityLevel } from '../../../shared/enums.ts';
import { wrapDatabaseError } from '../errors.ts';
import { inspections } from '../schema/maintenance.ts';
import type { DbOrTx } from './audit.repository.ts';

export interface CreateInspectionFromAnomalyInput {
  zoneId: string;
  pipelineSegmentId: string | null;
  anomalyId: string;
  title: string;
  description: string | null;
  priority: SeverityLevel;
  createdBy: string;
  dueAt: Date | null;
  dataOrigin: DataOrigin;
  batchId: string;
}

export interface CreatedInspectionWorkOrder {
  id: string;
  workOrderCode: string;
  status: 'OPEN';
  priority: SeverityLevel;
  rowVersion: number;
  createdAt: Date;
}

function generateWorkOrderCode(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = randomBytes(3).toString('hex').toUpperCase();
  return `WO-LI-${datePart}-${randomPart}`;
}

/**
 * Narrow Stage 8 -> Stage 10 hand-off seam.
 * Stage 8 may ONLY create a minimal `OPEN` inspection work order linked to an anomaly.
 * Stage 8 never assigns, executes, closes, or verifies inspections.
 */
export async function createInspectionWorkOrderFromAnomaly(
  tx: DbOrTx,
  input: CreateInspectionFromAnomalyInput,
): Promise<CreatedInspectionWorkOrder> {
  try {
    const workOrderCode = generateWorkOrderCode();
    const [inserted] = await tx
      .insert(inspections)
      .values({
        workOrderCode,
        zoneId: input.zoneId,
        pipelineSegmentId: input.pipelineSegmentId,
        anomalyId: input.anomalyId,
        title: input.title,
        description: input.description,
        priority: input.priority,
        status: 'OPEN',
        createdBy: input.createdBy,
        assignedTo: null,
        dueAt: input.dueAt,
        rowVersion: 1,
        dataOrigin: input.dataOrigin,
        batchId: input.batchId,
      })
      .returning({
        id: inspections.id,
        workOrderCode: inspections.workOrderCode,
        status: inspections.status,
        priority: inspections.priority,
        rowVersion: inspections.rowVersion,
        createdAt: inspections.createdAt,
      });

    return {
      ...inserted,
      status: 'OPEN',
    };
  } catch (error) {
    throw wrapDatabaseError(error, 'Failed to create OPEN inspection work order from anomaly');
  }
}
