import { getTelegramInitData } from './telegram';

// Strictly in-memory session token (never persisted to localStorage or sessionStorage)
let inMemorySessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  inMemorySessionToken = token && token.trim() ? token.trim() : null;
}

export function getSessionToken(): string | null {
  return inMemorySessionToken;
}

export function clearSessionToken(): void {
  inMemorySessionToken = null;
}

export function getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  if (inMemorySessionToken) {
    headers['Authorization'] = `Bearer ${inMemorySessionToken}`;
  }
  const initData = getTelegramInitData();
  if (initData) {
    headers['X-Telegram-Init-Data'] = initData;
  }
  return headers;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const existingHeaders = (init.headers as Record<string, string>) || {};
  const headers = getAuthHeaders(existingHeaders);
  return fetch(input, {
    credentials: 'same-origin',
    ...init,
    headers,
  });
}

export async function uploadReceiptToServer(
  imageDataUrl: string,
  caption?: string
): Promise<{ ok: boolean; fileId?: string; error?: string }> {
  const res = await apiFetch('/api/receipts/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageDataUrl, caption }),
  });
  return res.json();
}

const receiptBlobCache = new Map<string, string>();

export async function fetchReceiptObjectUrl(fileId: string): Promise<string | null> {
  if (!fileId) return null;
  const cached = receiptBlobCache.get(fileId);
  if (cached) return cached;

  try {
    const res = await apiFetch(`/api/receipts/${encodeURIComponent(fileId)}`);
    if (!res.ok) return null;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    receiptBlobCache.set(fileId, url);
    return url;
  } catch {
    return null;
  }
}

export async function downloadCsvReportAuthenticated(): Promise<boolean> {
  try {
    const res = await apiFetch('/api/reports/download.csv');
    if (!res.ok) return false;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `debts_report_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  } catch {
    return false;
  }
}
