import express from 'express';
import crypto from 'crypto';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  consumeApprovedBotAuthRequest,
  createAuthSessionRecord,
  createDebtRecord,
  createLoginCodeRecord,
  deleteAuthSessionByTokenHash,
  deleteDebtRecord,
  findOwnerByPhoneOrTelegramId,
  getAllDebtsWithRepayments,
  getAllOwners,
  getBotAuthRequestByNonceHash,
  getLatestActiveLoginCode,
  getOwnerByTelegramId,
  getOwnerSettings,
  increaseDebtAmount,
  incrementLoginCodeAttempts,
  markLoginCodeUsed,
  recordRepayment,
  removeOwnerByTelegramId,
  updateDebtRecord,
  upsertOwner,
  upsertOwnerSettings,
} from './src/db/repository.ts';
import {
  clearSessionCookie,
  extractSessionToken,
  hashSessionToken,
  requireOwnerAuth,
  setSessionCookie,
  type OwnerAuthRequest,
} from './src/middleware/auth.ts';
import { getActiveWebhookSecretToken, resolveActiveBotToken } from './src/lib/bot-token.ts';
import {
  createDeepLinkAuthSession,
  fetchTelegramFileBuffer,
  generateCSVReport,
  processTelegramUpdate,
  sendTelegramMessage,
  sendTelegramReport,
  startBotAndScheduler,
  uploadReceiptPhotoToTelegram,
} from './src/bot/telegramBot.ts';

const parsedEnv = dotenv.config({ override: false }).parsed;
if (parsedEnv) {
  for (const [k, v] of Object.entries(parsedEnv)) {
    if (!process.env[k] && v) {
      process.env[k] = v;
    }
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Public health check (no sensitive data)
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Telegram Bot Webhook (verified via X-Telegram-Bot-Api-Secret-Token)
app.post('/api/telegram/webhook', async (req, res) => {
  const receivedSecret = req.headers['x-telegram-bot-api-secret-token'];
  if (typeof receivedSecret !== 'string' || !receivedSecret) {
    return res.status(403).json({ ok: false });
  }

  const verifySecret = (expected: string) => {
    if (!expected || receivedSecret.length !== expected.length) return false;
    const receivedBuf = Buffer.from(receivedSecret, 'utf8');
    const expectedBuf = Buffer.from(expected, 'utf8');
    return receivedBuf.length === expectedBuf.length && crypto.timingSafeEqual(receivedBuf, expectedBuf);
  };

  let expectedSecret = await getActiveWebhookSecretToken(false);
  if (!verifySecret(expectedSecret)) {
    // Re-check once from Cloud SQL app_config in case the bot token was rotated
    expectedSecret = await getActiveWebhookSecretToken(true);
    if (!verifySecret(expectedSecret)) {
      return res.status(403).json({ ok: false });
    }
  }

  try {
    // Await processing before responding so Cloud Run does not throttle CPU mid-update
    await processTelegramUpdate(req.body);
  } catch (err) {
    console.error('[Webhook] Failed to process Telegram update:', err);
  }

  return res.status(200).json({ ok: true });
});

// --- PUBLIC AUTH ENDPOINTS (6-digit Telegram OTP login & profile creation) ---

const otpCooldownMap = new Map<number, number>();

function hashOtpCode(salt: string, code: string): string {
  return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

// Start one-tap Telegram bot registration / auto-login deep link
app.post('/api/auth/start-bot-login', async (_req, res) => {
  try {
    const session = await createDeepLinkAuthSession();
    return res.json({ ok: true, ...session });
  } catch (error) {
    console.error('POST /api/auth/start-bot-login error:', error);
    return res.status(500).json({ ok: false, error: 'Не удалось создать ссылку для входа через бота.' });
  }
});

// Poll deep-link status until user presses Start & shares phone in @melochey_control_bot
app.post('/api/auth/poll-bot-login', async (req, res) => {
  try {
    const nonce = String(req.body?.nonce || '').trim();
    if (!/^[a-f0-9]{16,64}$/i.test(nonce)) {
      return res.status(400).json({ ok: false, status: 'invalid' });
    }

    const nonceHash = crypto.createHash('sha256').update(nonce).digest('hex');
    const authReq = await getBotAuthRequestByNonceHash(nonceHash);

    if (!authReq || authReq.status === 'consumed') {
      return res.json({ ok: true, status: 'expired' });
    }

    if (authReq.status === 'pending') {
      return res.json({ ok: true, status: 'pending' });
    }

    if (authReq.status === 'awaiting_phone') {
      return res.json({ ok: true, status: 'awaiting_phone' });
    }

    if (authReq.status === 'approved' && authReq.telegramId) {
      const consumed = await consumeApprovedBotAuthRequest(authReq.id);
      if (!consumed) {
        return res.json({ ok: true, status: 'expired' });
      }
      const owner = await getOwnerByTelegramId(Number(authReq.telegramId));
      if (!owner) {
        return res.json({ ok: true, status: 'expired' });
      }

      const sessionToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashSessionToken(sessionToken);
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      await createAuthSessionRecord({
        telegramId: owner.telegramId,
        tokenHash,
        expiresAt,
      });

      setSessionCookie(req, res, sessionToken);

      return res.json({
        ok: true,
        status: 'approved',
        sessionToken,
        owner: {
          authType: 'session',
          telegramId: owner.telegramId,
          name: owner.name,
          phone: owner.phone || undefined,
          username: owner.username || undefined,
        },
      });
    }

    return res.json({ ok: true, status: 'pending' });
  } catch (error) {
    console.error('POST /api/auth/poll-bot-login error:', error);
    return res.status(500).json({ ok: false, status: 'error' });
  }
});

app.post('/api/auth/request-code', async (req, res) => {
  try {
    const mode = req.body?.mode === 'register' ? 'register' : 'login';
    const identifier = String(req.body?.identifier || '').trim();
    const rawName = String(req.body?.name || '').trim();
    const rawPhone = String(req.body?.phone || '').trim();

    if (!identifier) {
      return res.status(400).json({
        ok: false,
        error: 'Укажите ваш Telegram ID или номер телефона.',
      });
    }

    let owner = await findOwnerByPhoneOrTelegramId(identifier);

    if (mode === 'register') {
      if (!/^\d{5,16}$/.test(identifier)) {
        return res.status(400).json({
          ok: false,
          error: 'Для создания профиля укажите ваш числовой Telegram ID (узнайте его у @melochey_control_bot).',
        });
      }
      if (!rawName || rawName.length < 2) {
        return res.status(400).json({ ok: false, error: 'Укажите ваше имя (минимум 2 символа).' });
      }
      const tid = Number(identifier);
      const existingOwners = await getAllOwners();
      if (existingOwners.length >= 2 && !existingOwners.some((o) => Number(o.telegramId) === tid)) {
        return res.status(403).json({
          ok: false,
          error: 'Уже зарегистрированы 2 владельца магазина. Попросите действующего владельца добавить вас.',
        });
      }
      owner = await upsertOwner({
        telegramId: tid,
        name: rawName.slice(0, 80),
        phone: rawPhone ? rawPhone.slice(0, 32) : undefined,
        role: 'owner',
      });
    } else if (!owner) {
      return res.status(404).json({
        ok: false,
        error:
          'Профиль с таким Telegram ID или телефоном не найден. Перейдите на вкладку «Создать профиль».',
      });
    }

    // 30-second rate limit per Telegram ID
    const lastSentAt = otpCooldownMap.get(owner.telegramId) || 0;
    const elapsedSec = Math.floor((Date.now() - lastSentAt) / 1000);
    if (elapsedSec < 30) {
      return res.status(429).json({
        ok: false,
        error: `Код уже отправлен. Повторите через ${30 - elapsedSec} сек.`,
      });
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const codeSalt = crypto.randomBytes(16).toString('hex');
    const codeHash = hashOtpCode(codeSalt, code);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await createLoginCodeRecord({
      telegramId: owner.telegramId,
      codeSalt,
      codeHash,
      expiresAt,
    });

    const sendRes = await sendTelegramMessage(
      owner.telegramId,
      `🔐 <b>Код входа в «1000 мелочей»:</b> <code>${code}</code>\n\n` +
        `Код действует 5 минут. Никому не передавайте его.`,
      { disableDefaultKeyboard: true }
    );

    if (!sendRes || !sendRes.ok) {
      const desc = String(sendRes?.description || '');
      const friendly = desc.toLowerCase().includes('unauthorized')
        ? 'Бот на сервере не авторизован (проверьте TELEGRAM_BOT_TOKEN в настройках Cloud Run).'
        : desc.toLowerCase().includes('blocked') || desc.toLowerCase().includes('not found') || desc.toLowerCase().includes('initiate')
        ? 'Сначала откройте @melochey_control_bot в Telegram и нажмите /start, чтобы бот мог отправить вам 6-значный код.'
        : 'Не удалось отправить код в Telegram. Убедитесь, что вы нажали /start в @melochey_control_bot.';
      return res.status(502).json({ ok: false, error: friendly });
    }

    otpCooldownMap.set(owner.telegramId, Date.now());
    return res.json({
      ok: true,
      telegramId: String(owner.telegramId),
      name: owner.name,
      message: '6-значный код отправлен в Telegram-бот @melochey_control_bot.',
    });
  } catch (error) {
    console.error('POST /api/auth/request-code error:', error);
    return res.status(500).json({ ok: false, error: 'Не удалось отправить код входа.' });
  }
});

app.post('/api/auth/verify-code', async (req, res) => {
  try {
    const identifier = String(req.body?.identifier || '').trim();
    const code = String(req.body?.code || '').replace(/\s+/g, '');

    if (!identifier || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ ok: false, error: 'Введите корректный 6-значный код.' });
    }

    const owner = await findOwnerByPhoneOrTelegramId(identifier);
    if (!owner) {
      return res.status(401).json({ ok: false, error: 'Профиль не найден.' });
    }

    const activeCode = await getLatestActiveLoginCode(owner.telegramId);
    if (!activeCode) {
      return res.status(401).json({ ok: false, error: 'Код истёк или не запрашивался. Запросите новый код.' });
    }

    if (activeCode.attempts >= 5) {
      return res.status(429).json({ ok: false, error: 'Превышено число попыток. Запросите новый код.' });
    }

    const computedHash = hashOtpCode(activeCode.codeSalt, code);
    const expectedBuf = Buffer.from(activeCode.codeHash, 'hex');
    const providedBuf = Buffer.from(computedHash, 'hex');
    const matches =
      expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf);

    if (!matches) {
      await incrementLoginCodeAttempts(activeCode.id, activeCode.attempts);
      return res.status(401).json({ ok: false, error: 'Неверный 6-значный код.' });
    }

    await markLoginCodeUsed(activeCode.id);

    const sessionToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(sessionToken);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await createAuthSessionRecord({
      telegramId: owner.telegramId,
      tokenHash,
      expiresAt,
    });

    setSessionCookie(req, res, sessionToken);

    return res.json({
      ok: true,
      sessionToken,
      owner: {
        authType: 'session',
        telegramId: owner.telegramId,
        name: owner.name,
        phone: owner.phone || undefined,
        username: owner.username || undefined,
      },
    });
  } catch (error) {
    console.error('POST /api/auth/verify-code error:', error);
    return res.status(500).json({ ok: false, error: 'Ошибка проверки кода входа.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    const token = extractSessionToken(req);
    if (token) {
      await deleteAuthSessionByTokenHash(hashSessionToken(token));
    }
    clearSessionCookie(req, res);
    return res.json({ ok: true });
  } catch {
    clearSessionCookie(req, res);
    return res.json({ ok: true });
  }
});

// --- PROTECTED WEBAPP API ROUTES (Bearer Session or Verified Telegram initData) ---

// Current authenticated owner profile & owners list
app.get('/api/auth/me', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const owners = await getAllOwners();
    res.json({
      ok: true,
      owner: req.owner,
      owners: owners.map((o) => ({
        id: String(o.telegramId),
        name: o.name,
        phone: o.phone || undefined,
        username: o.username || undefined,
        role: o.role,
        addedAt: o.createdAt.toISOString(),
      })),
    });
  } catch (error: unknown) {
    console.error('GET /api/auth/me error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось получить профиль владельца.' });
  }
});

// Update current owner's profile (Name & Phone synced across Telegram and Browser)
app.patch('/api/auth/profile', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const tid = req.owner?.telegramId;
    if (!tid) {
      return res.status(401).json({ ok: false, error: 'Сессия не найдена.' });
    }
    const name = String(req.body?.name || req.owner?.name || '').trim();
    const phone = req.body?.phone !== undefined ? String(req.body.phone).trim() : undefined;

    if (!name || name.length < 2) {
      return res.status(400).json({ ok: false, error: 'Укажите корректное имя (минимум 2 символа).' });
    }

    const updated = await upsertOwner({
      telegramId: tid,
      name: name.slice(0, 80),
      phone: phone !== undefined ? (phone ? phone.slice(0, 32) : null) : undefined,
      username: req.owner?.username || null,
      role: 'owner',
    });

    return res.json({
      ok: true,
      owner: {
        authType: req.owner?.authType || 'session',
        telegramId: updated.telegramId,
        name: updated.name,
        phone: updated.phone || undefined,
        username: updated.username || undefined,
      },
    });
  } catch (error) {
    console.error('PATCH /api/auth/profile error:', error);
    return res.status(500).json({ ok: false, error: 'Не удалось обновить профиль.' });
  }
});

// Owners Management
app.get('/api/owners', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const owners = await getAllOwners();
    res.json({
      ok: true,
      isOwner: true,
      currentUserId: req.owner?.telegramId ? String(req.owner.telegramId) : '',
      maxOwners: 2,
      count: owners.length,
      owners: owners.map((o, idx) => ({
        id: String(o.telegramId),
        name: o.name,
        username: o.username || undefined,
        role: idx === 0 ? 'primary' : 'secondary',
        addedAt: o.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('GET /api/owners error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось загрузить владельцев.' });
  }
});

app.post('/api/owners/add', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const { id, name, username } = req.body;
    const cleanId = String(id || '').trim();
    if (!/^\d+$/.test(cleanId)) {
      return res.status(400).json({ ok: false, error: 'Укажите корректный числовой Telegram ID' });
    }
    const targetId = Number(cleanId);
    const existing = await getAllOwners();
    if (existing.length >= 2 && !existing.some((o) => o.telegramId === targetId)) {
      return res.status(400).json({
        ok: false,
        error: 'Уже зарегистрированы 2 владельца. Сначала удалите второго владельца для замены.',
      });
    }

    await upsertOwner({
      telegramId: targetId,
      name: String(name || 'Совладелец').trim(),
      username: username ? String(username).trim() : null,
      role: 'owner',
    });

    const updated = await getAllOwners();
    res.json({
      ok: true,
      owners: updated.map((o, idx) => ({
        id: String(o.telegramId),
        name: o.name,
        username: o.username || undefined,
        role: idx === 0 ? 'primary' : 'secondary',
        addedAt: o.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('POST /api/owners/add error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось добавить владельца.' });
  }
});

app.post('/api/owners/remove', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const cleanId = String(req.body.id || '').trim();
    if (!/^\d+$/.test(cleanId)) {
      return res.status(400).json({ ok: false, error: 'Некорректный Telegram ID' });
    }
    const existing = await getAllOwners();
    if (existing.length <= 1) {
      return res.status(400).json({ ok: false, error: 'Нельзя удалить единственного владельца' });
    }

    await removeOwnerByTelegramId(Number(cleanId));
    const updated = await getAllOwners();
    res.json({
      ok: true,
      owners: updated.map((o, idx) => ({
        id: String(o.telegramId),
        name: o.name,
        username: o.username || undefined,
        role: idx === 0 ? 'primary' : 'secondary',
        addedAt: o.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('POST /api/owners/remove error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось удалить владельца.' });
  }
});

// Debts CRUD (PostgreSQL)
app.get('/api/debts', requireOwnerAuth, async (_req: OwnerAuthRequest, res) => {
  try {
    const debtsList = await getAllDebtsWithRepayments();
    res.json({ ok: true, debts: debtsList });
  } catch (error) {
    console.error('GET /api/debts error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось загрузить долги.' });
  }
});

app.post('/api/debts', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const {
      name,
      phone,
      type,
      direction,
      amount,
      currency,
      dueDate,
      startDate,
      isRecurring,
      recurringInterval,
      recurringDayOfMonth,
      notes,
      receiptFileId,
      receiptCaption,
      debtorTelegramId,
    } = req.body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ ok: false, error: 'Укажите имя контакта' });
    }
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ ok: false, error: 'Сумма должна быть больше нуля' });
    }

    const resolvedDirection: 'lent' | 'borrowed' =
      direction === 'borrowed' || type === 'i_borrowed' ? 'borrowed' : 'lent';

    const created = await createDebtRecord({
      debtorName: name.trim(),
      phone: phone ? String(phone) : undefined,
      direction: resolvedDirection,
      totalAmount: numAmount,
      currency: currency ? String(currency) : 'RUB',
      dueDate: dueDate || undefined,
      startDate: startDate || undefined,
      isRecurring: Boolean(isRecurring),
      recurringInterval: recurringInterval ? String(recurringInterval) : undefined,
      recurringDayOfMonth: recurringDayOfMonth ? Number(recurringDayOfMonth) : undefined,
      notes: notes ? String(notes) : undefined,
      receiptFileId: receiptFileId ? String(receiptFileId) : undefined,
      receiptCaption: receiptCaption ? String(receiptCaption) : undefined,
      debtorTelegramId: debtorTelegramId ? String(debtorTelegramId) : undefined,
      createdBy: req.owner?.telegramId ?? null,
    });

    res.status(201).json({ ok: true, debt: created });
  } catch (error) {
    console.error('POST /api/debts error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось создать долг.' });
  }
});

app.patch('/api/debts/:id', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const debtId = String(req.params.id);
    if (!/^[0-9a-f-]{36}$/i.test(debtId)) {
      return res.status(400).json({ ok: false, error: 'Некорректный ID долга' });
    }

    const {
      name,
      phone,
      type,
      direction,
      amount,
      currency,
      dueDate,
      startDate,
      isRecurring,
      recurringInterval,
      recurringDayOfMonth,
      notes,
      receiptFileId,
      receiptCaption,
      debtorTelegramId,
      isSettled,
      status,
    } = req.body;

    const resolvedDirection =
      direction === 'borrowed' || type === 'i_borrowed'
        ? 'borrowed'
        : direction === 'lent' || type === 'i_lent'
        ? 'lent'
        : undefined;

    const resolvedStatus =
      status === 'paid' || isSettled === true
        ? 'paid'
        : status === 'active' || isSettled === false
        ? 'active'
        : undefined;

    const updated = await updateDebtRecord(debtId, {
      debtorName: name !== undefined ? String(name) : undefined,
      phone: phone !== undefined ? String(phone) : undefined,
      direction: resolvedDirection,
      totalAmount: amount !== undefined ? Number(amount) : undefined,
      currency: currency !== undefined ? String(currency) : undefined,
      dueDate: dueDate !== undefined ? String(dueDate) : undefined,
      startDate: startDate !== undefined ? String(startDate) : undefined,
      isRecurring: isRecurring !== undefined ? Boolean(isRecurring) : undefined,
      recurringInterval: recurringInterval !== undefined ? String(recurringInterval) : undefined,
      recurringDayOfMonth:
        recurringDayOfMonth !== undefined ? Number(recurringDayOfMonth) : undefined,
      notes: notes !== undefined ? String(notes) : undefined,
      receiptFileId: receiptFileId !== undefined ? (receiptFileId ? String(receiptFileId) : null) : undefined,
      receiptCaption: receiptCaption !== undefined ? String(receiptCaption) : undefined,
      debtorTelegramId: debtorTelegramId !== undefined ? String(debtorTelegramId) : undefined,
      status: resolvedStatus,
    });

    if (!updated) {
      return res.status(404).json({ ok: false, error: 'Долг не найден' });
    }
    res.json({ ok: true, debt: updated });
  } catch (error) {
    console.error('PATCH /api/debts/:id error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось обновить долг.' });
  }
});

app.delete('/api/debts/:id', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const debtId = String(req.params.id);
    if (!/^[0-9a-f-]{36}$/i.test(debtId)) {
      return res.status(400).json({ ok: false, error: 'Некорректный ID долга' });
    }
    const deleted = await deleteDebtRecord(debtId);
    if (!deleted) {
      return res.status(404).json({ ok: false, error: 'Долг не найден' });
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/debts/:id error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось удалить долг.' });
  }
});

app.post('/api/debts/:id/repayments', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const debtId = String(req.params.id);
    if (!/^[0-9a-f-]{36}$/i.test(debtId)) {
      return res.status(400).json({ ok: false, error: 'Некорректный ID долга' });
    }
    const numAmount = Number(req.body.amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ ok: false, error: 'Сумма погашения должна быть больше нуля' });
    }

    const updated = await recordRepayment({
      debtId,
      amount: numAmount,
      note: req.body.note ? String(req.body.note) : undefined,
      recordedBy: req.owner?.telegramId ?? null,
    });

    if (!updated) {
      return res.status(404).json({ ok: false, error: 'Долг не найден' });
    }
    res.status(201).json({ ok: true, debt: updated });
  } catch (error) {
    console.error('POST /api/debts/:id/repayments error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось записать погашение.' });
  }
});

app.post('/api/debts/:id/additions', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const debtId = String(req.params.id);
    if (!/^[0-9a-f-]{36}$/i.test(debtId)) {
      return res.status(400).json({ ok: false, error: 'Некорректный ID долга' });
    }
    const numAmount = Number(req.body.amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ ok: false, error: 'Сумма добавления должна быть больше нуля' });
    }

    const updated = await increaseDebtAmount(
      debtId,
      numAmount,
      req.body.note ? String(req.body.note) : undefined,
      {
        recordedBy: req.owner?.telegramId ?? null,
        receiptFileId: req.body.receiptFileId ? String(req.body.receiptFileId) : null,
        date: req.body.date ? String(req.body.date) : undefined,
      }
    );

    if (!updated) {
      return res.status(404).json({ ok: false, error: 'Долг не найден' });
    }
    res.status(201).json({ ok: true, debt: updated });
  } catch (error) {
    console.error('POST /api/debts/:id/additions error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось добавить сумму к долгу.' });
  }
});

// Receipt Photo Upload (sends to Telegram Bot -> returns file_id; no disk or DB base64 storage)
app.post('/api/receipts/upload', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const { imageDataUrl, caption } = req.body;
    if (typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/')) {
      return res.status(400).json({ ok: false, error: 'Ожидается изображение чека' });
    }

    const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
      return res.status(400).json({ ok: false, error: 'Некорректный формат изображения' });
    }

    const contentType = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 10 * 1024 * 1024) {
      return res.status(413).json({ ok: false, error: 'Размер изображения превышает 10 МБ' });
    }

    const uploaded = await uploadReceiptPhotoToTelegram(
      buffer,
      contentType,
      caption ? String(caption).slice(0, 120) : undefined
    );

    if (!uploaded.ok || !uploaded.fileId) {
      return res.status(502).json({ ok: false, error: uploaded.error || 'Не удалось сохранить фото чека' });
    }

    res.json({ ok: true, fileId: uploaded.fileId });
  } catch (error) {
    console.error('POST /api/receipts/upload error:', error);
    res.status(500).json({ ok: false, error: 'Ошибка загрузки фото чека.' });
  }
});

// Receipt Photo Proxy (fetches via Telegram getFile using server-side token)
app.get('/api/receipts/:fileId', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const fileId = String(req.params.fileId || '');
    const result = await fetchTelegramFileBuffer(fileId);
    if (!result.ok || !result.buffer) {
      return res.status(404).json({ ok: false, error: result.error || 'Чек не найден' });
    }

    res.setHeader('Content-Type', result.contentType || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(result.buffer);
  } catch (error) {
    console.error('GET /api/receipts/:fileId error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось загрузить чек.' });
  }
});

// Report Schedule Settings (PostgreSQL)
app.get('/api/reports/schedule', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const ownersList = await getAllOwners();
    const targetOwnerId = req.owner?.telegramId ?? ownersList[0]?.telegramId;
    if (!targetOwnerId) {
      return res.json({
        ok: true,
        schedule: { frequency: 'off', time: '09:00', chatId: '', includeSettled: false, remindersEnabled: true },
      });
    }
    const settingsRow = await getOwnerSettings(targetOwnerId);
    res.json({
      ok: true,
      schedule: {
        frequency: settingsRow.frequency,
        time: settingsRow.time,
        chatId: String(settingsRow.ownerId),
        includeSettled: settingsRow.includeSettled,
        lastSentDate: settingsRow.lastSentDate,
        remindersEnabled: settingsRow.remindersEnabled,
      },
    });
  } catch (error) {
    console.error('GET /api/reports/schedule error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось загрузить расписание.' });
  }
});

app.post('/api/reports/schedule', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const ownersList = await getAllOwners();
    const targetOwnerId = req.owner?.telegramId ?? ownersList[0]?.telegramId;
    if (!targetOwnerId) {
      return res.status(400).json({ ok: false, error: 'Сначала зарегистрируйте владельца в боте' });
    }

    const { frequency, time, includeSettled, remindersEnabled } = req.body;
    const validFreq =
      frequency === 'daily' || frequency === 'weekly' || frequency === 'off' ? frequency : 'off';

    const updated = await upsertOwnerSettings({
      ownerId: targetOwnerId,
      frequency: validFreq,
      time: typeof time === 'string' && /^\d{2}:\d{2}$/.test(time) ? time : '09:00',
      includeSettled: includeSettled !== undefined ? Boolean(includeSettled) : undefined,
      remindersEnabled: remindersEnabled !== undefined ? Boolean(remindersEnabled) : undefined,
    });

    res.json({
      ok: true,
      schedule: {
        frequency: updated.frequency,
        time: updated.time,
        chatId: String(updated.ownerId),
        includeSettled: updated.includeSettled,
        remindersEnabled: updated.remindersEnabled,
      },
    });
  } catch (error) {
    console.error('POST /api/reports/schedule error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось сохранить расписание.' });
  }
});

app.post('/api/reports/send-now', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  try {
    const ownersList = await getAllOwners();
    const targetChatId =
      req.body.chatId && /^\d+$/.test(String(req.body.chatId))
        ? String(req.body.chatId)
        : req.owner?.telegramId
        ? String(req.owner.telegramId)
        : ownersList[0]
        ? String(ownersList[0].telegramId)
        : '';

    if (!targetChatId) {
      return res.status(400).json({ ok: false, description: 'Укажите Telegram ID получателя' });
    }

    const debtsList = await getAllDebtsWithRepayments();
    const result = await sendTelegramReport(
      targetChatId,
      debtsList,
      String(req.body.title || 'Внеочередной отчет по долгам'),
      req.body.includeSettled !== false
    );
    res.json(result);
  } catch (error) {
    console.error('POST /api/reports/send-now error:', error);
    res.status(500).json({ ok: false, description: 'Ошибка отправки отчета' });
  }
});

app.get('/api/reports/download.csv', requireOwnerAuth, async (_req: OwnerAuthRequest, res) => {
  try {
    const debtsList = await getAllDebtsWithRepayments();
    const csv = generateCSVReport(debtsList, true);
    const dateStr = new Date().toISOString().split('T')[0];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="debts_report_${dateStr}.csv"`);
    res.send(csv);
  } catch (error) {
    console.error('GET /api/reports/download.csv error:', error);
    res.status(500).json({ ok: false, error: 'Не удалось сформировать CSV.' });
  }
});

// Bot & Gemini AI status (strictly uses active server-side secrets, never exposes keys)
app.get('/api/telegram/bot-info', requireOwnerAuth, async (_req: OwnerAuthRequest, res) => {
  const token = await resolveActiveBotToken();
  const geminiConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());
  if (!token) {
    return res.json({
      ok: false,
      geminiConfigured,
      description: 'TELEGRAM_BOT_TOKEN не настроен на сервере',
    });
  }
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    const data = await response.json();
    res.json({ ...data, geminiConfigured });
  } catch (error) {
    res.status(500).json({
      ok: false,
      geminiConfigured,
      description: 'Ошибка подключения к Telegram API',
    });
  }
});

// Send reminder via server bot (authenticated owners only)
app.post('/api/telegram/send-message', requireOwnerAuth, async (req: OwnerAuthRequest, res) => {
  const { chatId, text } = req.body;
  if (!chatId || !text || typeof text !== 'string') {
    return res.status(400).json({ ok: false, description: 'chatId и text обязательны' });
  }
  const result = await sendTelegramMessage(String(chatId).trim(), text, {
    disableDefaultKeyboard: true,
  });
  res.json(result);
});

// Setup Vite middleware in dev or static serve in Cloud Run / production
async function startServer() {
  const distPath = path.resolve(__dirname, 'dist');
  const hasDistBuild = fs.existsSync(path.join(distPath, 'index.html'));
  const isAiStudioSandbox = Boolean(
    (process.env.APP_URL || '').includes('ais-dev-') ||
      (process.env.APP_URL || '').includes('ais-pre-')
  );
  const isDev =
    isAiStudioSandbox ||
    process.env.NODE_ENV === 'development' ||
    (!hasDistBuild && process.env.NODE_ENV !== 'production');

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Telegram WebApp Server listening on port ${PORT} (${isDev ? 'dev' : 'prod'})`);
    try {
      startBotAndScheduler({ isDev });
    } catch (err) {
      console.error('Bot startup warning:', err);
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
