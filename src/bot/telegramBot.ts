import crypto from 'crypto';
import {
  createBotAuthRequest,
  createDebtRecord,
  createLoginCodeRecord,
  type DebtDTO,
  findActiveDebtByName,
  getAllDebtsWithRepayments,
  getAllOwners,
  getAllSettings,
  getBotAuthRequestByNonceHash,
  getLatestPendingBotAuthForTelegramId,
  getOwnerByTelegramId,
  increaseDebtAmount,
  recordRepayment,
  removeOwnerByTelegramId,
  updateBotAuthRequest,
  updateDebtRecord,
  upsertOwner,
  upsertOwnerSettings,
} from '../db/repository.ts';
import { parseVoiceDebtWithGemini } from '../lib/gemini-voice.ts';
import { getActiveWebhookSecretToken, resolveActiveBotToken } from '../lib/bot-token.ts';

const DEFAULT_APP_URL = 'https://telegram-webapp.ai.studio';

function getAppUrl(): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (
    !configured ||
    configured.includes('ais-dev-') ||
    configured.includes('ais-pre-') ||
    configured.includes('melochey-control-492173419301.europe-west2.run.app')
  ) {
    return DEFAULT_APP_URL;
  }
  return configured;
}

async function getBotToken(): Promise<string> {
  return resolveActiveBotToken();
}

function getPermanentKeyboard() {
  return {
    keyboard: [
      [{ text: '/report' }, { text: '/stats' }, { text: '/code' }],
      [{ text: '/daily' }, { text: '/weekly' }, { text: '/stop' }],
      [{ text: '🚀 Открыть приложение', web_app: { url: getAppUrl() } }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

function getWebAppInlineButton() {
  return {
    inline_keyboard: [[{ text: '🚀 Открыть в WebApp', web_app: { url: getAppUrl() } }]],
  };
}

function getSharePhoneKeyboard() {
  return {
    keyboard: [[{ text: '📱 Поделиться номером телефона', request_contact: true }]],
    resize_keyboard: true,
    one_time_keyboard: true,
  };
}

function hashBotAuthNonce(nonce: string): string {
  return crypto.createHash('sha256').update(nonce).digest('hex');
}

async function generateAndStoreOtpCode(telegramId: number): Promise<string> {
  const code = String(crypto.randomInt(100000, 1000000));
  const codeSalt = crypto.randomBytes(16).toString('hex');
  const codeHash = crypto.createHash('sha256').update(`${codeSalt}:${code}`).digest('hex');
  await createLoginCodeRecord({
    telegramId,
    codeSalt,
    codeHash,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });
  return code;
}

export async function createDeepLinkAuthSession(): Promise<{
  nonce: string;
  deepLink: string;
  expiresInSeconds: number;
}> {
  const nonce = crypto.randomBytes(16).toString('hex');
  const nonceHash = hashBotAuthNonce(nonce);
  await createBotAuthRequest({
    nonceHash,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });
  return {
    nonce,
    deepLink: `https://t.me/melochey_control_bot?start=auth_${nonce}`,
    expiresInSeconds: 300,
  };
}

export async function configureBotMenuButton(): Promise<{ ok: boolean; description?: string }> {
  const token = await getBotToken();
  if (!token) return { ok: false, description: 'TELEGRAM_BOT_TOKEN not configured' };

  const url = getAppUrl();
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/setChatMenuButton`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        menu_button: {
          type: 'web_app',
          text: 'Меню',
          web_app: { url },
        },
      }),
    });
    const data = (await res.json()) as { ok: boolean; description?: string };
    if (data.ok) {
      console.log(`[Bot] Telegram Menu Button configured ("Меню") -> ${url}`);
    } else {
      console.warn('[Bot] Failed to set Telegram Menu Button:', data.description);
    }
    return data;
  } catch (err) {
    console.error('[Bot] configureBotMenuButton error:', err);
    return { ok: false, description: 'Network error' };
  }
}

export async function configureBotWebhook(): Promise<{ ok: boolean; description?: string }> {
  const token = await getBotToken();
  if (!token) return { ok: false, description: 'TELEGRAM_BOT_TOKEN not configured' };

  const webhookUrl = `${getAppUrl()}/api/telegram/webhook`;
  const secretToken = await getActiveWebhookSecretToken();

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: secretToken,
        allowed_updates: ['message', 'callback_query'],
      }),
    });
    const data = (await res.json()) as { ok: boolean; description?: string };
    if (data.ok) {
      console.log(`[Bot] Telegram Webhook configured -> ${webhookUrl}`);
    } else {
      console.warn('[Bot] Failed to set Telegram Webhook:', data.description);
    }
    return data;
  } catch (err) {
    console.error('[Bot] configureBotWebhook error:', err);
    return { ok: false, description: 'Network error' };
  }
}

export async function configureBotProfile(): Promise<void> {
  const token = await getBotToken();
  if (!token) return;
  try {
    await Promise.all([
      fetch(`https://api.telegram.org/bot${token}/setMyShortDescription`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          short_description: 'Учёт долгов и чеков магазина «1000 мелочей»',
        }),
      }),
      fetch(`https://api.telegram.org/bot${token}/setMyDescription`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description:
            'Магазин «1000 мелочей» — учёт долгов клиентов и поставщиков, фото чеков, голосовой ввод и отчёты. Доступ только для владельцев.',
        }),
      }),
      fetch(`https://api.telegram.org/bot${token}/setMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commands: [
            { command: 'start', description: 'Запустить бота и регистрацию' },
            { command: 'code', description: 'Получить 6-значный код входа' },
            { command: 'report', description: 'Получить CSV-отчёт по долгам' },
            { command: 'stats', description: 'Краткая сводка баланса' },
            { command: 'daily', description: 'Ежедневный отчёт в 09:00' },
            { command: 'weekly', description: 'Еженедельный отчёт (Пн 09:00)' },
            { command: 'stop', description: 'Отключить авторассылку' },
            { command: 'owners', description: 'Список владельцев магазина' },
          ],
        }),
      }),
    ]);
  } catch (err) {
    console.warn('[Bot] configureBotProfile warning:', err);
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatMoney(amount: number, currency = 'RUB'): string {
  const symbols: Record<string, string> = {
    RUB: '₽',
    USD: '$',
    EUR: '€',
    UZS: 'сум',
    KZT: '₸',
    BYN: 'Br',
    UAH: '₴',
  };
  const formatted = new Intl.NumberFormat('ru-RU', {
    maximumFractionDigits: 2,
  }).format(amount);
  return `${formatted} ${symbols[currency] || currency}`;
}

function calcRemaining(debt: DebtDTO): number {
  if (debt.isSettled || debt.status === 'paid') return 0;
  return Math.max(0, debt.amount - debt.paidAmount);
}

export async function sendTelegramMessage(
  chatId: string | number,
  text: string,
  options?: { replyMarkup?: Record<string, unknown>; disableDefaultKeyboard?: boolean }
) {
  const token = await getBotToken();
  if (!token) return { ok: false, description: 'TELEGRAM_BOT_TOKEN not configured' };

  try {
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    };
    if (options?.replyMarkup) {
      payload.reply_markup = options.replyMarkup;
    } else if (!options?.disableDefaultKeyboard) {
      payload.reply_markup = getPermanentKeyboard();
    }

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (err) {
    console.error('sendTelegramMessage failed:', err);
    return { ok: false, description: String(err) };
  }
}

async function sendChatAction(chatId: string | number, action: 'typing' | 'upload_photo') {
  const token = await getBotToken();
  if (!token) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendChatAction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, action }),
    });
  } catch {
    // non-critical
  }
}

async function editTelegramMessage(
  chatId: string | number,
  messageId: number,
  text: string,
  replyMarkup?: Record<string, unknown>
) {
  const token = await getBotToken();
  if (!token) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        text,
        parse_mode: 'HTML',
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
    });
  } catch (err) {
    console.error('editTelegramMessage failed:', err);
  }
}

async function deleteTelegramMessage(chatId: string | number, messageId: number): Promise<boolean> {
  const token = await getBotToken();
  if (!token) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/deleteMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, message_id: messageId }),
    });
    const data = await res.json();
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

async function answerCallbackQuery(
  callbackQueryId: string,
  text?: string,
  showAlert = false
) {
  const token = await getBotToken();
  if (!token) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        ...(text ? { text } : {}),
        show_alert: showAlert,
      }),
    });
  } catch {
    // ignore
  }
}

/**
 * Uploads receipt photo directly to Telegram via sendPhoto to the first registered shop owner.
 * Returns Telegram file_id without storing base64 in PostgreSQL or writing to local disk.
 */
export async function uploadReceiptPhotoToTelegram(
  buffer: Buffer,
  contentType: string,
  caption?: string
): Promise<{ ok: boolean; fileId?: string; error?: string }> {
  const token = await getBotToken();
  if (!token) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN не настроен на сервере' };
  }

  const allOwners = await getAllOwners();
  const primaryOwner = allOwners[0];
  if (!primaryOwner) {
    return {
      ok: false,
      error: 'Нет зарегистрированных владельцев. Напишите /start боту @melochey_control_bot.',
    };
  }

  try {
    const blob = new Blob([new Uint8Array(buffer)], { type: contentType || 'image/jpeg' });
    const formData = new FormData();
    formData.append('chat_id', String(primaryOwner.telegramId));
    formData.append('photo', blob, 'receipt.jpg');
    formData.append(
      'caption',
      caption ? `🧾 Чек: ${caption}` : '🧾 Фото чека сохранено в базе магазина «1000 мелочей»'
    );
    formData.append('disable_notification', 'true');

    const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();

    if (!data.ok || !Array.isArray(data.result?.photo) || data.result.photo.length === 0) {
      return {
        ok: false,
        error: data.description || 'Telegram не вернул file_id для фотографии',
      };
    }

    const photos = data.result.photo as Array<{ file_id: string }>;
    const bestFileId = photos[photos.length - 1].file_id;
    return { ok: true, fileId: bestFileId };
  } catch (err) {
    console.error('uploadReceiptPhotoToTelegram error:', err);
    return { ok: false, error: 'Ошибка отправки фото чека в Telegram' };
  }
}

/**
 * Fetches a file by Telegram file_id via getFile and returns binary buffer + contentType.
 */
export async function fetchTelegramFileBuffer(
  fileId: string
): Promise<{ ok: boolean; buffer?: Buffer; contentType?: string; error?: string }> {
  const token = await getBotToken();
  if (!token) return { ok: false, error: 'Bot token not configured' };

  if (!/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) {
    return { ok: false, error: 'Invalid file_id format' };
  }

  try {
    const infoRes = await fetch(
      `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`
    );
    const infoData = await infoRes.json();
    const filePath = infoData?.result?.file_path;
    if (!infoData.ok || typeof filePath !== 'string' || !filePath || filePath.includes('..')) {
      return { ok: false, error: infoData.description || 'File not found in Telegram' };
    }

    const fileRes = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
    if (!fileRes.ok) {
      return { ok: false, error: `Failed to download file (${fileRes.status})` };
    }

    const arrayBuf = await fileRes.arrayBuffer();
    const ext = filePath.split('.').pop()?.toLowerCase();
    let contentType = fileRes.headers.get('content-type') || 'application/octet-stream';
    if (ext === 'jpg' || ext === 'jpeg') contentType = 'image/jpeg';
    else if (ext === 'png') contentType = 'image/png';
    else if (ext === 'webp') contentType = 'image/webp';
    else if (ext === 'ogg' || ext === 'oga') contentType = 'audio/ogg';
    else if (ext === 'mp3') contentType = 'audio/mpeg';
    else if (ext === 'm4a') contentType = 'audio/mp4';

    return { ok: true, buffer: Buffer.from(arrayBuf), contentType };
  } catch (err) {
    console.error('fetchTelegramFileBuffer error:', err);
    return { ok: false, error: 'Ошибка загрузки файла из Telegram' };
  }
}

export function generateCSVReport(debtsList: DebtDTO[], includeSettled = true): string {
  const rows = includeSettled ? debtsList : debtsList.filter((d) => !d.isSettled);
  const headers = [
    'ID',
    'Контакт',
    'Телефон',
    'Направление',
    'Сумма',
    'Оплачено',
    'Остаток',
    'Валюта',
    'Срок возврата',
    'Статус',
    'Кто записал',
    'Заметки',
  ];

  const escapeCsv = (val: string | number | undefined) => {
    const str = String(val ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };

  const lines = [headers.join(';')];
  for (const d of rows) {
    const rem = calcRemaining(d);
    lines.push(
      [
        escapeCsv(d.id),
        escapeCsv(d.name),
        escapeCsv(d.phone),
        escapeCsv(d.direction === 'lent' ? 'Клиент (Мне должен)' : 'Поставщик (Я должен)'),
        escapeCsv(d.amount),
        escapeCsv(d.paidAmount),
        escapeCsv(rem),
        escapeCsv(d.currency),
        escapeCsv(d.dueDate),
        escapeCsv(d.isSettled ? 'Погашен' : 'Активен'),
        escapeCsv(d.createdByName || ''),
        escapeCsv(d.notes || ''),
      ].join(';')
    );
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function generateTextSummary(debtsList: DebtDTO[], title = 'Сводка по долгам'): string {
  const active = debtsList.filter((d) => !d.isSettled);
  const lentTotal = active
    .filter((d) => d.direction === 'lent')
    .reduce((sum, d) => sum + calcRemaining(d), 0);
  const borrowedTotal = active
    .filter((d) => d.direction === 'borrowed')
    .reduce((sum, d) => sum + calcRemaining(d), 0);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const overdue = active.filter((d) => new Date(d.dueDate) < now);

  const lines = [
    `📊 <b>${escapeHtml(title)}</b>`,
    `📅 Дата: ${new Date().toLocaleDateString('ru-RU')}`,
    ``,
    `🟢 Клиенты (Мне должны): <b>${formatMoney(lentTotal)}</b>`,
    `🟠 Поставщики (Я должен): <b>${formatMoney(borrowedTotal)}</b>`,
    `⚖️ Чистый баланс: <b>${lentTotal - borrowedTotal >= 0 ? '+' : ''}${formatMoney(lentTotal - borrowedTotal)}</b>`,
    ``,
    `📌 Активных записей: <b>${active.length}</b>`,
    `⚠️ Просроченных: <b>${overdue.length}</b>`,
  ];

  if (overdue.length > 0) {
    lines.push('', '🔥 <b>Просроченные долги:</b>');
    for (const d of overdue.slice(0, 5)) {
      lines.push(`• ${escapeHtml(d.name)} — <b>${formatMoney(calcRemaining(d), d.currency)}</b> (до ${d.dueDate})`);
    }
  }

  return lines.join('\n');
}

export async function sendTelegramReport(
  chatId: string | number,
  debtsList: DebtDTO[],
  title = 'Отчет по долгам',
  includeSettled = true
) {
  const token = await getBotToken();
  if (!token) return { ok: false, description: 'Bot token not configured' };

  try {
    const csv = generateCSVReport(debtsList, includeSettled);
    const caption = generateTextSummary(debtsList, title);
    const dateStr = new Date().toISOString().split('T')[0];

    const formData = new FormData();
    formData.append('chat_id', String(chatId));
    formData.append('document', new Blob([csv], { type: 'text/csv;charset=utf-8' }), `debts_${dateStr}.csv`);
    formData.append('caption', caption);
    formData.append('parse_mode', 'HTML');
    formData.append('reply_markup', JSON.stringify(getPermanentKeyboard()));

    const res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, {
      method: 'POST',
      body: formData,
    });
    return await res.json();
  } catch (err) {
    console.error('sendTelegramReport error:', err);
    return { ok: false, description: String(err) };
  }
}

// --- Quick Text & Voice Poll State ---

interface PendingPoll {
  id: string;
  debtorName: string;
  amount: number;
  phone: string;
  note: string;
  receiptFileId?: string;
  matchedDebtId: string | null;
  matchedDebtName?: string;
  matchedRemaining?: number;
  matchedCurrency?: string;
  suggestedAction: 'add' | 'repay' | 'unknown';
  createdAt: number;
}

const pendingPolls = new Map<string, PendingPoll>();

function cleanupExpiredPolls() {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [k, v] of pendingPolls.entries()) {
    if (v.createdAt < cutoff) pendingPolls.delete(k);
  }
}

/**
 * Parses free text with optional phone number and comment/goods:
 * - "Алишер 500", "500 Алишер"
 * - "Алишер +998901234567 500", "Алишер 901234567 50000"
 * - "Алишер 500 за цемент", "Алишер 150000 (3 мешка муки)"
 */
export function parseFreeTextDebt(raw: string): {
  debtorName: string;
  amount: number;
  phone: string;
  note: string;
} | null {
  let working = raw.trim().replace(/\s+/g, ' ');
  if (!working) return null;

  let phone = '';

  // 1a. Spaced/parenthesized RU/UZ phones (e.g. "+998 90 123 45 67", "+7 908 810 10 02", "8 908 810 10 02", "8 (908) 810-10-02")
  const spacedIntlMatch = working.match(
    /(?:^|\s)((?:\+?998[\s-]?\(?\d{2}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2})|(?:(?:\+?7|8)[\s-]?\(?\d{3}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}))(?=\s|$)/
  );
  if (spacedIntlMatch) {
    const rawMatched = spacedIntlMatch[1].trim();
    const digits = rawMatched.replace(/[^\d]/g, '');
    if (digits.length === 12 && digits.startsWith('998')) {
      phone = `+${digits}`;
    } else if (rawMatched.startsWith('+')) {
      phone = `+${digits}`;
    } else {
      phone = digits;
    }
    working = (
      working.slice(0, spacedIntlMatch.index) +
      ' ' +
      working.slice((spacedIntlMatch.index ?? 0) + spacedIntlMatch[0].length)
    )
      .replace(/\s+/g, ' ')
      .trim();
  }

  // 1b. Compact '+' phone token (e.g. "+998901234567", "+79088101002", "+7(999)123-45-67")
  if (!phone) {
    const plusPhoneMatch = working.match(/(?:^|\s)(\+\d[\d\-()]{7,17})(?=\s|$)/);
    if (plusPhoneMatch) {
      const digits = plusPhoneMatch[1].replace(/[^\d]/g, '');
      if (digits.length >= 9 && digits.length <= 15) {
        phone = `+${digits}`;
        working = (
          working.slice(0, plusPhoneMatch.index) +
          ' ' +
          working.slice((plusPhoneMatch.index ?? 0) + plusPhoneMatch[0].length)
        )
          .replace(/\s+/g, ' ')
          .trim();
      }
    }
  }

  // 1c. Local phone without '+' (e.g. "901234567", "998901234567", "90-123-45-67", "8-908-810-10-02")
  if (!phone) {
    const hyphenPhoneMatch = working.match(/(?:^|\s)(\d{1,4}(?:-\d{2,4}){2,4})(?=\s|$)/);
    if (hyphenPhoneMatch) {
      const digits = hyphenPhoneMatch[1].replace(/[^\d]/g, '');
      if (digits.length >= 9 && digits.length <= 13) {
        phone = digits.length === 12 && digits.startsWith('998') ? `+${digits}` : digits;
        working = (
          working.slice(0, hyphenPhoneMatch.index) +
          ' ' +
          working.slice((hyphenPhoneMatch.index ?? 0) + hyphenPhoneMatch[0].length)
        )
          .replace(/\s+/g, ' ')
          .trim();
      }
    } else {
      const allNumTokens =
        working.match(
          /(?:^|\s)[$€₽]?\s*\d+(?:[.,]\d+)?(?:\s*(?:к|k|тыс\.?|тысяч|минг|млн\.?|миллион))?(?:\s*(?:₽|р\.?|руб\.?|рублей|рубля|сум|so'm|som|\$|€|₸))?(?=\s|$)/gi
        ) || [];
      if (allNumTokens.length >= 2) {
        const tokenRegex = /(?:^|\s)([0-9][0-9\-()]{8,14})(?=\s|$)/g;
        let tokMatch: RegExpExecArray | null;
        while ((tokMatch = tokenRegex.exec(working)) !== null) {
          const digits = tokMatch[1].replace(/[^\d]/g, '');
          const looksLikeRoundMoney = /^[1-9]0{7,}$/.test(digits);
          if (digits.length >= 9 && digits.length <= 12 && !looksLikeRoundMoney) {
            phone = digits.length === 12 && digits.startsWith('998') ? `+${digits}` : digits;
            working = (
              working.slice(0, tokMatch.index) +
              ' ' +
              working.slice(tokMatch.index + tokMatch[0].length)
            )
              .replace(/\s+/g, ' ')
              .trim();
            break;
          }
        }
      }
    }
  }

  // 2. Extract parenthesized comments (e.g. "(3 мешка муки)") before matching amount
  const parenNotes: string[] = [];
  working = working
    .replace(/\(([^()]+)\)/g, (_full, inner: string) => {
      const cleaned = inner.trim();
      if (cleaned) parenNotes.push(cleaned);
      return ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();

  // 3. Match number with optional decimal, optional multiplier (к / тыс / млн / минг), and optional currency (100, 100р, 100 р, 100₽, 100 руб, сум, $)
  const amountRegex =
    /(?:^|\s)([$€₽])?\s*(\d+(?:[.,]\d+)?)\s*(к|k|тыс\.?|тысяч|минг|млн\.?|миллион)?\s*(₽|р\.?|руб\.?|рублей|рубля|сум|so'm|som|\$|€|₸)?(?=\s|$)/i;
  const match = working.match(amountRegex);
  if (!match) return null;

  let amount = parseFloat(match[2].replace(',', '.'));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const suffix = (match[3] || '').toLowerCase();
  if (suffix === 'к' || suffix === 'k' || suffix.startsWith('тыс') || suffix === 'минг') {
    amount *= 1000;
  } else if (suffix.startsWith('млн') || suffix.startsWith('миллион')) {
    amount *= 1_000_000;
  }

  const fullMatch = match[0];
  const matchIndex = match.index ?? 0;
  const before = working.slice(0, matchIndex).trim();
  const after = working.slice(matchIndex + fullMatch.length).trim();

  let debtorName = '';
  let textNote = '';

  if (before && after) {
    debtorName = before;
    textNote = after;
  } else if (before) {
    const tokens = before.split(' ');
    debtorName = tokens[0];
    textNote = tokens.slice(1).join(' ');
  } else if (after) {
    const tokens = after.split(' ');
    debtorName = tokens[0];
    textNote = tokens.slice(1).join(' ');
  }

  debtorName = debtorName.replace(/^[^a-zA-Zа-яА-ЯёЁўқғҳЎҚҒҲ]+|[^a-zA-Zа-яА-ЯёЁўқғҳЎҚҒҲ0-9-]+$/g, '').trim();
  if (!debtorName || debtorName.length < 2) return null;

  debtorName = debtorName.charAt(0).toUpperCase() + debtorName.slice(1);
  const note = [textNote, ...parenNotes].filter(Boolean).join(', ').trim();

  return { debtorName, amount, phone, note };
}

async function launchQuickDebtPoll(
  chatId: string | number,
  params: {
    debtorName: string;
    amount: number;
    phone?: string;
    note: string;
    receiptFileId?: string;
    suggestedAction?: 'add' | 'repay' | 'unknown';
    headerPrefix?: string;
  }
) {
  cleanupExpiredPolls();
  const matched = await findActiveDebtByName(params.debtorName);
  const key = crypto.randomBytes(5).toString('hex');
  const suggested = params.suggestedAction || 'unknown';
  const amtFormatted = formatMoney(params.amount, matched?.currency || 'RUB');
  const cleanPhone = (params.phone || '').trim();

  const poll: PendingPoll = {
    id: key,
    debtorName: matched ? matched.name : params.debtorName,
    amount: params.amount,
    phone: cleanPhone,
    note: params.note,
    receiptFileId: params.receiptFileId,
    matchedDebtId: matched ? matched.id : null,
    matchedDebtName: matched?.name,
    matchedRemaining: matched ? calcRemaining(matched) : undefined,
    matchedCurrency: matched?.currency || 'RUB',
    suggestedAction: suggested,
    createdAt: Date.now(),
  };
  pendingPolls.set(key, poll);

  const prefixBlock = params.headerPrefix ? `${params.headerPrefix}\n\n` : '';
  const phoneLine = cleanPhone ? `\n📱 Телефон: <code>${escapeHtml(cleanPhone)}</code>` : '';
  const noteLine = params.note ? `\n📝 Комментарий: <i>${escapeHtml(params.note)}</i>` : '';
  const receiptLine = params.receiptFileId ? `\n🧾 Накладная / чек: <b>прикреплён</b>` : '';

  if (matched) {
    const currentRemaining = calcRemaining(matched);
    const dirLabel = matched.direction === 'lent' ? 'Клиент (мне должен)' : 'Поставщик (я должен)';
    const text =
      `${prefixBlock}🔍 <b>Найден активный долг:</b> ${escapeHtml(matched.name)}\n` +
      `📌 Тип: ${dirLabel}\n` +
      `💰 Текущий остаток: <b>${formatMoney(currentRemaining, matched.currency)}</b>\n` +
      `💵 Сумма операции: <b>${amtFormatted}</b>${phoneLine}${noteLine}${receiptLine}\n\n` +
      `Выберите действие:`;

    const addLabel = `${suggested === 'add' ? '✅ ' : ''}➕ Добавить к долгу (+${amtFormatted})`;
    const repayLabel = `${suggested === 'repay' ? '✅ ' : ''}➖ Погасить / вычесть (-${amtFormatted})`;

    await sendTelegramMessage(chatId, text, {
      replyMarkup: {
        inline_keyboard: [
          [{ text: addLabel, callback_data: `q:add:${key}` }],
          [{ text: repayLabel, callback_data: `q:rep:${key}` }],
          [{ text: '🆕 Новый отдельный долг', callback_data: `q:new:${key}` }],
          [{ text: '❌ Отмена', callback_data: `q:can:${key}` }],
        ],
      },
    });
  } else {
    const text =
      `${prefixBlock}🆕 <b>Новый клиент / поставщик:</b> ${escapeHtml(params.debtorName)}\n` +
      `💵 Сумма: <b>${amtFormatted}</b>${phoneLine}${noteLine}${receiptLine}\n\n` +
      `Активный долг на это имя не найден. Как записать?`;

    await sendTelegramMessage(chatId, text, {
      replyMarkup: {
        inline_keyboard: [
          [{ text: `📥 Мне должен (+${amtFormatted})`, callback_data: `q:len:${key}` }],
          [{ text: `📤 Я должен (+${amtFormatted})`, callback_data: `q:bor:${key}` }],
          [{ text: '❌ Отмена', callback_data: `q:can:${key}` }],
        ],
      },
    });
  }
}

async function handleCallbackQuery(callbackQuery: {
  id: string;
  from: { id: number; first_name?: string; username?: string };
  message?: { chat: { id: number }; message_id: number };
  data?: string;
}) {
  const fromId = callbackQuery.from.id;
  const owner = await getOwnerByTelegramId(fromId);
  if (!owner) {
    await answerCallbackQuery(callbackQuery.id, 'Доступ закрыт: только для владельцев магазина.', true);
    return;
  }

  const data = callbackQuery.data || '';
  const chatId = callbackQuery.message?.chat.id;
  const messageId = callbackQuery.message?.message_id;

  if (!data.startsWith('q:') || !chatId || !messageId) {
    await answerCallbackQuery(callbackQuery.id);
    return;
  }

  const [, action, key] = data.split(':');
  const poll = pendingPolls.get(key);

  if (action === 'can') {
    pendingPolls.delete(key);
    await answerCallbackQuery(callbackQuery.id, 'Отменено');
    const deleted = await deleteTelegramMessage(chatId, messageId);
    if (!deleted) {
      await editTelegramMessage(chatId, messageId, '❌ Действие отменено.');
    }
    return;
  }

  if (!poll) {
    await answerCallbackQuery(callbackQuery.id, 'Опросик устарел. Отправьте сообщение снова.', true);
    return;
  }

  pendingPolls.delete(key);

  try {
    let resultText = '';
    const actorName = owner.name || callbackQuery.from.first_name || `ID ${fromId}`;

    if (action === 'add' && poll.matchedDebtId) {
      let updated = await increaseDebtAmount(poll.matchedDebtId, poll.amount, poll.note || undefined, {
        recordedBy: fromId,
        receiptFileId: poll.receiptFileId || null,
      });
      if (!updated) throw new Error('Долг не найден');
      if (poll.phone && !updated.phone) {
        updated = (await updateDebtRecord(poll.matchedDebtId, { phone: poll.phone })) || updated;
      }
      const remaining = calcRemaining(updated);
      resultText =
        `✅ <b>Добавлено к долгу</b>\n\n` +
        `👤 Контакт: <b>${escapeHtml(updated.name)}</b>` +
        `${updated.phone ? `\n📱 Телефон: <code>${escapeHtml(updated.phone)}</code>` : ''}\n` +
        `➕ Добавлено: <b>+${formatMoney(poll.amount, updated.currency)}</b>\n` +
        `💰 Новый остаток: <b>${formatMoney(remaining, updated.currency)}</b>` +
        `${poll.note ? `\n📝 Комментарий: <i>${escapeHtml(poll.note)}</i>` : ''}` +
        `${poll.receiptFileId ? `\n🧾 Накладная / чек: <b>сохранён</b>` : ''}\n` +
        `✍️ Записал: ${escapeHtml(actorName)}`;
    } else if (action === 'rep' && poll.matchedDebtId) {
      let updated = await recordRepayment({
        debtId: poll.matchedDebtId,
        amount: poll.amount,
        note: poll.note || 'Быстрое погашение в чате',
        recordedBy: fromId,
      });
      if (!updated) throw new Error('Долг не найден');
      if (poll.phone && !updated.phone) {
        updated = (await updateDebtRecord(poll.matchedDebtId, { phone: poll.phone })) || updated;
      }
      const remaining = calcRemaining(updated);
      const closedTag = updated.isSettled ? '\n🎉 <b>Долг полностью погашен!</b>' : '';
      resultText =
        `✅ <b>Погашение записано</b>\n\n` +
        `👤 Контакт: <b>${escapeHtml(updated.name)}</b>\n` +
        `➖ Внесено: <b>-${formatMoney(poll.amount, updated.currency)}</b>\n` +
        `💰 Актуальный остаток: <b>${formatMoney(remaining, updated.currency)}</b>${closedTag}\n` +
        `✍️ Принял: ${escapeHtml(actorName)}`;
    } else if (action === 'new' || action === 'len' || action === 'bor') {
      const direction: 'lent' | 'borrowed' = action === 'bor' ? 'borrowed' : 'lent';
      const created = await createDebtRecord({
        debtorName: poll.debtorName,
        phone: poll.phone || undefined,
        direction,
        totalAmount: poll.amount,
        currency: 'RUB',
        notes: poll.note || undefined,
        receiptFileId: poll.receiptFileId || undefined,
        createdBy: fromId,
      });
      const dirLabel = direction === 'lent' ? '📥 Клиент (Мне должен)' : '📤 Поставщик (Я должен)';
      resultText =
        `✅ <b>Новый долг создан</b>\n\n` +
        `👤 Контакт: <b>${escapeHtml(created.name)}</b>` +
        `${created.phone ? `\n📱 Телефон: <code>${escapeHtml(created.phone)}</code>` : ''}\n` +
        `📌 Тип: ${dirLabel}\n` +
        `💰 Остаток: <b>${formatMoney(calcRemaining(created), created.currency)}</b>` +
        `${created.notes ? `\n📝 Комментарий: <i>${escapeHtml(created.notes)}</i>` : ''}` +
        `${poll.receiptFileId ? `\n🧾 Накладная / чек: <b>сохранён</b>` : ''}\n` +
        `✍️ Записал: ${escapeHtml(actorName)}`;
    } else {
      await answerCallbackQuery(callbackQuery.id, 'Неизвестное действие');
      return;
    }

    await answerCallbackQuery(callbackQuery.id, 'Сохранено в базу!');
    await editTelegramMessage(chatId, messageId, resultText, getWebAppInlineButton());
  } catch (err) {
    console.error('Callback query DB error:', err);
    await answerCallbackQuery(callbackQuery.id, 'Ошибка сохранения в базу', true);
  }
}

async function handleVoiceMessage(
  chatId: number,
  fileId: string,
  fallbackMime: string
) {
  await sendChatAction(chatId, 'typing');

  const downloaded = await fetchTelegramFileBuffer(fileId);
  if (!downloaded.ok || !downloaded.buffer) {
    await sendTelegramMessage(
      chatId,
      'Не удалось загрузить голосовое сообщение. Попробуйте ещё раз или напишите текстом, например: Алишер 500'
    );
    return;
  }

  try {
    const parsed = await parseVoiceDebtWithGemini(
      downloaded.buffer.toString('base64'),
      downloaded.contentType || fallbackMime
    );

    if (!parsed || !parsed.debtor_name || !parsed.amount || parsed.amount <= 0) {
      await sendTelegramMessage(
        chatId,
        'Не удалось разобрать имя или сумму. Попробуйте ещё раз или напишите текстом, например: Алишер 500'
      );
      return;
    }

    const headerPrefix = `🎙 <b>Распознано:</b> ${escapeHtml(parsed.debtor_name)} — ${formatMoney(parsed.amount)}${
      parsed.note ? ` (${escapeHtml(parsed.note)})` : ''
    }`;

    await launchQuickDebtPoll(chatId, {
      debtorName: parsed.debtor_name,
      amount: parsed.amount,
      phone: parsed.phone,
      note: parsed.note,
      suggestedAction: parsed.suggested_action,
      headerPrefix,
    });
  } catch (err) {
    console.error('Gemini voice processing error:', err);
    await sendTelegramMessage(
      chatId,
      'Не удалось разобрать голосовое сообщение. Попробуйте ещё раз или напишите текстом, например: Алишер 500'
    );
  }
}

// --- Background Automations (PostgreSQL-backed) ---

async function processDueReminders() {
  if (!(await getBotToken())) return;
  const allOwners = await getAllOwners();
  if (allOwners.length === 0) return;

  const allDebts = await getAllDebtsWithRepayments();
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  for (const debt of allDebts) {
    if (debt.isSettled) continue;
    const due = new Date(debt.dueDate);
    due.setHours(0, 0, 0, 0);
    const diffDays = Math.round((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    const remaining = calcRemaining(debt);
    if (remaining <= 0) continue;

    if (diffDays === 1 && !debt.reminder24hSent) {
      const text =
        `⏰ <b>Напоминание: завтра срок возврата</b>\n\n` +
        `👤 ${escapeHtml(debt.name)}\n` +
        `💰 Остаток: <b>${formatMoney(remaining, debt.currency)}</b>\n` +
        `📅 Дата: ${debt.dueDate}`;
      for (const o of allOwners) {
        await sendTelegramMessage(o.telegramId, text);
      }
      if (debt.debtorTelegramId && /^\d+$/.test(debt.debtorTelegramId)) {
        await sendTelegramMessage(debt.debtorTelegramId, text, { disableDefaultKeyboard: true });
      }
      await updateDebtRecord(debt.id, { reminder24hSent: true });
    } else if (diffDays === 0 && !debt.reminderDueDaySent) {
      const text =
        `🔔 <b>Сегодня срок возврата долга</b>\n\n` +
        `👤 ${escapeHtml(debt.name)}\n` +
        `💰 Остаток: <b>${formatMoney(remaining, debt.currency)}</b>\n` +
        `📅 Дата: ${debt.dueDate}`;
      for (const o of allOwners) {
        await sendTelegramMessage(o.telegramId, text);
      }
      if (debt.debtorTelegramId && /^\d+$/.test(debt.debtorTelegramId)) {
        await sendTelegramMessage(debt.debtorTelegramId, text, { disableDefaultKeyboard: true });
      }
      await updateDebtRecord(debt.id, { reminderDueDaySent: true });
    }
  }
}

async function processRecurringDebts() {
  if (!(await getBotToken())) return;
  const allDebts = await getAllDebtsWithRepayments();
  const now = new Date();
  const todayDay = now.getDate();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const recurringTemplates = allDebts.filter((d) => d.isRecurring);
  for (const template of recurringTemplates) {
    const targetDay = template.recurringDayOfMonth || 1;
    if (todayDay !== targetDay) continue;

    const alreadyCreatedThisMonth = allDebts.some(
      (d) =>
        d.name === template.name &&
        d.direction === template.direction &&
        d.createdAt.startsWith(currentMonthKey)
    );
    if (alreadyCreatedThisMonth) continue;

    const nextDue = new Date(now.getFullYear(), now.getMonth() + 1, targetDay);
    await createDebtRecord({
      debtorName: template.name,
      phone: template.phone,
      direction: template.direction,
      totalAmount: template.amount,
      currency: template.currency,
      dueDate: nextDue,
      isRecurring: true,
      recurringInterval: template.recurringInterval || 'monthly',
      recurringDayOfMonth: targetDay,
      notes: template.notes || 'Регулярное начисление',
      debtorTelegramId: template.debtorTelegramId,
      createdBy: template.createdBy,
    });
  }
}

async function checkScheduledReports() {
  if (!(await getBotToken())) return;
  const allSettings = await getAllSettings();
  if (allSettings.length === 0) return;

  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const currentH = now.getHours();
  const currentM = now.getMinutes();

  let cachedDebts: DebtDTO[] | null = null;

  for (const s of allSettings) {
    if (s.frequency === 'off') continue;
    if (s.lastSentDate === todayStr) continue;
    if (s.frequency === 'weekly' && now.getDay() !== 1) continue;

    const [targetH, targetM] = (s.time || '09:00').split(':').map((n) => parseInt(n, 10));
    if (currentH < targetH || (currentH === targetH && currentM < targetM)) continue;

    if (!cachedDebts) {
      cachedDebts = await getAllDebtsWithRepayments();
    }

    const title =
      s.frequency === 'weekly' ? 'Еженедельный отчет по долгам' : 'Ежедневный утренний отчет по долгам';
    const res = await sendTelegramReport(s.ownerId, cachedDebts, title, s.includeSettled);
    if (res.ok) {
      await upsertOwnerSettings({ ownerId: s.ownerId, lastSentDate: todayStr });
    }
  }
}

// --- Unified Update Processor (used by both Webhook and optional Dev Polling) ---

export async function processTelegramUpdate(update: any): Promise<void> {
  if (!update || typeof update !== 'object') return;

  if (update.callback_query) {
    await handleCallbackQuery(update.callback_query);
    return;
  }

  const msg = update.message;
  if (!msg || !msg.chat?.id) return;

  const chatId: number = Number(msg.chat.id);
  const fromId: number = Number(msg.from?.id || msg.chat.id);
  const firstName: string = msg.from?.first_name || 'Владелец';
  const username: string | undefined = msg.from?.username;

  let allOwners = await getAllOwners();
  const currentOwner = allOwners.find((o) => Number(o.telegramId) === fromId);
  const canSelfRegister = Boolean(currentOwner) || allOwners.length < 2;

  // 1. Native Telegram Contact Share ("📱 Поделиться номером телефона") -> Automatic Profile Registration & Auto-Login
  if (msg.contact) {
    if (!canSelfRegister) {
      await sendTelegramMessage(chatId, `Доступ закрыт. Ваш Telegram ID: ${fromId}`, {
        replyMarkup: { remove_keyboard: true },
      });
      return;
    }

    const contactUserId = Number(msg.contact.user_id || 0);
    if (!contactUserId || contactUserId !== fromId) {
      await sendTelegramMessage(
        chatId,
        '⚠️ Пожалуйста, поделитесь именно <b>своим</b> номером телефона через кнопку внизу экрана.',
        { replyMarkup: getSharePhoneKeyboard() }
      );
      return;
    }

    const rawPhone = String(msg.contact.phone_number || '').trim();
    const digitsOnly = rawPhone.replace(/[^\d]/g, '');
    const normalizedPhone = digitsOnly ? `+${digitsOnly}` : rawPhone;
    const fullName =
      [
        msg.contact.first_name || msg.from?.first_name,
        msg.contact.last_name || msg.from?.last_name,
      ]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      currentOwner?.name ||
      firstName;

    const savedOwner = await upsertOwner({
      telegramId: fromId,
      name: fullName.slice(0, 80),
      phone: normalizedPhone.slice(0, 32),
      username: username || currentOwner?.username || null,
      role: 'owner',
    });

    // If user came from browser deep-link, approve their pending browser session automatically!
    const pendingReq = await getLatestPendingBotAuthForTelegramId(fromId);
    let autoApprovedBrowser = false;
    if (pendingReq) {
      await updateBotAuthRequest(pendingReq.id, { status: 'approved', telegramId: fromId });
      autoApprovedBrowser = true;
    }

    const otpCode = await generateAndStoreOtpCode(fromId);

    const browserHint = autoApprovedBrowser
      ? `\n\n🌐 <b>Вернитесь в браузер — вход выполнится автоматически!</b>`
      : `\n\n🌐 Используйте этот код или номер телефона для входа с любого браузера.`;

    await sendTelegramMessage(
      chatId,
      `✅ <b>Профиль зарегистрирован автоматически!</b>\n\n` +
        `👤 Имя: <b>${escapeHtml(savedOwner.name)}</b>\n` +
        `📱 Телефон: <code>${escapeHtml(savedOwner.phone || normalizedPhone)}</code>\n` +
        `🆔 Telegram ID: <code>${fromId}</code>\n` +
        `🔐 6-значный код входа: <code>${otpCode}</code>` +
        browserHint
    );
    await sendTelegramMessage(
      chatId,
      `Нажмите кнопку ниже, чтобы открыть «1000 мелочей»:`,
      { replyMarkup: getWebAppInlineButton() }
    );
    return;
  }

  const rawText: string = (msg.text || msg.caption || '').trim();
  const attachedPhotoFileId: string | undefined =
    Array.isArray(msg.photo) && msg.photo.length > 0
      ? msg.photo[msg.photo.length - 1]?.file_id
      : undefined;
  const cmd = rawText.toLowerCase();

  // 2. /start or deep-link /start auth_<nonce> (allows owner login & 1-tap phone registration)
  if (cmd.startsWith('/start')) {
    if (!canSelfRegister) {
      await sendTelegramMessage(chatId, `Доступ закрыт. Ваш Telegram ID: ${fromId}`, {
        replyMarkup: { remove_keyboard: true },
      });
      return;
    }

    const startPayloadMatch = rawText.match(/^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{1,64}))?/i);
    const startPayload = startPayloadMatch?.[1] || '';
    const isAuthDeepLink = startPayload.startsWith('auth_') && startPayload.length > 10;

    let pendingAuth = null;
    if (isAuthDeepLink) {
      const nonce = startPayload.slice(5);
      pendingAuth = await getBotAuthRequestByNonceHash(hashBotAuthNonce(nonce));
    }

    // If not yet registered OR phone number hasn't been shared yet -> ask for phone via native button first!
    if (!currentOwner || !currentOwner.phone) {
      if (pendingAuth) {
        await updateBotAuthRequest(pendingAuth.id, {
          status: 'awaiting_phone',
          telegramId: fromId,
        });
      }
      await sendTelegramMessage(
        chatId,
        `👋 <b>«1000 мелочей» — быстрая регистрация</b>\n\n` +
          `Чтобы завершить регистрацию профиля автоматически и получить код входа, нажмите кнопку <b>«📱 Поделиться номером телефона»</b> внизу экрана.`,
        { replyMarkup: getSharePhoneKeyboard() }
      );
      return;
    }

    // Already registered with phone!
    if (pendingAuth) {
      await updateBotAuthRequest(pendingAuth.id, {
        status: 'approved',
        telegramId: fromId,
      });
      const otpCode = await generateAndStoreOtpCode(fromId);
      await sendTelegramMessage(
        chatId,
        `✅ <b>Вход подтверждён!</b> (${escapeHtml(currentOwner.name)})\n\n` +
          `🌐 <b>Вернитесь в браузер — приложение откроется автоматически.</b>\n` +
          `🔐 Или введите 6-значный код вручную: <code>${otpCode}</code>`
      );
      return;
    }

    await sendTelegramMessage(
      chatId,
      `👋 <b>1000 мелочей</b> — доступ открыт (<b>${escapeHtml(currentOwner.name)}</b>).\n\n` +
        `Пишите <code>Алишер 500</code>, отправляйте голосовое, нажмите <b>Меню</b> или <code>/code</code> для входа с браузера.`
    );
    return;
  }

  // Strict owners-only protection on all other commands, free text, and voice messages
  if (!currentOwner) {
    if (msg.voice || msg.audio) {
      return;
    }
    await sendTelegramMessage(chatId, `Доступ закрыт. Ваш Telegram ID: ${fromId}`, {
      replyMarkup: { remove_keyboard: true },
    });
    return;
  }

  // Authorized owner: Voice or Audio message -> Gemini 2.5 Flash
  if (msg.voice || msg.audio) {
    const fileId = msg.voice?.file_id || msg.audio?.file_id;
    const mimeType = msg.voice?.mime_type || msg.audio?.mime_type || 'audio/ogg';
    if (fileId) {
      await handleVoiceMessage(chatId, fileId, mimeType);
    }
    return;
  }

  if (!rawText || rawText === '🚀 Открыть приложение') return;

  // Commands
  if (cmd.startsWith('/code')) {
    const otpCode = await generateAndStoreOtpCode(fromId);
    await sendTelegramMessage(
      chatId,
      `🔐 <b>Ваш 6-значный код входа:</b> <code>${otpCode}</code>\n\n` +
        `Код действует 5 минут. Можно войти по номеру телефона или Telegram ID (<code>${fromId}</code>).`
    );
  } else if (cmd.startsWith('/report') || cmd === '/export') {
    const debtsList = await getAllDebtsWithRepayments();
    await sendTelegramReport(chatId, debtsList, 'Актуальный отчет по долгам');
  } else if (cmd.startsWith('/stats')) {
    const debtsList = await getAllDebtsWithRepayments();
    await sendTelegramMessage(chatId, generateTextSummary(debtsList, 'Текущий баланс магазина'));
  } else if (cmd.startsWith('/daily')) {
    await upsertOwnerSettings({ ownerId: fromId, frequency: 'daily' });
    await sendTelegramMessage(
      chatId,
      '✅ <b>Ежедневные отчёты включены!</b> Каждое утро в 09:00 бот будет присылать CSV-отчёт.'
    );
  } else if (cmd.startsWith('/weekly')) {
    await upsertOwnerSettings({ ownerId: fromId, frequency: 'weekly' });
    await sendTelegramMessage(
      chatId,
      '✅ <b>Еженедельные отчёты включены!</b> Каждый понедельник в 09:00 бот будет присылать сводку.'
    );
  } else if (cmd.startsWith('/stop')) {
    await upsertOwnerSettings({ ownerId: fromId, frequency: 'off' });
    await sendTelegramMessage(
      chatId,
      '⏹ <b>Авторассылка отчётов отключена.</b> Используйте /report в любое время.'
    );
  } else if (cmd.startsWith('/owners')) {
    const list = allOwners
      .map((o, idx) => `${idx + 1}. <b>${escapeHtml(o.name)}</b> — <code>${o.telegramId}</code>`)
      .join('\n');
    await sendTelegramMessage(
      chatId,
      `👥 <b>Владельцы магазина (${allOwners.length}/2):</b>\n\n${list}\n\n` +
        (allOwners.length < 2
          ? `Добавить второго: <code>/addowner ID Имя</code>`
          : `Удалить второго: <code>/removeowner ID</code>`)
    );
  } else if (cmd.startsWith('/addowner')) {
    const parts = rawText.split(/\s+/);
    const targetIdStr = parts[1]?.trim();
    const targetName = parts.slice(2).join(' ').trim() || 'Владелец №2';
    if (!targetIdStr || !/^\d+$/.test(targetIdStr)) {
      await sendTelegramMessage(
        chatId,
        'Укажите числовой Telegram ID, например: <code>/addowner 987654321 Сардор</code>'
      );
    } else {
      const targetId = Number(targetIdStr);
      if (allOwners.length >= 2 && !allOwners.some((o) => Number(o.telegramId) === targetId)) {
        await sendTelegramMessage(
          chatId,
          `⚠️ Уже добавлены 2 владельца. Сначала удалите одного: <code>/removeowner ${allOwners[1].telegramId}</code>`
        );
      } else {
        await upsertOwner({ telegramId: targetId, name: targetName, role: 'owner' });
        await sendTelegramMessage(
          chatId,
          `✅ Владелец <b>${escapeHtml(targetName)}</b> (<code>${targetId}</code>) добавлен!`
        );
      }
    }
  } else if (cmd.startsWith('/removeowner')) {
    const parts = rawText.split(/\s+/);
    const targetIdStr = parts[1]?.trim();
    if (!targetIdStr || !/^\d+$/.test(targetIdStr)) {
      await sendTelegramMessage(
        chatId,
        `Укажите ID для удаления, например: <code>/removeowner ${allOwners[1]?.telegramId || '987654321'}</code>`
      );
    } else if (allOwners.length <= 1) {
      await sendTelegramMessage(chatId, '⚠️ Нельзя удалить единственного владельца.');
    } else {
      const removed = await removeOwnerByTelegramId(Number(targetIdStr));
      await sendTelegramMessage(
        chatId,
        removed
          ? `✅ Владелец <code>${targetIdStr}</code> удалён.`
          : `❌ Владелец <code>${targetIdStr}</code> не найден.`
      );
    }
  } else if (rawText.startsWith('/')) {
    await sendTelegramMessage(
      chatId,
      'Неизвестная команда. Доступны: /report, /stats, /daily, /weekly, /stop, /owners, /addowner, /removeowner.'
    );
  } else {
    // Free-text (or photo caption) quick debt entry
    const parsed = parseFreeTextDebt(rawText);
    if (!parsed) {
      await sendTelegramMessage(
        chatId,
        'Напишите имя и сумму, например:\n' +
          '• <code>Алишер 500</code> или <code>Алишер 500р</code> / <code>500₽</code>\n' +
          '• <code>Алишер +998901234567 500р</code>\n' +
          '• <code>Алишер 500р за цемент</code> или <code>Алишер 150000 (3 мешка муки)</code>'
      );
    } else {
      await launchQuickDebtPoll(chatId, {
        debtorName: parsed.debtorName,
        amount: parsed.amount,
        phone: parsed.phone,
        note: parsed.note,
        receiptFileId: attachedPhotoFileId,
        suggestedAction: 'unknown',
      });
    }
  }
}

// --- Bot Lifecycle & Scheduler ---

let botOffset = 0;
let isPolling = false;
let schedulerStarted = false;

export function startBotAndScheduler(options?: { isDev?: boolean }) {
  const isDev = Boolean(options?.isDev);

  if (!schedulerStarted) {
    schedulerStarted = true;
    setInterval(() => {
      checkScheduledReports().catch((e) => console.error('[Scheduler] Reports error:', e));
      processDueReminders().catch((e) => console.error('[Scheduler] Reminders error:', e));
      processRecurringDebts().catch((e) => console.error('[Scheduler] Recurring error:', e));
    }, 60 * 1000);
  }

  void (async () => {
    const activeToken = await getBotToken();
    if (!activeToken) {
      console.warn('[Bot] Active Telegram bot token not found in env or Cloud SQL config.');
      return;
    }

    // Production / Cloud Run: use Telegram Webhook (no background getUpdates polling)
    if (!isDev) {
      console.log('[Bot] Production mode: configuring Telegram Profile, Menu Button & Webhook...');
      await Promise.all([
        configureBotProfile(),
        configureBotMenuButton(),
        configureBotWebhook(),
      ]);
      return;
    }

    // Dev mode: do not interfere with production webhook unless explicitly enabled
    if (process.env.ENABLE_DEV_POLLING !== 'true') {
      console.log('[Bot] Dev mode: polling skipped (production webhook active).');
      return;
    }

    if (isPolling) return;
    isPolling = true;
    console.log('[Bot] Starting @melochey_control_bot dev polling...');
    await configureBotMenuButton();

    while (isPolling) {
      try {
        const token = await getBotToken();
        if (!token) {
          isPolling = false;
          break;
        }
        const res = await fetch(
          `https://api.telegram.org/bot${token}/getUpdates?offset=${botOffset}&timeout=25&allowed_updates=${encodeURIComponent(
            JSON.stringify(['message', 'callback_query'])
          )}`
        );
        const data = await res.json();

        if (data.ok && Array.isArray(data.result)) {
          for (const update of data.result) {
            botOffset = update.update_id + 1;
            await processTelegramUpdate(update);
          }
        }
      } catch (err) {
        console.error('[Bot Polling] Error:', err);
        await new Promise((r) => setTimeout(r, 4000));
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  })();
}
