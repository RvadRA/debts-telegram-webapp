import React, { useState, useEffect } from 'react';
import { X, Bot, Check, AlertCircle, RefreshCw, Mic } from 'lucide-react';
import { BotConfig } from '../types/debt';
import { triggerHaptic } from '../utils/telegram';
import { apiFetch } from '../utils/api';

interface BotSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: BotConfig;
  onSaveConfig: (config: BotConfig) => void;
}

export const BotSettingsModal: React.FC<BotSettingsModalProps> = ({
  isOpen,
  onClose,
  config,
  onSaveConfig,
}) => {
  const [chatId, setChatId] = useState(config.chatId);
  const [botInfo, setBotInfo] = useState<{ username?: string; firstName?: string } | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const checkBot = async () => {
    setChecking(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/telegram/bot-info');
      const data = await res.json();
      if (typeof data.geminiConfigured === 'boolean') {
        setGeminiConfigured(data.geminiConfigured);
      }
      if (data.ok && data.result) {
        setBotInfo({ username: data.result.username, firstName: data.result.first_name });
      } else {
        setBotInfo(null);
        const rawDesc = String(data.description || data.error || 'Бот не настроен на сервере');
        setErrorMsg(
          rawDesc.toLowerCase().includes('unauthorized')
            ? 'Токен бота отклонён Telegram (Unauthorized). Обновите переменную TELEGRAM_BOT_TOKEN в Cloud Run и нажмите Redeploy.'
            : rawDesc
        );
      }
    } catch {
      setErrorMsg('Не удалось проверить подключение к боту');
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setChatId(config.chatId);
      void checkBot();
    }
  }, [isOpen, config.chatId]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    triggerHaptic('success');
    onSaveConfig({
      ...config,
      botToken: '',
      chatId: chatId.trim(),
      botUsername: botInfo?.username || config.botUsername,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full sm:max-w-md bg-[var(--app-surface)] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bot className="w-5 h-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Telegram Бот и Gemini AI
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center"
            aria-label="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto">
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs">
                {botInfo ? (
                  <div className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>@{botInfo.username} ({botInfo.firstName})</span>
                  </div>
                ) : errorMsg ? (
                  <div className="flex items-start gap-1.5 text-rose-600 dark:text-rose-400">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                ) : (
                  <span className="text-slate-500">Проверка подключения...</span>
                )}
              </div>
              <button
                type="button"
                onClick={checkBot}
                disabled={checking}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0"
                title="Обновить"
              >
                <RefreshCw className={`w-4 h-4 text-slate-500 ${checking ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {geminiConfigured !== null && (
              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center gap-1.5 text-xs">
                <Mic
                  className={`w-3.5 h-3.5 shrink-0 ${
                    geminiConfigured
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-500'
                  }`}
                />
                {geminiConfigured ? (
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                    Gemini 2.5 Flash: активен для голосовых сообщений
                  </span>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400">
                    Gemini API ключ не настроен на сервере
                  </span>
                )}
              </div>
            )}

            <p className="text-[11px] text-slate-400">
              Токен бота и ключ Gemini хранятся безопасно в секретах сервера.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/70 text-xs text-slate-600 dark:text-slate-300 space-y-1">
            <div className="font-bold text-slate-900 dark:text-slate-100">Быстрый ввод в чате бота:</div>
            <div>• С телефоном: <code>Алишер +998901234567 500</code> или <code>Алишер 901234567 50000</code></div>
            <div>• С комментарием: <code>Алишер 500 за цемент</code> или <code>Алишер 150000 (3 мешка муки)</code></div>
            <div>• Голос: отправьте голосовое на русском или узбекском</div>
            <div>• Команды: <code>/code</code>, <code>/report</code>, <code>/stats</code>, <code>/daily</code>, <code>/weekly</code>, <code>/stop</code></div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Chat ID по умолчанию для напоминаний
            </label>
            <input
              type="text"
              value={chatId}
              onChange={(e) => setChatId(e.target.value)}
              placeholder="Ваш Telegram ID"
              className="w-full h-11 px-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
          >
            Сохранить
          </button>
        </form>
      </div>
    </div>
  );
};
