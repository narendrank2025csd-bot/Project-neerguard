import { z } from 'zod';
import {
  ACCOUNT_STATUSES,
  SUPPORTED_LOCALES,
  USER_ROLES,
  type AccountStatus,
  type SupportedLocale,
  type UserRole,
} from './enums.ts';
import type { AccessScope, Permission } from './permissions.ts';

export const updatePreferencesSchema = z.strictObject({
  preferredLocale: z.enum(SUPPORTED_LOCALES),
});

export const approveUserSchema = z.strictObject({
  role: z.enum(USER_ROLES),
  departmentId: z.string().uuid().nullable().optional(),
  districtIds: z.array(z.string().uuid()).max(50).optional().default([]),
  zoneIds: z.array(z.string().uuid()).max(200).optional().default([]),
  reason: z.string().trim().min(3).max(500).optional(),
});

export const rejectOrSuspendUserSchema = z.strictObject({
  reason: z.string().trim().min(3).max(500),
});

export const updateUserAccessSchema = z.strictObject({
  role: z.enum(USER_ROLES),
  status: z.enum(ACCOUNT_STATUSES),
  departmentId: z.string().uuid().nullable().optional(),
  districtIds: z.array(z.string().uuid()).max(50).optional(),
  zoneIds: z.array(z.string().uuid()).max(200).optional(),
  reason: z.string().trim().min(3).max(500),
});

export const registerSessionMetadataSchema = z.strictObject({
  fullName: z.string().trim().min(2).max(120).optional(),
  preferredLocale: z.enum(SUPPORTED_LOCALES).optional(),
});

export interface AuthenticatedUserDto {
  id: string;
  email: string;
  fullName: string;
  role: UserRole | null;
  status: AccountStatus;
  departmentId: string | null;
  preferredLocale: SupportedLocale;
  permissions: readonly Permission[];
  scope: AccessScope;
  approvedAt: string | null;
  lastLoginAt: string | null;
}

export interface AdminUserSummaryDto {
  id: string;
  email: string;
  fullName: string;
  role: UserRole | null;
  status: AccountStatus;
  departmentId: string | null;
  districtIds: string[];
  zoneIds: string[];
  createdAt: string;
  approvedAt: string | null;
  lastLoginAt: string | null;
}

export const ADMIN_USER_LIST_QUERY_SCHEMA = z.strictObject({
  status: z.enum(ACCOUNT_STATUSES).optional(),
  role: z.enum(USER_ROLES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
