# PROJECT NEERGUARD — API v1 Specification

Base path: `/api/v1`

## Response Envelopes

### Success
```json
{
  "data": {},
  "meta": {
    "requestId": "uuid",
    "generatedAt": "2026-12-20T00:00:00.000Z",
    "dataOrigin": "SYNTHETIC_DEMO",
    "pagination": { "page": 1, "limit": 25, "total": 100 }
  }
}
```

### Error
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Sanitized human-readable message",
    "requestId": "uuid",
    "details": []
  }
}
```

## Endpoints Implemented (Stages 2–6)

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/api/v1/health` | Public | Server liveness check (no external DB probe on boot) |
| `GET` | `/api/v1/meta/architecture` | Public | Module roadmap, runtime capability flags (no secrets), provenance enum definitions |
| `POST` | `/api/v1/auth/session` | Bearer token | Verify Firebase token and synchronize user profile |
| `GET` | `/api/v1/auth/me` | Bearer token | Fetch current authenticated profile & jurisdiction scope |
| `POST` | `/api/v1/auth/logout` | Bearer token | Record audit logout event |
| `GET` | `/api/v1/command-centre/districts` | `GOV_ADMIN` (`command_centre:read`) | Authorized district options for Command Centre filter |
| `GET` | `/api/v1/command-centre/overview` | `GOV_ADMIN` (`command_centre:read`) + district scope | Deterministic IWA-aligned KPIs, water-balance breakdown, trends, district comparisons, date-filtered anomalies, and current inspection lifecycle summaries |
| `GET` | `/api/v1/admin/users` | `SYSTEM_ADMIN` (`users:read`) | List user accounts with approval lifecycle status |
| `POST` | `/api/v1/admin/users/:id/approve` | `SYSTEM_ADMIN` (`users:approve`) | Approve pending account with role and jurisdiction scope |
| `GET` | `/api/v1/districts/:districtId/access-check` | `GOV_ADMIN` (`districts:compare`) + scope | Jurisdiction isolation verification endpoint |
| `GET` | `/api/v1/zones/:zoneId/access-check` | `water_balance:read` + zone scope | Zone isolation verification endpoint |

## Planned Endpoints (Stages 7–14)

- **Water Intelligence (Stage 7):** `GET /water-intelligence/overview`, `GET /water-intelligence/distribution`, `GET /water-intelligence/consumption`, `GET /water-intelligence/nrw`, `GET /water-intelligence/supply-demand`, `GET /water-intelligence/anomalies`, `GET /water-intelligence/data-quality`, `POST /water-intelligence/recompute`
- **Maintenance Management (Stage 10):** `GET/POST /inspections`, `PATCH /inspections/:id/assign`, `PATCH /inspections/:id/status`, `POST /inspections/:id/observations`, `POST /inspections/:id/media`, `GET /media/:id`, `POST /inspections/:id/repairs`, `POST /inspections/:id/verifications`
- **Predictive Analytics (Stage 11):** `GET /predictive/risk-scores`
- **Gemini AI Assistant (Stage 12):** `POST /ai/analyze`, `GET /ai/conversations`
- **Reports & Accountability (Stage 13):** `GET /reports/summary`, `POST /reports/export`
- **System Administration (Stage 14):** `GET /admin/users`, `PATCH /admin/users/:id/access`, `GET/POST/PATCH /admin/departments`, `GET/PATCH /admin/settings`, `GET /admin/audit-logs`

## Implemented Stage 8 Endpoints — Leakage Intelligence (`/api/v1/leakage`)

All Stage 8 write payloads use Zod `z.strictObject()` (rejecting untrusted fields such as `role`, `triagedBy`, `isFieldVerified`, `dataOrigin`, `batchId`, or `serverReceivedAt`). `FIELD_OFFICER` and `SYSTEM_ADMIN` receive `403`. `GOV_ADMIN` is strictly read-only.

| Method | Path | Access | Description |
|---|---|---|---|
| `GET` | `/api/v1/leakage/overview` | `leakage:read` | Scoped KPIs separating `MODEL_ESTIMATE` excess volume from Stage 7 `DERIVED_BALANCE` residual loss (`LI-PRIORITY-1.0.0`) |
| `GET` | `/api/v1/leakage/cases` | `leakage:read` | Filtered, sorted, paginated investigation queue (never mutates DB) |
| `GET` | `/api/v1/leakage/cases/:id` | `leakage:read` | Full case dossier: priority breakdown, balance/asset context, competing cause weights (`estimatedCauseWeightPct`), read-only Stage 10 inspections ordered by `server_received_at DESC, id DESC`, reconstructed conflicts, and audit timeline |
| `POST` | `/api/v1/leakage/ingest-signals` | `leakage:triage` | Idempotent ingestion from `WI-RULES-1.2.0` (`ON CONFLICT (dedup_key) DO NOTHING`), strictly excluding `FLOW_DECREASE` |
| `POST` | `/api/v1/leakage/cases/:id/triage` | `leakage:triage` | Optimistically locked FSM transitions (`expectedRowVersion`); confirming leakage requires explicit `confirmedObservationId` with `PHYSICAL_LEAKAGE` |
| `PUT` | `/api/v1/leakage/cases/:id/assessments` | `leakage:triage` | Replaces heuristic competing cause weights (must sum to `100 ± 0.01%`); locked after field verification (`409 ASSESSMENT_LOCKED_VERIFIED`) |
| `POST` | `/api/v1/leakage/cases/:id/escalate` | `leakage:triage` + `inspections:assign` | Narrow Stage 10 hand-off creating a minimal `OPEN` work order (`409 ACTIVE_INSPECTION_EXISTS` / `PRIOR_INSPECTION_MUST_CLOSE` if unclosed inspection exists) |
| `POST` | `/api/v1/leakage/cases/:id/reaffirm-confirmation` | `leakage:triage` | Appends `LEAKAGE_CONFIRMATION_REAFFIRMED` resolving specified `conflictKeysResolved` for the active confirmation cycle |
| `POST` | `/api/v1/leakage/cases/:id/overturn-confirmation` | `leakage:triage` | Appends `LEAKAGE_CONFIRMATION_OVERTURNED` and transitions `CONFIRMED_LEAK → UNDER_REVIEW` |
| `POST` | `/api/v1/leakage/recompute-priority` | `leakage:triage` | Deterministically recomputes `LI-PRIORITY-1.0.0` scores and factor breakdowns |
| `POST` | `/api/v1/leakage/reconcile-conflicts` | `leakage:triage` | Scans `CONFIRMED_LEAK` cases and logs `LEAKAGE_CONFIRMATION_CONTESTED` for newly detected contradictions without auto-reversing status |
