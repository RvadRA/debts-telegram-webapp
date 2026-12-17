import React from 'react';
import {
  X,
  ShieldCheck,
  Bot,
  FileSpreadsheet,
  Download,
  Moon,
  Sun,
  HelpCircle,
  ChevronRight,
  User,
} from 'lucide-react';
import { triggerHaptic } from '../utils/telegram';

interface MoreMenuModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenProfile: () => void;
  onOpenAccessControl: () => void;
  onOpenBotSettings: () => void;
  onOpenReports: () => void;
  onExportBackup: () => void;
  onOpenSecurityFAQ: () => void;
  ownersCount: number;
}

export const MoreMenuModal: React.FC<MoreMenuModalProps> = ({
  isOpen,
  onClose,
  isDark,
  onToggleTheme,
  onOpenProfile,
  onOpenAccessControl,
  onOpenBotSettings,
  onOpenReports,
  onExportBackup,
  onOpenSecurityFAQ,
  ownersCount,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-[var(--app-surface)] w-full max-w-lg rounded-t-[28px] sm:rounded-3xl p-5 shadow-2xl border border-slate-200/80 dark:border-slate-800 max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              Настройки магазина
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Доступ владельцев, бот, автоотчёты и экспорт
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="min-h-[40px] min-w-[40px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 flex items-center justify-center"
            aria-label="Закрыть"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Menu Items */}
        <div className="py-3 space-y-2 overflow-y-auto flex-1">
          {/* 0. My Profile */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onClose();
              onOpenProfile();
            }}
            className="w-full p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200/70 dark:border-blue-900/40 flex items-center justify-between hover:bg-blue-100/60 transition group text-left"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Мой профиль
                </div>
                <div className="text-xs text-blue-700 dark:text-blue-300">
                  Телефон, Telegram ID и вход по коду
                </div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-blue-500 group-hover:translate-x-0.5 transition shrink-0" />
          </button>

          {/* 1. Access Control */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onClose();
              onOpenAccessControl();
            }}
            className="w-full p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/40 flex items-center justify-between hover:bg-amber-100/60 transition group text-left"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Владельцы магазина
                </div>
                <div className="text-xs text-amber-700 dark:text-amber-300">
                  Активных владельцев в базе: {ownersCount}
                </div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-amber-500 group-hover:translate-x-0.5 transition shrink-0" />
          </button>

          {/* 2. Telegram Bot Status */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onClose();
              onOpenBotSettings();
            }}
            className="w-full p-3.5 rounded-2xl bg-sky-50/70 dark:bg-sky-950/20 border border-sky-200/70 dark:border-sky-900/40 flex items-center justify-between hover:bg-sky-100/60 transition group text-left"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500 text-white flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Telegram-бот @melochey_control_bot
                </div>
                <div className="text-xs text-sky-700 dark:text-sky-300">
                  Быстрый ввод текстом, голосом и команды
                </div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-sky-500 group-hover:translate-x-0.5 transition shrink-0" />
          </button>

          {/* 3. Automatic Reports & Excel */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onClose();
              onOpenReports();
            }}
            className="w-full p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/40 flex items-center justify-between hover:bg-emerald-100/60 transition group text-left"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Автоотчёты и Excel (CSV)
                </div>
                <div className="text-xs text-emerald-700 dark:text-emerald-300">
                  Расписание сводок и выгрузка таблицы
                </div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-emerald-600 group-hover:translate-x-0.5 transition shrink-0" />
          </button>

          {/* 4. Security & Access FAQ */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onClose();
              onOpenSecurityFAQ();
            }}
            className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 transition group text-left"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500 text-white flex items-center justify-center shrink-0">
                <HelpCircle className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Защита Telegram ID и API
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Как работает проверка подписи initData
                </div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-400 group-hover:translate-x-0.5 transition shrink-0" />
          </button>

          {/* 5. Theme Toggle */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onToggleTheme();
            }}
            className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-700 text-white flex items-center justify-center shrink-0">
                {isDark ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5" />}
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isDark ? 'Светлая тема' : 'Тёмная тема'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Адаптация под тему Telegram
                </div>
              </div>
            </div>
            <span className="text-xs font-semibold text-slate-500">
              {isDark ? 'Тёмная' : 'Светлая'}
            </span>
          </button>

          {/* 6. Export JSON backup */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              onClose();
              onExportBackup();
            }}
            className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 transition text-left"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-600 text-white flex items-center justify-center shrink-0">
                <Download className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Резервная копия JSON
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Сохранить текущую выгрузку на устройство
                </div>
              </div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
