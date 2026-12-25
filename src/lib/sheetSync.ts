import type { StudioDatabase } from '../types/studio';
import {
  extractPureStudioDatabase,
  normalizeStudioDatabase,
  type StudioMutationOp,
} from './studioCompute';

const CACHE_KEY = 'fc_studio_cache_v1';
const PENDING_QUEUE_KEY = 'fc_pending_sync_v1';
const URL_OVERRIDE_KEY = 'fc_sheet_api_url_override';
const LAST_SYNCED_KEY = 'fc_last_synced_at_v1';

export interface CachedStudioPayload {
  db: StudioDatabase;
  updatedAt: string;
  version?: number;
}

export interface PendingSyncItem {
  op: StudioMutationOp;
  attempts: number;
  lastError?: string;
}

export interface SheetApiResponse {
  ok: boolean;
  data?: StudioDatabase;
  version?: number;
  updatedAt?: string;
  pinRequired?: boolean;
  verified?: boolean;
  duplicate?: boolean;
  code?: string;
  error?: string;
}

const ALLOWED_SCRIPT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

export function validateSheetApiUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_SCRIPT_HOSTS.has(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getEnvSheetApiUrl(): string | null {
  const envUrl = import.meta.env.VITE_SHEET_API_URL;
  return typeof envUrl === 'string' ? validateSheetApiUrl(envUrl) : null;
}

export function getOverrideSheetApiUrl(): string | null {
  try {
    const saved = localStorage.getItem(URL_OVERRIDE_KEY);
    return saved ? validateSheetApiUrl(saved) : null;
  } catch {
    return null;
  }
}

export function getEffectiveSheetApiUrl(): string | null {
  return getOverrideSheetApiUrl() ?? getEnvSheetApiUrl();
}

export function setOverrideSheetApiUrl(raw: string): { ok: boolean; error?: string; url: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) {
    try {
      localStorage.removeItem(URL_OVERRIDE_KEY);
    } catch {
      // Ignore storage error
    }
    return { ok: true, url: null };
  }
  const validated = validateSheetApiUrl(trimmed);
  if (!validated) {
    return {
      ok: false,
      url: null,
      error: 'Enter a valid HTTPS Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec).',
    };
  }
  try {
    localStorage.setItem(URL_OVERRIDE_KEY, validated);
  } catch {
    // Ignore storage error
  }
  return { ok: true, url: validated };
}

export function loadStudioCache(): CachedStudioPayload | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedStudioPayload>;
    const normalized = normalizeStudioDatabase(parsed.db);
    if (!normalized) return null;
    return {
      db: normalized,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      version: typeof parsed.version === 'number' ? parsed.version : undefined,
    };
  } catch {
    return null;
  }
}

export function saveStudioCache(db: StudioDatabase, updatedAt?: string, version?: number): void {
  try {
    const payload: CachedStudioPayload = {
      db: extractPureStudioDatabase(db),
      updatedAt: updatedAt ?? new Date().toISOString(),
      version,
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
    if (updatedAt) {
      localStorage.setItem(LAST_SYNCED_KEY, updatedAt);
    }
  } catch {
    // Ignore quota/storage errors
  }
}

export function loadLastSyncedAt(): string | null {
  try {
    return localStorage.getItem(LAST_SYNCED_KEY);
  } catch {
    return null;
  }
}

export function saveLastSyncedAt(iso: string): void {
  try {
    localStorage.setItem(LAST_SYNCED_KEY, iso);
  } catch {
    // Ignore storage error
  }
}

export function loadPendingQueue(): PendingSyncItem[] {
  try {
    const raw = localStorage.getItem(PENDING_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingSyncItem =>
        item &&
        typeof item === 'object' &&
        item.op &&
        typeof item.op.opId === 'string' &&
        typeof item.op.action === 'string'
    );
  } catch {
    return [];
  }
}

export function savePendingQueue(queue: PendingSyncItem[]): void {
  try {
    localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore storage error
  }
}

function appendQuery(url: string, params: Record<string, string>): string {
  const parsed = new URL(url);
  for (const [k, v] of Object.entries(params)) {
    parsed.searchParams.set(k, v);
  }
  return parsed.toString();
}

export async function fetchSheetState(apiUrl: string): Promise<SheetApiResponse> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(
      appendQuery(apiUrl, { action: 'getAll', t: String(Date.now()) }),
      {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      }
    );
    if (!res.ok) {
      throw new Error(`Sync server responded with HTTP ${res.status}.`);
    }
    const json = (await res.json()) as SheetApiResponse;
    if (!json || typeof json !== 'object') {
      throw new Error('Unexpected response from Google Sheets Web App.');
    }
    return json;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function postSheetOperation(
  apiUrl: string,
  op: StudioMutationOp,
  pin?: string
): Promise<SheetApiResponse> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 20000);
  try {
    const body = JSON.stringify({
      ...op,
      ...(pin ? { pin } : {}),
    });
    // Use text/plain to avoid CORS OPTIONS preflight against Google Apps Script Web Apps
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Sync save failed with HTTP ${res.status}.`);
    }
    const json = (await res.json()) as SheetApiResponse;
    if (!json || typeof json !== 'object') {
      throw new Error('Invalid JSON response from Google Sheets Web App.');
    }
    return json;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function verifySheetPin(apiUrl: string, pin: string): Promise<SheetApiResponse> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'verifyPin',
        pin,
        opId: `pin-${Date.now()}`,
        timestamp: new Date().toISOString(),
      }),
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`PIN check failed (${res.status}).`);
    }
    return (await res.json()) as SheetApiResponse;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function formatLastSynced(iso: string | null): string {
  if (!iso) return 'Not synced';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not synced';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60 && diffMin < 5) return `${diffMin}m ago`;
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
