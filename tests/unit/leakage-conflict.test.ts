import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  LEAKAGE_AUDIT_ACTIONS,
  buildConflictKey,
  compareObservationOrder,
  hasClientClockSkew,
  reconstructPostConfirmationConflicts,
  type AuditEventForConflict,
  type ObservationForConflict,
} from '../../shared/leakage-intelligence.ts';

const ANOMALY_ID = '11111111-1111-4111-8111-111111111111';
const INSP_ID = '22222222-2222-4222-8222-222222222222';
const CONFIRM_AUDIT_1 = '33333333-3333-4333-8333-333333333331';
const CONFIRM_AUDIT_2 = '33333333-3333-4333-8333-333333333332';
const OBS_A = '44444444-4444-4444-8444-444444444401';
const OBS_B = '44444444-4444-4444-8444-444444444402';
const OBS_C = '44444444-4444-4444-8444-444444444403';
const OBS_D = '44444444-4444-4444-8444-444444444404';

function makeObs(
  id: string,
  cause: ObservationForConflict['observedCause'],
  serverReceivedAt: string,
  clientRecordedAt: string | null = null,
): ObservationForConflict {
  return {
    id,
    inspectionId: INSP_ID,
    observedCause: cause,
    notes: `Observation ${id}`,
    estimatedLeakLps: cause === 'PHYSICAL_LEAKAGE' ? 1.8 : null,
    serverReceivedAt,
    clientRecordedAt,
    syncSource: 'ONLINE',
  };
}

describe('Post-confirmation conflict lifecycle reconstruction', () => {
  it('generates deterministic, FIPS 180-4 SHA-256 hex conflict keys matching node:crypto', () => {
    const k1 = buildConflictKey(ANOMALY_ID, CONFIRM_AUDIT_1, OBS_B);
    const k2 = buildConflictKey(ANOMALY_ID, CONFIRM_AUDIT_1, OBS_B);
    const k3 = buildConflictKey(ANOMALY_ID, CONFIRM_AUDIT_1, OBS_C);
    const expected = createHash('sha256')
      .update(`${ANOMALY_ID}:${CONFIRM_AUDIT_1}:${OBS_B}`, 'utf8')
      .digest('hex');

    expect(k1).toBe(expected);
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
    expect(k1).toMatch(/^[0-9a-f]{64}$/);
  });

  it('orders observations strictly by serverReceivedAt DESC, id DESC and detects clock skew', () => {
    const older = { id: OBS_A, serverReceivedAt: '2026-06-01T10:00:00.000Z' };
    const newer = { id: OBS_B, serverReceivedAt: '2026-06-01T10:00:01.000Z' };
    expect(compareObservationOrder(newer, older)).toBeGreaterThan(0);

    // Same server timestamp breaks tie by id
    const tieLow = { id: OBS_A, serverReceivedAt: '2026-06-01T10:00:00.000Z' };
    const tieHigh = { id: OBS_B, serverReceivedAt: '2026-06-01T10:00:00.000Z' };
    expect(compareObservationOrder(tieHigh, tieLow)).toBeGreaterThan(0);

    expect(
      hasClientClockSkew('2026-06-01T10:00:00.000Z', '2026-06-01T12:00:00.000Z').skewed,
    ).toBe(true);
    expect(
      hasClientClockSkew('2026-06-03T10:00:00.000Z', '2026-06-01T09:00:00.000Z').skewed,
    ).toBe(true);
    expect(
      hasClientClockSkew('2026-06-01T10:00:00.000Z', '2026-06-01T09:30:00.000Z').skewed,
    ).toBe(false);
  });

  it('detects multi-contradiction conflicts and keeps C unresolved when only B is reaffirmed', () => {
    const keyB = buildConflictKey(ANOMALY_ID, CONFIRM_AUDIT_1, OBS_B);
    const keyC = buildConflictKey(ANOMALY_ID, CONFIRM_AUDIT_1, OBS_C);

    const observations = [
      makeObs(OBS_A, 'PHYSICAL_LEAKAGE', '2026-06-01T08:00:00.000Z'),
      // Skewed client timestamp far in past must NOT hide B from server ordering
      makeObs(OBS_B, 'METER_INACCURACY', '2026-06-01T09:00:00.000Z', '2026-05-01T01:00:00.000Z'),
      makeObs(OBS_C, 'FALSE_POSITIVE' as unknown as ObservationForConflict['observedCause'], '2026-06-01T10:00:00.000Z'),
    ];
    // Replace cause with valid enum value
    observations[2] = makeObs(OBS_C, 'UNBILLED_AUTHORIZED', '2026-06-01T10:00:00.000Z');

    const audits: AuditEventForConflict[] = [
      {
        id: CONFIRM_AUDIT_1,
        action: LEAKAGE_AUDIT_ACTIONS.CONFIRMED_FROM_FIELD,
        occurredAt: '2026-06-01T08:30:00.000Z',
        metadataJson: {
          inspectionId: INSP_ID,
          confirmedObservationId: OBS_A,
        },
      },
      {
        id: '55555555-5555-4555-8555-555555555501',
        action: LEAKAGE_AUDIT_ACTIONS.CONFIRMATION_REAFFIRMED,
        occurredAt: '2026-06-01T11:00:00.000Z',
        metadataJson: {
          confirmationAuditId: CONFIRM_AUDIT_1,
          conflictKeysResolved: [keyB],
          rationale: 'Meter B re-checked and still confirmed leak near joint.',
        },
      },
    ];

    const state = reconstructPostConfirmationConflicts({
      anomalyId: ANOMALY_ID,
      audits,
      observations,
    });

    expect(state.activeConfirmationAuditId).toBe(CONFIRM_AUDIT_1);
    expect(state.activeConflictKeys).toHaveLength(2);
    expect(state.resolvedConflictKeys).toEqual([keyB]);
    expect(state.unresolvedConflictKeys).toEqual([keyC]);
    expect(state.hasUnresolvedConflict).toBe(true);

    const conflictB = state.conflicts.find((c) => c.contestingObservationId === OBS_B);
    expect(conflictB?.clockSkewWarning).toBeTruthy();
    expect(conflictB?.resolutionAction).toBe('REAFFIRMED');
  });

  it('re-opens conflict state when a new observation D arrives after prior reaffirmation', () => {
    const keyB = buildConflictKey(ANOMALY_ID, CONFIRM_AUDIT_1, OBS_B);
    const keyD = buildConflictKey(ANOMALY_ID, CONFIRM_AUDIT_1, OBS_D);

    const observations = [
      makeObs(OBS_A, 'PHYSICAL_LEAKAGE', '2026-06-01T08:00:00.000Z'),
      makeObs(OBS_B, 'METER_INACCURACY', '2026-06-01T09:00:00.000Z'),
      makeObs(OBS_D, 'DATA_ERROR', '2026-06-01T12:00:00.000Z'),
    ];

    const audits: AuditEventForConflict[] = [
      {
        id: CONFIRM_AUDIT_1,
        action: LEAKAGE_AUDIT_ACTIONS.CONFIRMED_FROM_FIELD,
        occurredAt: '2026-06-01T08:30:00.000Z',
        metadataJson: {
          inspectionId: INSP_ID,
          confirmedObservationId: OBS_A,
        },
      },
      {
        id: '55555555-5555-4555-8555-555555555501',
        action: LEAKAGE_AUDIT_ACTIONS.CONFIRMATION_REAFFIRMED,
        occurredAt: '2026-06-01T10:00:00.000Z',
        metadataJson: {
          confirmationAuditId: CONFIRM_AUDIT_1,
          conflictKeysResolved: [keyB],
          rationale: 'Reaffirmed after inspecting meter B.',
        },
      },
    ];

    const state = reconstructPostConfirmationConflicts({
      anomalyId: ANOMALY_ID,
      audits,
      observations,
    });

    expect(state.resolvedConflictKeys).toEqual([keyB]);
    expect(state.unresolvedConflictKeys).toEqual([keyD]);
    expect(state.hasUnresolvedConflict).toBe(true);
  });

  it('clears the active confirmation cycle when overturned and starts clean on re-confirmation', () => {
    const keyB = buildConflictKey(ANOMALY_ID, CONFIRM_AUDIT_1, OBS_B);

    const observations = [
      makeObs(OBS_A, 'PHYSICAL_LEAKAGE', '2026-06-01T08:00:00.000Z'),
      makeObs(OBS_B, 'METER_INACCURACY', '2026-06-01T09:00:00.000Z'),
      makeObs(OBS_C, 'PHYSICAL_LEAKAGE', '2026-06-02T08:00:00.000Z'),
    ];

    const overturnedOnly: AuditEventForConflict[] = [
      {
        id: CONFIRM_AUDIT_1,
        action: LEAKAGE_AUDIT_ACTIONS.CONFIRMED_FROM_FIELD,
        occurredAt: '2026-06-01T08:30:00.000Z',
        metadataJson: { inspectionId: INSP_ID, confirmedObservationId: OBS_A },
      },
      {
        id: '66666666-6666-4666-8666-666666666601',
        action: LEAKAGE_AUDIT_ACTIONS.CONFIRMATION_OVERTURNED,
        occurredAt: '2026-06-01T11:00:00.000Z',
        metadataJson: {
          confirmationAuditId: CONFIRM_AUDIT_1,
          conflictKeysResolved: [keyB],
          rationale: 'Overturned after pressure transducer replacement.',
        },
      },
    ];

    const afterOverturn = reconstructPostConfirmationConflicts({
      anomalyId: ANOMALY_ID,
      audits: overturnedOnly,
      observations,
    });
    expect(afterOverturn.activeConfirmationAuditId).toBeNull();
    expect(afterOverturn.hasUnresolvedConflict).toBe(false);

    const afterReconfirm = reconstructPostConfirmationConflicts({
      anomalyId: ANOMALY_ID,
      audits: [
        ...overturnedOnly,
        {
          id: CONFIRM_AUDIT_2,
          action: LEAKAGE_AUDIT_ACTIONS.CONFIRMED_FROM_FIELD,
          occurredAt: '2026-06-02T09:00:00.000Z',
          metadataJson: { inspectionId: INSP_ID, confirmedObservationId: OBS_C },
        },
      ],
      observations,
    });
    expect(afterReconfirm.activeConfirmationAuditId).toBe(CONFIRM_AUDIT_2);
    expect(afterReconfirm.hasUnresolvedConflict).toBe(false);
    expect(afterReconfirm.activeConflictKeys).toEqual([]);
  });
});
