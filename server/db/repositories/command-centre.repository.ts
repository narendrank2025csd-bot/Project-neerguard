import { and, asc, eq, gte, inArray, lte, or, type SQL } from 'drizzle-orm';
import type {
  AnomalyStatus,
  DataOrigin,
  InspectionStatus,
  SeverityLevel,
} from '../../../shared/enums.ts';
import { canAccessDistrict, type AccessScope } from '../../../shared/permissions.ts';
import { AppError } from '../../middleware/error-handler.ts';
import { wrapDatabaseError } from '../errors.ts';
import { distributionZones } from '../schema/infrastructure.ts';
import { districts } from '../schema/jurisdiction.ts';
import { anomalyEvents } from '../schema/leakage.ts';
import { inspections } from '../schema/maintenance.ts';
import { waterBalanceSnapshots } from '../schema/water-balance.ts';
import type { DbOrTx } from './audit.repository.ts';

export interface CommandCentreDistrictRow {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  dataOrigin: DataOrigin;
}

export interface CommandCentreZoneRow {
  id: string;
  districtId: string;
}

export interface CommandCentreSnapshotRow {
  zoneId: string;
  districtId: string;
  periodStart: string;
  periodEnd: string;
  sivInflowKl: number;
  sivExportKl: number;
  systemInputVolumeKl: number;
  billedAuthorisedKl: number;
  unbilledAuthorisedKl: number;
  authorisedConsumptionKl: number;
  nrwKl: number;
  ufwKl: number;
  apparentLossesEstKl: number;
  estimatedResidualRealLossKl: number;
  uncertaintyMarginKl: number;
  dataCompletenessPct: number;
  confidenceScore: number;
  dataOrigin: DataOrigin;
}

export interface CommandCentreAnomalyRow {
  zoneId: string;
  districtId: string;
  severity: SeverityLevel;
  status: AnomalyStatus;
  dataOrigin: DataOrigin;
}

export interface CommandCentreInspectionRow {
  zoneId: string;
  districtId: string;
  status: InspectionStatus;
  dueAt: string | null;
  dataOrigin: DataOrigin;
}

export interface CommandCentreRawFilter {
  startDate?: string;
  endDate?: string;
  districtId?: string;
  dataOrigin?: DataOrigin;
}

export interface CommandCentreStore {
  listAuthorizedDistricts(scope: AccessScope): Promise<CommandCentreDistrictRow[]>;
  loadDataset(
    scope: AccessScope,
    filter: CommandCentreRawFilter,
  ): Promise<{
    districts: CommandCentreDistrictRow[];
    zones: CommandCentreZoneRow[];
    snapshots: CommandCentreSnapshotRow[];
    anomalies: CommandCentreAnomalyRow[];
    inspections: CommandCentreInspectionRow[];
  }>;
}

function buildDistrictScopeClause(scope: AccessScope, districtFilter?: string): SQL | null {
  if (districtFilter) {
    return eq(districts.id, districtFilter);
  }
  if (scope.hasStatewideRead) {
    return null;
  }
  if (scope.districtIds.length === 0) {
    return null;
  }
  return inArray(districts.id, [...scope.districtIds]);
}

function parseNumeric(value: string | number): number {
  const num = typeof value === 'number' ? value : Number.parseFloat(value);
  return Number.isFinite(num) ? num : 0;
}

/**
 * Parameterized Drizzle ORM repository for Stage 6 Government Command Centre.
 * Strictly isolates reads to the caller's authorized district/zone scope.
 */
export function createDatabaseCommandCentreStore(getDb: () => DbOrTx): CommandCentreStore {
  return {
    async listAuthorizedDistricts(scope: AccessScope): Promise<CommandCentreDistrictRow[]> {
      if (!scope.hasStatewideRead && scope.districtIds.length === 0) {
        return [];
      }
      try {
        const db = getDb();
        const whereClause = scope.hasStatewideRead
          ? undefined
          : inArray(districts.id, [...scope.districtIds]);

        const rows = await db
          .select({
            id: districts.id,
            code: districts.code,
            nameEn: districts.nameEn,
            nameTa: districts.nameTa,
            dataOrigin: districts.dataOrigin,
          })
          .from(districts)
          .where(whereClause)
          .orderBy(asc(districts.code));

        return rows;
      } catch (error) {
        throw wrapDatabaseError(error, 'Failed to list authorized districts');
      }
    },

    async loadDataset(scope: AccessScope, filter: CommandCentreRawFilter) {
      if (filter.districtId && !canAccessDistrict(scope, filter.districtId)) {
        throw new AppError(
          403,
          'DISTRICT_ACCESS_DENIED',
          'You are not authorised to view analytics for this district.',
        );
      }

      if (
        !scope.hasStatewideRead &&
        scope.districtIds.length === 0 &&
        scope.zoneIds.length === 0
      ) {
        return {
          districts: [],
          zones: [],
          snapshots: [],
          anomalies: [],
          inspections: [],
        };
      }

      try {
        const db = getDb();

        // 1. Resolve authorized districts
        const districtClause = buildDistrictScopeClause(scope, filter.districtId);
        let districtRows =
          !scope.hasStatewideRead && !filter.districtId && scope.districtIds.length === 0
            ? []
            : await db
                .select({
                  id: districts.id,
                  code: districts.code,
                  nameEn: districts.nameEn,
                  nameTa: districts.nameTa,
                  dataOrigin: districts.dataOrigin,
                })
                .from(districts)
                .where(districtClause ?? undefined)
                .orderBy(asc(districts.code));

        // 2. Resolve authorized zones inside scoped districts (or direct zone grants)
        const zoneConditions: SQL[] = [eq(distributionZones.isActive, true)];
        if (filter.districtId) {
          zoneConditions.push(eq(distributionZones.districtId, filter.districtId));
        } else if (!scope.hasStatewideRead) {
          const scopeBranches: SQL[] = [];
          if (scope.districtIds.length > 0) {
            scopeBranches.push(inArray(distributionZones.districtId, [...scope.districtIds]));
          }
          if (scope.zoneIds.length > 0) {
            scopeBranches.push(inArray(distributionZones.id, [...scope.zoneIds]));
          }
          if (scopeBranches.length > 0) {
            const combined = or(...scopeBranches);
            if (combined) {
              zoneConditions.push(combined);
            }
          }
        }

        const zoneRows = await db
          .select({
            id: distributionZones.id,
            districtId: distributionZones.districtId,
          })
          .from(distributionZones)
          .where(and(...zoneConditions));

        if (zoneRows.length === 0) {
          return {
            districts: districtRows,
            zones: [],
            snapshots: [],
            anomalies: [],
            inspections: [],
          };
        }

        const zoneIds = zoneRows.map((z) => z.id);
        const zoneToDistrict = new Map<string, string>(
          zoneRows.map((z) => [z.id, z.districtId]),
        );

        // If the caller holds direct zone grants without district grants, populate parent districts
        if (districtRows.length === 0 && zoneRows.length > 0) {
          const parentDistrictIds = [...new Set(zoneRows.map((z) => z.districtId))];
          districtRows = await db
            .select({
              id: districts.id,
              code: districts.code,
              nameEn: districts.nameEn,
              nameTa: districts.nameTa,
              dataOrigin: districts.dataOrigin,
            })
            .from(districts)
            .where(inArray(districts.id, parentDistrictIds))
            .orderBy(asc(districts.code));
        }

        // 3. Load water balance snapshots with date & optional origin filters
        const snapshotConditions: SQL[] = [inArray(waterBalanceSnapshots.zoneId, zoneIds)];
        if (filter.startDate) {
          snapshotConditions.push(gte(waterBalanceSnapshots.periodEnd, filter.startDate));
        }
        if (filter.endDate) {
          snapshotConditions.push(lte(waterBalanceSnapshots.periodStart, filter.endDate));
        }
        if (filter.dataOrigin) {
          snapshotConditions.push(eq(waterBalanceSnapshots.dataOrigin, filter.dataOrigin));
        }

        const snapshotRows = await db
          .select({
            zoneId: waterBalanceSnapshots.zoneId,
            periodStart: waterBalanceSnapshots.periodStart,
            periodEnd: waterBalanceSnapshots.periodEnd,
            sivInflowKl: waterBalanceSnapshots.sivInflowKl,
            sivExportKl: waterBalanceSnapshots.sivExportKl,
            systemInputVolumeKl: waterBalanceSnapshots.systemInputVolumeKl,
            billedAuthorisedKl: waterBalanceSnapshots.billedAuthorisedKl,
            unbilledAuthorisedKl: waterBalanceSnapshots.unbilledAuthorisedKl,
            authorisedConsumptionKl: waterBalanceSnapshots.authorisedConsumptionKl,
            nrwKl: waterBalanceSnapshots.nrwKl,
            ufwKl: waterBalanceSnapshots.ufwKl,
            apparentLossesEstKl: waterBalanceSnapshots.apparentLossesEstKl,
            estimatedResidualRealLossKl: waterBalanceSnapshots.estimatedResidualRealLossKl,
            uncertaintyMarginKl: waterBalanceSnapshots.uncertaintyMarginKl,
            dataCompletenessPct: waterBalanceSnapshots.dataCompletenessPct,
            confidenceScore: waterBalanceSnapshots.confidenceScore,
            dataOrigin: waterBalanceSnapshots.dataOrigin,
          })
          .from(waterBalanceSnapshots)
          .where(and(...snapshotConditions))
          .orderBy(asc(waterBalanceSnapshots.periodStart));

        // 4. Load anomaly events in scoped zones
        const anomalyConditions: SQL[] = [inArray(anomalyEvents.zoneId, zoneIds)];
        if (filter.startDate) {
          anomalyConditions.push(
            gte(anomalyEvents.windowEnd, new Date(`${filter.startDate}T00:00:00.000Z`)),
          );
        }
        if (filter.endDate) {
          anomalyConditions.push(
            lte(anomalyEvents.windowStart, new Date(`${filter.endDate}T23:59:59.999Z`)),
          );
        }
        if (filter.dataOrigin) {
          anomalyConditions.push(eq(anomalyEvents.dataOrigin, filter.dataOrigin));
        }

        const anomalyRows = await db
          .select({
            zoneId: anomalyEvents.zoneId,
            severity: anomalyEvents.severity,
            status: anomalyEvents.status,
            dataOrigin: anomalyEvents.dataOrigin,
          })
          .from(anomalyEvents)
          .where(and(...anomalyConditions));

        // 5. Load inspections in scoped zones
        const inspectionConditions: SQL[] = [inArray(inspections.zoneId, zoneIds)];
        if (filter.dataOrigin) {
          inspectionConditions.push(eq(inspections.dataOrigin, filter.dataOrigin));
        }

        const inspectionRows = await db
          .select({
            zoneId: inspections.zoneId,
            status: inspections.status,
            dueAt: inspections.dueAt,
            dataOrigin: inspections.dataOrigin,
          })
          .from(inspections)
          .where(and(...inspectionConditions));

        return {
          districts: districtRows,
          zones: zoneRows,
          snapshots: snapshotRows.map((row) => ({
            zoneId: row.zoneId,
            districtId: zoneToDistrict.get(row.zoneId) ?? '',
            periodStart: row.periodStart,
            periodEnd: row.periodEnd,
            sivInflowKl: parseNumeric(row.sivInflowKl),
            sivExportKl: parseNumeric(row.sivExportKl),
            systemInputVolumeKl: parseNumeric(row.systemInputVolumeKl),
            billedAuthorisedKl: parseNumeric(row.billedAuthorisedKl),
            unbilledAuthorisedKl: parseNumeric(row.unbilledAuthorisedKl),
            authorisedConsumptionKl: parseNumeric(row.authorisedConsumptionKl),
            nrwKl: parseNumeric(row.nrwKl),
            ufwKl: parseNumeric(row.ufwKl),
            apparentLossesEstKl: parseNumeric(row.apparentLossesEstKl),
            estimatedResidualRealLossKl: parseNumeric(row.estimatedResidualRealLossKl),
            uncertaintyMarginKl: parseNumeric(row.uncertaintyMarginKl),
            dataCompletenessPct: parseNumeric(row.dataCompletenessPct),
            confidenceScore: parseNumeric(row.confidenceScore),
            dataOrigin: row.dataOrigin,
          })),
          anomalies: anomalyRows.map((row) => ({
            zoneId: row.zoneId,
            districtId: zoneToDistrict.get(row.zoneId) ?? '',
            severity: row.severity,
            status: row.status,
            dataOrigin: row.dataOrigin,
          })),
          inspections: inspectionRows.map((row) => ({
            zoneId: row.zoneId,
            districtId: zoneToDistrict.get(row.zoneId) ?? '',
            status: row.status,
            dueAt: row.dueAt ? row.dueAt.toISOString() : null,
            dataOrigin: row.dataOrigin,
          })),
        };
      } catch (error) {
        throw wrapDatabaseError(error, 'Failed to load command centre overview data');
      }
    },
  };
}
