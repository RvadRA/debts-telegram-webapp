import { TelegramWebAppUser } from '../types/debt';

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        initDataUnsafe?: {
          user?: {
            id?: number;
            first_name?: string;
            last_name?: string;
            username?: string;
            language_code?: string;
            photo_url?: string;
          };
          query_id?: string;
          start_param?: string;
        };
        colorScheme?: 'light' | 'dark';
        themeParams?: {
          bg_color?: string;
          text_color?: string;
          hint_color?: string;
          link_color?: string;
          button_color?: string;
          button_text_color?: string;
          secondary_bg_color?: string;
          header_bg_color?: string;
          section_bg_color?: string;
        };
        isExpanded?: boolean;
        viewportHeight?: number;
        viewportStableHeight?: number;
        ready: () => void;
        expand: () => void;
        close: () => void;
        onEvent?: (eventType: string, callback: () => void) => void;
        offEvent?: (eventType: string, callback: () => void) => void;
        setHeaderColor?: (color: string) => void;
        setBackgroundColor?: (color: string) => void;
        enableClosingConfirmation?: () => void;
        sendData?: (data: string) => void;
        openTelegramLink?: (url: string) => void;
        openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
        HapticFeedback?: {
          impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
          notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
          selectionChanged: () => void;
        };
        MainButton?: {
          text: string;
          color: string;
          textColor: string;
          isVisible: boolean;
          isActive: boolean;
          isProgressVisible: boolean;
          setText: (text: string) => void;
          onClick: (cb: () => void) => void;
          offClick: (cb: () => void) => void;
          show: () => void;
          hide: () => void;
          enable: () => void;
          disable: () => void;
          showProgress: (leaveActive?: boolean) => void;
          hideProgress: () => void;
        };
        BackButton?: {
          isVisible: boolean;
          onClick: (cb: () => void) => void;
          offClick: (cb: () => void) => void;
          show: () => void;
          hide: () => void;
        };
      };
    };
  }
}

export function getTelegramWebApp() {
  return typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;
}

export function getTelegramInitData(): string {
  return getTelegramWebApp()?.initData || '';
}

export function isInsideTelegram(): boolean {
  return Boolean(getTelegramInitData());
}

export function getTelegramUser(): TelegramWebAppUser {
  const tg = getTelegramWebApp();
  if (tg?.initDataUnsafe?.user) {
    return tg.initDataUnsafe.user;
  }
  return {
    first_name: 'Владелец',
    username: 'shop_owner',
  };
}

export function applyTelegramThemeParams() {
  const tg = getTelegramWebApp();
  if (!tg?.themeParams || typeof document === 'undefined') return;

  const root = document.documentElement;
  const p = tg.themeParams;
  if (p.bg_color) root.style.setProperty('--tg-theme-bg-color', p.bg_color);
  if (p.secondary_bg_color) root.style.setProperty('--tg-theme-secondary-bg-color', p.secondary_bg_color);
  if (p.section_bg_color) root.style.setProperty('--tg-theme-section-bg-color', p.section_bg_color);
  if (p.text_color) root.style.setProperty('--tg-theme-text-color', p.text_color);
  if (p.hint_color) root.style.setProperty('--tg-theme-hint-color', p.hint_color);
  if (p.link_color) root.style.setProperty('--tg-theme-link-color', p.link_color);
  if (p.button_color) root.style.setProperty('--tg-theme-button-color', p.button_color);
  if (p.button_text_color) root.style.setProperty('--tg-theme-button-text-color', p.button_text_color);
}

export function initTelegramApp(onThemeChange?: (isDark: boolean) => void) {
  const tg = getTelegramWebApp();
  if (!tg) return () => {};

  const syncTheme = () => {
    applyTelegramThemeParams();
    const isDark = tg.colorScheme === 'dark';
    if (tg.setHeaderColor) {
      tg.setHeaderColor(tg.themeParams?.secondary_bg_color || (isDark ? '#0f172a' : '#f4f6fa'));
    }
    if (tg.setBackgroundColor) {
      tg.setBackgroundColor(tg.themeParams?.bg_color || (isDark ? '#020617' : '#f4f6fa'));
    }
    if (onThemeChange && tg.colorScheme) {
      onThemeChange(isDark);
    }
  };

  try {
    tg.ready();
    tg.expand();
    if (tg.enableClosingConfirmation) {
      tg.enableClosingConfirmation();
    }
    syncTheme();
    tg.onEvent?.('themeChanged', syncTheme);
  } catch (err) {
    console.warn('Error initializing Telegram WebApp:', err);
  }

  return () => {
    try {
      tg.offEvent?.('themeChanged', syncTheme);
    } catch {
      // ignore
    }
  };
}

export function triggerHaptic(
  type: 'light' | 'medium' | 'heavy' | 'impact' | 'selection' | 'success' | 'warning' | 'error'
) {
  const tg = getTelegramWebApp();
  if (!tg?.HapticFeedback) return;

  try {
    if (type === 'selection') {
      tg.HapticFeedback.selectionChanged();
    } else if (type === 'success' || type === 'warning' || type === 'error') {
      tg.HapticFeedback.notificationOccurred(type);
    } else if (type === 'impact') {
      tg.HapticFeedback.impactOccurred('medium');
    } else {
      tg.HapticFeedback.impactOccurred(type);
    }
  } catch {
    // Graceful fallback
  }
}

let activeMainButtonClick: (() => void) | null = null;

export function configureMainButton(options: {
  text: string;
  onClick: () => void;
  color?: string;
  textColor?: string;
  isVisible?: boolean;
}) {
  const tg = getTelegramWebApp();
  if (!tg?.MainButton) return;

  try {
    if (activeMainButtonClick) {
      tg.MainButton.offClick(activeMainButtonClick);
    }

    activeMainButtonClick = options.onClick;
    tg.MainButton.setText(options.text);
    if (options.color) tg.MainButton.color = options.color;
    if (options.textColor) tg.MainButton.textColor = options.textColor;
    tg.MainButton.onClick(activeMainButtonClick);

    if (options.isVisible !== false) {
      tg.MainButton.show();
    } else {
      tg.MainButton.hide();
    }
  } catch (e) {
    console.warn('Telegram MainButton configure failed', e);
  }
}

export function hideMainButton() {
  const tg = getTelegramWebApp();
  if (!tg?.MainButton) return;
  try {
    if (activeMainButtonClick) {
      tg.MainButton.offClick(activeMainButtonClick);
      activeMainButtonClick = null;
    }
    tg.MainButton.hide();
  } catch {
    // Ignore
  }
}

let activeBackButtonClick: (() => void) | null = null;

export function configureBackButton(onClick: () => void, isVisible = true) {
  const tg = getTelegramWebApp();
  if (!tg?.BackButton) return;
  try {
    if (activeBackButtonClick) {
      tg.BackButton.offClick(activeBackButtonClick);
    }
    activeBackButtonClick = onClick;
    tg.BackButton.onClick(activeBackButtonClick);
    if (isVisible) {
      tg.BackButton.show();
    } else {
      tg.BackButton.hide();
    }
  } catch (e) {
    console.warn('Telegram BackButton configure failed', e);
  }
}

export function hideBackButton() {
  const tg = getTelegramWebApp();
  if (!tg?.BackButton) return;
  try {
    if (activeBackButtonClick) {
      tg.BackButton.offClick(activeBackButtonClick);
      activeBackButtonClick = null;
    }
    tg.BackButton.hide();
  } catch {
    // Ignore
  }
}

export function openExternalUrl(url: string) {
  const tg = getTelegramWebApp();
  if (url.startsWith('https://t.me/') && tg?.openTelegramLink) {
    tg.openTelegramLink(url);
    return;
  }
  if (tg?.openLink) {
    tg.openLink(url);
    return;
  }
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.click();
}

export function shareToTelegram(text: string, phone?: string) {
  const digits = (phone || '').replace(/[^\d]/g, '');
  const encodedText = encodeURIComponent(text);
  // If debtor has phone number, open Telegram direct share; Telegram supports t.me/+phone or t.me/share/url
  const shareUrl = digits
    ? `https://t.me/+${digits}`
    : `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${encodedText}`;
  openExternalUrl(shareUrl);
}

export function shareToTelegramMessage(text: string) {
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${encodeURIComponent(text)}`;
  openExternalUrl(shareUrl);
}

export function shareToWhatsApp(text: string, phone?: string) {
  const digits = (phone || '').replace(/[^\d]/g, '');
  const encoded = encodeURIComponent(text);
  const url = digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
  openExternalUrl(url);
}
