import { BotConfig } from '../types/debt';

const BOT_CONFIG_KEY = 'melochey_bot_prefs_v2';

export const DEFAULT_BOT_CONFIG: BotConfig = {
  chatId: '',
  autoSendIOU: false,
};

export function loadBotConfig(): BotConfig {
  try {
    const raw = localStorage.getItem(BOT_CONFIG_KEY);
    if (!raw) return DEFAULT_BOT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<BotConfig>;
    return {
      chatId: typeof parsed.chatId === 'string' ? parsed.chatId : '',
      autoSendIOU: Boolean(parsed.autoSendIOU),
    };
  } catch {
    return DEFAULT_BOT_CONFIG;
  }
}

export function saveBotConfig(config: BotConfig): void {
  try {
    localStorage.setItem(
      BOT_CONFIG_KEY,
      JSON.stringify({
        chatId: config.chatId || '',
        autoSendIOU: Boolean(config.autoSendIOU),
      })
    );
  } catch {
    // ignore storage quota errors
  }
}
