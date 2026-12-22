import { z } from 'zod';
import {
  CALCULATION_BASES,
  CONNECTIVITY_STATUSES,
  DATA_ORIGINS,
  LEGACY_DATA_ORIGINS,
  OBSERVATION_METHODS,
  QUALITY_FLAGS,
  UNIFIED_DATA_ORIGINS,
  VERIFICATION_STATUSES,
  type ConnectivityStatus,
  type DataOrigin,
  type ObservationMethod,
  type UnifiedDataOrigin,
  type VerificationStatus,
} from './enums.ts';

export const dataOriginSchema = z.enum(DATA_ORIGINS);
export const unifiedDataOriginSchema = z.enum(UNIFIED_DATA_ORIGINS);
export const legacyDataOriginSchema = z.enum(LEGACY_DATA_ORIGINS);
export const verificationStatusSchema = z.enum(VERIFICATION_STATUSES);
export const connectivityStatusSchema = z.enum(CONNECTIVITY_STATUSES);
export const observationMethodSchema = z.enum(OBSERVATION_METHODS);
export const calculationBasisSchema = z.enum(CALCULATION_BASES);
export const qualityFlagSchema = z.enum(QUALITY_FLAGS);

export const provenanceMetaSchema = z.strictObject({
  batchCode: z.string().min(1).max(64),
  dataOrigin: dataOriginSchema,
  calculationBasis: calculationBasisSchema,
  qualityFlag: qualityFlagSchema,
  isSynthetic: z.boolean(),
  recordedAt: z.iso.datetime({ offset: true }),
  sourceLabel: z.string().min(1).max(160),
});

export type ProvenanceMeta = z.infer<typeof provenanceMetaSchema>;

export interface LegacyOriginMappingResult {
  readonly canonicalOrigin: UnifiedDataOrigin;
  readonly verificationStatus: VerificationStatus;
  readonly connectivityStatus: ConnectivityStatus;
  readonly legacyOrigin: string | null;
}

/**
 * Checks whether a provenance origin represents synthetic demonstration data.
 */
export function isSyntheticOrigin(
  origin: DataOrigin | UnifiedDataOrigin,
): boolean {
  return origin === 'SYNTHETIC_DEMO';
}

/**
 * Explicit non-promoting mapping from legacy `DATA_ORIGINS` (or any known origin)
 * into the unified Stage 15A provenance taxonomy.
 *
 * Guarantees:
 * - `IMPORTED_OPERATIONAL` maps strictly to `IMPORTED_UNVERIFIED` (never auto `VERIFIED_IMPORT`).
 * - `SENSOR_IOT` remains `SENSOR_IOT` with `connectivityStatus: 'UNKNOWN'` (never auto `LIVE_OPERATIONAL`).
 * - `SYNTHETIC_DEMO` always remains `SYNTHETIC_DEMO` and `UNVERIFIED`.
 */
export function mapLegacyDataOrigin(
  origin: DataOrigin | UnifiedDataOrigin,
): LegacyOriginMappingResult {
  switch (origin) {
    case 'SYNTHETIC_DEMO':
      return {
        canonicalOrigin: 'SYNTHETIC_DEMO',
        verificationStatus: 'UNVERIFIED',
        connectivityStatus: 'NOT_CONNECTED',
        legacyOrigin: null,
      };
    case 'MANUAL_ENTRY':
      return {
        canonicalOrigin: 'MANUAL_ENTRY',
        verificationStatus: 'UNVERIFIED',
        connectivityStatus: 'NOT_CONNECTED',
        legacyOrigin: null,
      };
    case 'IMPORTED_OPERATIONAL':
      return {
        canonicalOrigin: 'IMPORTED_UNVERIFIED',
        verificationStatus: 'UNVERIFIED',
        connectivityStatus: 'NOT_CONNECTED',
        legacyOrigin: 'IMPORTED_OPERATIONAL',
      };
    case 'IMPORTED_UNVERIFIED':
      return {
        canonicalOrigin: 'IMPORTED_UNVERIFIED',
        verificationStatus: 'UNVERIFIED',
        connectivityStatus: 'NOT_CONNECTED',
        legacyOrigin: null,
      };
    case 'VERIFIED_IMPORT':
      return {
        canonicalOrigin: 'VERIFIED_IMPORT',
        verificationStatus: 'VERIFIED',
        connectivityStatus: 'NOT_CONNECTED',
        legacyOrigin: null,
      };
    case 'SENSOR_IOT':
      return {
        canonicalOrigin: 'SENSOR_IOT',
        verificationStatus: 'UNVERIFIED',
        connectivityStatus: 'UNKNOWN',
        legacyOrigin: null,
      };
    case 'LIVE_OPERATIONAL':
      return {
        canonicalOrigin: 'LIVE_OPERATIONAL',
        verificationStatus: 'VERIFIED',
        connectivityStatus: 'CONNECTED',
        legacyOrigin: null,
      };
  }
}

/**
 * Explicit non-promoting mapper for infrastructure `dataSource` values.
 * Never auto-promotes unverified or synthetic values into verified/live operational status.
 */
export function mapLegacyInfraDataSource(source: string): LegacyOriginMappingResult {
  const normalized = source.trim().toUpperCase();
  if (normalized === 'IMPORTED_OPERATIONAL') {
    return mapLegacyDataOrigin('IMPORTED_OPERATIONAL');
  }
  if ((UNIFIED_DATA_ORIGINS as readonly string[]).includes(normalized)) {
    return mapLegacyDataOrigin(normalized as UnifiedDataOrigin);
  }
  return {
    canonicalOrigin: 'IMPORTED_UNVERIFIED',
    verificationStatus: 'UNVERIFIED',
    connectivityStatus: 'UNKNOWN',
    legacyOrigin: source,
  };
}

/**
 * Allowed provenance transitions under Stage 15A integrity rules.
 *
 * Key invariants:
 * - `SYNTHETIC_DEMO` can NEVER transition to any operational or verified origin.
 * - `IMPORTED_UNVERIFIED` can only transition to `VERIFIED_IMPORT` through an explicit
 *   authorised verification workflow (`authorisedVerification = true`).
 * - `MANUAL_ENTRY` cannot silently promote itself to `LIVE_OPERATIONAL`.
 * - `SENSOR_IOT` cannot silently promote itself to `LIVE_OPERATIONAL` without authorised verification.
 */
export function isProvenanceTransitionAllowed(
  from: UnifiedDataOrigin,
  to: UnifiedDataOrigin,
  options: { authorisedVerification?: boolean } = {},
): boolean {
  if (from === to) return true;
  if (from === 'SYNTHETIC_DEMO') return false;
  if (to === 'SYNTHETIC_DEMO') return false;

  const verified = options.authorisedVerification === true;

  if (from === 'IMPORTED_UNVERIFIED' && to === 'VERIFIED_IMPORT') {
    return verified;
  }
  if (from === 'SENSOR_IOT' && to === 'LIVE_OPERATIONAL') {
    return verified;
  }
  if (from === 'MANUAL_ENTRY' && to === 'VERIFIED_IMPORT') {
    return verified;
  }
  return false;
}

/**
 * Returns whether an observation with the given origin and verification status
 * may be represented as a verified operational measurement.
 */
export function isVerifiedOperationalOrigin(
  origin: UnifiedDataOrigin,
  verificationStatus: VerificationStatus,
): boolean {
  if (origin === 'SYNTHETIC_DEMO') return false;
  if (origin === 'IMPORTED_UNVERIFIED') return false;
  return (
    (origin === 'VERIFIED_IMPORT' || origin === 'LIVE_OPERATIONAL') &&
    verificationStatus === 'VERIFIED'
  );
}

/**
 * Derives a default observation method from an origin classification when omitted.
 */
export function defaultObservationMethodForOrigin(
  origin: UnifiedDataOrigin,
): ObservationMethod {
  switch (origin) {
    case 'SYNTHETIC_DEMO':
      return 'SYNTHETIC_GENERATOR';
    case 'MANUAL_ENTRY':
      return 'MANUAL_ENTRY';
    case 'IMPORTED_UNVERIFIED':
    case 'VERIFIED_IMPORT':
      return 'CSV_BATCH_IMPORT';
    case 'SENSOR_IOT':
    case 'LIVE_OPERATIONAL':
      return 'AUTOMATED_TELEMETRY';
  }
}

export const LEGACY_ORIGIN_POLICY = {
  IMPORTED_OPERATIONAL: {
    mapsTo: 'IMPORTED_UNVERIFIED' as const,
    verificationStatus: 'UNVERIFIED' as const,
    connectivityStatus: 'NOT_CONNECTED' as const,
    autoPromoted: false,
  },
  SENSOR_IOT: {
    mapsTo: 'SENSOR_IOT' as const,
    verificationStatus: 'UNVERIFIED' as const,
    connectivityStatus: 'UNKNOWN' as const,
    autoPromoted: false,
  },
} as const;
