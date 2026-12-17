import React from 'react';
import { Wallet, PlusCircle, Users, PieChart } from 'lucide-react';
import { triggerHaptic } from '../utils/telegram';

export type NavTab = 'debts' | 'contacts' | 'analytics';

interface BottomNavBarProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  onOpenNewDebt: () => void;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  onTabChange,
  onOpenNewDebt,
}) => {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[var(--app-surface)]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/80 pb-[max(0.4rem,env(safe-area-inset-bottom,0.4rem))] pt-1">
      <div className="max-w-5xl mx-auto px-2 grid grid-cols-4 items-center">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            onTabChange('debts');
          }}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition ${
            activeTab === 'debts'
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Wallet className="w-5 h-5" />
          <span className="text-[11px] font-semibold whitespace-nowrap">Долги</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('impact');
            onOpenNewDebt();
          }}
          className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-blue-600 dark:text-blue-400 active:scale-95 transition"
        >
          <PlusCircle className="w-5 h-5 stroke-[2.4]" />
          <span className="text-[11px] font-bold whitespace-nowrap">+ Добавить</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            onTabChange('contacts');
          }}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition ${
            activeTab === 'contacts'
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-[11px] font-semibold whitespace-nowrap">Контакты</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            onTabChange('analytics');
          }}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition ${
            activeTab === 'analytics'
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <PieChart className="w-5 h-5" />
          <span className="text-[11px] font-semibold whitespace-nowrap">Аналитика</span>
        </button>
      </div>
    </nav>
  );
};
