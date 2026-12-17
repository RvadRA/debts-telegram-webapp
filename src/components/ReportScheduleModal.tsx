import React, { useState, useEffect } from 'react';
import {
  X,
  FileSpreadsheet,
  Clock,
  Send,
  Check,
  Download,
  AlertCircle,
} from 'lucide-react';
import { ReportFrequency } from '../types/debt';
import { triggerHaptic } from '../utils/telegram';
import { apiFetch, downloadCsvReportAuthenticated } from '../utils/api';

interface ReportScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultChatId?: string;
  onOpenGeneralPdf?: () => void;
}

export const ReportScheduleModal: React.FC<ReportScheduleModalProps> = ({
  isOpen,
  onClose,
  defaultChatId = '',
  onOpenGeneralPdf,
}) => {
  const [frequency, setFrequency] = useState<ReportFrequency>('daily');
  const [time, setTime] = useState('09:00');
  const [chatId, setChatId] = useState(defaultChatId);
  const [includeSettled, setIncludeSettled] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSendingNow, setIsSendingNow] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setIsLoading(true);
    apiFetch('/api/reports/schedule')
      .then((res) => res.json())
      .then((data) => {
        if (data.ok && data.schedule) {
          setFrequency(data.schedule.frequency || 'off');
          setTime(data.schedule.time || '09:00');
          setChatId(data.schedule.chatId || defaultChatId);
          setIncludeSettled(Boolean(data.schedule.includeSettled));
        }
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [isOpen, defaultChatId]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setIsLoading(true);
    setStatusMessage(null);
    try {
      const res = await apiFetch('/api/reports/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frequency, time, includeSettled }),
      });
      const data = await res.json();
      if (data.ok) {
        triggerHaptic('success');
        setStatusMessage({ type: 'success', text: 'Расписание сохранено!' });
        setTimeout(onClose, 900);
      } else {
        triggerHaptic('error');
        setStatusMessage({ type: 'error', text: data.error || 'Ошибка сохранения' });
      }
    } catch {
      setStatusMessage({ type: 'error', text: 'Ошибка соединения с сервером' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendReportNow = async () => {
    setIsSendingNow(true);
    setStatusMessage(null);
    try {
      const res = await apiFetch('/api/reports/send-now', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId: chatId.trim(),
          includeSettled,
          title: 'Отчет по долгам «1000 мелочей»',
        }),
      });
      const data = await res.json();
      if (data.ok) {
        triggerHaptic('success');
        setStatusMessage({ type: 'success', text: 'CSV отчёт отправлен в Telegram!' });
      } else {
        triggerHaptic('error');
        setStatusMessage({ type: 'error', text: data.description || data.error || 'Не удалось отправить' });
      }
    } catch {
      setStatusMessage({ type: 'error', text: 'Ошибка связи с сервером' });
    } finally {
      setIsSendingNow(false);
    }
  };

  const handleDownloadCsv = async () => {
    triggerHaptic('light');
    const ok = await downloadCsvReportAuthenticated();
    if (!ok) {
      setStatusMessage({ type: 'error', text: 'Не удалось скачать CSV файл' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full sm:max-w-md bg-[var(--app-surface)] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Отчёты и расписание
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

        <div className="p-5 overflow-y-auto space-y-4">
          {statusMessage && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                  : 'bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
              }`}
            >
              {statusMessage.type === 'success' ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
              <span>{statusMessage.text}</span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            {([
              { id: 'daily', label: 'Ежедневно' },
              { id: 'weekly', label: 'Раз в неделю' },
              { id: 'off', label: 'Отключено' },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setFrequency(item.id);
                }}
                className={`min-h-[40px] rounded-lg text-xs font-bold transition ${
                  frequency === item.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {frequency !== 'off' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Время отправки
              </label>
              <div className="relative">
                <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full h-11 pl-9 pr-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold"
                />
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSettled}
              onChange={(e) => setIncludeSettled(e.target.checked)}
              className="w-4 h-4 rounded"
            />
            <span>Включать закрытые долги в отчёт</span>
          </label>

          <button
            type="button"
            disabled={isSendingNow}
            onClick={handleSendReportNow}
            className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>{isSendingNow ? 'Отправка...' : 'Отправить CSV в Telegram сейчас'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="min-h-[42px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Скачать CSV</span>
            </button>

            {onOpenGeneralPdf && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGeneralPdf();
                }}
                className="min-h-[42px] rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Сводный PDF</span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={isLoading}
            onClick={handleSave}
            className="w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
          >
            Сохранить расписание
          </button>
        </div>
      </div>
    </div>
  );
};
