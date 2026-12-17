import crypto from 'crypto';
import { getAppConfigValue } from '../db/repository.ts';

const CONFIG_KEY_BOT_TOKEN = 'telegram_bot_token';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

interface CachedTokenState {
  token: string;
  source: 'db' | 'env' | 'none';
  resolvedAt: number;
}

let cachedState: CachedTokenState | null = null;
let inflightResolution: Promise<string> | null = null;

async function resolveBotTokenInternal(): Promise<string> {
  // Always prefer server-side PostgreSQL `app_config` first so stale Cloud Run env vars are ignored
  const dbToken = ((await getAppConfigValue(CONFIG_KEY_BOT_TOKEN)) || '').trim();
  if (dbToken) {
    cachedState = { token: dbToken, source: 'db', resolvedAt: Date.now() };
    console.log('[BotToken] Loaded Telegram bot token from Cloud SQL app_config.');
    return dbToken;
  }

  const envToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (envToken) {
    cachedState = { token: envToken, source: 'env', resolvedAt: Date.now() };
    return envToken;
  }

  cachedState = { token: '', source: 'none', resolvedAt: Date.now() };
  return '';
}

/**
 * Resolves the active Telegram Bot token, always prioritizing the server-side
 * PostgreSQL `app_config` table over process.env.TELEGRAM_BOT_TOKEN.
 * Never exposes or logs the token value.
 */
export async function resolveActiveBotToken(forceRefresh = false): Promise<string> {
  const now = Date.now();
  if (!forceRefresh && cachedState && cachedState.token && now - cachedState.resolvedAt < CACHE_TTL_MS) {
    return cachedState.token;
  }

  if (!inflightResolution) {
    inflightResolution = resolveBotTokenInternal().finally(() => {
      inflightResolution = null;
    });
  }
  return inflightResolution;
}

export function invalidateBotTokenCache(): void {
  cachedState = null;
}

export async function getActiveWebhookSecretToken(forceRefresh = false): Promise<string> {
  const token = await resolveActiveBotToken(forceRefresh);
  if (!token) return '';
  return crypto
    .createHmac('sha256', token)
    .update('melochey-telegram-webhook-secret')
    .digest('hex');
}
