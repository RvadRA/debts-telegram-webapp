import React, { useState, useEffect } from 'react';
import { X, Check, DollarSign, Calendar, FileText, AlertCircle, Loader2 } from 'lucide-react';
import { Debt } from '../types/debt';
import { calculateRemaining, formatAmount } from '../utils/formatters';
import { triggerHaptic } from '../utils/telegram';

interface RepaymentModalProps {
  debt: Debt | null;
  isOpen: boolean;
  onClose: () => void;
  onAddRepayment: (debtId: string, amount: number, note?: string, date?: string) => Promise<void> | void;
}

export const RepaymentModal: React.FC<RepaymentModalProps> = ({
  debt,
  isOpen,
  onClose,
  onAddRepayment,
}) => {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setAmount('');
      setDate(new Date().toISOString().split('T')[0]);
      setNote('');
      setError(null);
      setIsSubmitting(false);
    }
  }, [isOpen, debt?.id]);

  if (!isOpen || !debt) return null;

  const remaining = calculateRemaining(debt);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const num = parseFloat(
      amount
        .trim()
        .replace(/\s+/g, '')
        .replace(/,/g, '.')
        .replace(/(\d+(?:\.\d+)?)\s*(?:тыс\.?|к|k)/i, (_, digits) => String(parseFloat(digits) * 1000))
        .replace(/[^\d.]/g, '')
    );
    if (Number.isNaN(num) || num <= 0) {
      setError('Укажите корректную сумму выплаты');
      triggerHaptic('error');
      return;
    }

    if (num > remaining + 0.01) {
      setError(`Сумма выплаты не может превышать остаток (${formatAmount(remaining, debt.currency)})`);
      triggerHaptic('error');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onAddRepayment(debt.id, Math.min(num, remaining), note.trim() || undefined, date);
      triggerHaptic('success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить выплату');
      triggerHaptic('error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const setFraction = (ratio: number) => {
    triggerHaptic('selection');
    const val = Math.max(1, Math.round(remaining * ratio * 100) / 100);
    setAmount(String(val));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full sm:max-w-md bg-[var(--app-surface)] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in slide-in-from-bottom duration-250">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="min-w-0 pr-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Внести платёж
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {debt.name} · Остаток: {formatAmount(remaining, debt.currency)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="min-h-[40px] min-w-[40px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 flex items-center justify-center shrink-0"
            aria-label="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Сумма платежа:
            </label>
            <div className="relative">
              <DollarSign className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="w-full h-12 pl-9 pr-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <div className="grid grid-cols-3 gap-2 mt-2">
              <button
                type="button"
                onClick={() => setFraction(0.25)}
                className="min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
              >
                25%
              </button>
              <button
                type="button"
                onClick={() => setFraction(0.5)}
                className="min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
              >
                50%
              </button>
              <button
                type="button"
                onClick={() => setFraction(1)}
                className="min-h-[38px] rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-bold transition"
              >
                Погасить всё
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Дата платежа:
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 pl-9 pr-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Комментарий (наличные / перевод):
            </label>
            <div className="relative">
              <FileText className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Наличные в кассу, СБП, перевод на карту..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 resize-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[48px] bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-bold text-sm rounded-2xl flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Сохранение...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4 stroke-[3]" />
                <span>Зафиксировать платёж</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
