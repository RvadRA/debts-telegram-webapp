import React, { useEffect, useState } from 'react';
import { Receipt, Loader2 } from 'lucide-react';
import { fetchReceiptObjectUrl } from '../utils/api';

interface ReceiptImageProps {
  fileId?: string;
  fallbackUrl?: string;
  alt: string;
  className?: string;
}

export const ReceiptImage: React.FC<ReceiptImageProps> = ({
  fileId,
  fallbackUrl,
  alt,
  className = 'w-full max-h-48 object-contain p-1',
}) => {
  const [src, setSrc] = useState<string | null>(fallbackUrl || null);
  const [loading, setLoading] = useState<boolean>(Boolean(fileId && !fallbackUrl));
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    if (!fileId) {
      setSrc(fallbackUrl || null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setFailed(false);
    fetchReceiptObjectUrl(fileId).then((url) => {
      if (!active) return;
      if (url) {
        setSrc(url);
      } else {
        setFailed(true);
      }
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [fileId, fallbackUrl]);

  if (loading) {
    return (
      <div className="w-full h-36 flex flex-col items-center justify-center gap-2 bg-slate-100 dark:bg-slate-900 text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-xs">Загрузка чека из Telegram...</span>
      </div>
    );
  }

  if (failed || !src) {
    return (
      <div className="w-full h-32 flex flex-col items-center justify-center gap-1.5 bg-slate-100 dark:bg-slate-900 text-slate-400 px-4 text-center">
        <Receipt className="w-6 h-6 opacity-60" />
        <span className="text-xs">Изображение чека временно недоступно</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
