import { describe, expect, it } from 'vitest';
import {
  ANOMALY_TRANSITIONS,
  INSPECTION_TRANSITIONS,
  checkTransition,
} from '../../shared/workflows.ts';

describe('Operational workflow FSM guards', () => {
  it('requires linked confirmation before confirming leakage or resolving an anomaly', () => {
    const withoutLink = checkTransition(
      ANOMALY_TRANSITIONS,
      'ESCALATED_TO_INSPECTION',
      'CONFIRMED_LEAK',
      'ENGINEER',
      { hasLinkedConfirmation: false },
    );
    expect(withoutLink.allowed).toBe(false);

    const withLink = checkTransition(
      ANOMALY_TRANSITIONS,
      'ESCALATED_TO_INSPECTION',
      'CONFIRMED_LEAK',
      'ENGINEER',
      { hasLinkedConfirmation: true },
    );
    expect(withLink.allowed).toBe(true);
  });

  it('requires rationale notes when dismissing an anomaly as FALSE_POSITIVE', () => {
    expect(
      checkTransition(ANOMALY_TRANSITIONS, 'NEW', 'FALSE_POSITIVE', 'ENGINEER', {
        hasNote: false,
      }).allowed,
    ).toBe(false);

    expect(
      checkTransition(ANOMALY_TRANSITIONS, 'NEW', 'FALSE_POSITIVE', 'ENGINEER', {
        hasNote: true,
      }).allowed,
    ).toBe(true);
  });

  it('enforces strict role separation across inspection, repair, and verification transitions', () => {
    // Field officer cannot assign inspections or approve their own repair verification
    expect(
      checkTransition(INSPECTION_TRANSITIONS, 'OPEN', 'ASSIGNED', 'FIELD_OFFICER').allowed,
    ).toBe(false);
    expect(
      checkTransition(INSPECTION_TRANSITIONS, 'PENDING_VERIFICATION', 'VERIFIED', 'FIELD_OFFICER')
        .allowed,
    ).toBe(false);
    expect(
      checkTransition(INSPECTION_TRANSITIONS, 'PENDING_VERIFICATION', 'VERIFIED', 'GOV_ADMIN')
        .allowed,
    ).toBe(false);

    // Full valid happy path
    expect(checkTransition(INSPECTION_TRANSITIONS, 'OPEN', 'ASSIGNED', 'ENGINEER').allowed).toBe(
      true,
    );
    expect(
      checkTransition(INSPECTION_TRANSITIONS, 'ASSIGNED', 'IN_PROGRESS', 'FIELD_OFFICER').allowed,
    ).toBe(true);
    expect(
      checkTransition(INSPECTION_TRANSITIONS, 'IN_PROGRESS', 'CONFIRMED_LEAK', 'FIELD_OFFICER')
        .allowed,
    ).toBe(true);
    expect(
      checkTransition(INSPECTION_TRANSITIONS, 'CONFIRMED_LEAK', 'REPAIR_ASSIGNED', 'ENGINEER')
        .allowed,
    ).toBe(true);
    expect(
      checkTransition(
        INSPECTION_TRANSITIONS,
        'REPAIR_ASSIGNED',
        'REPAIR_IN_PROGRESS',
        'FIELD_OFFICER',
      ).allowed,
    ).toBe(true);
    expect(
      checkTransition(
        INSPECTION_TRANSITIONS,
        'REPAIR_IN_PROGRESS',
        'REPAIR_COMPLETED',
        'FIELD_OFFICER',
      ).allowed,
    ).toBe(true);
    expect(
      checkTransition(
        INSPECTION_TRANSITIONS,
        'REPAIR_COMPLETED',
        'PENDING_VERIFICATION',
        'FIELD_OFFICER',
      ).allowed,
    ).toBe(true);
    expect(
      checkTransition(INSPECTION_TRANSITIONS, 'PENDING_VERIFICATION', 'VERIFIED', 'ENGINEER')
        .allowed,
    ).toBe(true);
    expect(checkTransition(INSPECTION_TRANSITIONS, 'VERIFIED', 'CLOSED', 'GOV_ADMIN').allowed).toBe(
      true,
    );
  });

  it('enforces Stage 8 additive anomaly transitions with role and rationale note guards', () => {
    const additivePairs = [
      ['ESCALATED_TO_INSPECTION', 'AUTHORIZED_UNMETERED'],
      ['ESCALATED_TO_INSPECTION', 'UNDER_REVIEW'],
      ['CONFIRMED_LEAK', 'UNDER_REVIEW'],
    ] as const;

    for (const [from, to] of additivePairs) {
      expect(
        checkTransition(ANOMALY_TRANSITIONS, from, to, 'ENGINEER', { hasNote: false }).allowed,
      ).toBe(false);
      expect(
        checkTransition(ANOMALY_TRANSITIONS, from, to, 'GOV_ADMIN', { hasNote: true }).allowed,
      ).toBe(false);
      expect(
        checkTransition(ANOMALY_TRANSITIONS, from, to, 'FIELD_OFFICER', { hasNote: true }).allowed,
      ).toBe(false);
      expect(
        checkTransition(ANOMALY_TRANSITIONS, from, to, 'ENGINEER', { hasNote: true }).allowed,
      ).toBe(true);
    }
  });
});
