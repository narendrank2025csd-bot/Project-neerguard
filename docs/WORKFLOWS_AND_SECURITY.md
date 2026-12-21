# PROJECT NEERGUARD — Operational Workflows & Security Model (Stage 1 Final)

Canonical transitions are implemented in `shared/workflows.ts` and validated by unit tests.

## 1. Anomaly / Leakage Detection Workflow (`anomaly_events`)

| From Status | To Status | Authorised Roles | Condition / Audit |
|---|---|---|---|
| `NEW` | `UNDER_REVIEW` | `ENGINEER` | Zone-scoped |
| `NEW` | `FALSE_POSITIVE` | `ENGINEER` | Requires rationale note |
| `UNDER_REVIEW` | `ESCALATED_TO_INSPECTION` | `ENGINEER` | Links to created `inspections` row |
| `UNDER_REVIEW` | `METER_FAULT_SUSPECTED` | `ENGINEER` | Routes to meter calibration workflow |
| `UNDER_REVIEW` | `AUTHORIZED_UNMETERED` | `ENGINEER` | Reclassifies to `UAC` note |
| `UNDER_REVIEW` | `FALSE_POSITIVE` | `ENGINEER` | Requires rationale note |
| `ESCALATED_TO_INSPECTION` | `CONFIRMED_LEAK` | `ENGINEER` | **Requires explicit `confirmedObservationId` (`PHYSICAL_LEAKAGE`) on qualifying linked inspection** |
| `ESCALATED_TO_INSPECTION` | `AUTHORIZED_UNMETERED` | `ENGINEER` | Requires rationale note; blocked with `409 PRIOR_INSPECTION_MUST_CLOSE` if active inspection not released/closed |
| `ESCALATED_TO_INSPECTION` | `FALSE_POSITIVE` | `ENGINEER` | After field inspection rules out leak; rationale note required |
| `ESCALATED_TO_INSPECTION` | `METER_FAULT_SUSPECTED` | `ENGINEER` | Field team found faulty meter |
| `ESCALATED_TO_INSPECTION` | `UNDER_REVIEW` | `ENGINEER` | Requires rationale note; blocked with `409 PRIOR_INSPECTION_MUST_CLOSE` if prior inspection not closed/cancelled/released |
| `CONFIRMED_LEAK` | `UNDER_REVIEW` | `ENGINEER` | Requires rationale note; used by explicit overturn (`LEAKAGE_CONFIRMATION_OVERTURNED`) |
| `CONFIRMED_LEAK` | `RESOLVED` | `ENGINEER` | **Requires linked inspection in `VERIFIED` or `CLOSED` and zero unresolved post-confirmation conflicts (`409 UNRESOLVED_FIELD_CONFLICT`)** |
| `METER_FAULT_SUSPECTED` | `RESOLVED` | `ENGINEER` | Calibration/replacement note required |

**Post-Confirmation Conflict Rule (Stage 8):** `CONFIRMED_LEAK` is never auto-reversed. Any contradicting observation on the active confirmation's inspection with `(server_received_at, id) > (confirmedObs.server_received_at, confirmedObs.id)` and `observed_cause <> 'PHYSICAL_LEAKAGE'` generates a deterministic `conflictKey = SHA256("${anomalyId}:${confirmationAuditId}:${contestingObservationId}")` (lowercase hex) and must be resolved explicitly via `LEAKAGE_CONFIRMATION_REAFFIRMED` or `LEAKAGE_CONFIRMATION_OVERTURNED`. Confirming leakage atomically sets `is_field_verified = true` on the matching `PHYSICAL_LEAKAGE` assessment row (never touching unrelated causes and never fabricating missing rows); overturning clears `is_field_verified` while preserving the prior verification snapshot in immutable `audit_logs`.

**Stage 8 ↔ Stage 10 Concurrency Contract:** Both Stage 8 confirmation/triage/conflict transactions and future Stage 10 observation-write transactions acquire locks in identical order: `neerguard:leakage_case:<anomalyId>` advisory lock → `anomaly_events FOR UPDATE` → parent `inspections FOR UPDATE` → observation/domain writes → `neerguard:audit_logs_chain`. Rejected transitions emit `DENY` audit events outside the rolled-back domain transaction so domain state remains completely atomic while audit evidence is retained.

## 2. Inspection, Confirmation, Repair & Verification Workflow (`inspections`)

| From Status | To Status | Authorised Roles | Meaning |
|---|---|---|---|
| `OPEN` | `ASSIGNED` | `ENGINEER` | Field officer assigned with `dueAt` |
| `OPEN` | `CANCELLED` | `ENGINEER` | Duplicate or invalid work order |
| `ASSIGNED` | `IN_PROGRESS` | `FIELD_OFFICER` | Assigned officer begins field inspection |
| `ASSIGNED` | `ASSIGNED` | `ENGINEER` | Reassignment (increments `row_version`) |
| `IN_PROGRESS` | `CONFIRMED_LEAK` | `FIELD_OFFICER`, `ENGINEER` | On-site leakage confirmation recorded |
| `IN_PROGRESS` | `METER_FAULT_REFERRED` | `FIELD_OFFICER`, `ENGINEER` | Refer to metering team |
| `IN_PROGRESS` | `AUTHORIZED_UNMETERED` | `FIELD_OFFICER`, `ENGINEER` | Confirm authorized unbilled use |
| `IN_PROGRESS` | `FALSE_POSITIVE` | `FIELD_OFFICER`, `ENGINEER` | No leak/fault found on site |
| `CONFIRMED_LEAK` | `REPAIR_ASSIGNED` | `ENGINEER` | Assign repair crew / target SLA |
| `REPAIR_ASSIGNED` | `REPAIR_IN_PROGRESS` | `FIELD_OFFICER` | Active repair work started |
| `REPAIR_IN_PROGRESS` | `REPAIR_COMPLETED` | `FIELD_OFFICER` | Repair record submitted |
| `REPAIR_COMPLETED` | `PENDING_VERIFICATION` | `FIELD_OFFICER`, `ENGINEER` | Post-repair reading/photo submitted |
| `PENDING_VERIFICATION` | `VERIFIED` | `ENGINEER` | Independent engineer sign-off |
| `PENDING_VERIFICATION` | `VERIFICATION_REJECTED` | `ENGINEER` | Re-work required with reason |
| `VERIFICATION_REJECTED` | `REPAIR_IN_PROGRESS` | `FIELD_OFFICER` | Field crew resumes repair |
| `VERIFIED` | `CLOSED` | `ENGINEER`, `GOV_ADMIN` | Work order formally closed |
| `METER_FAULT_REFERRED` | `CLOSED` | `ENGINEER` | Meter fault resolved |
| `AUTHORIZED_UNMETERED` | `CLOSED` | `ENGINEER` | Documented and closed |
| `FALSE_POSITIVE` | `CLOSED` | `ENGINEER` | Verified non-issue closed |

**Self-Verification Guard:** An Engineer who personally logged a `REPAIR_COMPLETED` entry cannot approve their own `VERIFIED` transition (enforced at service layer).

## 3. Security Controls

1. **Authentication:** Firebase Authentication (`inMemoryPersistence` on client — tokens never written to `localStorage`/`sessionStorage`) + server-side `firebase-admin` `verifyIdToken()` (no client-trusted identity or role).
2. **Account Lifecycle Gate:** `PENDING_APPROVAL` → `APPROVED` | `REJECTED`; `APPROVED` → `SUSPENDED` → `APPROVED`. Only `APPROVED` users can access operational or admin endpoints. Initial `SYSTEM_ADMIN` comes strictly from server env `BOOTSTRAP_ADMIN_EMAILS` with `email_verified === true`.
3. **Strict Role Separation:** `SYSTEM_ADMIN` manages users, approvals, departments, settings, and audit logs — it does **not** automatically receive operational water-management permissions. `GOV_ADMIN` views statewide/assigned-district analytics and reports — it cannot approve users or modify roles.
4. **RBAC + Zone Isolation:** Role check + authoritative DB-resolved district/zone scope checks on every route (`requireDistrictAccess`, `requireZoneAccess`; fail-closed: empty assignment = zero access).
5. **IDOR & Privilege Escalation Prevention:** Never accept `role`, `status`, `createdBy`, or `tenantId` from untrusted client DTOs; reject unknown fields via Zod `z.strictObject()`. Self-approval, self-rejection, self-suspension, and self-demotion are blocked (`403 SELF_MODIFICATION_FORBIDDEN`).
6. **Gemini Isolation:** Server-side `@google/genai` only; read-only pre-scoped JSON context; zero database write tools; AI responses always labelled non-verified commentary.
7. **HTTP Hardening:** Helmet headers, strict CORS allowlist, JSON body size cap (`1mb`), per-IP/per-user rate limiting, sanitized JSON error envelopes with `requestId` (never leaking stack traces, SQL errors, or raw tokens).
8. **Audit Logging:** Append-only `audit_logs` on auth failures, session sync, logout, account approvals/rejections/suspensions, access updates, and `403` denials. Raw passwords and Bearer tokens are never logged.

## 4. Permission Matrix Summary (`shared/permissions.ts`)

- **`GOV_ADMIN`:** `command_centre:read`, `districts:compare`, `water_balance:read`, `leakage:read`, `predictive:read`, `gis:read`, `inspections:read`, `inspections:close`, `ai:query`, `reports:consolidated`
- **`ENGINEER`:** `water_balance:read/write`, `leakage:read/triage`, `predictive:read`, `gis:read`, `inspections:read/assign/verify/close`, `ai:query`, `reports:zone`
- **`FIELD_OFFICER`:** `inspections:read/execute`, `media:upload`, `ai:query`
- **`SYSTEM_ADMIN`:** `users:read/approve/manage_access`, `departments:manage`, `settings:manage`, `audit_logs:read`, `reports:audit_export`
