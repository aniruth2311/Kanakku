import crypto from 'node:crypto';
import type { RoleCode } from '../types.ts';

const SCRYPT_KEYLEN = 64;
const SCRYPT_COST = 16384;
const SCRYPT_OPTIONS = { N: SCRYPT_COST, r: 8, p: 1 };

let fallbackSecret: string | null = null;

export function getTokenSecret(): string {
  const configured = process.env.AUTH_TOKEN_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (!fallbackSecret) {
    fallbackSecret = crypto.randomBytes(32).toString('hex');
  }
  return fallbackSecret;
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS);
  return { hash: derived.toString('hex'), salt };
}

export function hashPasswordAsync(password: string, existingSalt?: string): Promise<{ hash: string; salt: string }> {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (err, derived) => {
      if (err) return reject(err);
      resolve({ hash: derived.toString('hex'), salt });
    });
  });
}

export function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  if (!password || !storedHash || !storedSalt) return false;
  try {
    const derived = crypto.scryptSync(password, storedSalt, SCRYPT_KEYLEN, SCRYPT_OPTIONS);
    const expected = Buffer.from(storedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function verifyPasswordAsync(password: string, storedHash: string, storedSalt: string): Promise<boolean> {
  if (!password || !storedHash || !storedSalt) return Promise.resolve(false);
  return new Promise((resolve) => {
    crypto.scrypt(password, storedSalt, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (err, derived) => {
      if (err) return resolve(false);
      try {
        const expected = Buffer.from(storedHash, 'hex');
        if (derived.length !== expected.length) return resolve(false);
        resolve(crypto.timingSafeEqual(derived, expected));
      } catch {
        resolve(false);
      }
    });
  });
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateSecureInitialPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!';
  const all = upper + lower + digits + symbols;

  const pick = (pool: string) => pool[crypto.randomInt(pool.length)];
  const chars = [
    pick(upper),
    pick(upper),
    pick(lower),
    pick(lower),
    pick(digits),
    pick(digits),
    pick(symbols),
    pick(symbols),
  ];
  for (let i = chars.length; i < 16; i += 1) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export interface TokenClaims {
  sid: string;
  sub: string;
  role: RoleCode;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf-8');
}

export function signBearerToken(claims: TokenClaims, secret: string = getTokenSecret()): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'KNK' }));
  const payload = base64UrlEncode(JSON.stringify(claims));
  const data = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyBearerToken(token: string, secret: string = getTokenSecret()): TokenClaims | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, payload, sig] = parts;
    const data = `${header}.${payload}`;
    const expectedSig = crypto.createHmac('sha256', secret).update(data).digest();
    const actualSig = Buffer.from(sig, 'base64url');
    if (expectedSig.length !== actualSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;
    const parsed = JSON.parse(base64UrlDecode(payload)) as TokenClaims;
    if (!parsed.sid || !parsed.sub || !parsed.role || !parsed.exp) return null;
    if (Date.now() >= parsed.exp * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}
