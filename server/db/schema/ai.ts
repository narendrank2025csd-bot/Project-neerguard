import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { aiMessageRoleEnum } from './enums.ts';
import { users } from './identity.ts';

export const aiConversations = pgTable(
  'ai_conversations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    // Captures the RBAC district/zone filter in effect when the conversation was created
    scopeContextJson: jsonb('scope_context_json').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_ai_conversations_user').on(table.userId, table.createdAt)],
);

export const aiMessages = pgTable(
  'ai_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => aiConversations.id, { onDelete: 'cascade' }),
    role: aiMessageRoleEnum('role').notNull(),
    content: text('content').notNull(),
    modelName: text('model_name'),
    disclaimerShown: boolean('disclaimer_shown').notNull().default(true),
    containsSyntheticData: boolean('contains_synthetic_data').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_ai_messages_conversation').on(table.conversationId, table.createdAt)],
);

export const aiCitations = pgTable(
  'ai_citations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messageId: uuid('message_id')
      .notNull()
      .references(() => aiMessages.id, { onDelete: 'cascade' }),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    metricSnapshotJson: jsonb('metric_snapshot_json').$type<Record<string, unknown>>().notNull(),
  },
  (table) => [index('idx_ai_citations_message').on(table.messageId)],
);
