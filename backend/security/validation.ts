import type { RoleCode, TxType } from '../types.ts';

export const ALLOWED_ROLES: RoleCode[] = ['ADMIN', 'FINANCIAL_ANALYST', 'USER'];
export const ALLOWED_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'CAD', 'AUD', 'JPY'];
export const SYSTEM_CATEGORIES = [
  'Food',
  'Shopping',
  'Travel',
  'Healthcare',
  'Education',
  'Utilities',
  'Entertainment',
  'Housing',
  'Salary',
  'Investment',
  'Others',
];

export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

export function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9_.-]{3,40}$/.test(username);
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return 'Password must be between 8 and 128 characters.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include uppercase, lowercase, and numeric characters.';
  }
  return null;
}

export interface InitialSetupInput {
  role: 'ADMIN';
  fullName: string;
  email: string;
  username: string;
  password: string;
  confirmPassword: string;
  designation: string;
}

export function validateInitialSetupPayload(body: Record<string, unknown>): {
  ok: true;
  data: InitialSetupInput;
} | {
  ok: false;
  error: string;
} {
  const role = sanitizeText(body.role ?? 'ADMIN', 32).toUpperCase() as RoleCode;
  if (role !== 'ADMIN') {
    return {
      ok: false,
      error: 'One-time initial setup is restricted exclusively to the Administrator account.',
    };
  }

  const fullName = sanitizeText(body.fullName, 120);
  const email = sanitizeText(body.email, 160).toLowerCase();
  const username = sanitizeText(body.username, 64);
  const password = typeof body.password === 'string' ? body.password : '';
  const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
  const designation = sanitizeText(body.designation, 120);

  if (fullName.length < 2) {
    return { ok: false, error: 'Full name must be at least 2 characters.' };
  }
  if (!isValidEmail(email)) {
    return { ok: false, error: 'Please provide a valid email address.' };
  }
  if (!isValidUsername(username)) {
    return { ok: false, error: 'Username must be 3–40 characters (letters, numbers, ., _, -).' };
  }
  const pwErr = validatePasswordStrength(password);
  if (pwErr) {
    return { ok: false, error: pwErr };
  }
  if (password !== confirmPassword) {
    return { ok: false, error: 'Password and confirm password do not match.' };
  }
  if (designation.length < 2) {
    return { ok: false, error: 'Administrative designation is required.' };
  }

  return {
    ok: true,
    data: {
      role: 'ADMIN',
      fullName,
      email,
      username,
      password,
      confirmPassword,
      designation,
    },
  };
}

export interface PersonalSignupInput {
  fullName: string;
  email: string;
  username: string;
  password: string;
  confirmPassword: string;
  country: string;
  preferredCurrency: string;
}

export function validatePersonalSignupPayload(body: Record<string, unknown>): {
  ok: true;
  data: PersonalSignupInput;
} | {
  ok: false;
  error: string;
} {
  const requestedRole = sanitizeText(body.role ?? 'USER', 32).toUpperCase();
  if (requestedRole !== 'USER') {
    return { ok: false, error: 'Public registration is available for Personal Accounts only.' };
  }

  const fullName = sanitizeText(body.fullName, 120);
  const email = sanitizeText(body.email, 160).toLowerCase();
  const username = sanitizeText(body.username, 64);
  const password = typeof body.password === 'string' ? body.password : '';
  const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
  const country = sanitizeText(body.country, 80);
  const preferredCurrency = sanitizeText(body.preferredCurrency, 12).toUpperCase() || 'INR';

  if (fullName.length < 2) {
    return { ok: false, error: 'Full name must be at least 2 characters.' };
  }
  if (!isValidEmail(email)) {
    return { ok: false, error: 'Please provide a valid email address.' };
  }
  if (!isValidUsername(username)) {
    return { ok: false, error: 'Username must be 3–40 characters (letters, numbers, ., _, -).' };
  }
  const pwErr = validatePasswordStrength(password);
  if (pwErr) {
    return { ok: false, error: pwErr };
  }
  if (password !== confirmPassword) {
    return { ok: false, error: 'Password and confirm password do not match.' };
  }
  if (country.length < 2) {
    return { ok: false, error: 'Country is required for personal accounts.' };
  }
  if (!ALLOWED_CURRENCIES.includes(preferredCurrency)) {
    return { ok: false, error: 'Please select a supported preferred currency.' };
  }

  return {
    ok: true,
    data: {
      fullName,
      email,
      username,
      password,
      confirmPassword,
      country,
      preferredCurrency,
    },
  };
}

export function validatePasswordRecoveryRequestPayload(body: Record<string, unknown>): {
  ok: true;
  data: {
    email: string;
    newPassword: string;
  };
} | {
  ok: false;
  error: string;
} {
  const email = sanitizeText(body.email, 160).toLowerCase();
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

  if (!isValidEmail(email)) {
    return { ok: false, error: 'Please enter a valid registered email address.' };
  }
  const pwErr = validatePasswordStrength(newPassword);
  if (pwErr) {
    return { ok: false, error: pwErr };
  }
  if (newPassword !== confirmPassword) {
    return { ok: false, error: 'New password and confirm password do not match.' };
  }

  return { ok: true, data: { email, newPassword } };
}

export function validateAdminAccountUpdatePayload(body: Record<string, unknown>): {
  ok: true;
  data: {
    fullName?: string;
    email?: string;
    username?: string;
    designation?: string;
    country?: string;
    preferredCurrency?: string;
  };
} | {
  ok: false;
  error: string;
} {
  const out: {
    fullName?: string;
    email?: string;
    username?: string;
    designation?: string;
    country?: string;
    preferredCurrency?: string;
  } = {};

  if (body.fullName !== undefined) {
    const fullName = sanitizeText(body.fullName, 120);
    if (fullName.length < 2) return { ok: false, error: 'Full name must be at least 2 characters.' };
    out.fullName = fullName;
  }
  if (body.email !== undefined) {
    const email = sanitizeText(body.email, 160).toLowerCase();
    if (!isValidEmail(email)) return { ok: false, error: 'Please provide a valid email address.' };
    out.email = email;
  }
  if (body.username !== undefined) {
    const username = sanitizeText(body.username, 64);
    if (!isValidUsername(username)) {
      return { ok: false, error: 'Username must be 3–40 characters (letters, numbers, ., _, -).' };
    }
    out.username = username;
  }
  if (body.designation !== undefined) {
    out.designation = sanitizeText(body.designation, 120);
  }
  if (body.country !== undefined) {
    out.country = sanitizeText(body.country, 80);
  }
  if (body.preferredCurrency !== undefined) {
    const curr = sanitizeText(body.preferredCurrency, 12).toUpperCase();
    if (curr && !ALLOWED_CURRENCIES.includes(curr)) {
      return { ok: false, error: 'Unsupported currency code.' };
    }
    if (curr) out.preferredCurrency = curr;
  }

  if (Object.keys(out).length === 0) {
    return { ok: false, error: 'No account fields provided to update.' };
  }

  return { ok: true, data: out };
}

export function validateTransactionInput(body: Record<string, unknown>, defaultCurrency = 'INR'): {
  ok: true;
  data: {
    txType: TxType;
    amount: number;
    currency: string;
    category?: string;
    isManualCategory: boolean;
    merchant: string;
    description: string;
    occurredAt: string;
  };
} | {
  ok: false;
  error: string;
} {
  const txType = sanitizeText(body.txType ?? body.tx_type, 16).toUpperCase() as TxType;
  if (txType !== 'INCOME' && txType !== 'EXPENSE') {
    return { ok: false, error: 'Transaction type must be INCOME or EXPENSE.' };
  }

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
    return { ok: false, error: 'Amount must be a positive number.' };
  }

  const currency = sanitizeText(body.currency, 12).toUpperCase() || defaultCurrency;
  if (!ALLOWED_CURRENCIES.includes(currency)) {
    return { ok: false, error: 'Unsupported currency code.' };
  }

  const merchant = sanitizeText(body.merchant, 140);
  if (merchant.length < 1) {
    return { ok: false, error: 'Merchant or source name is required.' };
  }

  const description = sanitizeText(body.description, 300);
  const rawDate = sanitizeText(body.occurredAt ?? body.occurred_at, 40);
  const parsedDate = rawDate ? new Date(rawDate) : new Date();
  if (Number.isNaN(parsedDate.getTime())) {
    return { ok: false, error: 'Invalid transaction date.' };
  }

  const rawCategory = sanitizeText(body.category, 64);
  const isManualCategory = Boolean(rawCategory && rawCategory !== 'AUTO');

  return {
    ok: true,
    data: {
      txType,
      amount: Math.round(amount * 100) / 100,
      currency,
      category: isManualCategory ? rawCategory : undefined,
      isManualCategory,
      merchant,
      description,
      occurredAt: parsedDate.toISOString(),
    },
  };
}
