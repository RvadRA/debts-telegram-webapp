import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  KeyRound,
  Send,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Smartphone,
  ShieldCheck,
  RefreshCw,
  PhoneCall,
} from 'lucide-react';
import { getTelegramUser, triggerHaptic } from '../utils/telegram';

export interface AuthenticatedOwnerPayload {
  telegramId: number;
  name: string;
  phone?: string;
  username?: string;
}

interface TelegramAuthScreenProps {
  initialNotice?: string | null;
  onAuthenticated: (sessionToken: string, owner: AuthenticatedOwnerPayload) => void;
  onRetryTelegramInit?: () => void;
}

type AuthTab = 'bot' | 'code';
type CodeStep = 'identify' | 'verify';
type BotPollStatus = 'idle' | 'pending' | 'awaiting_phone' | 'approved' | 'expired';

export const TelegramAuthScreen: React.FC<TelegramAuthScreenProps> = ({
  initialNotice,
  onAuthenticated,
  onRetryTelegramInit,
}) => {
  const tgUser = getTelegramUser();
  const hasTgPrefill = Boolean(tgUser.id);

  const [tab, setTab] = useState<AuthTab>('bot');

  // One-tap Telegram bot registration / auto-login state
  const [botNonce, setBotNonce] = useState<string | null>(null);
  const [botDeepLink, setBotDeepLink] = useState<string>('https://t.me/melochey_control_bot');
  const [isPreparingLink, setIsPreparingLink] = useState<boolean>(true);
  const [isPollingBot, setIsPollingBot] = useState<boolean>(false);
  const [botStatus, setBotStatus] = useState<BotPollStatus>('idle');

  // Manual 6-digit code login state
  const [codeStep, setCodeStep] = useState<CodeStep>('identify');
  const [identifier, setIdentifier] = useState<string>(tgUser.id ? String(tgUser.id) : '');
  const [activeIdentifier, setActiveIdentifier] = useState<string>('');
  const [resolvedName, setResolvedName] = useState<string>('');
  const [code, setCode] = useState<string>('');
  const [cooldown, setCooldown] = useState<number>(0);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialNotice || null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const onAuthenticatedRef = useRef(onAuthenticated);
  onAuthenticatedRef.current = onAuthenticated;

  // Prepare one-tap Telegram bot deep-link automatically
  const initBotDeepLink = useCallback(async () => {
    setIsPreparingLink(true);
    setBotStatus('idle');
    setIsPollingBot(false);
    try {
      const res = await fetch('/api/auth/start-bot-login', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.ok && data.nonce && data.deepLink) {
        setBotNonce(data.nonce);
        setBotDeepLink(data.deepLink);
      }
    } catch {
      // keep fallback bot link
    } finally {
      setIsPreparingLink(false);
    }
  }, []);

  useEffect(() => {
    void initBotDeepLink();
  }, [initBotDeepLink]);

  // Poll server while waiting for user to press Start & Share Phone in @melochey_control_bot
  const checkBotAuthOnce = useCallback(async () => {
    if (!botNonce) return;
    try {
      const res = await fetch('/api/auth/poll-bot-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nonce: botNonce }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) return;

      if (data.status === 'approved' && data.sessionToken && data.owner) {
        setBotStatus('approved');
        setIsPollingBot(false);
        triggerHaptic('success');
        onAuthenticatedRef.current(data.sessionToken, data.owner);
      } else if (data.status === 'awaiting_phone') {
        setBotStatus('awaiting_phone');
      } else if (data.status === 'expired') {
        setBotStatus('expired');
        setIsPollingBot(false);
      } else {
        setBotStatus('pending');
      }
    } catch {
      // ignore transient poll error
    }
  }, [botNonce]);

  useEffect(() => {
    if (!isPollingBot || !botNonce) return;

    void checkBotAuthOnce();
    const interval = window.setInterval(() => {
      void checkBotAuthOnce();
    }, 2000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void checkBotAuthOnce();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [isPollingBot, botNonce, checkBotAuthOnce]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleOpenBotClick = () => {
    triggerHaptic('impact');
    setErrorMsg(null);
    if (botNonce) {
      setIsPollingBot(true);
      setBotStatus('pending');
    }
    // Inside Telegram Mini App, use native openTelegramLink for instant transition
    const tgWebApp = (window as unknown as {
      Telegram?: { WebApp?: { openTelegramLink?: (url: string) => void } };
    }).Telegram?.WebApp;
    if (tgWebApp?.openTelegramLink && botDeepLink.startsWith('https://t.me/')) {
      tgWebApp.openTelegramLink(botDeepLink);
    }
  };

  const handleRequestCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const targetId = identifier.trim();
    if (!targetId) {
      setErrorMsg('Укажите номер телефона или Telegram ID.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/request-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'login',
          identifier: targetId,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        triggerHaptic('error');
        setErrorMsg(data.error || 'Не удалось отправить код в Telegram.');
        return;
      }

      triggerHaptic('success');
      setActiveIdentifier(data.telegramId || targetId);
      setResolvedName(data.name || '');
      setCodeStep('verify');
      setCode('');
      setCooldown(30);
      setInfoMsg(data.message || '6-значный код отправлен в @melochey_control_bot.');
    } catch {
      triggerHaptic('error');
      setErrorMsg('Ошибка соединения с сервером. Попробуйте ещё раз.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanCode = code.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setErrorMsg('Введите 6-значный код из сообщения бота.');
      return;
    }

    const verifyTarget = activeIdentifier || identifier.trim();
    if (!verifyTarget) {
      setErrorMsg('Сначала укажите ваш номер телефона или Telegram ID.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: verifyTarget,
          code: cleanCode,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.sessionToken) {
        triggerHaptic('error');
        setErrorMsg(data.error || 'Неверный или просроченный код.');
        return;
      }

      triggerHaptic('success');
      onAuthenticated(data.sessionToken, data.owner);
    } catch {
      triggerHaptic('error');
      setErrorMsg('Ошибка сети при проверке кода.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--app-bg)] text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[var(--app-surface)] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xl overflow-hidden">
        {/* Brand Header */}
        <div className="px-6 pt-6 pb-5 border-b border-slate-100 dark:border-slate-800 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center mx-auto shadow-lg shadow-blue-600/20">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight">1000 мелочей</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Автоматическая регистрация и вход через @melochey_control_bot — единый профиль для Telegram и браузера
          </p>
        </div>

        <div className="p-6 space-y-4">
          {/* Mode Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setTab('bot');
                setErrorMsg(null);
              }}
              className={`min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                tab === 'bot'
                  ? 'bg-[var(--app-surface)] text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Через бота</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setTab('code');
                setErrorMsg(null);
              }}
              className={`min-h-[40px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                tab === 'code'
                  ? 'bg-[var(--app-surface)] text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>По 6-значному коду</span>
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {tab === 'bot' ? (
            <div className="space-y-4">
              {/* Primary 1-tap deep-link CTA */}
              <a
                href={botDeepLink}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleOpenBotClick}
                className={`w-full min-h-[52px] px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 transition ${
                  isPreparingLink ? 'opacity-70 pointer-events-none' : ''
                }`}
              >
                {isPreparingLink ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Открыть @melochey_control_bot</span>
                <ExternalLink className="w-4 h-4 opacity-80" />
              </a>

              {/* Live Auto-Login Status */}
              {botStatus === 'pending' && (
                <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/50 text-blue-800 dark:text-blue-300 text-xs flex items-start gap-2.5">
                  <RefreshCw className="w-4 h-4 animate-spin shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Ожидаем подтверждения в Telegram…</div>
                    <p className="opacity-85 mt-0.5">
                      Нажмите <b>Start</b> в боте и кнопку <b>«Поделиться номером телефона»</b>. Как только вернётесь сюда — вход выполнится автоматически.
                    </p>
                  </div>
                </div>
              )}

              {botStatus === 'awaiting_phone' && (
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2.5">
                  <PhoneCall className="w-4 h-4 shrink-0 mt-0.5 animate-pulse" />
                  <div>
                    <div className="font-bold">Поделитесь номером телефона в боте</div>
                    <p className="opacity-90 mt-0.5">
                      Нажмите кнопку <b>«📱 Поделиться номером телефона»</b> внизу чата с @melochey_control_bot — профиль создастся автоматически и это окно сразу войдёт!
                    </p>
                  </div>
                </div>
              )}

              {botStatus === 'expired' && (
                <div className="p-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-xs flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-300">
                    Ссылка устарела. Обновите её для входа.
                  </span>
                  <button
                    type="button"
                    onClick={() => void initBotDeepLink()}
                    className="px-3 py-1.5 rounded-xl bg-blue-600 text-white font-bold shrink-0"
                  >
                    Обновить
                  </button>
                </div>
              )}

              {/* Clear 3-step visual flow */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  Как работает автоматический вход:
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-600/15 text-blue-600 dark:text-blue-400 font-extrabold flex items-center justify-center shrink-0 text-[11px]">
                    1
                  </span>
                  <span>
                    Нажмите <b>«Открыть @melochey_control_bot»</b> и кнопку <b>Start</b> в Telegram.
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-600/15 text-blue-600 dark:text-blue-400 font-extrabold flex items-center justify-center shrink-0 text-[11px]">
                    2
                  </span>
                  <span>
                    Нажмите кнопку <b>«📱 Поделиться номером телефона»</b> в боте — профиль зарегистрируется автоматически.
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-600/15 text-blue-600 dark:text-blue-400 font-extrabold flex items-center justify-center shrink-0 text-[11px]">
                    3
                  </span>
                  <span>
                    Вернитесь сюда — вход выполнится сам (плюс бот пришлёт 6-значный код для других устройств).
                  </span>
                </div>
              </div>

              {hasTgPrefill && onRetryTelegramInit && (
                <button
                  type="button"
                  onClick={onRetryTelegramInit}
                  className="w-full min-h-[38px] text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition"
                >
                  Попробовать автоматический вход через Telegram
                </button>
              )}
            </div>
          ) : codeStep === 'identify' ? (
            /* Manual 6-digit code request step */
            <form onSubmit={handleRequestCode} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Номер телефона или Telegram ID
                </label>
                <input
                  type="text"
                  inputMode="tel"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="+998 90 123-45-67 или 5872474820"
                  className="w-full h-12 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  required
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                  Бот <b>@melochey_control_bot</b> пришлёт 6-значный код. Если вы ещё не регистрировались — сначала нажмите «Через бота».
                </p>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition"
              >
                {isSubmitting ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Отправить 6-значный код в Telegram</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!identifier.trim()) {
                    setErrorMsg('Введите номер телефона или Telegram ID, затем нажмите «У меня уже есть код».');
                    return;
                  }
                  setActiveIdentifier(identifier.trim());
                  setErrorMsg(null);
                  setInfoMsg('Введите 6-значный код, полученный от @melochey_control_bot.');
                  setCodeStep('verify');
                }}
                className="w-full min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-200/70 dark:hover:bg-slate-700 transition"
              >
                У меня уже есть 6-значный код из бота
              </button>
            </form>
          ) : (
            /* Manual 6-digit code verify step */
            <form onSubmit={handleVerifyCode} className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setCodeStep('identify');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Изменить телефон / ID</span>
              </button>

              {infoMsg && (
                <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">{infoMsg}</div>
                    {resolvedName && (
                      <div className="opacity-80 mt-0.5">Профиль: {resolvedName}</div>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 text-center">
                  Введите 6-значный код из Telegram
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full h-14 px-4 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center text-2xl font-extrabold tracking-[0.4em] font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  autoFocus
                  required
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || code.length !== 6}
                className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 transition"
              >
                {isSubmitting ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                <span>Подтвердить и войти</span>
              </button>

              <div className="text-center">
                <button
                  type="button"
                  disabled={cooldown > 0 || isSubmitting}
                  onClick={() => void handleRequestCode()}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 disabled:text-slate-400"
                >
                  {cooldown > 0
                    ? `Отправить код повторно через ${cooldown} сек`
                    : 'Отправить 6-значный код повторно'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
