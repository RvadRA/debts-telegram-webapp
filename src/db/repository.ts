import { and, desc, eq, gt, ilike, inArray, isNull, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  appConfig,
  authSessions,
  botAuthRequests,
  debtAdditions,
  debts,
  loginCodes,
  owners,
  repayments,
  settings,
  users,
} from './schema.ts';

export interface OwnerRecord {
  telegramId: number;
  name: string;
  phone: string | null;
  username: string | null;
  role: string;
  createdAt: Date;
}

export interface RepaymentDTO {
  id: string;
  debtId: string;
  amount: number;
  date: string;
  note?: string;
  recordedBy?: number | null;
  recordedByName?: string;
  createdAt: string;
}

export interface DebtAdditionDTO {
  id: string;
  debtId: string;
  amount: number;
  date: string;
  note?: string;
  receiptFileId?: string;
  recordedBy?: number | null;
  recordedByName?: string;
  createdAt: string;
}

export interface DebtDTO {
  id: string;
  name: string;
  phone: string;
  amount: number;
  paidAmount: number;
  currency: string;
  dueDate: string;
  startDate: string;
  type: 'i_lent' | 'i_borrowed';
  direction: 'lent' | 'borrowed';
  receiptFileId?: string;
  receiptCaption?: string;
  notes?: string;
  repayments: RepaymentDTO[];
  additions: DebtAdditionDTO[];
  isSettled: boolean;
  status: 'active' | 'paid';
  settledDate?: string;
  isRecurring: boolean;
  recurringInterval?: 'monthly' | 'weekly';
  recurringDayOfMonth?: number;
  reminder24hSent: boolean;
  reminderDueDaySent: boolean;
  debtorTelegramId?: string;
  createdBy?: number | null;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleSettingsDTO {
  ownerId: number;
  frequency: 'daily' | 'weekly' | 'off';
  time: string;
  includeSettled: boolean;
  lastSentDate?: string | null;
  remindersEnabled: boolean;
}

let initialOwnersSynced = false;

/**
 * Ensures INITIAL_OWNER_IDS from environment variables are always present in PostgreSQL `owners`.
 * Executed lazily on first DB access (no eager startup probe).
 */
export async function syncInitialOwnersIfNeeded(): Promise<void> {
  if (initialOwnersSynced) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "debt_additions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "debt_id" uuid NOT NULL REFERENCES "debts"("id") ON DELETE CASCADE,
        "amount" numeric(14, 2) NOT NULL,
        "note" text,
        "receipt_file_id" text,
        "recorded_by" bigint,
        "created_at" timestamp DEFAULT now() NOT NULL
      );
    `);
  } catch (err) {
    console.warn('Warning ensuring debt_additions table:', err);
  }

  const rawIds = process.env.INITIAL_OWNER_IDS || '';
  const ids = rawIds
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^\d+$/.test(s))
    .map((s) => Number(s));

  if (ids.length === 0) {
    initialOwnersSynced = true;
    return;
  }

  try {
    for (let i = 0; i < ids.length; i++) {
      const tid = ids[i];
      await db
        .insert(owners)
        .values({
          telegramId: tid,
          name: i === 0 ? 'Владелец №1' : `Владелец №${i + 1}`,
          role: 'owner',
        })
        .onConflictDoNothing({ target: owners.telegramId });
    }
    initialOwnersSynced = true;
  } catch (error) {
    console.error('Failed to sync INITIAL_OWNER_IDS:', error);
    // Keep initialOwnersSynced false so next request can retry
  }
}

export async function getAllOwners(): Promise<OwnerRecord[]> {
  try {
    await syncInitialOwnersIfNeeded();
    return await db.select().from(owners).orderBy(owners.createdAt);
  } catch (error) {
    console.error('Database error in getAllOwners:', error);
    throw new Error('Не удалось загрузить список владельцев.', { cause: error });
  }
}

export async function getOwnerByTelegramId(telegramId: number): Promise<OwnerRecord | null> {
  try {
    await syncInitialOwnersIfNeeded();
    const rows = await db
      .select()
      .from(owners)
      .where(eq(owners.telegramId, telegramId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database error in getOwnerByTelegramId:', error);
    throw new Error('Не удалось проверить доступ владельца.', { cause: error });
  }
}

export async function upsertOwner(input: {
  telegramId: number;
  name: string;
  phone?: string | null;
  username?: string | null;
  role?: string;
}): Promise<OwnerRecord> {
  try {
    await syncInitialOwnersIfNeeded();
    const cleanPhone =
      input.phone !== undefined ? (input.phone ? input.phone.trim() : null) : undefined;
    const result = await db
      .insert(owners)
      .values({
        telegramId: input.telegramId,
        name: input.name.trim() || 'Владелец',
        phone: cleanPhone ?? null,
        username: input.username ?? null,
        role: input.role || 'owner',
      })
      .onConflictDoUpdate({
        target: owners.telegramId,
        set: {
          name: input.name.trim() || 'Владелец',
          ...(cleanPhone !== undefined ? { phone: cleanPhone } : {}),
          ...(input.username !== undefined ? { username: input.username } : {}),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database error in upsertOwner:', error);
    throw new Error('Не удалось сохранить владельца.', { cause: error });
  }
}

export async function findOwnerByPhoneOrTelegramId(
  identifier: string
): Promise<OwnerRecord | null> {
  const raw = identifier.trim();
  if (!raw) return null;

  await syncInitialOwnersIfNeeded();
  const all = await db.select().from(owners).orderBy(owners.createdAt);

  // 1. Direct numeric Telegram ID match
  if (/^\d{5,16}$/.test(raw)) {
    const tid = Number(raw);
    const byId = all.find((o) => Number(o.telegramId) === tid);
    if (byId) return byId;
  }

  // 2. Normalized phone digits match (matches full digits or last 9 digits)
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 7) {
    const byPhone = all.find((o) => {
      const storedDigits = (o.phone || '').replace(/\D/g, '');
      if (!storedDigits) return false;
      if (storedDigits === digits) return true;
      if (digits.length >= 9 && storedDigits.length >= 9) {
        return storedDigits.slice(-9) === digits.slice(-9);
      }
      return false;
    });
    if (byPhone) return byPhone;
  }

  return null;
}

export async function removeOwnerByTelegramId(telegramId: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(owners)
      .where(eq(owners.telegramId, telegramId))
      .returning();
    return deleted.length > 0;
  } catch (error) {
    console.error('Database error in removeOwnerByTelegramId:', error);
    throw new Error('Не удалось удалить владельца.', { cause: error });
  }
}

export async function getOrCreateFirebaseUser(uid: string, email: string, name?: string) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email: email.toLowerCase(),
        name: name || email.split('@')[0],
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: email.toLowerCase(),
          ...(name ? { name } : {}),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database error in getOrCreateFirebaseUser:', error);
    throw new Error('Не удалось синхронизировать профиль пользователя.', { cause: error });
  }
}

export async function getAllFirebaseUsersCount(): Promise<number> {
  try {
    const rows = await db.select({ uid: users.uid }).from(users);
    return rows.length;
  } catch (error) {
    console.error('Database error in getAllFirebaseUsersCount:', error);
    throw new Error('Не удалось проверить список администраторов.', { cause: error });
  }
}

function formatDateOnly(date: Date | null | undefined): string {
  if (!date) {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().split('T')[0];
  }
  return new Date(date).toISOString().split('T')[0];
}

function buildOwnerNameMap(ownerRows: OwnerRecord[]): Map<number, string> {
  const map = new Map<number, string>();
  for (const o of ownerRows) {
    map.set(o.telegramId, o.name);
  }
  return map;
}

export async function getAllDebtsWithRepayments(): Promise<DebtDTO[]> {
  try {
    await syncInitialOwnersIfNeeded();
    const [debtRows, repaymentRows, additionRows, ownerRows] = await Promise.all([
      db.select().from(debts).orderBy(desc(debts.createdAt)),
      db.select().from(repayments).orderBy(desc(repayments.createdAt)),
      db.select().from(debtAdditions).orderBy(desc(debtAdditions.createdAt)),
      db.select().from(owners),
    ]);

    const ownerMap = buildOwnerNameMap(ownerRows);
    const repByDebt = new Map<string, RepaymentDTO[]>();
    const addByDebt = new Map<string, DebtAdditionDTO[]>();

    for (const r of repaymentRows) {
      const list = repByDebt.get(r.debtId) || [];
      list.push({
        id: r.id,
        debtId: r.debtId,
        amount: Number(r.amount),
        date: formatDateOnly(r.createdAt),
        note: r.note || undefined,
        recordedBy: r.recordedBy,
        recordedByName: r.recordedBy ? ownerMap.get(r.recordedBy) || `ID ${r.recordedBy}` : undefined,
        createdAt: r.createdAt.toISOString(),
      });
      repByDebt.set(r.debtId, list);
    }

    for (const a of additionRows) {
      const list = addByDebt.get(a.debtId) || [];
      list.push({
        id: a.id,
        debtId: a.debtId,
        amount: Number(a.amount),
        date: formatDateOnly(a.createdAt),
        note: a.note || undefined,
        receiptFileId: a.receiptFileId || undefined,
        recordedBy: a.recordedBy,
        recordedByName: a.recordedBy ? ownerMap.get(a.recordedBy) || `ID ${a.recordedBy}` : undefined,
        createdAt: a.createdAt.toISOString(),
      });
      addByDebt.set(a.debtId, list);
    }

    return debtRows.map((d) => {
      const direction: 'lent' | 'borrowed' = d.direction === 'borrowed' ? 'borrowed' : 'lent';
      const isSettled = d.status === 'paid';
      const totalAmountNum = Number(d.totalAmount);
      const recordedAdditions = [...(addByDebt.get(d.id) || [])];
      const recordedSum = recordedAdditions.reduce((sum, item) => sum + item.amount, 0);

      // If debt was created or topped up before debt_additions table existed, include the initial/base entry
      if (totalAmountNum - recordedSum > 0.005) {
        const baseAmount = Math.round((totalAmountNum - recordedSum) * 100) / 100;
        recordedAdditions.push({
          id: `init-${d.id}`,
          debtId: d.id,
          amount: baseAmount,
          date: formatDateOnly(d.startDate || d.createdAt),
          note:
            recordedAdditions.length === 0
              ? d.notes || 'Первоначальная запись долга'
              : 'Начальная сумма долга',
          receiptFileId: recordedAdditions.length === 0 ? d.receiptFileId || undefined : undefined,
          recordedBy: d.createdBy,
          recordedByName: d.createdBy ? ownerMap.get(d.createdBy) || `ID ${d.createdBy}` : undefined,
          createdAt: d.createdAt.toISOString(),
        });
      }

      return {
        id: d.id,
        name: d.debtorName,
        phone: d.phone || '',
        amount: totalAmountNum,
        paidAmount: Number(d.paidAmount),
        currency: d.currency || 'RUB',
        dueDate: formatDateOnly(d.dueDate),
        startDate: formatDateOnly(d.startDate),
        type: direction === 'lent' ? 'i_lent' : 'i_borrowed',
        direction,
        receiptFileId: d.receiptFileId || undefined,
        receiptCaption: d.receiptCaption || undefined,
        notes: d.notes || undefined,
        repayments: repByDebt.get(d.id) || [],
        additions: recordedAdditions,
        isSettled,
        status: isSettled ? 'paid' : 'active',
        settledDate: d.settledAt ? d.settledAt.toISOString() : undefined,
        isRecurring: d.isRecurring,
        recurringInterval:
          d.recurringInterval === 'weekly' || d.recurringInterval === 'monthly'
            ? d.recurringInterval
            : undefined,
        recurringDayOfMonth: d.recurringDayOfMonth ?? undefined,
        reminder24hSent: d.reminder24hSent,
        reminderDueDaySent: d.reminderDueDaySent,
        debtorTelegramId: d.debtorTelegramId || undefined,
        createdBy: d.createdBy,
        createdByName: d.createdBy ? ownerMap.get(d.createdBy) || `ID ${d.createdBy}` : undefined,
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
      };
    });
  } catch (error) {
    console.error('Database error in getAllDebtsWithRepayments:', error);
    throw new Error('Не удалось загрузить список долгов.', { cause: error });
  }
}

export async function getDebtById(debtId: string): Promise<DebtDTO | null> {
  const all = await getAllDebtsWithRepayments();
  return all.find((d) => d.id === debtId) ?? null;
}

export async function createDebtRecord(input: {
  debtorName: string;
  phone?: string;
  direction: 'lent' | 'borrowed';
  totalAmount: number;
  currency?: string;
  dueDate?: Date | string | null;
  startDate?: Date | string | null;
  isRecurring?: boolean;
  recurringInterval?: string | null;
  recurringDayOfMonth?: number | null;
  notes?: string | null;
  receiptFileId?: string | null;
  receiptCaption?: string | null;
  debtorTelegramId?: string | null;
  createdBy?: number | null;
}): Promise<DebtDTO> {
  try {
    await syncInitialOwnersIfNeeded();
    const due = input.dueDate ? new Date(input.dueDate) : new Date(Date.now() + 7 * 86400000);
    const start = input.startDate ? new Date(input.startDate) : new Date();

    const inserted = await db
      .insert(debts)
      .values({
        debtorName: input.debtorName.trim(),
        phone: input.phone?.trim() || null,
        direction: input.direction,
        totalAmount: input.totalAmount.toFixed(2),
        paidAmount: '0.00',
        currency: input.currency || 'RUB',
        dueDate: Number.isNaN(due.getTime()) ? new Date(Date.now() + 7 * 86400000) : due,
        startDate: Number.isNaN(start.getTime()) ? new Date() : start,
        isRecurring: Boolean(input.isRecurring),
        recurringInterval: input.isRecurring ? input.recurringInterval || 'monthly' : null,
        recurringDayOfMonth: input.isRecurring ? input.recurringDayOfMonth || 1 : null,
        notes: input.notes?.trim() || null,
        receiptFileId: input.receiptFileId || null,
        receiptCaption: input.receiptCaption?.trim() || null,
        debtorTelegramId: input.debtorTelegramId?.trim() || null,
        status: 'active',
        createdBy: input.createdBy ?? null,
      })
      .returning();

    await db.insert(debtAdditions).values({
      debtId: inserted[0].id,
      amount: input.totalAmount.toFixed(2),
      note: input.notes?.trim() || 'Первоначальная запись долга',
      receiptFileId: input.receiptFileId || null,
      recordedBy: input.createdBy ?? null,
    });

    const dto = await getDebtById(inserted[0].id);
    if (!dto) {
      throw new Error('Запись создана, но не найдена');
    }
    return dto;
  } catch (error) {
    console.error('Database error in createDebtRecord:', error);
    throw new Error('Не удалось создать запись о долге.', { cause: error });
  }
}

export async function updateDebtRecord(
  debtId: string,
  input: {
    debtorName?: string;
    phone?: string;
    direction?: 'lent' | 'borrowed';
    totalAmount?: number;
    currency?: string;
    dueDate?: string | Date;
    startDate?: string | Date;
    isRecurring?: boolean;
    recurringInterval?: string | null;
    recurringDayOfMonth?: number | null;
    notes?: string | null;
    receiptFileId?: string | null;
    receiptCaption?: string | null;
    debtorTelegramId?: string | null;
    status?: 'active' | 'paid';
    reminder24hSent?: boolean;
    reminderDueDaySent?: boolean;
  }
): Promise<DebtDTO | null> {
  try {
    const existing = await db.select().from(debts).where(eq(debts.id, debtId)).limit(1);
    if (existing.length === 0) return null;

    const patch: Partial<typeof debts.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (input.debtorName !== undefined) patch.debtorName = input.debtorName.trim();
    if (input.phone !== undefined) patch.phone = input.phone.trim() || null;
    if (input.direction !== undefined) patch.direction = input.direction;
    if (input.totalAmount !== undefined) patch.totalAmount = input.totalAmount.toFixed(2);
    if (input.currency !== undefined) patch.currency = input.currency;
    if (input.dueDate !== undefined) patch.dueDate = new Date(input.dueDate);
    if (input.startDate !== undefined) patch.startDate = new Date(input.startDate);
    if (input.isRecurring !== undefined) patch.isRecurring = input.isRecurring;
    if (input.recurringInterval !== undefined) patch.recurringInterval = input.recurringInterval;
    if (input.recurringDayOfMonth !== undefined) patch.recurringDayOfMonth = input.recurringDayOfMonth;
    if (input.notes !== undefined) patch.notes = input.notes?.trim() || null;
    if (input.receiptFileId !== undefined) patch.receiptFileId = input.receiptFileId || null;
    if (input.receiptCaption !== undefined) patch.receiptCaption = input.receiptCaption?.trim() || null;
    if (input.debtorTelegramId !== undefined) patch.debtorTelegramId = input.debtorTelegramId?.trim() || null;
    if (input.reminder24hSent !== undefined) patch.reminder24hSent = input.reminder24hSent;
    if (input.reminderDueDaySent !== undefined) patch.reminderDueDaySent = input.reminderDueDaySent;
    if (input.status !== undefined) {
      patch.status = input.status;
      patch.settledAt = input.status === 'paid' ? new Date() : null;
    }

    await db.update(debts).set(patch).where(eq(debts.id, debtId));
    return await getDebtById(debtId);
  } catch (error) {
    console.error('Database error in updateDebtRecord:', error);
    throw new Error('Не удалось обновить запись о долге.', { cause: error });
  }
}

export async function deleteDebtRecord(debtId: string): Promise<boolean> {
  try {
    const deleted = await db.delete(debts).where(eq(debts.id, debtId)).returning();
    return deleted.length > 0;
  } catch (error) {
    console.error('Database error in deleteDebtRecord:', error);
    throw new Error('Не удалось удалить запись о долге.', { cause: error });
  }
}

export async function increaseDebtAmount(
  debtId: string,
  addAmount: number,
  note?: string,
  options?: {
    recordedBy?: number | null;
    receiptFileId?: string | null;
    date?: string | Date;
  }
): Promise<DebtDTO | null> {
  try {
    await syncInitialOwnersIfNeeded();
    const existingRows = await db.select().from(debts).where(eq(debts.id, debtId)).limit(1);
    const existing = existingRows[0];
    if (!existing) return null;

    const newTotal = Number(existing.totalAmount) + addAmount;
    const paid = Number(existing.paidAmount);

    let customCreatedAt = new Date();
    if (options?.date) {
      const parsedDate = new Date(options.date);
      if (!Number.isNaN(parsedDate.getTime())) {
        customCreatedAt = parsedDate;
      }
    }

    await db.insert(debtAdditions).values({
      debtId,
      amount: addAmount.toFixed(2),
      note: note?.trim() || null,
      receiptFileId: options?.receiptFileId || null,
      recordedBy: options?.recordedBy ?? existing.createdBy ?? null,
      createdAt: customCreatedAt,
    });

    await db
      .update(debts)
      .set({
        totalAmount: newTotal.toFixed(2),
        ...(options?.receiptFileId && !existing.receiptFileId
          ? { receiptFileId: options.receiptFileId }
          : {}),
        status: newTotal > paid ? 'active' : 'paid',
        settledAt: newTotal > paid ? null : existing.settledAt,
        updatedAt: new Date(),
      })
      .where(eq(debts.id, debtId));

    return await getDebtById(debtId);
  } catch (error) {
    console.error('Database error in increaseDebtAmount:', error);
    throw new Error('Не удалось увеличить сумму долга.', { cause: error });
  }
}

export async function recordRepayment(input: {
  debtId: string;
  amount: number;
  note?: string;
  recordedBy?: number | null;
}): Promise<DebtDTO | null> {
  try {
    const existingRows = await db.select().from(debts).where(eq(debts.id, input.debtId)).limit(1);
    const existing = existingRows[0];
    if (!existing) return null;

    await db.insert(repayments).values({
      debtId: input.debtId,
      amount: input.amount.toFixed(2),
      note: input.note?.trim() || null,
      recordedBy: input.recordedBy ?? null,
    });

    const allReps = await db
      .select({ amount: repayments.amount })
      .from(repayments)
      .where(eq(repayments.debtId, input.debtId));

    const totalPaid = allReps.reduce((sum, r) => sum + Number(r.amount), 0);
    const totalDebt = Number(existing.totalAmount);
    const isNowPaid = totalPaid >= totalDebt;

    await db
      .update(debts)
      .set({
        paidAmount: totalPaid.toFixed(2),
        status: isNowPaid ? 'paid' : 'active',
        settledAt: isNowPaid ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(debts.id, input.debtId));

    return await getDebtById(input.debtId);
  } catch (error) {
    console.error('Database error in recordRepayment:', error);
    throw new Error('Не удалось записать погашение.', { cause: error });
  }
}

/**
 * Smart fuzzy search in active debts by debtor name (case-insensitive ILIKE + token matching).
 */
export async function findActiveDebtByName(queryName: string): Promise<DebtDTO | null> {
  try {
    const clean = queryName.trim();
    if (!clean) return null;

    // 1. Direct case-insensitive ILIKE match
    const directMatches = await db
      .select()
      .from(debts)
      .where(and(eq(debts.status, 'active'), ilike(debts.debtorName, `%${clean}%`)))
      .orderBy(desc(debts.updatedAt))
      .limit(1);

    if (directMatches[0]) {
      return await getDebtById(directMatches[0].id);
    }

    // 2. Fallback: match by first 3+ characters prefix or reverse inclusion
    const lower = clean.toLowerCase();
    const activeDebts = await db
      .select()
      .from(debts)
      .where(eq(debts.status, 'active'))
      .orderBy(desc(debts.updatedAt));

    const firstToken = lower.split(/\s+/)[0];
    const fuzzy = activeDebts.find((d) => {
      const dbName = d.debtorName.toLowerCase();
      if (dbName.includes(firstToken) || lower.includes(dbName)) return true;
      if (firstToken.length >= 4 && dbName.startsWith(firstToken.slice(0, 4))) return true;
      return false;
    });

    if (fuzzy) {
      return await getDebtById(fuzzy.id);
    }
    return null;
  } catch (error) {
    console.error('Database error in findActiveDebtByName:', error);
    throw new Error('Не удалось выполнить поиск клиента.', { cause: error });
  }
}

export async function getOwnerSettings(ownerId: number): Promise<ScheduleSettingsDTO> {
  try {
    const rows = await db
      .select()
      .from(settings)
      .where(eq(settings.ownerId, ownerId))
      .limit(1);

    if (rows[0]) {
      const r = rows[0];
      return {
        ownerId: r.ownerId,
        frequency:
          r.scheduleType === 'daily' || r.scheduleType === 'weekly' ? r.scheduleType : 'off',
        time: r.scheduleTime || '09:00',
        includeSettled: r.includeSettled,
        lastSentDate: r.lastSentDate,
        remindersEnabled: r.remindersEnabled,
      };
    }

    return {
      ownerId,
      frequency: 'off',
      time: '09:00',
      includeSettled: false,
      lastSentDate: null,
      remindersEnabled: true,
    };
  } catch (error) {
    console.error('Database error in getOwnerSettings:', error);
    throw new Error('Не удалось загрузить настройки расписания.', { cause: error });
  }
}

export async function getAllSettings(): Promise<ScheduleSettingsDTO[]> {
  try {
    const rows = await db.select().from(settings);
    return rows.map((r) => ({
      ownerId: r.ownerId,
      frequency:
        r.scheduleType === 'daily' || r.scheduleType === 'weekly' ? r.scheduleType : 'off',
      time: r.scheduleTime || '09:00',
      includeSettled: r.includeSettled,
      lastSentDate: r.lastSentDate,
      remindersEnabled: r.remindersEnabled,
    }));
  } catch (error) {
    console.error('Database error in getAllSettings:', error);
    throw new Error('Не удалось загрузить настройки отчетов.', { cause: error });
  }
}

export async function upsertOwnerSettings(input: {
  ownerId: number;
  frequency?: 'daily' | 'weekly' | 'off';
  time?: string;
  includeSettled?: boolean;
  lastSentDate?: string | null;
  remindersEnabled?: boolean;
}): Promise<ScheduleSettingsDTO> {
  try {
    const current = await getOwnerSettings(input.ownerId);
    const nextFreq = input.frequency ?? current.frequency;
    const nextTime = input.time ?? current.time;
    const nextInclude = input.includeSettled ?? current.includeSettled;
    const nextLast = input.lastSentDate !== undefined ? input.lastSentDate : current.lastSentDate;
    const nextReminders = input.remindersEnabled ?? current.remindersEnabled;

    await db
      .insert(settings)
      .values({
        ownerId: input.ownerId,
        scheduleType: nextFreq,
        scheduleTime: nextTime,
        includeSettled: nextInclude,
        lastSentDate: nextLast ?? null,
        remindersEnabled: nextReminders,
      })
      .onConflictDoUpdate({
        target: settings.ownerId,
        set: {
          scheduleType: nextFreq,
          scheduleTime: nextTime,
          includeSettled: nextInclude,
          lastSentDate: nextLast ?? null,
          remindersEnabled: nextReminders,
        },
      });

    return await getOwnerSettings(input.ownerId);
  } catch (error) {
    console.error('Database error in upsertOwnerSettings:', error);
    throw new Error('Не удалось сохранить настройки расписания.', { cause: error });
  }
}

export async function getAppConfigValue(key: string): Promise<string | null> {
  try {
    const rows = await db
      .select({ value: appConfig.value })
      .from(appConfig)
      .where(eq(appConfig.key, key))
      .limit(1);
    return rows[0]?.value ?? null;
  } catch (error) {
    console.warn(`Database warning in getAppConfigValue(${key}):`, error);
    return null;
  }
}

export async function setAppConfigValue(key: string, value: string): Promise<void> {
  await db
    .insert(appConfig)
    .values({
      key,
      value,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: appConfig.key,
      set: {
        value,
        updatedAt: new Date(),
      },
    });
}

// --- Telegram 6-Digit OTP Login Codes & Bearer Sessions ---

export async function createLoginCodeRecord(input: {
  telegramId: number;
  codeSalt: string;
  codeHash: string;
  expiresAt: Date;
}) {
  const inserted = await db
    .insert(loginCodes)
    .values({
      telegramId: input.telegramId,
      codeSalt: input.codeSalt,
      codeHash: input.codeHash,
      attempts: 0,
      expiresAt: input.expiresAt,
    })
    .returning();
  return inserted[0];
}

export async function getLatestActiveLoginCode(telegramId: number) {
  const rows = await db
    .select()
    .from(loginCodes)
    .where(
      and(
        eq(loginCodes.telegramId, telegramId),
        isNull(loginCodes.usedAt),
        gt(loginCodes.expiresAt, new Date())
      )
    )
    .orderBy(desc(loginCodes.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function incrementLoginCodeAttempts(id: string, currentAttempts: number) {
  await db
    .update(loginCodes)
    .set({ attempts: currentAttempts + 1 })
    .where(eq(loginCodes.id, id));
}

export async function markLoginCodeUsed(id: string) {
  await db
    .update(loginCodes)
    .set({ usedAt: new Date() })
    .where(eq(loginCodes.id, id));
}

export async function createAuthSessionRecord(input: {
  telegramId: number;
  tokenHash: string;
  expiresAt: Date;
}) {
  const inserted = await db
    .insert(authSessions)
    .values({
      telegramId: input.telegramId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
    })
    .returning();
  return inserted[0];
}

export async function getOwnerBySessionTokenHash(tokenHash: string): Promise<OwnerRecord | null> {
  const sessions = await db
    .select()
    .from(authSessions)
    .where(and(eq(authSessions.tokenHash, tokenHash), gt(authSessions.expiresAt, new Date())))
    .limit(1);
  const session = sessions[0];
  if (!session) return null;
  return getOwnerByTelegramId(session.telegramId);
}

export async function deleteAuthSessionByTokenHash(tokenHash: string): Promise<void> {
  await db.delete(authSessions).where(eq(authSessions.tokenHash, tokenHash));
}

// --- Deep-Link Bot Auth Requests (One-Tap Start + Share Phone -> Auto-Login) ---

export async function createBotAuthRequest(input: { nonceHash: string; expiresAt: Date }) {
  const inserted = await db
    .insert(botAuthRequests)
    .values({
      nonceHash: input.nonceHash,
      status: 'pending',
      expiresAt: input.expiresAt,
    })
    .returning();
  return inserted[0];
}

export async function getBotAuthRequestByNonceHash(nonceHash: string) {
  const rows = await db
    .select()
    .from(botAuthRequests)
    .where(
      and(eq(botAuthRequests.nonceHash, nonceHash), gt(botAuthRequests.expiresAt, new Date()))
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function updateBotAuthRequest(
  id: string,
  patch: { status: 'pending' | 'awaiting_phone' | 'approved' | 'consumed'; telegramId?: number }
) {
  const rows = await db
    .update(botAuthRequests)
    .set({
      status: patch.status,
      ...(patch.telegramId !== undefined ? { telegramId: patch.telegramId } : {}),
    })
    .where(eq(botAuthRequests.id, id))
    .returning();
  return rows[0] ?? null;
}

export async function getLatestPendingBotAuthForTelegramId(telegramId: number) {
  const rows = await db
    .select()
    .from(botAuthRequests)
    .where(
      and(
        eq(botAuthRequests.telegramId, telegramId),
        inArray(botAuthRequests.status, ['pending', 'awaiting_phone']),
        gt(botAuthRequests.expiresAt, new Date())
      )
    )
    .orderBy(desc(botAuthRequests.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function consumeApprovedBotAuthRequest(id: string) {
  const rows = await db
    .update(botAuthRequests)
    .set({ status: 'consumed' })
    .where(
      and(
        eq(botAuthRequests.id, id),
        eq(botAuthRequests.status, 'approved'),
        gt(botAuthRequests.expiresAt, new Date())
      )
    )
    .returning();
  return rows[0] ?? null;
}
