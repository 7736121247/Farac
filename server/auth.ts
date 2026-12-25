import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

interface AuthStore {
  pinSalt: string;
  pinHash: string;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUTH_FILE = path.join(DATA_DIR, 'studio-auth.json');

// In-memory bearer sessions (cleared on server restart)
const activeTokens = new Set<string>();

function readAuthStore(): AuthStore | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AuthStore>;
    if (typeof parsed.pinSalt === 'string' && typeof parsed.pinHash === 'string') {
      return {
        pinSalt: parsed.pinSalt,
        pinHash: parsed.pinHash,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeAuthStore(store: AuthStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmp = `${AUTH_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmp, AUTH_FILE);
}

function getEnvPin(): string {
  const val = process.env.STUDIO_EDIT_PIN;
  return typeof val === 'string' ? val.trim() : '';
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPin(pin: string, salt: string): string {
  return crypto.scryptSync(pin, salt, 32).toString('hex');
}

export function getPinAuthStatus(): { pinRequired: boolean; configuredByEnv: boolean } {
  const envPin = getEnvPin();
  if (envPin) {
    return { pinRequired: true, configuredByEnv: true };
  }
  const stored = readAuthStore();
  return { pinRequired: stored !== null, configuredByEnv: false };
}

export function isServerPinValid(pin: string): boolean {
  const envPin = getEnvPin();
  if (envPin) {
    return timingSafeEquals(pin, envPin);
  }
  const stored = readAuthStore();
  if (!stored) return true;
  const computed = hashPin(pin, stored.pinSalt);
  return timingSafeEquals(computed, stored.pinHash);
}

export function setupInitialServerPin(pin: string): { ok: boolean; error?: string; token?: string } {
  if (getEnvPin()) {
    return { ok: false, error: 'Edit PIN is already configured via environment secrets.' };
  }
  if (readAuthStore()) {
    return { ok: false, error: 'Edit PIN is already set. Unlock with the existing PIN first.' };
  }
  const trimmed = pin.trim();
  if (trimmed.length < 4 || trimmed.length > 16) {
    return { ok: false, error: 'PIN must be between 4 and 16 characters.' };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPin(trimmed, salt);
  writeAuthStore({ pinSalt: salt, pinHash: hash, updatedAt: new Date().toISOString() });
  const token = issueEditToken();
  return { ok: true, token };
}

export function updateOrRemoveServerPin(
  currentPin: string,
  newPin: string
): { ok: boolean; error?: string; token?: string | null } {
  if (getEnvPin()) {
    return { ok: false, error: 'Edit PIN is managed by environment secrets.' };
  }
  if (!isServerPinValid(currentPin)) {
    return { ok: false, error: 'Current PIN is incorrect.' };
  }
  const trimmed = newPin.trim();
  if (!trimmed) {
    try {
      if (fs.existsSync(AUTH_FILE)) fs.unlinkSync(AUTH_FILE);
    } catch {
      // Ignore unlink error
    }
    activeTokens.clear();
    return { ok: true, token: null };
  }
  if (trimmed.length < 4 || trimmed.length > 16) {
    return { ok: false, error: 'New PIN must be between 4 and 16 characters.' };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPin(trimmed, salt);
  writeAuthStore({ pinSalt: salt, pinHash: hash, updatedAt: new Date().toISOString() });
  activeTokens.clear();
  const token = issueEditToken();
  return { ok: true, token };
}

export function issueEditToken(): string {
  const token = crypto.randomBytes(32).toString('base64url');
  activeTokens.add(token);
  return token;
}

export function verifyEditBearerHeader(authHeader?: string, pinHeader?: string): boolean {
  const { pinRequired } = getPinAuthStatus();
  if (!pinRequired) return true;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token && activeTokens.has(token)) return true;
  }
  if (pinHeader && isServerPinValid(pinHeader)) {
    return true;
  }
  return false;
}
