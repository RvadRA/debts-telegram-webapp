import React from 'react';
import {
  X,
  Phone,
  Calendar,
  Receipt,
  Edit3,
  Trash2,
  CheckCircle2,
  RotateCcw,
  FileText,
  Send,
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  RotateCw,
  UserCheck,
} from 'lucide-react';
import { Debt } from '../types/debt';
import {
  calculateRemaining,
  formatAmount,
  formatDateDetailed,
  formatDateShort,
  formatPhone,
  getDueStatusLabel,
} from '../utils/formatters';
import { triggerHaptic } from '../utils/telegram';
import { ReceiptImage } from './ReceiptImage';

interface DebtDetailModalProps {
  debt: Debt | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit: (debt: Debt) => void;
  onDelete: (debtId: string) => void;
  onToggleSettle: (debt: Debt) => void;
  onOpenRepay: (debt: Debt) => void;
  onOpenAddAmount: (debt: Debt) => void;
  onOpenReceipt: (ref: { fileId?: string; url?: string; caption?: string }) => void;
  onOpenReminder: (debt: Debt) => void;
  onOpenIOU: (debt: Debt) => void;
}

export const DebtDetailModal: React.FC<DebtDetailModalProps> = ({
  debt,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  onToggleSettle,
  onOpenRepay,
  onOpenAddAmount,
  onOpenReceipt,
  onOpenReminder,
  onOpenIOU,
}) => {
  if (!isOpen || !debt) return null;

  const remaining = calculateRemaining(debt);
  const totalRepaid = Math.max(0, debt.amount - remaining);
  const progressPercent = debt.isSettled
    ? 100
    : debt.amount > 0
    ? Math.min(100, Math.round((totalRepaid / debt.amount) * 100))
    : 0;
  const isLent = debt.type === 'i_lent';
  const dueInfo = getDueStatusLabel(debt);
  const rawPhone = debt.phone.replace(/[^\d+]/g, '');
  const hasReceipt = Boolean(debt.receiptFileId || debt.receiptPhoto);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full sm:max-w-lg bg-[var(--app-surface)] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in slide-in-from-bottom duration-250 max-h-[92vh] flex flex-col">
        <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 sm:hidden" />

        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            {isLent ? (
              <ArrowDownLeft className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ArrowUpRight className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            )}
            <span className={isLent ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}>
              {isLent ? 'Клиент (Мне должен)' : 'Поставщик (Я должен)'}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onEdit(debt);
              }}
              title="Редактировать"
              aria-label="Редактировать"
              className="min-h-[40px] min-w-[40px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
            >
              <Edit3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('warning');
                onDelete(debt.id);
                onClose();
              }}
              title="Удалить"
              aria-label="Удалить"
              className="min-h-[40px] min-w-[40px] rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onClose();
              }}
              aria-label="Закрыть"
              className="min-h-[40px] min-w-[40px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Contact summary + Audit */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-base shrink-0 ${
                  isLent
                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                }`}
              >
                {debt.name ? debt.name.trim()[0]?.toUpperCase() : '?'}
              </div>
              <div className="min-w-0">
                <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                  {debt.name}
                </h1>
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                  {debt.phone && <span className="tabular-nums">{formatPhone(debt.phone)}</span>}
                  {debt.createdByName && (
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="w-3.5 h-3.5 text-blue-500" />
                      Записал: <strong className="font-semibold text-slate-700 dark:text-slate-200">{debt.createdByName}</strong>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {rawPhone && (
              <a
                href={`tel:${rawPhone}`}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0"
                title="Позвонить"
              >
                <Phone className="w-4 h-4" />
              </a>
            )}
          </div>

          {/* Amount & Progress */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {debt.isSettled ? 'Долг полностью закрыт' : 'Остаток к возврату'}
                </div>
                <div className="text-2xl font-black text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {formatAmount(debt.isSettled ? 0 : remaining, debt.currency)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-400">Общая сумма</div>
                <div className="text-sm font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                  {formatAmount(debt.amount, debt.currency)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>Срок: {formatDateDetailed(debt.dueDate)}</span>
              </div>
              <span
                className={`font-semibold ${
                  dueInfo.tone === 'danger'
                    ? 'text-rose-600 dark:text-rose-400'
                    : dueInfo.tone === 'warning'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {dueInfo.text}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Оплачено: <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">{formatAmount(totalRepaid, debt.currency)}</strong>
                </span>
                <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">{progressPercent}%</span>
              </div>
              <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          </div>

          {/* Receipt from Telegram Proxy */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
              <Receipt className="w-4 h-4 text-blue-500" />
              <span>Фото чека</span>
            </div>

            {hasReceipt ? (
              <div
                onClick={() =>
                  onOpenReceipt({
                    fileId: debt.receiptFileId,
                    url: debt.receiptPhoto,
                    caption: debt.receiptCaption || `Чек: ${debt.name}`,
                  })
                }
                className="relative group rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 cursor-pointer"
              >
                <ReceiptImage
                  fileId={debt.receiptFileId}
                  fallbackUrl={debt.receiptPhoto}
                  alt="Фото чека"
                  className="w-full max-h-48 object-contain p-1"
                />
                {debt.receiptCaption && (
                  <div className="p-2.5 text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800">
                    {debt.receiptCaption}
                  </div>
                )}
              </div>
            ) : (
              <div className="py-4 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                Чек не прикреплён
              </div>
            )}
          </div>

          {debt.isRecurring && (
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/40 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              <RotateCw className="w-4 h-4 shrink-0" />
              <span>Регулярное начисление {debt.recurringDayOfMonth || 1}-го числа каждого месяца</span>
            </div>
          )}

          {debt.notes && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/70">
              <div className="text-[11px] font-semibold text-slate-400 mb-1">Заметка</div>
              <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                {debt.notes}
              </p>
            </div>
          )}

          {/* Additions History (История добавлений: сколько, какой день, кто записал, комментарий, накладная) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                История добавлений ({(debt.additions || []).length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('impact');
                  onOpenAddAmount(debt);
                }}
                className="text-xs text-blue-600 dark:text-blue-400 font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить к долгу</span>
              </button>
            </div>

            {debt.additions && debt.additions.length > 0 ? (
              <div className="space-y-1.5">
                {debt.additions.map((add) => (
                  <div
                    key={add.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                          +{formatAmount(add.amount, debt.currency)}
                        </span>
                        {add.receiptFileId && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenReceipt({
                                fileId: add.receiptFileId,
                                caption: `Накладная: ${debt.name} (+${formatAmount(add.amount, debt.currency)})${
                                  add.note ? ` · ${add.note}` : ''
                                }`,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[11px] font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/60 transition"
                          >
                            <Receipt className="w-3 h-3" />
                            <span>Накладная</span>
                          </button>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5">
                        {add.recordedByName && <span>Записал: {add.recordedByName}</span>}
                        {add.recordedByName && add.note && <span aria-hidden="true">·</span>}
                        {add.note && (
                          <span className="text-slate-700 dark:text-slate-300 font-medium">
                            {add.note}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-slate-400 text-[11px] tabular-nums shrink-0">
                      {formatDateShort(add.date)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">История добавлений пуста</p>
            )}
          </div>

          {/* Repayments History with Audit (recordedByName) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                История погашений ({debt.repayments.length})
              </h2>
              {!debt.isSettled && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('impact');
                    onOpenRepay(debt);
                  }}
                  className="text-xs text-blue-600 dark:text-blue-400 font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Внести платёж</span>
                </button>
              )}
            </div>

            {debt.repayments.length > 0 ? (
              <div className="space-y-1.5">
                {debt.repayments.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        +{formatAmount(rep.amount, debt.currency)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5">
                        {rep.recordedByName && <span>Принял: {rep.recordedByName}</span>}
                        {rep.recordedByName && rep.note && <span aria-hidden="true">·</span>}
                        {rep.note && <span>{rep.note}</span>}
                      </div>
                    </div>
                    <div className="text-slate-400 text-[11px] tabular-nums shrink-0">
                      {formatDateShort(rep.date)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">Частичных погашений пока нет</p>
            )}
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('impact');
                onOpenReminder(debt);
              }}
              className="min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Отправить клиенту</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onOpenIOU(debt);
              }}
              className="min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>PDF расписка</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              onToggleSettle(debt);
            }}
            className={`w-full min-h-[46px] rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition ${
              debt.isSettled
                ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            {debt.isSettled ? (
              <>
                <RotateCcw className="w-4 h-4" />
                <span>Вернуть в активные</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Погасить долг полностью</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
