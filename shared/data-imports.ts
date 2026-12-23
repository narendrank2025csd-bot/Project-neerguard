import { z } from 'zod';
import type { UserRole } from './enums.ts';
import {
  CAPACITY_UNITS,
  INFRASTRUCTURE_CATEGORIES,
  INFRASTRUCTURE_DATA_SOURCES,
  INFRASTRUCTURE_HEALTH_STATUSES,
  INFRASTRUCTURE_MAINTENANCE_STATUSES,
  INFRASTRUCTURE_OPERATIONAL_STATUSES,
  RESERVOIR_DATA_QUALITIES,
  TN_COORD_BOUNDS,
  type CapacityUnit,
  type InfrastructureCategory,
  type InfrastructureDataSource,
  type InfrastructureHealthStatus,
  type InfrastructureMaintenanceStatus,
  type InfrastructureOperationalStatus,
  type ReservoirDataQuality,
} from './infrastructure-intelligence.ts';
import {
  WATER_MEASUREMENT_TYPES,
  validateMeasurementCompatibility,
  type WaterMeasurementType,
} from './water-resources.ts';

/**
 * Stage 14 Verified Water Data Integration & Operational Readiness.
 * Shared contracts, safe RFC-4180 CSV parser, formula-injection-safe CSV exporter,
 * and structured dataset validators reusing Stage 13 enums and TN bounds.
 */

export const DATA_IMPORT_STATUSES = [
  'DRAFT',
  'VALIDATING',
  'VALIDATED',
  'PENDING_APPROVAL',
  'APPROVED',
  'IMPORTED',
  'REJECTED',
  'FAILED',
] as const;

export type DataImportStatus = (typeof DATA_IMPORT_STATUSES)[number];

export const DATA_IMPORT_DATASET_CATEGORIES = [
  'INFRASTRUCTURE_ASSETS',
  'RESERVOIRS',
  'TREATMENT_PLANTS',
  'PUMPING_STATIONS',
  'STORAGE_TANKS',
  'DISTRIBUTION_FACILITIES',
  'INFRASTRUCTURE_INSPECTIONS',
  'MAINTENANCE_RECORDS',
  'RESERVOIR_OBSERVATIONS',
  'WATER_RESOURCE_OBSERVATIONS',
] as const;

export type DataImportDatasetCategory = (typeof DATA_IMPORT_DATASET_CATEGORIES)[number];

export const DATA_IMPORT_ROW_STATUSES = ['VALID', 'INVALID', 'DUPLICATE', 'IMPORTED'] as const;
export type DataImportRowStatus = (typeof DATA_IMPORT_ROW_STATUSES)[number];

export const DATA_IMPORT_LIMITS = {
  maxCsvBytes: 1024 * 1024, // 1 MB CSV text payload
  maxRows: 500,
  maxColumns: 32,
  maxCellChars: 2000,
  maxFilenameLength: 160,
} as const;

export const ALLOWED_IMPORT_TRANSITIONS: Readonly<
  Record<DataImportStatus, readonly DataImportStatus[]>
> = {
  DRAFT: ['VALIDATING', 'FAILED'],
  VALIDATING: ['VALIDATED', 'FAILED'],
  VALIDATED: ['PENDING_APPROVAL', 'REJECTED', 'FAILED'],
  PENDING_APPROVAL: ['APPROVED', 'REJECTED'],
  APPROVED: ['IMPORTED', 'FAILED'],
  IMPORTED: [],
  REJECTED: [],
  FAILED: [],
};

export interface DatasetColumnSpec {
  readonly required: readonly string[];
  readonly optional: readonly string[];
  readonly fixedCategory?: InfrastructureCategory;
  readonly sampleRows: readonly Record<string, string>[];
}

const BASE_ASSET_REQUIRED = [
  'assetRef',
  'nameEn',
  'nameTa',
  'districtCode',
  'adminJurisdiction',
] as const;

const BASE_ASSET_OPTIONAL = [
  'lat',
  'lng',
  'operationalStatus',
  'conditionStatus',
  'maintenanceStatus',
  'installationDate',
  'capacityValue',
  'capacityUnit',
  'treatmentProcess',
  'pumpCountTotal',
  'pumpCountAvailable',
  'operatingHoursDaily',
  'material',
  'diameterMm',
  'lengthM',
  'sensorType',
] as const;

export const DATASET_COLUMN_SPECS: Readonly<Record<DataImportDatasetCategory, DatasetColumnSpec>> =
  {
    INFRASTRUCTURE_ASSETS: {
      required: [...BASE_ASSET_REQUIRED, 'category'],
      optional: BASE_ASSET_OPTIONAL,
      sampleRows: [
        {
          assetRef: 'TN-CHE-PIPE-201',
          nameEn: 'Velachery Feeder Main (Sample)',
          nameTa: 'வேளச்சேரி விநியோக குழாய் (மாதிரி)',
          category: 'PIPELINE',
          districtCode: 'TN-CHE',
          adminJurisdiction: 'CMWSSB Zone 13',
          lat: '12.9791',
          lng: '80.2185',
          operationalStatus: 'OPERATIONAL',
          conditionStatus: 'GOOD',
          maintenanceStatus: 'UP_TO_DATE',
          installationDate: '2018-04-12',
          capacityValue: '1200',
          capacityUnit: 'M',
          material: 'DI',
          diameterMm: '450',
          lengthM: '1200',
        },
      ],
    },
    RESERVOIRS: {
      required: BASE_ASSET_REQUIRED,
      optional: BASE_ASSET_OPTIONAL,
      fixedCategory: 'RESERVOIR',
      sampleRows: [
        {
          assetRef: 'TN-CHE-RES-101',
          nameEn: 'Sholavaram Reference Reservoir (Sample)',
          nameTa: 'சோழவரம் மாதிரி நீர்த்தேக்கம்',
          districtCode: 'TN-CHE',
          adminJurisdiction: 'CMWSSB Bulk Source Circle',
          lat: '13.2305',
          lng: '80.1610',
          operationalStatus: 'OPERATIONAL',
          conditionStatus: 'GOOD',
          maintenanceStatus: 'UP_TO_DATE',
          installationDate: '1970-01-01',
          capacityValue: '30.6',
          capacityUnit: 'MCM',
        },
      ],
    },
    TREATMENT_PLANTS: {
      required: BASE_ASSET_REQUIRED,
      optional: BASE_ASSET_OPTIONAL,
      fixedCategory: 'TREATMENT_PLANT',
      sampleRows: [
        {
          assetRef: 'TN-CBE-WTP-101',
          nameEn: 'Pillur WTP Line 2 (Sample)',
          nameTa: 'பில்லூர் குடிநீர் சுத்திகரிப்பு நிலையம்',
          districtCode: 'TN-CBE',
          adminJurisdiction: 'TWAD Coimbatore Circle',
          lat: '11.2580',
          lng: '76.8120',
          operationalStatus: 'OPERATIONAL',
          conditionStatus: 'GOOD',
          maintenanceStatus: 'SCHEDULED',
          capacityValue: '125',
          capacityUnit: 'MLD',
          treatmentProcess: 'Rapid Sand Filtration',
        },
      ],
    },
    PUMPING_STATIONS: {
      required: BASE_ASSET_REQUIRED,
      optional: BASE_ASSET_OPTIONAL,
      fixedCategory: 'PUMPING_STATION',
      sampleRows: [
        {
          assetRef: 'TN-MDU-PS-101',
          nameEn: 'Kochadai Booster Station (Sample)',
          nameTa: 'கொச்சடை நீரேற்று நிலையம்',
          districtCode: 'TN-MDU',
          adminJurisdiction: 'Madurai Corp North',
          lat: '9.9390',
          lng: '78.0950',
          operationalStatus: 'OPERATIONAL',
          conditionStatus: 'NEEDS_INSPECTION',
          maintenanceStatus: 'SCHEDULED',
          capacityValue: '320',
          capacityUnit: 'LPS',
          pumpCountTotal: '4',
          pumpCountAvailable: '3',
          operatingHoursDaily: '18',
        },
      ],
    },
    STORAGE_TANKS: {
      required: BASE_ASSET_REQUIRED,
      optional: BASE_ASSET_OPTIONAL,
      fixedCategory: 'STORAGE_TANK',
      sampleRows: [
        {
          assetRef: 'TN-TRY-OHT-101',
          nameEn: 'Srirangam Overhead Tank (Sample)',
          nameTa: 'ஸ்ரீரங்கம் மேல்நிலைத் தொட்டி',
          districtCode: 'TN-TRY',
          adminJurisdiction: 'Tiruchirappalli Corp Zone 1',
          lat: '10.8620',
          lng: '78.6900',
          operationalStatus: 'OPERATIONAL',
          conditionStatus: 'GOOD',
          maintenanceStatus: 'UP_TO_DATE',
          capacityValue: '1500',
          capacityUnit: 'KL',
        },
      ],
    },
    DISTRIBUTION_FACILITIES: {
      required: BASE_ASSET_REQUIRED,
      optional: BASE_ASSET_OPTIONAL,
      fixedCategory: 'DISTRIBUTION_FACILITY',
      sampleRows: [
        {
          assetRef: 'TN-CHE-DIST-101',
          nameEn: 'Guindy Distribution Depot (Sample)',
          nameTa: 'கிண்டி விநியோக மையம்',
          districtCode: 'TN-CHE',
          adminJurisdiction: 'CMWSSB Zone 10',
          lat: '13.0067',
          lng: '80.2206',
          operationalStatus: 'OPERATIONAL',
          conditionStatus: 'GOOD',
          maintenanceStatus: 'UP_TO_DATE',
        },
      ],
    },
    INFRASTRUCTURE_INSPECTIONS: {
      required: [
        'assetRef',
        'inspectionDate',
        'conditionObserved',
        'findings',
        'recommendedAction',
      ],
      optional: ['dataSource'],
      sampleRows: [
        {
          assetRef: 'TN-CHE-RES-01',
          inspectionDate: '2026-12-20',
          conditionObserved: 'GOOD',
          findings: 'Spillway crest and piezometer markers checked with zero seepage.',
          recommendedAction: 'Continue monthly structural visual patrol.',
        },
      ],
    },
    MAINTENANCE_RECORDS: {
      required: ['assetRef', 'maintenanceType', 'description', 'maintenanceStatus', 'scheduledDate'],
      optional: ['completedDate', 'remarks'],
      sampleRows: [
        {
          assetRef: 'TN-CHE-RES-01',
          maintenanceType: 'PREVENTIVE',
          description: 'Annual sluice gate actuator greasing and torque test.',
          maintenanceStatus: 'SCHEDULED',
          scheduledDate: '2026-12-28',
          completedDate: '',
          remarks: 'Coordinate shutdown window with district office.',
        },
      ],
    },
    RESERVOIR_OBSERVATIONS: {
      required: ['assetRef', 'recordedAt', 'storedVolumeMcm', 'dataQuality'],
      optional: ['waterLevelM', 'inflowMld', 'outflowMld'],
      sampleRows: [
        {
          assetRef: 'TN-CHE-RES-01',
          recordedAt: '2026-12-21T06:00:00Z',
          storedVolumeMcm: '66.2',
          waterLevelM: '22.05',
          inflowMld: '140.0',
          outflowMld: '115.0',
          dataQuality: 'PROVISIONAL',
        },
      ],
    },
    WATER_RESOURCE_OBSERVATIONS: {
      required: ['assetRef', 'measurementType', 'value', 'unit', 'observedAt'],
      optional: ['sourceProvider', 'sourceReference', 'collectionMethod'],
      sampleRows: [
        {
          assetRef: 'TN-CHE-RES-01',
          measurementType: 'WATER_LEVEL',
          value: '21.8',
          unit: 'm',
          observedAt: '2026-12-21T06:00:00Z',
          sourceProvider: 'Tamil Nadu SW GW (NWDP)',
          sourceReference: 'NWDP:sample-ref#1',
          collectionMethod: 'CSV_BATCH_IMPORT',
        },
      ],
    },
  };

export const uploadDataImportSchema = z.object({
  datasetCategory: z.enum(DATA_IMPORT_DATASET_CATEGORIES),
  originalFilename: z
    .string()
    .trim()
    .min(1)
    .max(DATA_IMPORT_LIMITS.maxFilenameLength)
    .refine((name) => !name.includes('..') && !name.includes('/') && !name.includes('\\'), {
      message: 'Filename must not contain path separators.',
    }),
  districtCode: z.string().trim().min(2).max(24).optional(),
  sourceClassification: z.enum(INFRASTRUCTURE_DATA_SOURCES).default('IMPORTED_UNVERIFIED'),
  csvContent: z
    .string()
    .min(1, 'CSV content cannot be empty.')
    .max(DATA_IMPORT_LIMITS.maxCsvBytes, 'CSV file exceeds the 1 MB upload limit.'),
  notes: z.string().trim().max(500).optional(),
});

export type UploadDataImportInput = z.infer<typeof uploadDataImportSchema>;

export const approveDataImportSchema = z.object({
  notes: z.string().trim().max(500).optional(),
  expectedVersion: z.number().int().positive(),
});

export const rejectDataImportSchema = z.object({
  reason: z.string().trim().min(5).max(500),
  expectedVersion: z.number().int().positive(),
});

export const submitDataImportSchema = z.object({
  notes: z.string().trim().max(500).optional(),
  expectedVersion: z.number().int().positive(),
});

export const executeDataImportSchema = z.object({
  expectedVersion: z.number().int().positive(),
});

export const toggleImportRowApprovalSchema = z.object({
  approvedForImport: z.boolean(),
});

export interface ImportRowValidationIssue {
  field: string;
  code: string;
  message: string;
}

export interface DataImportRowDto {
  id: string;
  rowNumber: number;
  rawData: Record<string, string>;
  normalizedData: Record<string, unknown> | null;
  validationStatus: DataImportRowStatus;
  errors: readonly ImportRowValidationIssue[];
  warnings: readonly ImportRowValidationIssue[];
  isDuplicate: boolean;
  approvedForImport: boolean;
  targetAssetRef: string | null;
  createdAt: string;
}

export interface DataImportAuditEventDto {
  id: string;
  batchId: string;
  action: string;
  previousStatus: DataImportStatus | null;
  newStatus: DataImportStatus | null;
  actorUserId: string;
  actorRole: UserRole | 'SYSTEM';
  reason: string | null;
  metadata: Record<string, unknown>;
  occurredAt: string;
}

export interface DataImportResultSummary {
  importedCount: number;
  skippedCount: number;
  failedCount: number;
  unmappedCount: number;
  errors: readonly string[];
}

export interface DataImportBatchSummaryDto {
  id: string;
  importRef: string;
  datasetCategory: DataImportDatasetCategory;
  originalFilename: string;
  sourceClassification: InfrastructureDataSource;
  status: DataImportStatus;
  districtCode: string | null;
  uploadedByUserId: string;
  uploadedByRole: UserRole;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  approvedRows: number;
  importedRows: number;
  approvedByUserId: string | null;
  approvedByRole: UserRole | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  notes: string | null;
  importedAt: string | null;
  resultSummary: DataImportResultSummary | null;
  rowVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface DataImportBatchDetailDto extends DataImportBatchSummaryDto {
  rows: readonly DataImportRowDto[];
  auditTrail: readonly DataImportAuditEventDto[];
}

export interface DataReadinessSummaryDto {
  totalInfrastructureAssets: number;
  verifiedAssetCount: number;
  unverifiedImportAssetCount?: number;
  manualEntryAssetCount?: number;
  sensorIotAssetCount?: number;
  syntheticAssetCount: number;
  liveAssetCount: number;
  mappedAssetCount: number;
  unmappedAssetCount: number;
  verifiedSharePct: number;
  reservoirCount: number;
  reservoirsWithRecentData: number;
  totalImports: number;
  pendingApprovalCount: number;
  approvedAwaitingImportCount: number;
  importedCount: number;
  rejectedCount: number;
  latestVerifiedImportAt: string | null;
  latestSyntheticUpdateAt: string | null;
  scadaIntegrationStatus: 'NOT_CONNECTED';
  persistenceMode: 'POSTGRES' | 'IN_MEMORY_DEMO' | 'UNCONFIGURED';
  readinessStatus: 'NO_DATA' | 'DEMONSTRATION_ONLY' | 'PARTIALLY_VERIFIED' | 'OPERATIONAL_READY';
}

// --- Safe CSV Parsing & Formula-Injection-Safe Export ---

export interface ParsedCsvResult {
  headers: string[];
  rows: Array<{ rowNumber: number; data: Record<string, string> }>;
  parseError: string | null;
}

/**
 * Pure RFC-4180 CSV parser supporting quoted fields, escaped quotes (""),
 * CRLF/LF newlines, and UTF-8 BOM removal. Enforces row and column limits.
 */
export function parseCsvText(rawInput: string): ParsedCsvResult {
  const input = rawInput.replace(/^\uFEFF/, '');
  if (!input.trim()) {
    return { headers: [], rows: [], parseError: 'CSV file is empty.' };
  }

  const records: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      if (currentField.length > DATA_IMPORT_LIMITS.maxCellChars) {
        return {
          headers: [],
          rows: [],
          parseError: `CSV cell exceeds maximum length of ${DATA_IMPORT_LIMITS.maxCellChars} characters.`,
        };
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
      if (currentRow.length > DATA_IMPORT_LIMITS.maxColumns) {
        return {
          headers: [],
          rows: [],
          parseError: `CSV exceeds maximum column count (${DATA_IMPORT_LIMITS.maxColumns}).`,
        };
      }
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField.trim());
      currentField = '';
      if (currentRow.some((cell) => cell.length > 0)) {
        records.push(currentRow);
      }
      currentRow = [];
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField.trim());
      currentField = '';
      if (currentRow.some((cell) => cell.length > 0)) {
        records.push(currentRow);
      }
      currentRow = [];
    } else {
      currentField += ch;
    }

    if (records.length > DATA_IMPORT_LIMITS.maxRows + 1) {
      return {
        headers: [],
        rows: [],
        parseError: `CSV exceeds maximum row limit of ${DATA_IMPORT_LIMITS.maxRows} data rows.`,
      };
    }
  }

  if (inQuotes) {
    return {
      headers: [],
      rows: [],
      parseError: 'Malformed CSV: unclosed quoted field.',
    };
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      records.push(currentRow);
    }
  }

  if (records.length < 2) {
    return {
      headers: records[0] ?? [],
      rows: [],
      parseError: 'CSV must include a header row and at least one data row.',
    };
  }

  const headers = records[0].map((h) => h.trim()).filter((h) => h.length > 0);
  if (headers.length === 0) {
    return { headers: [], rows: [], parseError: 'CSV header row is empty.' };
  }

  const headerSet = new Set<string>();
  for (const h of headers) {
    const key = h.toLowerCase();
    if (headerSet.has(key)) {
      return { headers, rows: [], parseError: `Duplicate column header detected: "${h}".` };
    }
    headerSet.add(key);
  }

  const rows = records.slice(1).map((cells, idx) => {
    const data: Record<string, string> = {};
    headers.forEach((h, colIdx) => {
      data[h] = (cells[colIdx] ?? '').trim();
    });
    return { rowNumber: idx + 2, data };
  });

  return { headers, rows, parseError: null };
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) and applies RFC-4180 quoting.
 */
export function escapeCsvCell(raw: unknown): string {
  const str = raw == null ? '' : String(raw);
  const needsFormulaGuard = /^[=+\-@\t\r]/.test(str);
  const safe = needsFormulaGuard ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function generateCsvTemplate(category: DataImportDatasetCategory): string {
  const spec = DATASET_COLUMN_SPECS[category];
  const columns = [...spec.required, ...spec.optional];
  const lines = [columns.map(escapeCsvCell).join(',')];
  for (const sample of spec.sampleRows) {
    lines.push(columns.map((c) => escapeCsvCell(sample[c] ?? '')).join(','));
  }
  return lines.join('\n') + '\n';
}

export function generateValidationReportCsv(batch: DataImportBatchDetailDto): string {
  const headers = [
    'importRef',
    'rowNumber',
    'targetAssetRef',
    'validationStatus',
    'isDuplicate',
    'approvedForImport',
    'errors',
    'warnings',
  ];
  const lines = [headers.join(',')];
  for (const row of batch.rows) {
    const errText = row.errors.map((e) => `[${e.field}] ${e.message}`).join(' | ');
    const warnText = row.warnings.map((w) => `[${w.field}] ${w.message}`).join(' | ');
    lines.push(
      [
        batch.importRef,
        row.rowNumber,
        row.targetAssetRef ?? '',
        row.validationStatus,
        row.isDuplicate ? 'YES' : 'NO',
        row.approvedForImport ? 'YES' : 'NO',
        errText,
        warnText,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n') + '\n';
}

// --- Structured Row Validation ---

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateString(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

function isValidTimestampString(value: string): boolean {
  const d = new Date(value);
  return !Number.isNaN(d.getTime());
}

function parseOptionalNumber(raw: string | undefined): { value: number | null; invalid: boolean } {
  if (!raw || raw.trim() === '') return { value: null, invalid: false };
  const num = Number(raw.trim());
  if (!Number.isFinite(num)) return { value: null, invalid: true };
  return { value: num, invalid: false };
}

function readCaseInsensitive(row: Record<string, string>, field: string): string {
  if (field in row) return row[field] ?? '';
  const target = field.toLowerCase();
  for (const [k, v] of Object.entries(row)) {
    if (k.toLowerCase() === target) return v ?? '';
  }
  return '';
}

export interface RowValidationContext {
  datasetCategory: DataImportDatasetCategory;
  sourceClassification: InfrastructureDataSource;
  knownDistrictCodes: ReadonlySet<string>;
  existingAssets: ReadonlyMap<
    string,
    { category: InfrastructureCategory; dataSource: InfrastructureDataSource; capacityMcm: number | null }
  >;
  seenAssetRefsInBatch: Set<string>;
  scopedDistrictCodes: ReadonlySet<string> | null; // null = statewide
}

export interface ValidatedRowResult {
  validationStatus: 'VALID' | 'INVALID' | 'DUPLICATE';
  isDuplicate: boolean;
  errors: ImportRowValidationIssue[];
  warnings: ImportRowValidationIssue[];
  normalizedData: Record<string, unknown> | null;
  targetAssetRef: string | null;
}

export function validateImportHeaders(
  headers: readonly string[],
  category: DataImportDatasetCategory,
): string[] {
  const spec = DATASET_COLUMN_SPECS[category];
  const lowerHeaders = new Set(headers.map((h) => h.toLowerCase()));
  return spec.required.filter((req) => !lowerHeaders.has(req.toLowerCase()));
}

export function validateImportRow(
  rawData: Record<string, string>,
  ctx: RowValidationContext,
): ValidatedRowResult {
  const spec = DATASET_COLUMN_SPECS[ctx.datasetCategory];
  const errors: ImportRowValidationIssue[] = [];
  const warnings: ImportRowValidationIssue[] = [];

  for (const req of spec.required) {
    if (!readCaseInsensitive(rawData, req).trim()) {
      errors.push({
        field: req,
        code: 'REQUIRED_MISSING',
        message: `Missing required value for "${req}".`,
      });
    }
  }

  const assetRef = readCaseInsensitive(rawData, 'assetRef').trim().toUpperCase();
  if (assetRef && !/^[A-Z0-9-]{3,40}$/.test(assetRef)) {
    errors.push({
      field: 'assetRef',
      code: 'INVALID_FORMAT',
      message: 'Asset reference must be 3–40 characters (letters, numbers, hyphens).',
    });
  }

  // Child operational datasets referencing existing assets
  if (ctx.datasetCategory === 'INFRASTRUCTURE_INSPECTIONS') {
    const existing = assetRef ? ctx.existingAssets.get(assetRef) : undefined;
    if (assetRef && !existing) {
      errors.push({
        field: 'assetRef',
        code: 'ASSET_NOT_FOUND',
        message: `Referenced asset "${assetRef}" does not exist in the infrastructure registry.`,
      });
    }
    const inspectionDate = readCaseInsensitive(rawData, 'inspectionDate').trim();
    if (inspectionDate && !isValidDateString(inspectionDate)) {
      errors.push({
        field: 'inspectionDate',
        code: 'INVALID_DATE',
        message: 'Inspection date must use YYYY-MM-DD format.',
      });
    }
    const condition = readCaseInsensitive(rawData, 'conditionObserved').trim().toUpperCase();
    if (condition && !INFRASTRUCTURE_HEALTH_STATUSES.includes(condition as InfrastructureHealthStatus)) {
      errors.push({
        field: 'conditionObserved',
        code: 'INVALID_CONDITION',
        message: `Invalid health condition "${condition}".`,
      });
    }
    const findings = readCaseInsensitive(rawData, 'findings').trim();
    if (findings && findings.length < 10) {
      errors.push({
        field: 'findings',
        code: 'TOO_SHORT',
        message: 'Findings must be at least 10 characters.',
      });
    }
    const recommendedAction = readCaseInsensitive(rawData, 'recommendedAction').trim();
    if (recommendedAction && recommendedAction.length < 5) {
      errors.push({
        field: 'recommendedAction',
        code: 'TOO_SHORT',
        message: 'Recommended action must be at least 5 characters.',
      });
    }
    const rowSource = readCaseInsensitive(rawData, 'dataSource').trim().toUpperCase();
    const finalSource: InfrastructureDataSource =
      rowSource && INFRASTRUCTURE_DATA_SOURCES.includes(rowSource as InfrastructureDataSource)
        ? (rowSource as InfrastructureDataSource)
        : ctx.sourceClassification;
    if (existing?.dataSource === 'SYNTHETIC_DEMO' && finalSource !== 'SYNTHETIC_DEMO') {
      warnings.push({
        field: 'dataSource',
        code: 'SYNTHETIC_PARENT_ASSET',
        message: 'Parent asset is SYNTHETIC_DEMO; attaching a non-synthetic inspection does not promote the asset itself.',
      });
    }

    return {
      validationStatus: errors.length > 0 ? 'INVALID' : 'VALID',
      isDuplicate: false,
      errors,
      warnings,
      targetAssetRef: assetRef || null,
      normalizedData:
        errors.length === 0
          ? {
              assetRef,
              inspectionDate,
              conditionObserved: condition,
              findings,
              recommendedAction,
              dataSource: finalSource,
            }
          : null,
    };
  }

  if (ctx.datasetCategory === 'MAINTENANCE_RECORDS') {
    const existing = assetRef ? ctx.existingAssets.get(assetRef) : undefined;
    if (assetRef && !existing) {
      errors.push({
        field: 'assetRef',
        code: 'ASSET_NOT_FOUND',
        message: `Referenced asset "${assetRef}" does not exist in the infrastructure registry.`,
      });
    }
    const allowedMaintTypes = [
      'PREVENTIVE',
      'CORRECTIVE',
      'EMERGENCY',
      'CALIBRATION',
      'REHABILITATION',
    ] as const;
    const maintenanceType = readCaseInsensitive(rawData, 'maintenanceType').trim().toUpperCase();
    if (maintenanceType && !allowedMaintTypes.includes(maintenanceType as (typeof allowedMaintTypes)[number])) {
      errors.push({
        field: 'maintenanceType',
        code: 'INVALID_ENUM',
        message: `Invalid maintenanceType "${maintenanceType}".`,
      });
    }
    const maintenanceStatus = readCaseInsensitive(rawData, 'maintenanceStatus').trim().toUpperCase();
    if (
      maintenanceStatus &&
      !INFRASTRUCTURE_MAINTENANCE_STATUSES.includes(maintenanceStatus as InfrastructureMaintenanceStatus)
    ) {
      errors.push({
        field: 'maintenanceStatus',
        code: 'INVALID_ENUM',
        message: `Invalid maintenanceStatus "${maintenanceStatus}".`,
      });
    }
    const scheduledDate = readCaseInsensitive(rawData, 'scheduledDate').trim();
    if (scheduledDate && !isValidDateString(scheduledDate)) {
      errors.push({
        field: 'scheduledDate',
        code: 'INVALID_DATE',
        message: 'scheduledDate must use YYYY-MM-DD format.',
      });
    }
    const completedDate = readCaseInsensitive(rawData, 'completedDate').trim();
    if (completedDate && !isValidDateString(completedDate)) {
      errors.push({
        field: 'completedDate',
        code: 'INVALID_DATE',
        message: 'completedDate must use YYYY-MM-DD format.',
      });
    }
    const description = readCaseInsensitive(rawData, 'description').trim();
    if (description && description.length < 8) {
      errors.push({
        field: 'description',
        code: 'TOO_SHORT',
        message: 'Description must be at least 8 characters.',
      });
    }

    return {
      validationStatus: errors.length > 0 ? 'INVALID' : 'VALID',
      isDuplicate: false,
      errors,
      warnings,
      targetAssetRef: assetRef || null,
      normalizedData:
        errors.length === 0
          ? {
              assetRef,
              maintenanceType,
              description,
              maintenanceStatus,
              scheduledDate,
              completedDate: completedDate || null,
              remarks: readCaseInsensitive(rawData, 'remarks').trim() || null,
            }
          : null,
    };
  }

  if (ctx.datasetCategory === 'RESERVOIR_OBSERVATIONS') {
    const existing = assetRef ? ctx.existingAssets.get(assetRef) : undefined;
    if (assetRef && !existing) {
      errors.push({
        field: 'assetRef',
        code: 'ASSET_NOT_FOUND',
        message: `Referenced reservoir "${assetRef}" does not exist.`,
      });
    } else if (existing && existing.category !== 'RESERVOIR') {
      errors.push({
        field: 'assetRef',
        code: 'NOT_A_RESERVOIR',
        message: `Asset "${assetRef}" is category ${existing.category}, not RESERVOIR.`,
      });
    }

    const recordedAtRaw = readCaseInsensitive(rawData, 'recordedAt').trim();
    if (recordedAtRaw && !isValidTimestampString(recordedAtRaw)) {
      errors.push({
        field: 'recordedAt',
        code: 'INVALID_TIMESTAMP',
        message: 'recordedAt must be a valid ISO date or timestamp.',
      });
    }

    const stored = parseOptionalNumber(readCaseInsensitive(rawData, 'storedVolumeMcm'));
    if (stored.invalid || (stored.value !== null && stored.value < 0)) {
      errors.push({
        field: 'storedVolumeMcm',
        code: 'INVALID_NUMBER',
        message: 'storedVolumeMcm must be a non-negative number.',
      });
    } else if (
      stored.value !== null &&
      existing?.capacityMcm != null &&
      stored.value > existing.capacityMcm * 1.1
    ) {
      errors.push({
        field: 'storedVolumeMcm',
        code: 'EXCEEDS_CAPACITY',
        message: `Stored volume (${stored.value} MCM) exceeds reservoir capacity (${existing.capacityMcm} MCM).`,
      });
    }

    const waterLevel = parseOptionalNumber(readCaseInsensitive(rawData, 'waterLevelM'));
    if (waterLevel.invalid || (waterLevel.value !== null && waterLevel.value < 0)) {
      errors.push({
        field: 'waterLevelM',
        code: 'INVALID_NUMBER',
        message: 'waterLevelM must be a non-negative number.',
      });
    }
    const inflow = parseOptionalNumber(readCaseInsensitive(rawData, 'inflowMld'));
    if (inflow.invalid || (inflow.value !== null && inflow.value < 0)) {
      errors.push({
        field: 'inflowMld',
        code: 'INVALID_NUMBER',
        message: 'inflowMld must be a non-negative number.',
      });
    }
    const outflow = parseOptionalNumber(readCaseInsensitive(rawData, 'outflowMld'));
    if (outflow.invalid || (outflow.value !== null && outflow.value < 0)) {
      errors.push({
        field: 'outflowMld',
        code: 'INVALID_NUMBER',
        message: 'outflowMld must be a non-negative number.',
      });
    }

    const dataQuality = readCaseInsensitive(rawData, 'dataQuality').trim().toUpperCase();
    if (dataQuality && !RESERVOIR_DATA_QUALITIES.includes(dataQuality as ReservoirDataQuality)) {
      errors.push({
        field: 'dataQuality',
        code: 'INVALID_QUALITY',
        message: `Invalid dataQuality "${dataQuality}".`,
      });
    }

    if (ctx.sourceClassification === 'SYNTHETIC_DEMO' && dataQuality === 'MEASURED') {
      warnings.push({
        field: 'dataQuality',
        code: 'SYNTHETIC_MEASURED_MISMATCH',
        message: 'Batch is marked SYNTHETIC_DEMO; readings remain flagged as synthetic demonstration data.',
      });
    }

    return {
      validationStatus: errors.length > 0 ? 'INVALID' : 'VALID',
      isDuplicate: false,
      errors,
      warnings,
      targetAssetRef: assetRef || null,
      normalizedData:
        errors.length === 0
          ? {
              assetRef,
              recordedAt: new Date(recordedAtRaw).toISOString(),
              storedVolumeMcm: stored.value,
              waterLevelM: waterLevel.value,
              inflowMld: inflow.value,
              outflowMld: outflow.value,
              dataQuality,
              dataSource: ctx.sourceClassification,
            }
          : null,
    };
  }

  if (ctx.datasetCategory === 'WATER_RESOURCE_OBSERVATIONS') {
    const existing = assetRef ? ctx.existingAssets.get(assetRef) : undefined;
    if (assetRef && !existing) {
      errors.push({
        field: 'assetRef',
        code: 'ASSET_NOT_FOUND',
        message: `Referenced water resource "${assetRef}" does not exist in the registry.`,
      });
    }
    const rawMetric = readCaseInsensitive(rawData, 'measurementType').trim().toUpperCase();
    const validMetric = WATER_MEASUREMENT_TYPES.includes(rawMetric as WaterMeasurementType);
    if (rawMetric && !validMetric) {
      errors.push({
        field: 'measurementType',
        code: 'INVALID_MEASUREMENT_TYPE',
        message: `Unknown measurementType "${rawMetric}".`,
      });
    }
    const valueParsed = parseOptionalNumber(readCaseInsensitive(rawData, 'value'));
    const unit = readCaseInsensitive(rawData, 'unit').trim();
    if (valueParsed.invalid) {
      errors.push({
        field: 'value',
        code: 'INVALID_NUMBER',
        message: 'Measurement value must be numeric.',
      });
    } else if (validMetric && valueParsed.value !== null && unit) {
      const compat = validateMeasurementCompatibility(
        rawMetric as WaterMeasurementType,
        valueParsed.value,
        unit,
      );
      if (!compat.ok) {
        errors.push({
          field: compat.code === 'INCOMPATIBLE_MEASUREMENT_UNIT' ? 'unit' : 'value',
          code: compat.code,
          message: compat.message,
        });
      }
    }
    const observedAtRaw = readCaseInsensitive(rawData, 'observedAt').trim();
    if (observedAtRaw && !isValidTimestampString(observedAtRaw)) {
      errors.push({
        field: 'observedAt',
        code: 'INVALID_TIMESTAMP',
        message: 'observedAt must be a valid ISO date or timestamp.',
      });
    }

    return {
      validationStatus: errors.length > 0 ? 'INVALID' : 'VALID',
      isDuplicate: false,
      errors,
      warnings,
      targetAssetRef: assetRef || null,
      normalizedData:
        errors.length === 0
          ? {
              assetRef,
              measurementType: rawMetric,
              value: valueParsed.value,
              unit,
              observedAt: new Date(observedAtRaw).toISOString(),
              sourceProvider: readCaseInsensitive(rawData, 'sourceProvider').trim() || null,
              sourceReference: readCaseInsensitive(rawData, 'sourceReference').trim() || null,
              collectionMethod:
                readCaseInsensitive(rawData, 'collectionMethod').trim().toUpperCase() ||
                'CSV_BATCH_IMPORT',
              dataOrigin: ctx.sourceClassification,
            }
          : null,
    };
  }

  // Asset-registry dataset categories
  const districtCode = readCaseInsensitive(rawData, 'districtCode').trim().toUpperCase();
  if (districtCode && !ctx.knownDistrictCodes.has(districtCode)) {
    errors.push({
      field: 'districtCode',
      code: 'INVALID_DISTRICT',
      message: `Unknown Tamil Nadu district code "${districtCode}".`,
    });
  } else if (
    districtCode &&
    ctx.scopedDistrictCodes !== null &&
    !ctx.scopedDistrictCodes.has(districtCode)
  ) {
    errors.push({
      field: 'districtCode',
      code: 'JURISDICTION_DENIED',
      message: `District "${districtCode}" is outside your authorised jurisdiction scope.`,
    });
  }

  const rawCategory =
    spec.fixedCategory ?? readCaseInsensitive(rawData, 'category').trim().toUpperCase();
  if (rawCategory && !INFRASTRUCTURE_CATEGORIES.includes(rawCategory as InfrastructureCategory)) {
    errors.push({
      field: 'category',
      code: 'INVALID_CATEGORY',
      message: `Invalid infrastructure category "${rawCategory}".`,
    });
  }

  const latRes = parseOptionalNumber(readCaseInsensitive(rawData, 'lat'));
  const lngRes = parseOptionalNumber(readCaseInsensitive(rawData, 'lng'));
  if (latRes.invalid) {
    errors.push({ field: 'lat', code: 'INVALID_NUMBER', message: 'Latitude must be numeric.' });
  }
  if (lngRes.invalid) {
    errors.push({ field: 'lng', code: 'INVALID_NUMBER', message: 'Longitude must be numeric.' });
  }
  if (!latRes.invalid && !lngRes.invalid) {
    if ((latRes.value !== null) !== (lngRes.value !== null)) {
      errors.push({
        field: latRes.value === null ? 'lat' : 'lng',
        code: 'COORDINATE_PAIR_INCOMPLETE',
        message: 'Provide both latitude and longitude, or leave both blank for UNMAPPED status.',
      });
    } else if (latRes.value !== null && lngRes.value !== null) {
      if (latRes.value < TN_COORD_BOUNDS.minLat || latRes.value > TN_COORD_BOUNDS.maxLat) {
        errors.push({
          field: 'lat',
          code: 'OUT_OF_BOUNDS',
          message: `Latitude must fall within Tamil Nadu bounds (${TN_COORD_BOUNDS.minLat}–${TN_COORD_BOUNDS.maxLat}).`,
        });
      }
      if (lngRes.value < TN_COORD_BOUNDS.minLng || lngRes.value > TN_COORD_BOUNDS.maxLng) {
        errors.push({
          field: 'lng',
          code: 'OUT_OF_BOUNDS',
          message: `Longitude must fall within Tamil Nadu bounds (${TN_COORD_BOUNDS.minLng}–${TN_COORD_BOUNDS.maxLng}).`,
        });
      }
    } else {
      warnings.push({
        field: 'coordinates',
        code: 'UNMAPPED_COORDINATES',
        message: 'No coordinates provided; asset will be registered as UNMAPPED.',
      });
    }
  }

  const opStatus = (
    readCaseInsensitive(rawData, 'operationalStatus').trim() || 'OPERATIONAL'
  ).toUpperCase();
  if (!INFRASTRUCTURE_OPERATIONAL_STATUSES.includes(opStatus as InfrastructureOperationalStatus)) {
    errors.push({
      field: 'operationalStatus',
      code: 'INVALID_STATUS',
      message: `Invalid operationalStatus "${opStatus}".`,
    });
  }

  const condStatus = (readCaseInsensitive(rawData, 'conditionStatus').trim() || 'GOOD').toUpperCase();
  if (!INFRASTRUCTURE_HEALTH_STATUSES.includes(condStatus as InfrastructureHealthStatus)) {
    errors.push({
      field: 'conditionStatus',
      code: 'INVALID_CONDITION',
      message: `Invalid conditionStatus "${condStatus}".`,
    });
  }

  const maintStatus = (
    readCaseInsensitive(rawData, 'maintenanceStatus').trim() || 'UP_TO_DATE'
  ).toUpperCase();
  if (!INFRASTRUCTURE_MAINTENANCE_STATUSES.includes(maintStatus as InfrastructureMaintenanceStatus)) {
    errors.push({
      field: 'maintenanceStatus',
      code: 'INVALID_STATUS',
      message: `Invalid maintenanceStatus "${maintStatus}".`,
    });
  }

  const installationDate = readCaseInsensitive(rawData, 'installationDate').trim();
  if (installationDate && !isValidDateString(installationDate)) {
    errors.push({
      field: 'installationDate',
      code: 'INVALID_DATE',
      message: 'installationDate must use YYYY-MM-DD format.',
    });
  }

  const capVal = parseOptionalNumber(readCaseInsensitive(rawData, 'capacityValue'));
  const capUnit = readCaseInsensitive(rawData, 'capacityUnit').trim().toUpperCase();
  if (capVal.invalid || (capVal.value !== null && capVal.value <= 0)) {
    errors.push({
      field: 'capacityValue',
      code: 'INVALID_CAPACITY',
      message: 'capacityValue must be a positive number.',
    });
  }
  if (capVal.value !== null && !capUnit) {
    errors.push({
      field: 'capacityUnit',
      code: 'UNIT_REQUIRED',
      message: 'Provide capacityUnit when capacityValue is supplied.',
    });
  } else if (capUnit && !CAPACITY_UNITS.includes(capUnit as CapacityUnit)) {
    errors.push({
      field: 'capacityUnit',
      code: 'INVALID_UNIT',
      message: `Invalid capacityUnit "${capUnit}".`,
    });
  } else if (rawCategory === 'RESERVOIR' && capVal.value !== null && capUnit === 'M') {
    errors.push({
      field: 'capacityUnit',
      code: 'RESERVOIR_UNIT_INVALID',
      message: 'Reservoir capacity must use volumetric units (MCM, MLD, or KL).',
    });
  }

  // Duplicate checks (in-file & existing registry)
  let isDuplicate = false;
  if (assetRef) {
    if (ctx.seenAssetRefsInBatch.has(assetRef)) {
      isDuplicate = true;
      errors.push({
        field: 'assetRef',
        code: 'DUPLICATE_IN_FILE',
        message: `Duplicate asset reference "${assetRef}" appears multiple times in this CSV.`,
      });
    } else if (ctx.existingAssets.has(assetRef)) {
      isDuplicate = true;
      const existing = ctx.existingAssets.get(assetRef)!;
      if (
        existing.dataSource === 'SYNTHETIC_DEMO' &&
        ctx.sourceClassification !== 'SYNTHETIC_DEMO'
      ) {
        errors.push({
          field: 'assetRef',
          code: 'SYNTHETIC_UPGRADE_BLOCKED',
          message: `Asset "${assetRef}" exists as SYNTHETIC_DEMO and cannot be converted to ${ctx.sourceClassification} via import.`,
        });
      } else {
        errors.push({
          field: 'assetRef',
          code: 'DUPLICATE_EXISTING',
          message: `Asset "${assetRef}" already exists in the infrastructure registry.`,
        });
      }
    } else {
      ctx.seenAssetRefsInBatch.add(assetRef);
    }
  }

  const technicalSpecs: Record<string, string | number> = {};
  const treatmentProcess = readCaseInsensitive(rawData, 'treatmentProcess').trim();
  if (treatmentProcess) technicalSpecs.treatmentProcess = treatmentProcess;
  const pumpTotal = parseOptionalNumber(readCaseInsensitive(rawData, 'pumpCountTotal'));
  const pumpAvail = parseOptionalNumber(readCaseInsensitive(rawData, 'pumpCountAvailable'));
  if (!pumpTotal.invalid && pumpTotal.value !== null) {
    technicalSpecs.pumpCountTotal = Math.round(pumpTotal.value);
  }
  if (!pumpAvail.invalid && pumpAvail.value !== null) {
    technicalSpecs.pumpCountAvailable = Math.round(pumpAvail.value);
  }
  if (
    pumpTotal.value !== null &&
    pumpAvail.value !== null &&
    pumpAvail.value > pumpTotal.value
  ) {
    errors.push({
      field: 'pumpCountAvailable',
      code: 'PUMP_COUNT_INVALID',
      message: 'Available pumps cannot exceed total installed pumps.',
    });
  }
  const opHours = parseOptionalNumber(readCaseInsensitive(rawData, 'operatingHoursDaily'));
  if (!opHours.invalid && opHours.value !== null) {
    if (opHours.value < 0 || opHours.value > 24) {
      errors.push({
        field: 'operatingHoursDaily',
        code: 'OUT_OF_RANGE',
        message: 'operatingHoursDaily must be between 0 and 24.',
      });
    } else {
      technicalSpecs.operatingHoursDaily = opHours.value;
    }
  }
  const material = readCaseInsensitive(rawData, 'material').trim();
  if (material) technicalSpecs.material = material;
  const diameterMm = parseOptionalNumber(readCaseInsensitive(rawData, 'diameterMm'));
  if (!diameterMm.invalid && diameterMm.value !== null) {
    if (diameterMm.value < 15) {
      errors.push({
        field: 'diameterMm',
        code: 'INVALID_DIAMETER',
        message: 'Pipeline diameter must be at least 15 mm.',
      });
    } else {
      technicalSpecs.diameterMm = Math.round(diameterMm.value);
    }
  }
  const lengthM = parseOptionalNumber(readCaseInsensitive(rawData, 'lengthM'));
  if (!lengthM.invalid && lengthM.value !== null && lengthM.value > 0) {
    technicalSpecs.lengthM = lengthM.value;
  }
  const sensorType = readCaseInsensitive(rawData, 'sensorType').trim();
  if (sensorType) technicalSpecs.sensorType = sensorType;

  const validationStatus =
    isDuplicate && errors.every((e) => e.code.startsWith('DUPLICATE') || e.code === 'SYNTHETIC_UPGRADE_BLOCKED')
      ? 'DUPLICATE'
      : errors.length > 0
        ? 'INVALID'
        : 'VALID';

  return {
    validationStatus,
    isDuplicate,
    errors,
    warnings,
    targetAssetRef: assetRef || null,
    normalizedData:
      validationStatus === 'VALID'
        ? {
            assetRef,
            nameEn: readCaseInsensitive(rawData, 'nameEn').trim(),
            nameTa: readCaseInsensitive(rawData, 'nameTa').trim(),
            category: rawCategory,
            districtCode,
            adminJurisdiction: readCaseInsensitive(rawData, 'adminJurisdiction').trim(),
            lat: latRes.value,
            lng: lngRes.value,
            operationalStatus: opStatus,
            conditionStatus: condStatus,
            maintenanceStatus: maintStatus,
            installationDate: installationDate || null,
            capacityValue: capVal.value,
            capacityUnit: capVal.value !== null && capUnit ? capUnit : null,
            dataSource: ctx.sourceClassification,
            technicalSpecs,
          }
        : null,
  };
}
