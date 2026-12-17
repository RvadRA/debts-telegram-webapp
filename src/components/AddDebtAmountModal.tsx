import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Plus,
  DollarSign,
  Calendar,
  FileText,
  Receipt,
  Camera,
  Upload,
  Trash2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { Debt } from '../types/debt';
import { calculateRemaining, formatAmount } from '../utils/formatters';
import { triggerHaptic } from '../utils/telegram';
import { uploadReceiptToServer } from '../utils/api';
import { ReceiptImage } from './ReceiptImage';

interface AddDebtAmountModalProps {
  debt: Debt | null;
  isOpen: boolean;
  onClose: () => void;
  onAddAmount: (
    debtId: string,
    amount: number,
    note?: string,
    receiptFileId?: string,
    date?: string
  ) => Promise<void> | void;
}

export function parseMoneyInputValue(raw: string): number {
  const cleaned = raw
    .trim()
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .replace(/(\d+(?:\.\d+)?)\s*(?:тыс\.?|к|k)/i, (_, digits) => String(parseFloat(digits) * 1000))
    .replace(/[^\d.]/g, '');
  return parseFloat(cleaned);
}

export const AddDebtAmountModal: React.FC<AddDebtAmountModalProps> = ({
  debt,
  isOpen,
  onClose,
  onAddAmount,
}) => {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [note, setNote] = useState('');
  const [receiptFileId, setReceiptFileId] = useState<string | undefined>(undefined);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | undefined>(undefined);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setAmount('');
      setDate(new Date().toISOString().split('T')[0]);
      setNote('');
      setReceiptFileId(undefined);
      setLocalPreviewUrl(undefined);
      setIsUploadingReceipt(false);
      setError(null);
      setIsSubmitting(false);
    }
  }, [isOpen, debt?.id]);

  if (!isOpen || !debt) return null;

  const remaining = calculateRemaining(debt);
  const quickAmounts = [100, 500, 1000, 5000];

  const processImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Выберите изображение накладной или чека (JPG, PNG, WebP)');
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
            `${debt.name} +${amount || ''} ${note ? `(${note})` : ''}`.trim()
          );
          if (!uploadRes.ok || !uploadRes.fileId) {
            throw new Error(uploadRes.error || 'Не удалось загрузить накладную в Telegram');
          }

          setReceiptFileId(uploadRes.fileId);
          triggerHaptic('success');
        } catch (err) {
          setLocalPreviewUrl(undefined);
          setReceiptFileId(undefined);
          setError(err instanceof Error ? err.message : 'Ошибка загрузки фото накладной');
          triggerHaptic('error');
        } finally {
          setIsUploadingReceipt(false);
        }
      };
      img.src = ev.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isUploadingReceipt) return;

    const num = parseMoneyInputValue(amount);
    if (Number.isNaN(num) || num <= 0) {
      setError('Укажите корректную сумму (например: 100, 100р или 500 ₽)');
      triggerHaptic('error');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onAddAmount(
        debt.id,
        num,
        note.trim() || undefined,
        receiptFileId,
        date
      );
      triggerHaptic('success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось добавить сумму к долгу');
      triggerHaptic('error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full sm:max-w-md bg-[var(--app-surface)] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in slide-in-from-bottom duration-250 max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="min-w-0 pr-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Добавить к долгу
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {debt.name} · Текущий остаток: {formatAmount(remaining, debt.currency)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="min-h-[40px] min-w-[40px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 flex items-center justify-center shrink-0"
            aria-label="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Сколько добавить (можно писать 100, 100р, 100₽):
            </label>
            <div className="relative">
              <DollarSign className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Например: 650 или 650р"
                className="w-full h-12 pl-9 pr-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <div className="grid grid-cols-4 gap-2 mt-2">
              {quickAmounts.map((quick) => (
                <button
                  key={quick}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    const curr = parseMoneyInputValue(amount) || 0;
                    setAmount(String(curr + quick));
                  }}
                  className="min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums transition"
                >
                  +{quick.toLocaleString('ru-RU')}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Дата добавления:
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 pl-9 pr-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Комментарий / товар / номер накладной:
            </label>
            <div className="relative">
              <FileText className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Например: цемент 2 мешка, накладная №14..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 resize-none"
              />
            </div>
          </div>

          {/* Накладная / Чек к конкретному добавлению */}
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                <Receipt className="w-4 h-4 text-blue-500" />
                <span>Накладная / фото чека (необязательно)</span>
              </div>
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
              <div className="py-4 flex flex-col items-center justify-center gap-1.5 text-xs text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                <span>Сохранение накладной в Telegram...</span>
              </div>
            ) : receiptFileId || localPreviewUrl ? (
              <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                <ReceiptImage
                  fileId={receiptFileId}
                  fallbackUrl={localPreviewUrl}
                  alt="Накладная"
                  className="w-full max-h-36 object-contain bg-slate-100 dark:bg-slate-950 p-1"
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
                    aria-label="Удалить накладную"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    cameraInputRef.current?.click();
                  }}
                  className="min-h-[54px] px-3 rounded-xl border border-dashed border-blue-300 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300 flex items-center justify-center gap-1.5 text-xs font-semibold transition"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>Сфотографировать</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    fileInputRef.current?.click();
                  }}
                  className="min-h-[54px] px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 flex items-center justify-center gap-1.5 text-xs font-semibold transition"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Из галереи</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting || isUploadingReceipt}
            className="w-full min-h-[48px] bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-bold text-sm rounded-2xl flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Сохранение...</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>Добавить к долгу</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
