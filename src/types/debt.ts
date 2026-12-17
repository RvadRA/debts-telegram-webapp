export type DebtType = 'i_lent' | 'i_borrowed'; // 'i_lent' = Клиенты (Мне должны), 'i_borrowed' = Поставщики (Я должен)

export type Currency = 'RUB' | 'USD' | 'EUR' | 'UZS' | 'KZT' | 'BYN' | 'UAH';

export interface CurrencyConfig {
  code: Currency;
  symbol: string;
  label: string;
  flag: string;
}

export interface Repayment {
  id: string;
  debtId?: string;
  amount: number;
  date: string; // ISO date YYYY-MM-DD
  note?: string;
  recordedBy?: number | null;
  recordedByName?: string;
  createdAt: string;
}

export interface DebtAddition {
  id: string;
  debtId?: string;
  amount: number;
  date: string; // ISO date YYYY-MM-DD
  note?: string;
  receiptFileId?: string;
  recordedBy?: number | null;
  recordedByName?: string;
  createdAt: string;
}

export interface Debt {
  id: string;
  name: string;
  phone: string;
  amount: number;
  paidAmount?: number;
  currency: Currency;
  dueDate: string; // YYYY-MM-DD
  startDate: string; // YYYY-MM-DD
  type: DebtType;
  direction?: 'lent' | 'borrowed';
  receiptPhoto?: string; // Legacy fallback preview URL if needed
  receiptFileId?: string; // Telegram file_id stored in PostgreSQL
  receiptCaption?: string;
  notes?: string;
  repayments: Repayment[];
  additions?: DebtAddition[];
  isSettled: boolean;
  status?: 'active' | 'paid';
  settledDate?: string;
  isRecurring?: boolean;
  recurringInterval?: 'monthly' | 'weekly';
  recurringDayOfMonth?: number;
  reminder24hSent?: boolean;
  reminderDueDaySent?: boolean;
  debtorTelegramId?: string;
  createdBy?: number | null;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TelegramWebAppUser {
  id?: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
}

export type DebtDirectionTab = 'i_lent' | 'i_borrowed';
export type DebtStatusFilter = 'all' | 'overdue' | 'urgent' | 'settled';
export type DebtFilterTab = 'all' | 'i_lent' | 'i_borrowed' | 'recurring' | 'urgent' | 'overdue' | 'settled';

export type DebtSortOption = 'dueDateAsc' | 'dueDateDesc' | 'amountDesc' | 'amountAsc' | 'createdAtDesc';

export interface BotConfig {
  botToken?: string;
  chatId: string;
  autoSendIOU: boolean;
  botUsername?: string;
  reportFrequency?: 'daily' | 'weekly' | 'off';
  reportTime?: string;
  lastReportSent?: string;
  autoRemind24h?: boolean;
  autoRemindDueDay?: boolean;
}

export type ReportFrequency = 'daily' | 'weekly' | 'off';

export interface ReportScheduleConfig {
  frequency: ReportFrequency;
  chatId: string;
  time: string;
  includeSettled: boolean;
  lastSent?: string;
  autoRemind24h?: boolean;
  autoRemindDueDay?: boolean;
}

export interface ShopOwner {
  id: string;
  name: string;
  phone?: string;
  username?: string;
  role: 'primary' | 'secondary' | 'owner';
  addedAt: string;
}
