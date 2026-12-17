import React, { useState } from 'react';
import {
  X,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Trash2,
  Copy,
  Check,
  Crown,
  AlertCircle,
} from 'lucide-react';
import { ShopOwner, TelegramWebAppUser } from '../types/debt';
import { triggerHaptic } from '../utils/telegram';
import { apiFetch } from '../utils/api';

interface AccessControlModalProps {
  isOpen: boolean;
  onClose: () => void;
  owners: ShopOwner[];
  currentUserId: string;
  telegramUser: TelegramWebAppUser;
  onRefreshOwners: () => void;
}

export const AccessControlModal: React.FC<AccessControlModalProps> = ({
  isOpen,
  onClose,
  owners,
  currentUserId,
  telegramUser,
  onRefreshOwners,
}) => {
  const [newOwnerId, setNewOwnerId] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    triggerHaptic('success');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleAddOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanId = newOwnerId.trim();
    if (!/^\d+$/.test(cleanId)) {
      setErrorMsg('Введите числовой Telegram ID владельца');
      triggerHaptic('error');
      return;
    }

    setIsLoading(true);
    try {
      const res = await apiFetch('/api/owners/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: cleanId,
          name: newOwnerName.trim() || 'Второй владелец',
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setSuccessMsg('Владелец добавлен в PostgreSQL. Доступ активирован.');
        setNewOwnerId('');
        setNewOwnerName('');
        triggerHaptic('success');
        onRefreshOwners();
      } else {
        setErrorMsg(data.error || 'Не удалось добавить владельца');
        triggerHaptic('error');
      }
    } catch {
      setErrorMsg('Ошибка соединения с сервером');
      triggerHaptic('error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRemoveOwner = async (ownerIdToRemove: string) => {
    if (owners.length <= 1) {
      setErrorMsg('Нельзя удалить единственного владельца.');
      triggerHaptic('error');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch('/api/owners/remove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ownerIdToRemove }),
      });
      const data = await res.json();
      if (data.ok) {
        setSuccessMsg('Доступ владельца отозван.');
        triggerHaptic('success');
        onRefreshOwners();
      } else {
        setErrorMsg(data.error || 'Не удалось удалить владельца');
        triggerHaptic('error');
      }
    } catch {
      setErrorMsg('Ошибка соединения с сервером');
      triggerHaptic('error');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full sm:max-w-md bg-[var(--app-surface)] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Владельцы магазина ({owners.length}/2)
              </h2>
              <p className="text-xs text-slate-500">Защита HMAC-SHA256 + PostgreSQL</p>
            </div>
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

        <div className="p-5 overflow-y-auto space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="space-y-2.5">
            {owners.map((o, idx) => (
              <div
                key={o.id}
                className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    {idx === 0 ? <Crown className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {o.name}
                    </div>
                    <div className="text-xs text-slate-500 font-mono">
                      ID: {o.id} {o.username ? `· @${o.username}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(o.id, o.id)}
                    className="p-2 rounded-xl text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-700"
                    title="Скопировать ID"
                  >
                    {copiedId === o.id ? (
                      <Check className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                  {owners.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveOwner(o.id)}
                      className="p-2 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                      title="Удалить владельца"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {owners.length < 2 && (
            <form
              onSubmit={handleAddOwner}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-3"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                <UserPlus className="w-4 h-4 text-blue-600" />
                <span>Добавить владельца по Telegram ID</span>
              </div>
              <input
                type="text"
                value={newOwnerId}
                onChange={(e) => setNewOwnerId(e.target.value)}
                placeholder="Числовой Telegram ID (например: 987654321)"
                className="w-full h-10 px-3 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
              <input
                type="text"
                value={newOwnerName}
                onChange={(e) => setNewOwnerName(e.target.value)}
                placeholder="Имя владельца (например: Алишер)"
                className="w-full h-10 px-3 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {isLoading ? 'Сохранение...' : 'Добавить владельца'}
              </button>
            </form>
          )}

          {telegramUser.id && (
            <div className="text-xs text-slate-500 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <span>Ваш Telegram ID: <code className="font-mono font-bold">{currentUserId || telegramUser.id}</code></span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
