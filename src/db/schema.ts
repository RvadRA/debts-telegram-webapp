import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const owners = pgTable('owners', {
  telegramId: bigint('telegram_id', { mode: 'number' }).primaryKey(),
  name: text('name').notNull(),
  phone: text('phone'),
  username: text('username'),
  role: text('role').default('owner').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const debts = pgTable('debts', {
  id: uuid('id').defaultRandom().primaryKey(),
  debtorName: text('debtor_name').notNull(),
  phone: text('phone'),
  direction: text('direction').notNull(), // 'lent' | 'borrowed'
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
  paidAmount: numeric('paid_amount', { precision: 14, scale: 2 }).default('0').notNull(),
  currency: text('currency').default('RUB').notNull(),
  dueDate: timestamp('due_date'),
  startDate: timestamp('start_date').defaultNow().notNull(),
  isRecurring: boolean('is_recurring').default(false).notNull(),
  recurringInterval: text('recurring_interval'), // 'monthly' | 'weekly'
  recurringDayOfMonth: integer('recurring_day_of_month'),
  notes: text('notes'),
  receiptFileId: text('receipt_file_id'),
  receiptCaption: text('receipt_caption'),
  debtorTelegramId: text('debtor_telegram_id'),
  reminder24hSent: boolean('reminder_24h_sent').default(false).notNull(),
  reminderDueDaySent: boolean('reminder_due_day_sent').default(false).notNull(),
  status: text('status').default('active').notNull(), // 'active' | 'paid'
  settledAt: timestamp('settled_at'),
  createdBy: bigint('created_by', { mode: 'number' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const repayments = pgTable('repayments', {
  id: uuid('id').defaultRandom().primaryKey(),
  debtId: uuid('debt_id')
    .notNull()
    .references(() => debts.id, { onDelete: 'cascade' }),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  note: text('note'),
  recordedBy: bigint('recorded_by', { mode: 'number' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const debtAdditions = pgTable('debt_additions', {
  id: uuid('id').defaultRandom().primaryKey(),
  debtId: uuid('debt_id')
    .notNull()
    .references(() => debts.id, { onDelete: 'cascade' }),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  note: text('note'),
  receiptFileId: text('receipt_file_id'),
  recordedBy: bigint('recorded_by', { mode: 'number' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const settings = pgTable('settings', {
  ownerId: bigint('owner_id', { mode: 'number' }).primaryKey(),
  scheduleType: text('schedule_type').default('off').notNull(), // 'daily' | 'weekly' | 'off'
  scheduleTime: text('schedule_time').default('09:00').notNull(),
  includeSettled: boolean('include_settled').default(false).notNull(),
  lastSentDate: text('last_sent_date'),
  remindersEnabled: boolean('reminders_enabled').default(true).notNull(),
});

export const users = pgTable('users', {
  uid: text('uid').primaryKey(), // Firebase Auth UID
  email: text('email').notNull().unique(),
  name: text('name'),
  telegramId: bigint('telegram_id', { mode: 'number' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appConfig = pgTable('app_config', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const loginCodes = pgTable('login_codes', {
  id: uuid('id').defaultRandom().primaryKey(),
  telegramId: bigint('telegram_id', { mode: 'number' }).notNull(),
  codeSalt: text('code_salt').notNull(),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').default(0).notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const authSessions = pgTable('auth_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  telegramId: bigint('telegram_id', { mode: 'number' }).notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const botAuthRequests = pgTable('bot_auth_requests', {
  id: uuid('id').defaultRandom().primaryKey(),
  nonceHash: text('nonce_hash').notNull().unique(),
  status: text('status').default('pending').notNull(), // 'pending' | 'awaiting_phone' | 'approved' | 'consumed'
  telegramId: bigint('telegram_id', { mode: 'number' }),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const debtsRelations = relations(debts, ({ many }) => ({
  repayments: many(repayments),
  additions: many(debtAdditions),
}));

export const repaymentsRelations = relations(repayments, ({ one }) => ({
  debt: one(debts, {
    fields: [repayments.debtId],
    references: [debts.id],
  }),
}));

export const debtAdditionsRelations = relations(debtAdditions, ({ one }) => ({
  debt: one(debts, {
    fields: [debtAdditions.debtId],
    references: [debts.id],
  }),
}));
