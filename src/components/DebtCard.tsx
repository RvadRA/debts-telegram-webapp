import React from 'react';
import { ChevronRight, Receipt, RotateCw, Wallet, Send, UserCheck } from 'lucide-react';
import { Debt } from '../types/debt';
import {
  calculateRemaining,
  formatAmount,
  formatDateShort,
  getDebtStatus,
} from '../utils/formatters';
import { triggerHaptic } from '../utils/telegram';

interface DebtCardProps {
  debt: Debt;
  onSelect: (debt: Debt) => void;
  onOpenRepay: (debt: Debt) => void;
  onOpenReceipt: (ref: { fileId?: string; url?: string; caption?: string }) => void;
  onOpenReminder: (debt: Debt) => void;
  onOpenIOU: (debt: Debt) => void;
  onToggleSettle: (debt: Debt) => void;
}

function getAvatarStyle(name: string) {
  const char = (name.trim()[0] || 'A').toUpperCase();
  const code = char.charCodeAt(0);
  const palettes = [
    { bg: 'bg-emerald-50 dark:bg-emerald-950/50', text: 'text-emerald-700 dark:text-emerald-300' },
    { bg: 'bg-blue-50 dark:bg-sky-950/50', text: 'text-blue-700 dark:text-sky-300' },
    { bg: 'bg-indigo-50 dark:bg-indigo-950/50', text: 'text-indigo-700 dark:text-indigo-300' },
    { bg: 'bg-amber-50 dark:bg-amber-950/50', text: 'text-amber-700 dark:text-amber-300' },
    { bg: 'bg-rose-50 dark:bg-rose-950/50', text: 'text-rose-700 dark:text-rose-300' },
  ];
  return palettes[code % palettes.length];
}

export const DebtCard: React.FC<DebtCardProps> = ({
  debt,
  onSelect,
  onOpenRepay,
  onOpenReceipt,
  onOpenReminder,
}) => {
  const remaining = calculateRemaining(debt);
  const totalRepaid = Math.max(0, debt.amount - remaining);
  const progressPercent = debt.isSettled
    ? 100
    : debt.amount > 0
    ? Math.min(100, Math.max(0, Math.round((totalRepaid / debt.amount) * 100)))
    : 0;

  const status = getDebtStatus(debt);
  const avatarStyle = getAvatarStyle(debt.name);
  const initial = debt.name ? debt.name.trim()[0]?.toUpperCase() : '?';
  const hasReceipt = Boolean(debt.receiptFileId || debt.receiptPhoto);

  const statusMeta = (() => {
    if (debt.isSettled) {
      return {
        label: 'Погашено',
        textClass: 'text-slate-500 dark:text-slate-400',
        amountClass: 'text-slate-400 dark:text-slate-500 line-through',
      };
    }
    if (status === 'overdue') {
      return {
        label: 'Просрочено',
        textClass: 'text-rose-600 dark:text-rose-400',
        amountClass: 'text-rose-600 dark:text-rose-400',
      };
    }
    if (status === 'urgent') {
      return {
        label: 'Скоро срок',
        textClass: 'text-amber-600 dark:text-amber-400',
        amountClass: 'text-amber-600 dark:text-amber-400',
      };
    }
    return {
      label: 'В работе',
      textClass: 'text-emerald-600 dark:text-emerald-400',
      amountClass:
        debt.type === 'i_lent'
          ? 'text-emerald-600 dark:text-emerald-400'
          : 'text-slate-900 dark:text-slate-100',
    };
  })();

  return (
    <article
      onClick={() => {
        triggerHaptic('selection');
        onSelect(debt);
      }}
      className="p-4 rounded-2xl bg-[var(--app-surface)] border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition cursor-pointer flex flex-col gap-3 group"
    >
      <div className="flex items-start justify-between gap-3">
        {/* Left: Avatar + Name + Clean Unboxed Metadata */}
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-base shrink-0 ${avatarStyle.bg} ${avatarStyle.text}`}
          >
            {initial}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-[15px] font-bold text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition">
                {debt.name}
              </h3>
              {hasReceipt && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('light');
                    onOpenReceipt({
                      fileId: debt.receiptFileId,
                      url: debt.receiptPhoto,
                      caption: debt.receiptCaption || `Чек: ${debt.name}`,
                    });
                  }}
                  className="p-1 rounded-md text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 shrink-0"
                  title="Открыть чек"
                  aria-label="Открыть чек"
                >
                  <Receipt className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              <span className={`font-semibold ${statusMeta.textClass}`}>{statusMeta.label}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">до {formatDateShort(debt.dueDate)}</span>
              {debt.isRecurring && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                    <RotateCw className="w-3 h-3" />
                    <span>Ежемес.</span>
                  </span>
                </>
              )}
            </div>

            {debt.createdByName && (
              <div className="flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                <UserCheck className="w-3 h-3 shrink-0" />
                <span className="truncate">Записал: {debt.createdByName}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Amount + Chevron */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="text-right">
            <div className={`text-base font-extrabold tracking-tight tabular-nums ${statusMeta.amountClass}`}>
              {formatAmount(debt.isSettled ? debt.amount : remaining, debt.currency)}
            </div>
            {totalRepaid > 0 && !debt.isSettled && (
              <div className="text-[11px] text-slate-400 tabular-nums">
                из {formatAmount(debt.amount, debt.currency)}
              </div>
            )}
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition shrink-0" />
        </div>
      </div>

      {/* Progress Bar */}
      {(totalRepaid > 0 || debt.isSettled) && (
        <div className="flex items-center gap-2.5">
          <div className="flex-1 bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
            {progressPercent}%
          </span>
        </div>
      )}

      {/* Counter Quick Actions (Large >=44px touch targets) */}
      {!debt.isSettled && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic('impact');
              onOpenRepay(debt);
            }}
            className="min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap"
          >
            <Wallet className="w-4 h-4 shrink-0" />
            <span>Внести платёж</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic('light');
              onOpenReminder(debt);
            }}
            className="min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-[0.98] text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 transition whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
            <span>Отправить клиенту</span>
          </button>
        </div>
      )}
    </article>
  );
};
