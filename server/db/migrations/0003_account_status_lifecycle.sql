-- =============================================================================
-- PROJECT NEERGUARD — Migration 0003: Align Account Status Lifecycle
--
-- Aligns PostgreSQL `account_status` enum with Stage 4 specification:
--   PENDING_APPROVAL | APPROVED | REJECTED | SUSPENDED
--
-- Uses native PostgreSQL RENAME VALUE (zero table rewrite on PG 10+).
-- =============================================================================

ALTER TYPE account_status RENAME VALUE 'ACTIVE' TO 'APPROVED';
ALTER TYPE account_status RENAME VALUE 'REVOKED' TO 'REJECTED';
