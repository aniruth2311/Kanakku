import { Router, type Request, type Response } from 'express';
import type { KanakkuDatabase } from '../../database/db.ts';
import {
  hashPasswordAsync,
  hashToken,
  newId,
  signBearerToken,
  verifyBearerToken,
  verifyPasswordAsync,
} from '../security/crypto.ts';
import {
  ALLOWED_CURRENCIES,
  ALLOWED_ROLES,
  sanitizeText,
  validateInitialSetupPayload,
  validatePasswordRecoveryRequestPayload,
  validatePersonalSignupPayload,
} from '../security/validation.ts';
import { extractBearerOrCookieToken, recordAuditLog, requireAuth } from '../middleware/auth.ts';
import type { NotificationRow, RoleCode } from '../types.ts';

function isSecureRequest(req: Request): boolean {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string, ttlMs: number): void {
  const secure = isSecureRequest(req);
  res.cookie('kanakku_session', token, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    partitioned: secure,
    maxAge: ttlMs,
    path: '/',
  });
}

async function getConfigNumber(db: KanakkuDatabase, key: string, fallback: number, min: number, max: number): Promise<number> {
  try {
    const { rows } = await db.query<{ config_value: string }>(
      `SELECT config_value FROM platform_config WHERE config_key = $1`,
      [key]
    );
    const val = Number(rows[0]?.config_value ?? fallback);
    return Number.isFinite(val) && val >= min && val <= max ? val : fallback;
  } catch {
    return fallback;
  }
}

export function createAuthRouter(db: KanakkuDatabase): Router {
  const router = Router();

  router.get('/setup-status', async (_req: Request, res: Response) => {
    try {
      const { rows } = await db.query<{ role_code: RoleCode; is_completed: number | boolean }>(
        `SELECT role_code, is_completed FROM account_setup_status WHERE role_code = 'ADMIN'`
      );
      const adminInitialized = Boolean(rows[0]?.is_completed);
      res.json({
        adminInitialized,
        setupCompleted: {
          ADMIN: adminInitialized,
          FINANCIAL_ANALYST: true,
          USER: true,
        },
      });
    } catch {
      res.status(500).json({ error: 'Unable to load account setup status.' });
    }
  });

  router.get('/session', async (req: Request, res: Response) => {
    const rawToken = extractBearerOrCookieToken(req);
    if (!rawToken) {
      res.json({ authenticated: false, account: null });
      return;
    }
    const claims = verifyBearerToken(rawToken);
    if (!claims) {
      res.json({ authenticated: false, account: null });
      return;
    }
    try {
      const tokenHash = hashToken(rawToken);
      const { rows } = await db.query<{
        id: string;
        role_code: RoleCode;
        email: string;
        username: string;
        status: string;
        expires_at: string;
        revoked_at: string | null;
        full_name: string;
        designation: string | null;
        country: string | null;
        preferred_currency: string;
        last_login_at: string | null;
      }>(
        `SELECT a.id, a.role_code, a.email, a.username, a.status, a.last_login_at,
                s.expires_at, s.revoked_at,
                p.full_name, p.designation, p.country, p.preferred_currency
         FROM auth_sessions s
         JOIN accounts a ON a.id = s.account_id
         JOIN user_profiles p ON p.account_id = a.id
         WHERE s.id = $1 AND s.token_hash = $2`,
        [claims.sid, tokenHash]
      );
      const row = rows[0];
      if (!row || row.revoked_at || row.status !== 'ACTIVE' || new Date(row.expires_at).getTime() <= Date.now()) {
        res.json({ authenticated: false, account: null });
        return;
      }
      res.json({
        authenticated: true,
        account: {
          id: row.id,
          role: row.role_code,
          email: row.email,
          username: row.username,
          fullName: row.full_name,
          designation: row.designation,
          country: row.country,
          preferredCurrency: row.preferred_currency,
          status: row.status,
          lastLoginAt: row.last_login_at,
        },
      });
    } catch {
      res.json({ authenticated: false, account: null });
    }
  });

  // One-time initial setup restricted EXCLUSIVELY to the single Administrator account
  router.post('/initial-setup', async (req: Request, res: Response) => {
    const requestedRole = sanitizeText(req.body?.role ?? 'ADMIN', 32).toUpperCase();
    if (requestedRole !== 'ADMIN') {
      await recordAuditLog(db, {
        actorRole: requestedRole || 'UNKNOWN',
        action: 'INITIAL_SETUP_BLOCKED',
        targetType: 'ROLE',
        targetId: requestedRole || 'UNKNOWN',
        outcome: 'DENIED',
        details: `Blocked public initial setup attempt for role ${requestedRole}.`,
        ipAddress: req.ip ?? null,
      });
      res.status(403).json({
        error: 'Public initial setup is available exclusively for the one-time Administrator account.',
      });
      return;
    }

    const parsed = validateInitialSetupPayload(req.body ?? {});
    if (parsed.ok === false) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const input = parsed.data;
    const { hash: passwordHash, salt: passwordSalt } = await hashPasswordAsync(input.password);
    const accountId = newId('acc');
    const sessionId = newId('ses');
    const ttlHours = await getConfigNumber(db, 'session_ttl_hours', 12, 1, 72);
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000);
    const token = signBearerToken({
      sid: sessionId,
      sub: accountId,
      role: 'ADMIN',
      iat: Math.floor(now.getTime() / 1000),
      exp: Math.floor(expiresAt.getTime() / 1000),
    });
    const tokenHash = hashToken(token);

    try {
      await db.transaction(async (tx) => {
        const statusRes = await tx.query<{ is_completed: number | boolean }>(
          `SELECT is_completed FROM account_setup_status WHERE role_code = 'ADMIN'`
        );
        if (Boolean(statusRes.rows[0]?.is_completed)) {
          throw new Error('SETUP_ALREADY_CLOSED');
        }

        const existingInitial = await tx.query<{ id: string }>(
          `SELECT id FROM accounts WHERE role_code = 'ADMIN' AND is_initial_setup_account = TRUE`
        );
        if (existingInitial.rows.length > 0) {
          throw new Error('SETUP_ALREADY_CLOSED');
        }

        const dupCheck = await tx.query<{ id: string }>(
          `SELECT id FROM accounts WHERE LOWER(email) = $1 OR LOWER(username) = $2`,
          [input.email.toLowerCase(), input.username.toLowerCase()]
        );
        if (dupCheck.rows.length > 0) {
          throw new Error('DUPLICATE_IDENTITY');
        }

        await tx.execute(
          `INSERT INTO accounts (
            id, role_code, email, username, password_hash, password_salt, status,
            is_initial_setup_account, is_synthetic, last_login_at, created_at, updated_at
          ) VALUES ($1, 'ADMIN', $2, $3, $4, $5, 'ACTIVE', TRUE, FALSE, $6, $6, $6)`,
          [accountId, input.email, input.username, passwordHash, passwordSalt, nowIso]
        );

        await tx.execute(
          `INSERT INTO user_profiles (account_id, full_name, designation, country, preferred_currency, created_at, updated_at)
           VALUES ($1, $2, $3, NULL, 'INR', $4, $4)`,
          [accountId, input.fullName, input.designation, nowIso]
        );

        await tx.execute(
          `UPDATE account_setup_status
           SET is_completed = TRUE, completed_account_id = $1, completed_at = $2, updated_at = $2
           WHERE role_code = 'ADMIN'`,
          [accountId, nowIso]
        );

        await tx.execute(
          `INSERT INTO auth_sessions (id, account_id, token_hash, role_code, expires_at)
           VALUES ($1, $2, $3, 'ADMIN', $4)`,
          [sessionId, accountId, tokenHash, expiresAt.toISOString()]
        );
      });

      await recordAuditLog(db, {
        actorAccountId: accountId,
        actorRole: 'ADMIN',
        action: 'INITIAL_ADMIN_SETUP',
        targetType: 'ROLE',
        targetId: 'ADMIN',
        outcome: 'SUCCESS',
        details: 'Initial Administrator account created and one-time setup permanently locked.',
        ipAddress: req.ip ?? null,
      });

      setSessionCookie(req, res, token, ttlHours * 3600 * 1000);

      res.status(201).json({
        token,
        account: {
          id: accountId,
          role: 'ADMIN',
          email: input.email,
          username: input.username,
          fullName: input.fullName,
          designation: input.designation,
          country: null,
          preferredCurrency: 'INR',
          status: 'ACTIVE',
          lastLoginAt: nowIso,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'SETUP_ALREADY_CLOSED' || msg.includes('idx_unique_initial_role_account')) {
        res.status(409).json({ error: 'Initial administrator setup is permanently closed.' });
        return;
      }
      if (msg === 'DUPLICATE_IDENTITY' || msg.includes('UNIQUE')) {
        res.status(409).json({ error: 'An account with that email or username already exists.' });
        return;
      }
      res.status(500).json({ error: 'Administrator account creation failed due to a server error.' });
    }
  });

  // Public Personal Account Signup (USER role only)
  router.post('/signup', async (req: Request, res: Response) => {
    const requestedRole = sanitizeText(req.body?.role ?? 'USER', 32).toUpperCase();
    if (requestedRole !== 'USER') {
      await recordAuditLog(db, {
        actorRole: requestedRole || 'UNKNOWN',
        action: 'PUBLIC_SIGNUP_BLOCKED',
        targetType: 'ROLE',
        targetId: requestedRole || 'UNKNOWN',
        outcome: 'DENIED',
        details: `Rejected public signup attempt requesting privileged role ${requestedRole}.`,
        ipAddress: req.ip ?? null,
      });
      res.status(403).json({
        error: 'Public registration is available exclusively for Personal Accounts.',
      });
      return;
    }

    const parsed = validatePersonalSignupPayload(req.body ?? {});
    if (parsed.ok === false) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const input = parsed.data;
    const { hash: passwordHash, salt: passwordSalt } = await hashPasswordAsync(input.password);
    const accountId = newId('usr');
    const sessionId = newId('ses');
    const ttlHours = await getConfigNumber(db, 'session_ttl_hours', 12, 1, 72);
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000);
    const token = signBearerToken({
      sid: sessionId,
      sub: accountId,
      role: 'USER',
      iat: Math.floor(now.getTime() / 1000),
      exp: Math.floor(expiresAt.getTime() / 1000),
    });

    try {
      await db.transaction(async (tx) => {
        const dup = await tx.query<{ id: string }>(
          `SELECT id FROM accounts WHERE LOWER(email) = $1 OR LOWER(username) = $2`,
          [input.email.toLowerCase(), input.username.toLowerCase()]
        );
        if (dup.rows.length > 0) {
          throw new Error('DUPLICATE_IDENTITY');
        }

        await tx.execute(
          `INSERT INTO accounts (
            id, role_code, email, username, password_hash, password_salt, status,
            is_initial_setup_account, is_synthetic, last_login_at, created_at, updated_at
          ) VALUES ($1, 'USER', $2, $3, $4, $5, 'ACTIVE', FALSE, FALSE, $6, $6, $6)`,
          [accountId, input.email, input.username, passwordHash, passwordSalt, nowIso]
        );

        await tx.execute(
          `INSERT INTO user_profiles (account_id, full_name, designation, country, preferred_currency, created_at, updated_at)
           VALUES ($1, $2, NULL, $3, $4, $5, $5)`,
          [accountId, input.fullName, input.country, input.preferredCurrency, nowIso]
        );

        await tx.execute(
          `INSERT INTO auth_sessions (id, account_id, token_hash, role_code, expires_at)
           VALUES ($1, $2, $3, 'USER', $4)`,
          [sessionId, accountId, hashToken(token), expiresAt.toISOString()]
        );

        await tx.execute(
          `INSERT INTO notifications (id, recipient_account_id, recipient_role, kind, title, message, related_type, related_id, is_read, created_at)
           VALUES ($1, $2, NULL, 'WELCOME', 'Welcome to Kanakku', 'Your personal financial workspace is active and protected.', 'ACCOUNT', $2, FALSE, $3)`,
          [newId('ntf'), accountId, nowIso]
        );

        await tx.execute(
          `INSERT INTO notifications (id, recipient_account_id, recipient_role, kind, title, message, related_type, related_id, is_read, created_at)
           VALUES ($1, NULL, 'ADMIN', 'ACCOUNT_CREATED', 'New Personal Account', $2, 'ACCOUNT', $3, FALSE, $4)`,
          [newId('ntf'), `${input.fullName} (${input.username}) created a personal account.`, accountId, nowIso]
        );
      });

      await recordAuditLog(db, {
        actorAccountId: accountId,
        actorRole: 'USER',
        action: 'ACCOUNT_CREATED',
        targetType: 'ACCOUNT',
        targetId: accountId,
        outcome: 'SUCCESS',
        details: `Personal account registered for ${input.username}.`,
        ipAddress: req.ip ?? null,
      });

      setSessionCookie(req, res, token, ttlHours * 3600 * 1000);

      res.status(201).json({
        token,
        account: {
          id: accountId,
          role: 'USER',
          email: input.email,
          username: input.username,
          fullName: input.fullName,
          designation: null,
          country: input.country,
          preferredCurrency: input.preferredCurrency,
          status: 'ACTIVE',
          lastLoginAt: nowIso,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'DUPLICATE_IDENTITY' || msg.includes('UNIQUE')) {
        res.status(409).json({ error: 'An account with that email or username already exists.' });
        return;
      }
      res.status(500).json({ error: 'Personal account registration failed.' });
    }
  });

  router.post('/login', async (req: Request, res: Response) => {
    const role = sanitizeText(req.body?.role, 32).toUpperCase() as RoleCode;
    const identifier = sanitizeText(req.body?.identifier, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!ALLOWED_ROLES.includes(role) || !identifier || !password) {
      res.status(400).json({ error: 'Role, username or email, and password are required.' });
      return;
    }

    try {
      const { rows } = await db.query<{
        id: string;
        role_code: RoleCode;
        email: string;
        username: string;
        password_hash: string;
        password_salt: string;
        status: string;
        full_name: string;
        designation: string | null;
        country: string | null;
        preferred_currency: string;
      }>(
        `SELECT a.id, a.role_code, a.email, a.username, a.password_hash, a.password_salt, a.status,
                p.full_name, p.designation, p.country, p.preferred_currency
         FROM accounts a
         JOIN user_profiles p ON p.account_id = a.id
         WHERE a.role_code = $1 AND (LOWER(a.email) = $2 OR LOWER(a.username) = $2)`,
        [role, identifier]
      );

      const account = rows[0];
      const passwordOk = account
        ? await verifyPasswordAsync(password, account.password_hash, account.password_salt)
        : false;

      if (!account || !passwordOk) {
        await recordAuditLog(db, {
          actorAccountId: account?.id ?? null,
          actorRole: role,
          action: 'LOGIN_FAILED',
          targetType: 'ACCOUNT',
          targetId: account?.id ?? identifier,
          outcome: 'FAILURE',
          details: `Failed sign-in attempt for role ${role}.`,
          ipAddress: req.ip ?? null,
        });
        res.status(401).json({ error: 'Invalid credentials for the selected role.' });
        return;
      }

      if (account.status !== 'ACTIVE') {
        await recordAuditLog(db, {
          actorAccountId: account.id,
          actorRole: role,
          action: 'LOGIN_BLOCKED',
          targetType: 'ACCOUNT',
          targetId: account.id,
          outcome: 'DENIED',
          details: `Sign-in denied because account status is ${account.status}.`,
          ipAddress: req.ip ?? null,
        });
        res.status(403).json({
          error: `This account is currently ${account.status.toLowerCase()}. Contact an administrator.`,
        });
        return;
      }

      const ttlHours = await getConfigNumber(db, 'session_ttl_hours', 12, 1, 72);
      const now = new Date();
      const nowIso = now.toISOString();
      const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000);
      const sessionId = newId('ses');
      const token = signBearerToken({
        sid: sessionId,
        sub: account.id,
        role: account.role_code,
        iat: Math.floor(now.getTime() / 1000),
        exp: Math.floor(expiresAt.getTime() / 1000),
      });

      await db.transaction(async (tx) => {
        await tx.execute(
          `INSERT INTO auth_sessions (id, account_id, token_hash, role_code, expires_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [sessionId, account.id, hashToken(token), account.role_code, expiresAt.toISOString()]
        );
        await tx.execute(
          `UPDATE accounts SET last_login_at = $1, updated_at = $1 WHERE id = $2`,
          [nowIso, account.id]
        );
      });

      await recordAuditLog(db, {
        actorAccountId: account.id,
        actorRole: account.role_code,
        action: 'LOGIN_SUCCESS',
        targetType: 'SESSION',
        targetId: sessionId,
        outcome: 'SUCCESS',
        details: `Authenticated session started for ${account.username}.`,
        ipAddress: req.ip ?? null,
      });

      setSessionCookie(req, res, token, ttlHours * 3600 * 1000);

      res.json({
        token,
        account: {
          id: account.id,
          role: account.role_code,
          email: account.email,
          username: account.username,
          fullName: account.full_name,
          designation: account.designation,
          country: account.country,
          preferredCurrency: account.preferred_currency,
          status: account.status,
          lastLoginAt: nowIso,
        },
      });
    } catch {
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  router.post('/logout', requireAuth(db), async (req: Request, res: Response) => {
    try {
      await db.execute(
        `UPDATE auth_sessions SET revoked_at = $1 WHERE id = $2`,
        [new Date().toISOString(), req.auth!.sessionId]
      );
      await recordAuditLog(db, {
        actorAccountId: req.auth!.accountId,
        actorRole: req.auth!.role,
        action: 'LOGOUT',
        targetType: 'SESSION',
        targetId: req.auth!.sessionId,
        outcome: 'SUCCESS',
        details: 'Session ended by user.',
        ipAddress: req.ip ?? null,
      });
      res.clearCookie('kanakku_session', { path: '/' });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to end session.' });
    }
  });

  router.get('/me', requireAuth(db), async (req: Request, res: Response) => {
    try {
      const { rows } = await db.query<{
        id: string;
        role_code: RoleCode;
        email: string;
        username: string;
        status: string;
        last_login_at: string | null;
        full_name: string;
        designation: string | null;
        country: string | null;
        preferred_currency: string;
      }>(
        `SELECT a.id, a.role_code, a.email, a.username, a.status, a.last_login_at,
                p.full_name, p.designation, p.country, p.preferred_currency
         FROM accounts a
         JOIN user_profiles p ON p.account_id = a.id
         WHERE a.id = $1`,
        [req.auth!.accountId]
      );
      const row = rows[0];
      if (!row) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      res.json({
        account: {
          id: row.id,
          role: row.role_code,
          email: row.email,
          username: row.username,
          fullName: row.full_name,
          designation: row.designation,
          country: row.country,
          preferredCurrency: row.preferred_currency,
          status: row.status,
          lastLoginAt: row.last_login_at,
        },
      });
    } catch {
      res.status(500).json({ error: 'Unable to load account details.' });
    }
  });

  router.put('/profile', requireAuth(db), async (req: Request, res: Response) => {
    const fullName = sanitizeText(req.body?.fullName, 120);
    const country = sanitizeText(req.body?.country, 80);
    const designation = sanitizeText(req.body?.designation, 120);
    const preferredCurrency = sanitizeText(req.body?.preferredCurrency, 12).toUpperCase();

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (preferredCurrency && !ALLOWED_CURRENCIES.includes(preferredCurrency)) {
      res.status(400).json({ error: 'Unsupported currency selected.' });
      return;
    }

    try {
      await db.execute(
        `UPDATE user_profiles
         SET full_name = $1,
             country = COALESCE(NULLIF($2, ''), country),
             designation = COALESCE(NULLIF($3, ''), designation),
             preferred_currency = COALESCE(NULLIF($4, ''), preferred_currency),
             updated_at = $5
         WHERE account_id = $6`,
        [fullName, country, designation, preferredCurrency, new Date().toISOString(), req.auth!.accountId]
      );

      await recordAuditLog(db, {
        actorAccountId: req.auth!.accountId,
        actorRole: req.auth!.role,
        action: 'PROFILE_UPDATED',
        targetType: 'ACCOUNT',
        targetId: req.auth!.accountId,
        outcome: 'SUCCESS',
        details: 'Account profile preferences updated.',
        ipAddress: req.ip ?? null,
      });

      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to update profile.' });
    }
  });

  // Password Recovery Request with Administrator Approval (no recovery keys, no plaintext passwords)
  router.post('/forgot-password', async (req: Request, res: Response) => {
    const parsed = validatePasswordRecoveryRequestPayload(req.body ?? {});
    if (parsed.ok === false) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const neutralResponse = {
      ok: true,
      message:
        'If an eligible account matches that email address, your password change request has been submitted for administrator review. Your current password remains unchanged until approved.',
    };

    try {
      const now = new Date();
      const nowIso = now.toISOString();
      const ttlHours = await getConfigNumber(db, 'recovery_request_ttl_hours', 48, 1, 168);

      // Expire stale pending requests first so a user isn't permanently blocked
      await db.execute(
        `UPDATE password_recovery_requests
         SET status = 'EXPIRED', updated_at = $1
         WHERE status = 'PENDING' AND expires_at <= $1`,
        [nowIso]
      );

      const { rows } = await db.query<{
        id: string;
        role_code: RoleCode;
        username: string;
        email: string;
        status: string;
      }>(
        `SELECT id, role_code, username, email, status
         FROM accounts
         WHERE LOWER(email) = $1`,
        [parsed.data.email]
      );

      const account = rows[0];
      // Do not enumerate emails or allow unauthenticated self-reset for the sole Administrator
      if (!account || account.status !== 'ACTIVE' || account.role_code === 'ADMIN') {
        await recordAuditLog(db, {
          actorAccountId: account?.id ?? null,
          actorRole: account?.role_code ?? null,
          action: 'PASSWORD_RECOVERY_IGNORED',
          targetType: 'ACCOUNT',
          targetId: account?.id ?? 'UNMATCHED',
          outcome: 'DENIED',
          details: 'Password recovery request did not match an eligible active non-administrator account.',
          ipAddress: req.ip ?? null,
        });
        res.status(202).json(neutralResponse);
        return;
      }

      const existingPending = await db.query<{ id: string }>(
        `SELECT id FROM password_recovery_requests WHERE account_id = $1 AND status = 'PENDING'`,
        [account.id]
      );
      if (existingPending.rows.length > 0) {
        await recordAuditLog(db, {
          actorAccountId: account.id,
          actorRole: account.role_code,
          action: 'PASSWORD_RECOVERY_DUPLICATE',
          targetType: 'RECOVERY_REQUEST',
          targetId: existingPending.rows[0].id,
          outcome: 'DENIED',
          details: 'Ignored duplicate password recovery submission while an active request is pending.',
          ipAddress: req.ip ?? null,
        });
        res.status(202).json(neutralResponse);
        return;
      }

      const { hash: proposedHash, salt: proposedSalt } = await hashPasswordAsync(parsed.data.newPassword);
      const requestId = newId('prr');
      const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();

      await db.transaction(async (tx) => {
        await tx.execute(
          `INSERT INTO password_recovery_requests (
            id, account_id, role_code, email, proposed_password_hash, proposed_password_salt,
            status, expires_at, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7, $8, $8)`,
          [requestId, account.id, account.role_code, account.email, proposedHash, proposedSalt, expiresAt, nowIso]
        );

        await tx.execute(
          `INSERT INTO notifications (
            id, recipient_account_id, recipient_role, kind, title, message, related_type, related_id, is_read, created_at
          ) VALUES ($1, NULL, 'ADMIN', 'PASSWORD_RECOVERY_REQUEST', 'Password Recovery Request', $2, 'RECOVERY_REQUEST', $3, FALSE, $4)`,
          [
            newId('ntf'),
            `${account.username} (${account.role_code === 'FINANCIAL_ANALYST' ? 'Financial Analyst' : 'Personal Account'}) requested a password change awaiting approval.`,
            requestId,
            nowIso,
          ]
        );
      });

      await recordAuditLog(db, {
        actorAccountId: account.id,
        actorRole: account.role_code,
        action: 'PASSWORD_RECOVERY_REQUESTED',
        targetType: 'RECOVERY_REQUEST',
        targetId: requestId,
        outcome: 'SUCCESS',
        details: 'Pending password change request created for administrator approval.',
        ipAddress: req.ip ?? null,
      });

      res.status(202).json(neutralResponse);
    } catch {
      res.status(500).json({ error: 'Unable to submit password recovery request.' });
    }
  });

  // Internal in-app notifications for authenticated users, analysts, and administrators
  router.get('/notifications', requireAuth(db), async (req: Request, res: Response) => {
    try {
      const { rows } = await db.query<NotificationRow>(
        `SELECT id, recipient_account_id, recipient_role, kind, title, message, related_type, related_id, is_read, created_at
         FROM notifications
         WHERE recipient_account_id = $1
            OR (recipient_role = $2 AND recipient_account_id IS NULL)
         ORDER BY created_at DESC
         LIMIT 50`,
        [req.auth!.accountId, req.auth!.role]
      );
      const notifications = rows.map((r) => ({
        ...r,
        is_read: Boolean(r.is_read),
      }));
      const unreadCount = notifications.filter((n) => !n.is_read).length;
      res.json({ notifications, unreadCount });
    } catch {
      res.status(500).json({ error: 'Unable to load notifications.' });
    }
  });

  router.patch('/notifications/read-all', requireAuth(db), async (req: Request, res: Response) => {
    try {
      await db.execute(
        `UPDATE notifications
         SET is_read = TRUE
         WHERE is_read = FALSE
           AND (recipient_account_id = $1 OR (recipient_role = $2 AND recipient_account_id IS NULL))`,
        [req.auth!.accountId, req.auth!.role]
      );
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to update notifications.' });
    }
  });

  router.patch('/notifications/:id/read', requireAuth(db), async (req: Request, res: Response) => {
    const id = sanitizeText(req.params.id, 80);
    try {
      const updated = await db.execute(
        `UPDATE notifications
         SET is_read = TRUE
         WHERE id = $1
           AND (recipient_account_id = $2 OR (recipient_role = $3 AND recipient_account_id IS NULL))`,
        [id, req.auth!.accountId, req.auth!.role]
      );
      if (updated.rowCount === 0) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to mark notification as read.' });
    }
  });

  return router;
}
