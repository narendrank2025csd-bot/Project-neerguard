import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  accountStatusEnum,
  supportedLocaleEnum,
  userRoleEnum,
} from './enums.ts';
import { districts, utilities } from './jurisdiction.ts';
import { distributionZones } from './infrastructure.ts';

export const departments = pgTable(
  'departments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameTa: text('name_ta').notNull(),
    utilityId: uuid('utility_id').references(() => utilities.id, { onDelete: 'restrict' }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_departments_utility').on(table.utilityId)],
);

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    firebaseUid: text('firebase_uid').notNull().unique(),
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull(),
    // Nullable while status is PENDING_APPROVAL so unapproved accounts hold zero privileges
    role: userRoleEnum('role'),
    status: accountStatusEnum('status').notNull().default('PENDING_APPROVAL'),
    departmentId: uuid('department_id').references(() => departments.id, {
      onDelete: 'set null',
    }),
    preferredLocale: supportedLocaleEnum('preferred_locale').notNull().default('en'),
    phone: text('phone'),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_users_status_role').on(table.status, table.role)],
);

/**
 * Grants district-level access scope (e.g. Government Administrators or regional reviewers).
 */
export const userDistrictAssignments = pgTable(
  'user_district_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    districtId: uuid('district_id')
      .notNull()
      .references(() => districts.id, { onDelete: 'restrict' }),
    assignedBy: uuid('assigned_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_user_district_assignment').on(table.userId, table.districtId),
    index('idx_user_district_assignments_district').on(table.districtId),
  ],
);

/**
 * Grants DMA / distribution zone access scope (e.g. Engineers and Field Officers).
 */
export const userZoneAssignments = pgTable(
  'user_zone_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    zoneId: uuid('zone_id')
      .notNull()
      .references(() => distributionZones.id, { onDelete: 'restrict' }),
    assignedBy: uuid('assigned_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_user_zone_assignment').on(table.userId, table.zoneId),
    index('idx_user_zone_assignments_zone').on(table.zoneId),
  ],
);
