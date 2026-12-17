import crypto from 'crypto';

export interface VerifiedTelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface TelegramInitDataResult {
  valid: boolean;
  user?: VerifiedTelegramUser;
  authDate?: number;
  reason?: string;
}

const MAX_AUTH_AGE_SECONDS = 86400; // 24 hours

/**
 * Cryptographically verifies Telegram.WebApp.initData using HMAC-SHA256
 * according to the official Telegram Mini Apps specification.
 */
export function verifyTelegramInitData(
  rawInitData: string | undefined,
  botToken: string | undefined
): TelegramInitDataResult {
  if (!rawInitData || typeof rawInitData !== 'string' || !rawInitData.trim()) {
    return { valid: false, reason: 'Missing initData' };
  }
  const cleanToken = (botToken || '').trim();
  if (!cleanToken) {
    return { valid: false, reason: 'Bot token is not configured on server' };
  }

  try {
    const params = new URLSearchParams(rawInitData);
    const hash = params.get('hash');
    if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) {
      return { valid: false, reason: 'Invalid or missing signature hash' };
    }

    const entries: Array<[string, string]> = [];
    params.forEach((value, key) => {
      if (key !== 'hash') {
        entries.push([key, value]);
      }
    });
    entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n');

    const secretKey = crypto
      .createHmac('sha256', 'WebAppData')
      .update(cleanToken)
      .digest();

    const computedHex = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    const providedBuf = Buffer.from(hash.toLowerCase(), 'hex');
    const computedBuf = Buffer.from(computedHex.toLowerCase(), 'hex');

    if (
      providedBuf.length !== computedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, computedBuf)
    ) {
      return { valid: false, reason: 'Signature mismatch' };
    }

    const authDateStr = params.get('auth_date');
    const authDate = authDateStr ? Number(authDateStr) : 0;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!authDate || Number.isNaN(authDate) || nowSec - authDate > MAX_AUTH_AGE_SECONDS) {
      return { valid: false, reason: 'initData expired' };
    }

    const userRaw = params.get('user');
    if (!userRaw) {
      return { valid: false, reason: 'Missing user payload in initData' };
    }

    const user = JSON.parse(userRaw) as VerifiedTelegramUser;
    if (!user || typeof user.id !== 'number' || !Number.isFinite(user.id)) {
      return { valid: false, reason: 'Invalid user ID in initData' };
    }

    return { valid: true, user, authDate };
  } catch (err) {
    console.error('Telegram initData verification failed:', err);
    return { valid: false, reason: 'Malformed initData' };
  }
}
