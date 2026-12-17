import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Plus,
  Search,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowUpDown,
  RefreshCw,
  AlertCircle,
  Wallet,
} from 'lucide-react';
import {
  Currency,
  Debt,
  DebtSortOption,
  DebtType,
  BotConfig,
  ShopOwner,
} from './types/debt';
import { loadBotConfig, saveBotConfig } from './utils/storage';
import {
  getTelegramUser,
  initTelegramApp,
  triggerHaptic,
} from './utils/telegram';
import {
  CURRENCIES,
  calculateRemaining,
  formatAmount,
  getDebtStatus,
} from './utils/formatters';
import { apiFetch, setSessionToken, clearSessionToken } from './utils/api';

// Components
import { TopBar } from './components/TopBar';
import { DebtCard } from './components/DebtCard';
import { DebtFormModal, DebtFormSubmitPayload } from './components/DebtFormModal';
import { DebtDetailModal } from './components/DebtDetailModal';
import { RepaymentModal } from './components/RepaymentModal';
import { AddDebtAmountModal } from './components/AddDebtAmountModal';
import { ReminderModal } from './components/ReminderModal';
import { IOUReceiptModal } from './components/IOUReceiptModal';
import { ReceiptViewerModal } from './components/ReceiptViewerModal';
import { BotSettingsModal } from './components/BotSettingsModal';
import { ReportScheduleModal } from './components/ReportScheduleModal';
import { GeneralReportPdfModal } from './components/GeneralReportPdfModal';
import { AccessControlModal } from './components/AccessControlModal';
import { BottomNavBar, NavTab } from './components/BottomNavBar';
import { ContactsModal } from './components/ContactsModal';
import { AnalyticsModal } from './components/AnalyticsModal';
import { MoreMenuModal } from './components/MoreMenuModal';
import { SecurityFAQModal } from './components/SecurityFAQModal';
import {
  TelegramAuthScreen,
  AuthenticatedOwnerPayload,
} from './components/TelegramAuthScreen';
import { ProfileModal } from './components/ProfileModal';

type StatusFilter = 'all' | 'overdue' | 'urgent' | 'settled';

export default function App() {
  const [debts, setDebts] = useState<Debt[]>([]);
  const [owners, setOwners] = useState<ShopOwner[]>([]);
  const [currentOwnerName, setCurrentOwnerName] = useState<string>('');
  const [currentOwnerId, setCurrentOwnerId] = useState<string>('');
  const [currentOwnerPhone, setCurrentOwnerPhone] = useState<string>('');
  const [currentOwnerUsername, setCurrentOwnerUsername] = useState<string>('');
  const [botConfig, setBotConfig] = useState<BotConfig>(() => loadBotConfig());

  // Auth & Loading states
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Retail Navigation & Filters
  const [activeDirection, setActiveDirection] = useState<DebtType>('i_lent');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedCurrency, setSelectedCurrency] = useState<Currency>('RUB');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<DebtSortOption>('dueDateAsc');
  const [activeNavTab, setActiveNavTab] = useState<NavTab>('debts');

  // Theme state synced with Telegram WebApp themeParams
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      if (window.Telegram?.WebApp?.colorScheme) {
        return window.Telegram.WebApp.colorScheme === 'dark';
      }
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  // Modals state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [detailDebt, setDetailDebt] = useState<Debt | null>(null);
  const [repayingDebt, setRepayingDebt] = useState<Debt | null>(null);
  const [addingAmountDebt, setAddingAmountDebt] = useState<Debt | null>(null);
  const [reminderDebt, setReminderDebt] = useState<Debt | null>(null);
  const [iouDebt, setIouDebt] = useState<Debt | null>(null);
  const [receiptLightbox, setReceiptLightbox] = useState<{
    fileId?: string;
    url?: string;
    caption?: string;
  } | null>(null);
  const [isBotSettingsOpen, setIsBotSettingsOpen] = useState(false);
  const [isReportsOpen, setIsReportsOpen] = useState(false);
  const [isGeneralPdfOpen, setIsGeneralPdfOpen] = useState(false);
  const [isAccessControlOpen, setIsAccessControlOpen] = useState(false);
  const [isContactsOpen, setIsContactsOpen] = useState(false);
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isSecurityFAQOpen, setIsSecurityFAQOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const telegramUser = useMemo(() => getTelegramUser(), []);

  // Load auth status, debts & owners from Cloud SQL API
  const loadWorkspaceData = useCallback(async (silent = false) => {
    if (silent) {
      setIsRefreshing(true);
    } else {
      setIsLoadingData(true);
    }
    setActionError(null);

    try {
      const authRes = await apiFetch('/api/auth/me');
      if (authRes.status === 401 || authRes.status === 403) {
        clearSessionToken();
        setIsAuthenticated(false);
        setDebts([]);
        setOwners([]);
        try {
          const authErr = await authRes.json();
          setAuthNotice(authErr?.code === 'AUTH_REQUIRED' ? null : authErr?.error || null);
        } catch {
          setAuthNotice(null);
        }
        return;
      }

      if (!authRes.ok) {
        throw new Error('Сервер временно недоступен. Попробуйте ещё раз.');
      }

      const authData = await authRes.json();
      setIsAuthenticated(true);
      setAuthNotice(null);
      setCurrentOwnerName(authData.owner?.name || telegramUser.first_name || 'Владелец');
      setCurrentOwnerId(
        authData.owner?.telegramId ? String(authData.owner.telegramId) : ''
      );
      setCurrentOwnerPhone(authData.owner?.phone || '');
      setCurrentOwnerUsername(authData.owner?.username || '');

      const [debtsRes, ownersRes] = await Promise.all([
        apiFetch('/api/debts'),
        apiFetch('/api/owners'),
      ]);

      if (debtsRes.ok) {
        const debtsPayload = await debtsRes.json();
        if (debtsPayload.ok && Array.isArray(debtsPayload.debts)) {
          setDebts(debtsPayload.debts);
        }
      }

      if (ownersRes.ok) {
        const ownersPayload = await ownersRes.json();
        if (ownersPayload.ok && Array.isArray(ownersPayload.owners)) {
          setOwners(ownersPayload.owners);
        }
      } else if (Array.isArray(authData.owners)) {
        setOwners(authData.owners);
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Не удалось загрузить данные. Попробуйте ещё раз.'
      );
    } finally {
      setIsLoadingData(false);
      setIsRefreshing(false);
      setAuthReady(true);
    }
  }, [telegramUser.first_name]);

  const handleAuthenticated = (sessionToken: string, owner: AuthenticatedOwnerPayload) => {
    setSessionToken(sessionToken);
    setCurrentOwnerName(owner.name);
    setCurrentOwnerId(String(owner.telegramId));
    setCurrentOwnerPhone(owner.phone || '');
    setCurrentOwnerUsername(owner.username || '');
    setIsAuthenticated(true);
    setAuthNotice(null);
    void loadWorkspaceData(false);
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error on logout
    }
    clearSessionToken();
    setIsAuthenticated(false);
    setDebts([]);
    setOwners([]);
    setCurrentOwnerName('');
    setCurrentOwnerId('');
    setCurrentOwnerPhone('');
    setCurrentOwnerUsername('');
    setIsProfileOpen(false);
    setIsMoreMenuOpen(false);
    setAuthNotice('Вы вышли из профиля. Войдите снова с помощью 6-значного кода в Telegram.');
  };

  // Initialize Telegram WebApp SDK and verify owner access via Telegram initData
  useEffect(() => {
    initTelegramApp((darkScheme) => {
      setIsDark(darkScheme);
    });

    void loadWorkspaceData(false);
  }, [loadWorkspaceData]);

  // Auto-refresh debts & profile whenever switching back between Telegram and Browser
  useEffect(() => {
    if (!isAuthenticated) return;
    let lastSyncAt = Date.now();
    const syncIfStale = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastSyncAt < 3000) return;
      lastSyncAt = now;
      void loadWorkspaceData(true);
    };
    window.addEventListener('focus', syncIfStale);
    document.addEventListener('visibilitychange', syncIfStale);
    return () => {
      window.removeEventListener('focus', syncIfStale);
      document.removeEventListener('visibilitychange', syncIfStale);
    };
  }, [isAuthenticated, loadWorkspaceData]);

  // Sync dark class on html root
  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  // Keep detailDebt synchronized when debts list updates
  useEffect(() => {
    if (detailDebt) {
      const fresh = debts.find((d) => d.id === detailDebt.id) || null;
      setDetailDebt(fresh);
    }
  }, [debts, detailDebt?.id]);

  const fetchOwners = async () => {
    try {
      const res = await apiFetch('/api/owners');
      if (res.ok) {
        const data = await res.json();
        if (data.ok && Array.isArray(data.owners)) {
          setOwners(data.owners);
        }
      }
    } catch {
      // ignore transient error
    }
  };

  // Create or Update Debt in Cloud SQL
  const handleSaveDebt = async (payload: DebtFormSubmitPayload) => {
    setActionError(null);
    if (editingDebt) {
      const res = await apiFetch(`/api/debts/${encodeURIComponent(editingDebt.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Не удалось обновить запись');
      }
      setDebts((prev) => prev.map((d) => (d.id === editingDebt.id ? data.debt : d)));
      setEditingDebt(null);
    } else {
      const res = await apiFetch('/api/debts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Не удалось создать запись');
      }
      setDebts((prev) => [data.debt, ...prev]);
      setActiveDirection(payload.type);
    }
  };

  // Delete Debt in Cloud SQL
  const handleDeleteDebt = async (debtId: string) => {
    setActionError(null);
    try {
      const res = await apiFetch(`/api/debts/${encodeURIComponent(debtId)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'Не удалось удалить запись');
        return;
      }
      setDebts((prev) => prev.filter((d) => d.id !== debtId));
      if (detailDebt?.id === debtId) setDetailDebt(null);
    } catch {
      setActionError('Ошибка сети при удалении записи');
    }
  };

  // Toggle Settled status in Cloud SQL
  const handleToggleSettle = async (debt: Debt) => {
    setActionError(null);
    try {
      const willSettle = !debt.isSettled;
      const res = await apiFetch(`/api/debts/${encodeURIComponent(debt.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isSettled: willSettle,
          status: willSettle ? 'settled' : 'active',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'Не удалось изменить статус долга');
        return;
      }
      setDebts((prev) => prev.map((d) => (d.id === debt.id ? data.debt : d)));
    } catch {
      setActionError('Ошибка сети при обновлении статуса');
    }
  };

  // Record Partial or Full Repayment in Cloud SQL
  const handleAddRepayment = async (
    debtId: string,
    amount: number,
    note?: string,
    date?: string
  ) => {
    setActionError(null);
    const res = await apiFetch(`/api/debts/${encodeURIComponent(debtId)}/repayments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, note, date }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Не удалось сохранить платёж');
    }
    setDebts((prev) => prev.map((d) => (d.id === debtId ? data.debt : d)));
  };

  // Add Amount to Existing Debt in Cloud SQL (with optional note, invoice photo, and date)
  const handleAddDebtAmount = async (
    debtId: string,
    amount: number,
    note?: string,
    receiptFileId?: string,
    date?: string
  ) => {
    setActionError(null);
    const res = await apiFetch(`/api/debts/${encodeURIComponent(debtId)}/additions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, note, receiptFileId, date }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Не удалось добавить сумму к долгу');
    }
    setDebts((prev) => prev.map((d) => (d.id === debtId ? data.debt : d)));
  };

  const handleOpenReceipt = (ref: { fileId?: string; url?: string; caption?: string }) => {
    setReceiptLightbox(ref);
  };

  const handleSaveBotConfig = (newConfig: BotConfig) => {
    setBotConfig(newConfig);
    saveBotConfig(newConfig);
  };

  const handleExportBackup = () => {
    triggerHaptic('success');
    const dataStr =
      'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(debts, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute(
      'download',
      `melochey_debts_${new Date().toISOString().split('T')[0]}.json`
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  // Separate live balance calculations for Clients vs Suppliers in selected currency
  const balances = useMemo(() => {
    let clientsTotal = 0;
    let clientsActiveCount = 0;
    let suppliersTotal = 0;
    let suppliersActiveCount = 0;

    for (const d of debts) {
      if (d.isSettled) continue;
      const rem = calculateRemaining(d);
      if (d.type === 'i_lent') {
        clientsActiveCount += 1;
        if (d.currency === selectedCurrency) clientsTotal += rem;
      } else {
        suppliersActiveCount += 1;
        if (d.currency === selectedCurrency) suppliersTotal += rem;
      }
    }

    return {
      clientsTotal,
      clientsActiveCount,
      suppliersTotal,
      suppliersActiveCount,
      netBalance: clientsTotal - suppliersTotal,
    };
  }, [debts, selectedCurrency]);

  // Debts belonging to currently selected direction tab
  const directionDebts = useMemo(
    () => debts.filter((d) => d.type === activeDirection),
    [debts, activeDirection]
  );

  // Filter counts for active direction tab
  const statusCounts = useMemo(
    () => ({
      all: directionDebts.filter((d) => !d.isSettled).length,
      overdue: directionDebts.filter((d) => getDebtStatus(d) === 'overdue').length,
      urgent: directionDebts.filter((d) => getDebtStatus(d) === 'urgent').length,
      settled: directionDebts.filter((d) => d.isSettled).length,
    }),
    [directionDebts]
  );

  // Filtered and sorted debts for main feed
  const filteredDebts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return directionDebts
      .filter((debt) => {
        if (statusFilter === 'all') {
          if (debt.isSettled && !q) return false;
        } else if (statusFilter === 'overdue') {
          if (getDebtStatus(debt) !== 'overdue') return false;
        } else if (statusFilter === 'urgent') {
          if (getDebtStatus(debt) !== 'urgent') return false;
        } else if (statusFilter === 'settled') {
          if (!debt.isSettled) return false;
        }

        if (q) {
          const matchName = debt.name.toLowerCase().includes(q);
          const matchPhone = (debt.phone || '').replace(/[^\d+]/g, '').includes(q);
          const matchNotes = (debt.notes || '').toLowerCase().includes(q);
          const matchOwner = (debt.createdByName || '').toLowerCase().includes(q);
          if (!matchName && !matchPhone && !matchNotes && !matchOwner) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'dueDateAsc') {
          return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
        }
        if (sortBy === 'amountDesc') {
          return calculateRemaining(b) - calculateRemaining(a);
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [directionDebts, statusFilter, searchQuery, sortBy]);

  const cycleSort = () => {
    triggerHaptic('selection');
    setSortBy((prev) =>
      prev === 'dueDateAsc'
        ? 'amountDesc'
        : prev === 'amountDesc'
        ? 'createdAtDesc'
        : 'dueDateAsc'
    );
  };

  const sortLabel =
    sortBy === 'dueDateAsc'
      ? 'По сроку'
      : sortBy === 'amountDesc'
      ? 'По сумме'
      : 'Новые';

  const handleBottomTabChange = (tab: NavTab) => {
    setActiveNavTab(tab);
    if (tab === 'contacts') {
      setIsContactsOpen(true);
    } else if (tab === 'analytics') {
      setIsAnalyticsOpen(true);
    }
  };

  // Initial Loading Splash
  if (!authReady && isLoadingData) {
    return (
      <div className="min-h-screen bg-[var(--app-bg)] flex flex-col items-center justify-center p-6 text-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-blue-600/10 text-blue-600 flex items-center justify-center">
          <RefreshCw className="w-5 h-5 animate-spin" />
        </div>
        <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          Загрузка «1000 мелочей»…
        </div>
      </div>
    );
  }

  // Telegram 6-digit OTP Login / Profile Creation Screen (Browser & Telegram fallback)
  if (authReady && !isAuthenticated) {
    return (
      <TelegramAuthScreen
        initialNotice={authNotice}
        onAuthenticated={handleAuthenticated}
        onRetryTelegramInit={() => void loadWorkspaceData(false)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--app-bg)] text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors pb-24">
      {/* Compact Sticky TopBar */}
      <TopBar
        ownerName={currentOwnerName}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onOpenGeneralPdf={() => setIsGeneralPdfOpen(true)}
        onOpenProfile={() => setIsProfileOpen(true)}
        onOpenMoreMenu={() => setIsMoreMenuOpen(true)}
      />

      {/* Responsive Workspace Container */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 pt-4 space-y-4">
        {/* Error Banner (Isolated, no technical DB internals) */}
        {actionError && (
          <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="p-1 text-rose-500 hover:text-rose-700"
              aria-label="Скрыть уведомление"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Prompt to complete phone sharing in Telegram bot for full Browser <-> Telegram sync */}
        {isAuthenticated && !currentOwnerPhone && (
          <div className="p-3 rounded-2xl bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-900/60 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="text-blue-900 dark:text-blue-200">
              <span className="font-bold">Завершите профиль:</span> поделитесь номером телефона в боте для входа с любого браузера.
            </div>
            <a
              href="https://t.me/melochey_control_bot?start=register"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                triggerHaptic('selection');
                const tgWebApp = (window as unknown as {
                  Telegram?: { WebApp?: { openTelegramLink?: (url: string) => void } };
                }).Telegram?.WebApp;
                if (tgWebApp?.openTelegramLink) {
                  tgWebApp.openTelegramLink('https://t.me/melochey_control_bot?start=register');
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs whitespace-nowrap transition"
            >
              Поделиться номером
            </a>
          </div>
        )}

        {/* Top Switcher Tabs: Клиенты (Мне должны) & Поставщики (Я должен) with Separate Live Balances */}
        <section className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setActiveDirection('i_lent');
            }}
            className={`p-4 rounded-2xl text-left transition border relative overflow-hidden ${
              activeDirection === 'i_lent'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-lg shadow-emerald-600/20'
                : 'bg-[var(--app-surface)] text-slate-900 dark:text-slate-100 border-slate-200/80 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-800'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs font-bold ${
                  activeDirection === 'i_lent'
                    ? 'text-emerald-100'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                Клиенты
              </span>
              <ArrowDownLeft
                className={`w-4 h-4 shrink-0 ${
                  activeDirection === 'i_lent'
                    ? 'text-emerald-100'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              />
            </div>
            <div className="text-[11px] opacity-80 mt-0.5">Мне должны</div>
            <div className="text-xl sm:text-2xl font-extrabold tracking-tight tabular-nums mt-2 truncate">
              {formatAmount(balances.clientsTotal, selectedCurrency)}
            </div>
            <div className="text-[11px] opacity-80 mt-1 tabular-nums">
              Активных: {balances.clientsActiveCount}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setActiveDirection('i_borrowed');
            }}
            className={`p-4 rounded-2xl text-left transition border relative overflow-hidden ${
              activeDirection === 'i_borrowed'
                ? 'bg-amber-600 text-white border-amber-600 shadow-lg shadow-amber-600/20'
                : 'bg-[var(--app-surface)] text-slate-900 dark:text-slate-100 border-slate-200/80 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-800'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs font-bold ${
                  activeDirection === 'i_borrowed'
                    ? 'text-amber-100'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                Поставщики
              </span>
              <ArrowUpRight
                className={`w-4 h-4 shrink-0 ${
                  activeDirection === 'i_borrowed'
                    ? 'text-amber-100'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              />
            </div>
            <div className="text-[11px] opacity-80 mt-0.5">Я должен</div>
            <div className="text-xl sm:text-2xl font-extrabold tracking-tight tabular-nums mt-2 truncate">
              {formatAmount(balances.suppliersTotal, selectedCurrency)}
            </div>
            <div className="text-[11px] opacity-80 mt-1 tabular-nums">
              Активных: {balances.suppliersActiveCount}
            </div>
          </button>
        </section>

        {/* Compact Net Balance Strip + Currency + Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <Wallet className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Чистый баланс:</span>
            <span
              className={`font-extrabold tabular-nums ${
                balances.netBalance >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {balances.netBalance > 0 ? '+' : ''}
              {formatAmount(balances.netBalance, selectedCurrency)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={selectedCurrency}
              onChange={(e) => {
                triggerHaptic('selection');
                setSelectedCurrency(e.target.value as Currency);
              }}
              aria-label="Валюта сводки"
              className="h-9 px-2.5 rounded-xl bg-[var(--app-surface)] border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200"
            >
              {Object.values(CURRENCIES).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.symbol} {c.code}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={cycleSort}
              className="h-9 px-2.5 rounded-xl bg-[var(--app-surface)] border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 hover:border-slate-300 transition whitespace-nowrap"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
              <span>{sortLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                void loadWorkspaceData(true);
              }}
              disabled={isRefreshing}
              className="h-9 w-9 rounded-xl bg-[var(--app-surface)] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:border-slate-300 transition"
              title="Обновить из базы"
              aria-label="Обновить из базы"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Instant Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              activeDirection === 'i_lent'
                ? 'Поиск клиента по имени, телефону или товару…'
                : 'Поиск поставщика по имени, телефону или заметке…'
            }
            className="w-full h-11 pl-10 pr-10 rounded-2xl bg-[var(--app-surface)] border border-slate-200/90 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center"
              aria-label="Очистить поиск"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Status Filter Buttons: Все / Просроченные / Скоро срок / Закрытые */}
        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              { id: 'all', label: 'Все', count: statusCounts.all },
              { id: 'overdue', label: 'Просроч.', count: statusCounts.overdue },
              { id: 'urgent', label: 'Скоро', count: statusCounts.urgent },
              { id: 'settled', label: 'Закрытые', count: statusCounts.settled },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setStatusFilter(tab.id);
                }}
                className={`min-h-[40px] px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                  active
                    ? tab.id === 'overdue'
                      ? 'bg-rose-600 text-white'
                      : tab.id === 'urgent'
                      ? 'bg-amber-500 text-white'
                      : 'bg-blue-600 text-white'
                    : 'bg-[var(--app-surface)] border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                <span className="truncate">{tab.label}</span>
                <span
                  className={`text-[11px] tabular-nums ${
                    active ? 'opacity-90' : 'text-slate-400'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Debts List (1-col Mobile -> 2-col Desktop) */}
        <section className="pb-4">
          {filteredDebts.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredDebts.map((debt) => (
                <DebtCard
                  key={debt.id}
                  debt={debt}
                  onSelect={(d) => setDetailDebt(d)}
                  onOpenRepay={(d) => setRepayingDebt(d)}
                  onOpenReceipt={handleOpenReceipt}
                  onOpenReminder={(d) => setReminderDebt(d)}
                  onOpenIOU={(d) => setIouDebt(d)}
                  onToggleSettle={handleToggleSettle}
                />
              ))}
            </div>
          ) : (
            <div className="py-12 px-5 text-center rounded-3xl bg-[var(--app-surface)] border border-slate-200/80 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                {searchQuery
                  ? 'Ничего не найдено'
                  : statusFilter === 'settled'
                  ? 'Закрытых записей пока нет'
                  : activeDirection === 'i_lent'
                  ? 'Активных долгов клиентов нет'
                  : 'Активных долгов поставщикам нет'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                {searchQuery
                  ? `По запросу «${searchQuery}» совпадений нет.`
                  : 'Добавьте запись у прилавка кнопкой ниже или просто напишите боту в чат, например: «Алишер 500».'}
              </p>
              <div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('impact');
                    setEditingDebt(null);
                    setIsFormOpen(true);
                  }}
                  className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold text-xs inline-flex items-center gap-1.5 transition"
                >
                  <Plus className="w-4 h-4 stroke-[3]" />
                  <span>Добавить запись</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Mobile-First Bottom Navigation Bar */}
      <BottomNavBar
        activeTab={activeNavTab}
        onTabChange={handleBottomTabChange}
        onOpenNewDebt={() => {
          setEditingDebt(null);
          setIsFormOpen(true);
        }}
      />

      {/* Modals */}
      <DebtFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingDebt(null);
        }}
        onSave={handleSaveDebt}
        initialData={editingDebt}
        defaultCurrency={selectedCurrency}
        defaultDirection={activeDirection}
      />

      <DebtDetailModal
        isOpen={Boolean(detailDebt)}
        debt={detailDebt}
        onClose={() => setDetailDebt(null)}
        onEdit={(debt) => {
          setDetailDebt(null);
          setEditingDebt(debt);
          setIsFormOpen(true);
        }}
        onDelete={handleDeleteDebt}
        onToggleSettle={handleToggleSettle}
        onOpenRepay={(debt) => setRepayingDebt(debt)}
        onOpenAddAmount={(debt) => setAddingAmountDebt(debt)}
        onOpenReceipt={handleOpenReceipt}
        onOpenReminder={(debt) => setReminderDebt(debt)}
        onOpenIOU={(debt) => setIouDebt(debt)}
      />

      <RepaymentModal
        isOpen={Boolean(repayingDebt)}
        debt={repayingDebt}
        onClose={() => setRepayingDebt(null)}
        onAddRepayment={handleAddRepayment}
      />

      <AddDebtAmountModal
        isOpen={Boolean(addingAmountDebt)}
        debt={addingAmountDebt}
        onClose={() => setAddingAmountDebt(null)}
        onAddAmount={handleAddDebtAmount}
      />

      <ReminderModal
        isOpen={Boolean(reminderDebt)}
        debt={reminderDebt}
        onClose={() => setReminderDebt(null)}
        botConfig={botConfig}
      />

      <IOUReceiptModal
        isOpen={Boolean(iouDebt)}
        debt={iouDebt}
        onClose={() => setIouDebt(null)}
        onOpenReceipt={handleOpenReceipt}
      />

      <ReceiptViewerModal
        isOpen={Boolean(receiptLightbox)}
        fileId={receiptLightbox?.fileId || null}
        photoUrl={receiptLightbox?.url || null}
        caption={receiptLightbox?.caption}
        onClose={() => setReceiptLightbox(null)}
      />

      <BotSettingsModal
        isOpen={isBotSettingsOpen}
        config={botConfig}
        onSaveConfig={handleSaveBotConfig}
        onClose={() => setIsBotSettingsOpen(false)}
      />

      <ReportScheduleModal
        isOpen={isReportsOpen}
        onClose={() => setIsReportsOpen(false)}
        defaultChatId={currentOwnerId || (telegramUser.id ? String(telegramUser.id) : botConfig.chatId)}
        onOpenGeneralPdf={() => setIsGeneralPdfOpen(true)}
      />

      <GeneralReportPdfModal
        isOpen={isGeneralPdfOpen}
        onClose={() => setIsGeneralPdfOpen(false)}
        debts={debts}
        selectedCurrency={selectedCurrency}
      />

      <AccessControlModal
        isOpen={isAccessControlOpen}
        onClose={() => setIsAccessControlOpen(false)}
        owners={owners}
        currentUserId={currentOwnerId || (telegramUser.id ? String(telegramUser.id) : '')}
        telegramUser={telegramUser}
        onRefreshOwners={fetchOwners}
      />

      <ContactsModal
        isOpen={isContactsOpen}
        onClose={() => {
          setIsContactsOpen(false);
          setActiveNavTab('debts');
        }}
        debts={debts}
        selectedCurrency={selectedCurrency}
        onSelectDebt={(d) => setDetailDebt(d)}
        onOpenReminder={(d) => setReminderDebt(d)}
      />

      <AnalyticsModal
        isOpen={isAnalyticsOpen}
        onClose={() => {
          setIsAnalyticsOpen(false);
          setActiveNavTab('debts');
        }}
        debts={debts}
        selectedCurrency={selectedCurrency}
        onOpenGeneralPdf={() => setIsGeneralPdfOpen(true)}
      />

      <MoreMenuModal
        isOpen={isMoreMenuOpen}
        onClose={() => {
          setIsMoreMenuOpen(false);
          setActiveNavTab('debts');
        }}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onOpenProfile={() => setIsProfileOpen(true)}
        onOpenAccessControl={() => setIsAccessControlOpen(true)}
        onOpenBotSettings={() => setIsBotSettingsOpen(true)}
        onOpenReports={() => setIsReportsOpen(true)}
        onExportBackup={handleExportBackup}
        onOpenSecurityFAQ={() => setIsSecurityFAQOpen(true)}
        ownersCount={owners.length}
      />

      <ProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        ownerId={currentOwnerId}
        ownerName={currentOwnerName}
        ownerPhone={currentOwnerPhone}
        ownerUsername={currentOwnerUsername}
        onProfileUpdated={(updated) => {
          setCurrentOwnerName(updated.name);
          setCurrentOwnerPhone(updated.phone || '');
          void fetchOwners();
        }}
        onLogout={() => void handleLogout()}
      />

      <SecurityFAQModal
        isOpen={isSecurityFAQOpen}
        onClose={() => setIsSecurityFAQOpen(false)}
      />
    </div>
  );
}
