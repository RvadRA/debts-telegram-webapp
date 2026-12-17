import React, { useState } from 'react';
import { Lock, Copy, Check, RefreshCw, Send } from 'lucide-react';
import { TelegramWebAppUser } from '../types/debt';
import { isInsideTelegram, triggerHaptic } from '../utils/telegram';

interface AccessRestrictedScreenProps {
  telegramUser: TelegramWebAppUser;
  errorMessage?: string | null;
  onRetry: () => void;
  isRetrying?: boolean;
}

export const AccessRestrictedScreen: React.FC<AccessRestrictedScreenProps> = ({
  telegramUser,
  errorMessage,
  onRetry,
  isRetrying,
}) => {
  const [copied, setCopied] = useState(false);
  const inTelegram = isInsideTelegram();
  const userId = telegramUser.id ? String(telegramUser.id) : '';

  const handleCopy = () => {
    if (!userId) return;
    navigator.clipboard.writeText(userId);
    triggerHaptic('success');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[var(--app-bg)] flex items-center justify-center p-5">
      <div className="w-full max-w-sm rounded-3xl bg-[var(--app-surface)] border border-slate-200 dark:border-slate-800 p-6 shadow-xl text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 mx-auto flex items-center justify-center">
          <Lock className="w-7 h-7" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
            Доступ закрыт
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {errorMessage ||
              (inTelegram
                ? 'Эта база долгов магазина «1000 мелочей» открыта только для владельцев, добавленных в список доступа.'
                : 'Вход через браузер отключён. Приложение доступно только владельцам внутри Telegram-бота @melochey_control_bot.')}
          </p>
        </div>

        {userId && (
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="text-[11px] text-slate-500">Ваш Telegram ID</div>
            <div className="text-base font-mono font-extrabold text-slate-900 dark:text-slate-100">
              {userId}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="w-full min-h-[40px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? 'ID скопирован' : 'Скопировать Telegram ID'}</span>
            </button>
          </div>
        )}

        <div className="space-y-2.5">
          {!inTelegram ? (
            <a
              href="https://t.me/melochey_control_bot"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[46px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition"
            >
              <Send className="w-4 h-4" />
              <span>Открыть в Telegram (@melochey_control_bot)</span>
            </a>
          ) : (
            <button
              type="button"
              disabled={isRetrying}
              onClick={onRetry}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isRetrying ? 'animate-spin' : ''}`} />
              <span>Проверить доступ снова</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
