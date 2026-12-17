import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { verifyTelegramInitData } from '../lib/telegram-auth.ts';
import { resolveActiveBotToken } from '../lib/bot-token.ts';
import {
  getAllOwners,
  getOwnerBySessionTokenHash,
  getOwnerByTelegramId,
  upsertOwner,
} from '../db/repository.ts';

export interface AuthenticatedOwner {
  authType: 'telegram' | 'session';
  telegramId: number;
  name: string;
  phone?: string;
  username?: string;
}

export interface OwnerAuthRequest extends Request {
  owner?: AuthenticatedOwner;
}

export const SESSION_COOKIE_NAME = 'melochey_session';
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length >= 32) return token;
  }
  return null;
}

export function extractSessionCookie(req: Request): string | null {
  const rawCookie = req.headers.cookie;
  if (typeof rawCookie !== 'string' || !rawCookie) return null;
  const parts = rawCookie.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      const val = decodeURIComponent(part.slice(idx + 1).trim());
      if (val.length >= 32) return val;
    }
  }
  return null;
}

export function extractSessionToken(req: Request): string | null {
  return extractBearerToken(req) || extractSessionCookie(req);
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || forwardedProto.includes('https');
}

export function setSessionCookie(req: Request, res: Response, sessionToken: string): void {
  const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
  const cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SECONDS}${secureFlag}`;
  res.setHeader('Set-Cookie', cookie);
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
  const cookie = `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`;
  res.setHeader('Set-Cookie', cookie);
}

/**
 * Enforces server-side authentication on all protected API routes:
 * 1. Verifies server-issued Bearer token or HttpOnly session cookie (Browser & Telegram synced).
 * 2. Or cryptographically verifies `X-Telegram-Init-Data` (HMAC-SHA256 inside Telegram Mini App) against PostgreSQL `owners`.
 */
export async function requireOwnerAuth(
  req: OwnerAuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    // 1. Check Bearer session token or HttpOnly session cookie
    const sessionToken = extractSessionToken(req);
    if (sessionToken) {
      const ownerFromSession = await getOwnerBySessionTokenHash(hashSessionToken(sessionToken));
      if (ownerFromSession) {
        req.owner = {
          authType: 'session',
          telegramId: ownerFromSession.telegramId,
          name: ownerFromSession.name,
          phone: ownerFromSession.phone || undefined,
          username: ownerFromSession.username || undefined,
        };
        return next();
      }
    }

    // 2. Check Telegram Mini App initData header or query param
    const rawInitData =
      (req.headers['x-telegram-init-data'] as string | undefined) ||
      (typeof req.query.initData === 'string' ? req.query.initData : undefined);

    if (!rawInitData) {
      return res.status(401).json({
        ok: false,
        error: 'Войдите через Telegram (6-значный код) или откройте приложение внутри @melochey_control_bot.',
        code: 'AUTH_REQUIRED',
      });
    }

    const botToken = await resolveActiveBotToken();
    const verification = verifyTelegramInitData(rawInitData, botToken);

    if (!verification.valid || !verification.user) {
      console.warn('[Auth] Telegram initData rejected:', verification.reason || 'unknown');
      return res.status(401).json({
        ok: false,
        error:
          verification.reason === 'Signature mismatch'
            ? 'Не удалось автоматически войти через Telegram (проверьте TELEGRAM_BOT_TOKEN в Cloud Run). Вы можете войти по 6-значному коду.'
            : 'Требуется вход через Telegram.',
        code: 'AUTH_REQUIRED',
      });
    }

    const tgUser = verification.user;
    const allOwners = await getAllOwners();

    if (allOwners.length === 0) {
      const displayName =
        [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') || 'Владелец №1';
      const created = await upsertOwner({
        telegramId: tgUser.id,
        name: displayName,
        username: tgUser.username || null,
        role: 'owner',
      });
      req.owner = {
        authType: 'telegram',
        telegramId: created.telegramId,
        name: created.name,
        phone: created.phone || undefined,
        username: created.username || undefined,
      };
      return next();
    }

    const ownerRow = await getOwnerByTelegramId(tgUser.id);
    if (!ownerRow) {
      return res.status(403).json({
        ok: false,
        error: `Профиль Telegram ID ${tgUser.id} не найден в списке владельцев. Создайте профиль или попросите владельца добавить ваш ID.`,
        code: 'PROFILE_NOT_FOUND',
        telegramId: tgUser.id,
      });
    }

    req.owner = {
      authType: 'telegram',
      telegramId: ownerRow.telegramId,
      name: ownerRow.name,
      phone: ownerRow.phone || undefined,
      username: ownerRow.username || tgUser.username,
    };
    return next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    return res.status(500).json({ ok: false, error: 'Ошибка проверки сессии на сервере.' });
  }
}
