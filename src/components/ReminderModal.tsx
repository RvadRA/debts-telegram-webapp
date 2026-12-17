import React, { useState, useEffect } from 'react';
import { X, Send, Copy, Check, MessageCircle, Phone, Bot, AlertCircle } from 'lucide-react';
import { BotConfig, Debt } from '../types/debt';
import { calculateRemaining, formatAmount, formatDateDetailed } from '../utils/formatters';
import {
  shareToTelegram,
  shareToTelegramMessage,
  shareToWhatsApp,
  triggerHaptic,
} from '../utils/telegram';
import { apiFetch } from '../utils/api';

interface ReminderModalProps {
  debt: Debt | null;
  isOpen: boolean;
  onClose: () => void;
  botConfig: BotConfig;
}

export const ReminderModal: React.FC<ReminderModalProps> = ({
  debt,
  isOpen,
  onClose,
  botConfig,
}) => {
  const [copied, setCopied] = useState(false);
  const [chatIdInput, setChatIdInput] = useState(debt?.debtorTelegramId || botConfig.chatId || '');
  const [botSending, setBotSending] = useState(false);
  const [botResult, setBotResult] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    if (isOpen && debt) {
      setChatIdInput(debt.debtorTelegramId || botConfig.chatId || '');
      setBotResult(null);
      setCopied(false);
    }
  }, [debt?.id, debt?.debtorTelegramId, botConfig.chatId, isOpen]);

  if (!isOpen || !debt) return null;

  const remaining = calculateRemaining(debt);
  const paid = Math.max(0, debt.amount - remaining);
  const totalFormatted = formatAmount(debt.amount, debt.currency);
  const paidFormatted = formatAmount(paid, debt.currency);
  const remainingFormatted = formatAmount(remaining, debt.currency);
  const dueFormatted = formatDateDetailed(debt.dueDate);
  const rawPhone = debt.phone.replace(/[^\d+]/g, '');

  const messageText =
    `Здравствуйте, ${debt.name}!\n` +
    `Магазин «1000 мелочей» — сверка по расчёту:\n\n` +
    `• Общая сумма: ${totalFormatted}\n` +
    `• Оплачено: ${paidFormatted}\n` +
    `• Остаток к оплате: ${remainingFormatted}\n` +
    `• Срок возврата: ${dueFormatted}\n\n` +
    `Спасибо!`;

  const handleCopy = () => {
    navigator.clipboard.writeText(messageText);
    triggerHaptic('success');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSendViaBot = async () => {
    const target = chatIdInput.trim();
    if (!target) {
      setBotResult({ success: false, message: 'Укажите Telegram ID получателя' });
      triggerHaptic('error');
      return;
    }

    setBotSending(true);
    setBotResult(null);
    try {
      const res = await apiFetch('/api/telegram/send-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId: target,
          text: messageText,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setBotResult({ success: true, message: 'Отправлено через @melochey_control_bot!' });
        triggerHaptic('success');
      } else {
        setBotResult({
          success: false,
          message: data.description || data.error || 'Не удалось отправить через бота',
        });
        triggerHaptic('error');
      }
    } catch {
      setBotResult({ success: false, message: 'Ошибка связи с сервером' });
      triggerHaptic('error');
    } finally {
      setBotSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full sm:max-w-md bg-[var(--app-surface)] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in slide-in-from-bottom duration-250 max-h-[92vh] flex flex-col">
        <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 sm:hidden" />

        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Отправить клиенту
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {debt.name} · остаток {remainingFormatted}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="min-h-[40px] min-w-[40px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center"
            aria-label="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Ready Message Card */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
            <pre className="text-xs font-sans text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed select-all">
              {messageText}
            </pre>

            <button
              type="button"
              onClick={handleCopy}
              className="w-full min-h-[44px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-2 active:scale-[0.98] transition"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-500" />
                  <span>Текст скопирован!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Скопировать текст в 1 клик</span>
                </>
              )}
            </button>
          </div>

          {/* 1-Tap Messengers (Telegram & WhatsApp) */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('impact');
                if (rawPhone) {
                  navigator.clipboard.writeText(messageText).catch(() => {});
                  shareToTelegram(messageText, rawPhone);
                } else {
                  shareToTelegramMessage(messageText);
                }
              }}
              className="min-h-[46px] px-3 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>Telegram</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('impact');
                shareToWhatsApp(messageText, rawPhone);
              }}
              className="min-h-[46px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>WhatsApp</span>
            </button>
          </div>

          {rawPhone && (
            <a
              href={`tel:${rawPhone}`}
              className="w-full min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold text-xs flex items-center justify-center gap-2"
            >
              <Phone className="w-4 h-4 text-emerald-600" />
              <span>Позвонить: {debt.phone}</span>
            </a>
          )}

          {/* Optional Direct Bot Send (Server-side token only) */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/70 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
              <Bot className="w-4 h-4 text-blue-500" />
              <span>Отправить через бота по Telegram ID</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={chatIdInput}
                onChange={(e) => setChatIdInput(e.target.value)}
                placeholder="Telegram ID клиента"
                className="flex-1 h-10 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono"
              />
              <button
                type="button"
                disabled={botSending}
                onClick={handleSendViaBot}
                className="h-10 px-3.5 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-bold disabled:opacity-50 shrink-0"
              >
                {botSending ? '...' : 'Отправить'}
              </button>
            </div>
            {botResult && (
              <div
                className={`p-2 rounded-lg text-xs flex items-center gap-1.5 ${
                  botResult.success
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                }`}
              >
                {botResult.success ? <Check className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                <span>{botResult.message}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
