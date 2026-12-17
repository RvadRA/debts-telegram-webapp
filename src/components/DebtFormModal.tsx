import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Camera,
  Upload,
  Trash2,
  Calendar,
  User,
  Phone,
  DollarSign,
  Receipt,
  FileText,
  ArrowDownLeft,
  ArrowUpRight,
  AlertCircle,
  RotateCw,
  AtSign,
  Loader2,
} from 'lucide-react';
import { Currency, Debt, DebtType } from '../types/debt';
import { CURRENCIES } from '../utils/formatters';
import {
  configureBackButton,
  configureMainButton,
  hideBackButton,
  hideMainButton,
  triggerHaptic,
} from '../utils/telegram';
import { uploadReceiptToServer } from '../utils/api';
import { ReceiptImage } from './ReceiptImage';

export interface DebtFormSubmitPayload {
  type: DebtType;
  name: string;
  phone: string;
  debtorTelegramId?: string;
  amount: number;
  currency: Currency;
  dueDate: string;
  startDate: string;
  isRecurring: boolean;
  recurringInterval: 'monthly' | 'weekly';
  recurringDayOfMonth: number;
  notes: string;
  receiptFileId?: string;
  receiptCaption?: string;
}

interface DebtFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (debt: DebtFormSubmitPayload) => Promise<void> | void;
  initialData?: Debt | null;
  defaultCurrency: Currency;
  defaultDirection?: DebtType;
}

export const DebtFormModal: React.FC<DebtFormModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialData,
  defaultCurrency,
  defaultDirection = 'i_lent',
}) => {
  const [type, setType] = useState<DebtType>(defaultDirection);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [debtorTelegramId, setDebtorTelegramId] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [dueDate, setDueDate] = useState('');
  const [startDate, setStartDate] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurringDayOfMonth, setRecurringDayOfMonth] = useState<number>(1);
  const [notes, setNotes] = useState('');
  const [receiptFileId, setReceiptFileId] = useState<string | undefined>(undefined);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | undefined>(undefined);
  const [receiptCaption, setReceiptCaption] = useState('');
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const getDatePlusDays = (days: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().split('T')[0];
  };

  useEffect(() => {
    if (initialData) {
      setType(initialData.type);
      setName(initialData.name);
      setPhone(initialData.phone || '');
      setDebtorTelegramId(initialData.debtorTelegramId || '');
      setAmount(initialData.amount.toString());
      setCurrency(initialData.currency);
      setDueDate(initialData.dueDate);
      setStartDate(initialData.startDate || new Date().toISOString().split('T')[0]);
      setIsRecurring(Boolean(initialData.isRecurring));
      setRecurringDayOfMonth(initialData.recurringDayOfMonth || 1);
      setNotes(initialData.notes || '');
      setReceiptFileId(initialData.receiptFileId);
      setLocalPreviewUrl(undefined);
      setReceiptCaption(initialData.receiptCaption || '');
    } else {
      setType(defaultDirection);
      setName('');
      setPhone('');
      setDebtorTelegramId('');
      setAmount('');
      setCurrency(defaultCurrency);
      setDueDate(getDatePlusDays(7));
      setStartDate(new Date().toISOString().split('T')[0]);
      setIsRecurring(false);
      setRecurringDayOfMonth(1);
      setNotes('');
      setReceiptFileId(undefined);
      setLocalPreviewUrl(undefined);
      setReceiptCaption('');
    }
    setError(null);
    setIsUploadingReceipt(false);
    setIsSubmitting(false);
  }, [initialData, isOpen, defaultCurrency, defaultDirection]);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSubmitting || isUploadingReceipt) return;

    if (!name.trim()) {
      setError('Укажите имя клиента или поставщика');
      triggerHaptic('error');
      return;
    }

    const numericAmount = parseFloat(
      amount
        .trim()
        .replace(/\s+/g, '')
        .replace(/,/g, '.')
        .replace(/(\d+(?:\.\d+)?)\s*(?:тыс\.?|к|k)/i, (_, digits) => String(parseFloat(digits) * 1000))
        .replace(/[^\d.]/g, '')
    );
    if (Number.isNaN(numericAmount) || numericAmount <= 0) {
      setError('Укажите корректную сумму больше нуля');
      triggerHaptic('error');
      return;
    }

    if (!dueDate) {
      setError('Выберите дату планируемого возврата');
      triggerHaptic('error');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onSave({
        type,
        name: name.trim(),
        phone: phone.trim(),
        debtorTelegramId: debtorTelegramId.trim() || undefined,
        amount: numericAmount,
        currency,
        dueDate,
        startDate: startDate || new Date().toISOString().split('T')[0],
        isRecurring,
        recurringInterval: 'monthly',
        recurringDayOfMonth,
        notes: notes.trim(),
        receiptFileId,
        receiptCaption: receiptCaption.trim() || undefined,
      });
      triggerHaptic('success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить запись');
      triggerHaptic('error');
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      hideMainButton();
      hideBackButton();
      return;
    }

    configureBackButton(() => {
      triggerHaptic('light');
      onClose();
    });

    configureMainButton({
      text: initialData ? 'Сохранить изменения' : 'Сохранить долг',
      color: type === 'i_lent' ? '#10b981' : '#f59e0b',
      onClick: () => {
        void handleSubmit();
      },
    });

    return () => {
      hideMainButton();
      hideBackButton();
    };
  });

  if (!isOpen) return null;

  const processImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Выберите изображение (JPG, PNG, WebP)');
      return;
    }

    setError(null);
    setIsUploadingReceipt(true);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = async () => {
        try {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 1280;
          const MAX_HEIGHT = 1600;
          let { width, height } = img;

          if (width > height && width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          } else if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas unavailable');

          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.8);
          setLocalPreviewUrl(compressedDataUrl);

          const uploadRes = await uploadReceiptToServer(
            compressedDataUrl,
            name.trim() ? `${name.trim()} ${amount ? `(${amount})` : ''}` : undefined
          );
          if (!uploadRes.ok || !uploadRes.fileId) {
            throw new Error(uploadRes.error || 'Не удалось загрузить чек в Telegram');
          }

          setReceiptFileId(uploadRes.fileId);
          triggerHaptic('success');
        } catch (err) {
          setLocalPreviewUrl(undefined);
          setReceiptFileId(undefined);
          setError(err instanceof Error ? err.message : 'Ошибка загрузки фото чека');
          triggerHaptic('error');
        } finally {
          setIsUploadingReceipt(false);
        }
      };
      img.src = ev.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const quickDates = [
    { label: 'Завтра', days: 1 },
    { label: 'Через 3 дня', days: 3 },
    { label: 'Через неделю', days: 7 },
    { label: 'Через месяц', days: 30 },
  ];

  const quickAmounts = [100, 500, 1000, 5000];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full sm:max-w-lg bg-[var(--app-surface)] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-250">
        {/* Drag Handle */}
        <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 sm:hidden" />

        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {initialData ? 'Редактировать запись' : 'Быстрая запись у прилавка'}
          </h2>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="min-h-[40px] min-w-[40px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 flex items-center justify-center transition"
            aria-label="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 pb-28 sm:pb-5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* 1. Direction Switch */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setType('i_lent');
              }}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                type === 'i_lent'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4 shrink-0" />
              <span>Клиент (Мне должен)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setType('i_borrowed');
              }}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                type === 'i_borrowed'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <ArrowUpRight className="w-4 h-4 shrink-0" />
              <span>Поставщик (Я должен)</span>
            </button>
          </div>

          {/* 2. Debtor Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Имя клиента / Поставщик <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Например: Алишер, Сардор Опт"
                className="w-full h-11 pl-9 pr-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition"
              />
            </div>
          </div>

          {/* 3. Amount + Quick Increment Buttons (+100, +500, +1000, +5000) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Сумма <span className="text-rose-500">*</span>
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <DollarSign className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0"
                  className="w-full h-12 pl-9 pr-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition"
                />
              </div>
              <select
                value={currency}
                onChange={(e) => {
                  triggerHaptic('selection');
                  setCurrency(e.target.value as Currency);
                }}
                className="h-12 px-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-slate-100 shrink-0"
              >
                {Object.values(CURRENCIES).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.symbol} {c.code}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-4 gap-2 mt-2">
              {quickAmounts.map((quick) => (
                <button
                  key={quick}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    const curr = parseFloat(amount.replace(/\s+/g, '').replace(',', '.')) || 0;
                    setAmount(String(curr + quick));
                  }}
                  className="min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-slate-800 dark:text-slate-200 text-xs font-bold tabular-nums active:scale-95 transition whitespace-nowrap"
                >
                  +{quick.toLocaleString('ru-RU')}
                </button>
              ))}
            </div>
          </div>

          {/* 4. Due Date + Quick Chips (Завтра, Через 3 дня, Через неделю, Через месяц) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Срок возврата <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full h-11 pl-9 pr-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mt-2">
              {quickDates.map((preset) => {
                const targetDate = getDatePlusDays(preset.days);
                const isSelected = dueDate === targetDate;
                return (
                  <button
                    key={preset.days}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setDueDate(targetDate);
                    }}
                    className={`min-h-[38px] px-2.5 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                      isSelected
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Phone & Debtor Telegram ID */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Телефон (Telegram / WhatsApp)
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+7 (999) 000-00-00"
                  className="w-full h-11 pl-9 pr-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Telegram ID (авто-напоминания)
              </label>
              <div className="relative">
                <AtSign className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={debtorTelegramId}
                  onChange={(e) => setDebtorTelegramId(e.target.value)}
                  placeholder="Числовой ID (опц.)"
                  className="w-full h-11 pl-9 pr-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>
            </div>
          </div>

          {/* 6. Receipt Photo (Stored in Telegram via file_id, NOT base64 in DB) */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                <Receipt className="w-4 h-4 text-blue-500" />
                <span>Фото чека / накладной</span>
              </div>
              <span className="text-[11px] text-slate-400">Облако Telegram</span>
            </div>

            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) processImageFile(file);
              }}
              className="hidden"
            />
            <input
              type="file"
              ref={cameraInputRef}
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) processImageFile(file);
              }}
              className="hidden"
            />

            {isUploadingReceipt ? (
              <div className="py-6 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                <span>Сохранение чека в Telegram...</span>
              </div>
            ) : receiptFileId || localPreviewUrl ? (
              <div className="space-y-2">
                <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                  <ReceiptImage
                    fileId={receiptFileId}
                    fallbackUrl={localPreviewUrl}
                    alt="Прикрепленный чек"
                    className="w-full max-h-44 object-contain bg-slate-100 dark:bg-slate-950 p-1.5"
                  />
                  <div className="absolute top-2 right-2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg bg-black/70 text-white text-[11px] font-medium"
                    >
                      Заменить
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('warning');
                        setReceiptFileId(undefined);
                        setLocalPreviewUrl(undefined);
                      }}
                      className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center"
                      aria-label="Удалить фото"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={receiptCaption}
                  onChange={(e) => setReceiptCaption(e.target.value)}
                  placeholder="Подпись к чеку (например: Краска + валики)"
                  className="w-full h-9 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    cameraInputRef.current?.click();
                  }}
                  className="min-h-[64px] px-3 rounded-xl border border-dashed border-blue-300 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300 flex flex-col items-center justify-center gap-1 transition active:scale-98"
                >
                  <Camera className="w-4 h-4" />
                  <span className="text-xs font-semibold">Сфотографировать</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    fileInputRef.current?.click();
                  }}
                  className="min-h-[64px] px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 flex flex-col items-center justify-center gap-1 transition active:scale-98"
                >
                  <Upload className="w-4 h-4" />
                  <span className="text-xs font-semibold">Из галереи</span>
                </button>
              </div>
            )}
          </div>

          {/* 7. Recurring Toggle */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <RotateCw className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Регулярный платёж (Аренда)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Автоматически создавать каждый месяц
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setIsRecurring(!isRecurring);
                }}
                className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 ${
                  isRecurring ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
                aria-label="Переключить регулярный платеж"
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                    isRecurring ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            {isRecurring && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-700 text-xs">
                <span className="text-slate-600 dark:text-slate-300">День месяца:</span>
                <select
                  value={recurringDayOfMonth}
                  onChange={(e) => setRecurringDayOfMonth(parseInt(e.target.value, 10))}
                  className="h-9 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  {[1, 5, 10, 15, 20, 25].map((day) => (
                    <option key={day} value={day}>
                      {day}-го числа
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* 8. Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Заметка (товар, условия)
            </label>
            <div className="relative">
              <FileText className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Например: 2 мешка цемента, саморезы..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 resize-none"
              />
            </div>
          </div>

          {/* Submit CTA */}
          <button
            type="submit"
            disabled={isSubmitting || isUploadingReceipt}
            className={`w-full min-h-[48px] rounded-2xl text-white font-bold text-sm transition active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 ${
              type === 'i_lent' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Сохранение...</span>
              </>
            ) : (
              <span>{initialData ? 'Сохранить изменения' : 'Сохранить долг'}</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
