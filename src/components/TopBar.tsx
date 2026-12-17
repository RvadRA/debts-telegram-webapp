import React from 'react';
import { Sun, Moon, Settings, FileText, User } from 'lucide-react';
import { triggerHaptic } from '../utils/telegram';

interface TopBarProps {
  ownerName?: string;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenGeneralPdf: () => void;
  onOpenProfile: () => void;
  onOpenMoreMenu: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  ownerName,
  isDark,
  onToggleTheme,
  onOpenGeneralPdf,
  onOpenProfile,
  onOpenMoreMenu,
}) => {
  const shortName = ownerName ? ownerName.split(/\s+/)[0].slice(0, 12) : '';

  return (
    <header className="sticky top-0 z-30 h-14 bg-[var(--app-surface)]/90 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/80 transition-colors">
      <div className="max-w-5xl mx-auto h-full px-4 flex items-center justify-between gap-2">
        <div className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          1000 мелочей
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onOpenProfile();
            }}
            className="min-h-[38px] px-2.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700 flex items-center gap-1.5 text-xs font-semibold transition max-w-[130px]"
            title="Мой профиль"
            aria-label="Мой профиль"
          >
            <User className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            {shortName && <span className="truncate">{shortName}</span>}
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onOpenGeneralPdf();
            }}
            className="min-h-[40px] min-w-[40px] rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition"
            title="Сводный PDF отчёт"
            aria-label="Сводный PDF отчёт"
          >
            <FileText className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onToggleTheme();
            }}
            className="min-h-[40px] min-w-[40px] rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition"
            title="Сменить тему"
            aria-label="Сменить тему"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onOpenMoreMenu();
            }}
            className="min-h-[40px] min-w-[40px] rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition"
            title="Настройки и доступ"
            aria-label="Настройки и доступ"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
