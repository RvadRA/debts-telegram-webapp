import React from 'react';
import { X } from 'lucide-react';
import { triggerHaptic } from '../utils/telegram';
import { ReceiptImage } from './ReceiptImage';

interface ReceiptViewerModalProps {
  isOpen: boolean;
  fileId?: string | null;
  photoUrl?: string | null;
  caption?: string;
  onClose: () => void;
}

export const ReceiptViewerModal: React.FC<ReceiptViewerModalProps> = ({
  isOpen,
  fileId,
  photoUrl,
  caption,
  onClose,
}) => {
  if (!isOpen || (!fileId && !photoUrl)) return null;

  return (
    <div
      onClick={() => {
        triggerHaptic('light');
        onClose();
      }}
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 animate-in fade-in duration-150"
    >
      <div className="w-full max-w-lg flex items-center justify-between mb-3">
        <span className="text-sm font-semibold text-white truncate pr-4">
          {caption || 'Фото чека'}
        </span>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onClose();
          }}
          className="min-h-[44px] min-w-[44px] rounded-full bg-white/15 text-white flex items-center justify-center"
          aria-label="Закрыть просмотр"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[80vh] rounded-2xl overflow-hidden bg-slate-900 flex items-center justify-center"
      >
        <ReceiptImage
          fileId={fileId || undefined}
          fallbackUrl={photoUrl || undefined}
          alt={caption || 'Фото чека'}
          className="w-full max-h-[78vh] object-contain"
        />
      </div>
    </div>
  );
};
