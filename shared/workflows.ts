import type { AnomalyStatus, InspectionStatus, UserRole } from './enums.ts';

export interface TransitionRule<S extends string> {
  from: S;
  to: S;
  allowedRoles: readonly UserRole[];
  requiresNote?: boolean;
  requiresLinkedConfirmation?: boolean;
}

export const ANOMALY_TRANSITIONS: readonly TransitionRule<AnomalyStatus>[] = [
  { from: 'NEW', to: 'UNDER_REVIEW', allowedRoles: ['ENGINEER'] },
  { from: 'NEW', to: 'FALSE_POSITIVE', allowedRoles: ['ENGINEER'], requiresNote: true },
  { from: 'UNDER_REVIEW', to: 'ESCALATED_TO_INSPECTION', allowedRoles: ['ENGINEER'] },
  { from: 'UNDER_REVIEW', to: 'METER_FAULT_SUSPECTED', allowedRoles: ['ENGINEER'] },
  { from: 'UNDER_REVIEW', to: 'AUTHORIZED_UNMETERED', allowedRoles: ['ENGINEER'], requiresNote: true },
  { from: 'UNDER_REVIEW', to: 'FALSE_POSITIVE', allowedRoles: ['ENGINEER'], requiresNote: true },
  {
    from: 'ESCALATED_TO_INSPECTION',
    to: 'CONFIRMED_LEAK',
    allowedRoles: ['ENGINEER'],
    requiresLinkedConfirmation: true,
  },
  { from: 'ESCALATED_TO_INSPECTION', to: 'METER_FAULT_SUSPECTED', allowedRoles: ['ENGINEER'] },
  { from: 'ESCALATED_TO_INSPECTION', to: 'AUTHORIZED_UNMETERED', allowedRoles: ['ENGINEER'], requiresNote: true },
  { from: 'ESCALATED_TO_INSPECTION', to: 'FALSE_POSITIVE', allowedRoles: ['ENGINEER'], requiresNote: true },
  { from: 'ESCALATED_TO_INSPECTION', to: 'UNDER_REVIEW', allowedRoles: ['ENGINEER'], requiresNote: true },
  {
    from: 'CONFIRMED_LEAK',
    to: 'UNDER_REVIEW',
    allowedRoles: ['ENGINEER'],
    requiresNote: true,
  },
  {
    from: 'CONFIRMED_LEAK',
    to: 'RESOLVED',
    allowedRoles: ['ENGINEER'],
    requiresLinkedConfirmation: true,
  },
  { from: 'METER_FAULT_SUSPECTED', to: 'RESOLVED', allowedRoles: ['ENGINEER'], requiresNote: true },
];

export const INSPECTION_TRANSITIONS: readonly TransitionRule<InspectionStatus>[] = [
  { from: 'OPEN', to: 'ASSIGNED', allowedRoles: ['ENGINEER'] },
  { from: 'OPEN', to: 'CANCELLED', allowedRoles: ['ENGINEER'], requiresNote: true },
  { from: 'ASSIGNED', to: 'ASSIGNED', allowedRoles: ['ENGINEER'] },
  { from: 'ASSIGNED', to: 'IN_PROGRESS', allowedRoles: ['FIELD_OFFICER'] },
  { from: 'IN_PROGRESS', to: 'CONFIRMED_LEAK', allowedRoles: ['FIELD_OFFICER', 'ENGINEER'] },
  { from: 'IN_PROGRESS', to: 'METER_FAULT_REFERRED', allowedRoles: ['FIELD_OFFICER', 'ENGINEER'] },
  { from: 'IN_PROGRESS', to: 'AUTHORIZED_UNMETERED', allowedRoles: ['FIELD_OFFICER', 'ENGINEER'], requiresNote: true },
  { from: 'IN_PROGRESS', to: 'FALSE_POSITIVE', allowedRoles: ['FIELD_OFFICER', 'ENGINEER'], requiresNote: true },
  { from: 'CONFIRMED_LEAK', to: 'REPAIR_ASSIGNED', allowedRoles: ['ENGINEER'] },
  { from: 'REPAIR_ASSIGNED', to: 'REPAIR_IN_PROGRESS', allowedRoles: ['FIELD_OFFICER'] },
  { from: 'REPAIR_IN_PROGRESS', to: 'REPAIR_COMPLETED', allowedRoles: ['FIELD_OFFICER'] },
  { from: 'REPAIR_COMPLETED', to: 'PENDING_VERIFICATION', allowedRoles: ['FIELD_OFFICER', 'ENGINEER'] },
  { from: 'PENDING_VERIFICATION', to: 'VERIFIED', allowedRoles: ['ENGINEER'] },
  { from: 'PENDING_VERIFICATION', to: 'VERIFICATION_REJECTED', allowedRoles: ['ENGINEER'], requiresNote: true },
  { from: 'VERIFICATION_REJECTED', to: 'REPAIR_IN_PROGRESS', allowedRoles: ['FIELD_OFFICER'] },
  { from: 'VERIFIED', to: 'CLOSED', allowedRoles: ['ENGINEER', 'GOV_ADMIN'] },
  { from: 'METER_FAULT_REFERRED', to: 'CLOSED', allowedRoles: ['ENGINEER'] },
  { from: 'AUTHORIZED_UNMETERED', to: 'CLOSED', allowedRoles: ['ENGINEER'] },
  { from: 'FALSE_POSITIVE', to: 'CLOSED', allowedRoles: ['ENGINEER'] },
];

export interface TransitionCheckResult {
  allowed: boolean;
  reason?: string;
}

export function checkTransition<S extends string>(
  rules: readonly TransitionRule<S>[],
  from: S,
  to: S,
  role: UserRole,
  options?: { hasNote?: boolean; hasLinkedConfirmation?: boolean },
): TransitionCheckResult {
  const rule = rules.find((r) => r.from === from && r.to === to);
  if (!rule) {
    return { allowed: false, reason: `Transition from ${from} to ${to} is not permitted.` };
  }
  if (!rule.allowedRoles.includes(role)) {
    return { allowed: false, reason: `Role ${role} is not authorised for ${from} -> ${to}.` };
  }
  if (rule.requiresNote && !options?.hasNote) {
    return { allowed: false, reason: `A rationale note is required for ${from} -> ${to}.` };
  }
  if (rule.requiresLinkedConfirmation && !options?.hasLinkedConfirmation) {
    return {
      allowed: false,
      reason: `Linked field confirmation/verification is required for ${from} -> ${to}.`,
    };
  }
  return { allowed: true };
}
