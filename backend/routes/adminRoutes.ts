import { Router, type Request, type Response } from 'express';
import type { KanakkuDatabase } from '../../database/db.ts';
import { recordAuditLog, requireAuth, requireRole } from '../middleware/auth.ts';
import { generateSecureInitialPassword, hashPasswordAsync, newId } from '../security/crypto.ts';
import {
  ALLOWED_CURRENCIES,
  isValidEmail,
  isValidUsername,
  sanitizeText,
  validateAdminAccountUpdatePayload,
  validatePasswordStrength,
} from '../security/validation.ts';
import type { AccountStatus, RoleCode } from '../types.ts';

function parsePagination(query: Request['query'], defaultSize = 15, maxSize = 100) {
  const pageRaw = Number(query.page ?? 1);
  const sizeRaw = Number(query.pageSize ?? defaultSize);
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
  const pageSize = Number.isFinite(sizeRaw) && sizeRaw >= 1 ? Math.min(maxSize, Math.floor(sizeRaw)) : defaultSize;
  const offset = (page - 1) * pageSize;
  return { page, pageSize, offset };
}

export function createAdminRouter(db: KanakkuDatabase): Router {
  const router = Router();
  router.use(requireAuth(db), requireRole(db, 'ADMIN'));

  let lastExpirySweepMs = 0;

  router.get('/overview', async (_req: Request, res: Response) => {
    try {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      // Throttled non-blocking expiry sweep so GET /overview never stalls on write locks
      if (nowMs - lastExpirySweepMs > 60_000) {
        lastExpirySweepMs = nowMs;
        void db
          .execute(
            `UPDATE password_recovery_requests SET status = 'EXPIRED', updated_at = $1 WHERE status = 'PENDING' AND expires_at <= $1`,
            [nowIso]
          )
          .catch(() => undefined);
      }

      const [statsRes, auditRes] = await Promise.all([
        db.query<{
          total_accounts: number | string;
          active_accounts: number | string;
          suspended_accounts: number | string;
          admin_accounts: number | string;
          user_accounts: number | string;
          analyst_accounts: number | string;
          synthetic_accounts: number | string;
          total_transactions: number | string;
          total_volume: number | string;
          open_alerts: number | string;
          high_alerts: number | string;
          active_sessions: number | string;
          pending_recovery_requests: number | string;
          unread_notifications: number | string;
        }>(
          `SELECT
             (SELECT COUNT(*) FROM accounts) AS total_accounts,
             (SELECT COUNT(*) FROM accounts WHERE status = 'ACTIVE') AS active_accounts,
             (SELECT COUNT(*) FROM accounts WHERE status <> 'ACTIVE') AS suspended_accounts,
             (SELECT COUNT(*) FROM accounts WHERE role_code = 'ADMIN') AS admin_accounts,
             (SELECT COUNT(*) FROM accounts WHERE role_code = 'USER') AS user_accounts,
             (SELECT COUNT(*) FROM accounts WHERE role_code = 'FINANCIAL_ANALYST') AS analyst_accounts,
             (SELECT COUNT(*) FROM accounts WHERE is_synthetic = TRUE) AS synthetic_accounts,
             (SELECT COUNT(*) FROM transactions) AS total_transactions,
             (SELECT COALESCE(SUM(amount), 0) FROM transactions) AS total_volume,
             (SELECT COUNT(*) FROM suspicious_activity_alerts WHERE status IN ('OPEN', 'REVIEWING', 'ESCALATED')) AS open_alerts,
             (SELECT COUNT(*) FROM suspicious_activity_alerts WHERE severity = 'HIGH') AS high_alerts,
             (SELECT COUNT(*) FROM auth_sessions WHERE revoked_at IS NULL AND expires_at > $1) AS active_sessions,
             (SELECT COUNT(*) FROM password_recovery_requests WHERE status = 'PENDING' AND expires_at > $1) AS pending_recovery_requests,
             (SELECT COUNT(*) FROM notifications WHERE recipient_role = 'ADMIN' AND recipient_account_id IS NULL AND is_read = FALSE) AS unread_notifications`,
          [nowIso]
        ),
        db.query(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 15`),
      ]);

      const stats = statsRes.rows[0];
      const totalVolume = Number(stats?.total_volume ?? 0);

      res.json({
        summary: {
          totalAccounts: Number(stats?.total_accounts ?? 0),
          activeAccounts: Number(stats?.active_accounts ?? 0),
          suspendedAccounts: Number(stats?.suspended_accounts ?? 0),
          adminAccounts: Number(stats?.admin_accounts ?? 0),
          userAccounts: Number(stats?.user_accounts ?? 0),
          analystAccounts: Number(stats?.analyst_accounts ?? 0),
          syntheticAccounts: Number(stats?.synthetic_accounts ?? 0),
          activeSessions: Number(stats?.active_sessions ?? 0),
          pendingRecoveryRequests: Number(stats?.pending_recovery_requests ?? 0),
          unreadNotifications: Number(stats?.unread_notifications ?? 0),
          totalTransactions: Number(stats?.total_transactions ?? 0),
          totalTransactionVolume: Math.round(totalVolume * 100) / 100,
          openAlerts: Number(stats?.open_alerts ?? 0),
          highAlerts: Number(stats?.high_alerts ?? 0),
        },
        health: {
          apiOperational: true,
          databaseConnected: true,
          uptimeSeconds: Math.round(process.uptime()),
        },
        recentAuditLogs: auditRes.rows,
      });
    } catch {
      res.status(500).json({ error: 'Unable to load administrative overview.' });
    }
  });

  // Paginated account directory with search & filters (never exposes hashes/salts)
  router.get('/accounts', async (req: Request, res: Response) => {
    const { page, pageSize, offset } = parsePagination(req.query, 15, 100);
    const search = sanitizeText(req.query.search, 120).toLowerCase();
    const role = sanitizeText(req.query.role, 32).toUpperCase();
    const status = sanitizeText(req.query.status, 24).toUpperCase();
    const synthetic = sanitizeText(req.query.synthetic, 24).toLowerCase();

    try {
      const conditions: string[] = ['1=1'];
      const params: unknown[] = [];

      if (['ADMIN', 'FINANCIAL_ANALYST', 'USER'].includes(role)) {
        params.push(role);
        conditions.push(`a.role_code = $${params.length}`);
      }
      if (['ACTIVE', 'DEACTIVATED', 'REVOKED'].includes(status)) {
        params.push(status);
        conditions.push(`a.status = $${params.length}`);
      }
      if (synthetic === 'synthetic') {
        conditions.push(`a.is_synthetic = TRUE`);
      } else if (synthetic === 'real') {
        conditions.push(`a.is_synthetic = FALSE`);
      }
      if (search) {
        params.push(`%${search}%`);
        const idx = params.length;
        conditions.push(
          `(LOWER(a.email) LIKE $${idx} OR LOWER(a.username) LIKE $${idx} OR LOWER(p.full_name) LIKE $${idx} OR LOWER(COALESCE(p.designation, '')) LIKE $${idx})`
        );
      }

      const whereSql = conditions.join(' AND ');
      const countRes = await db.query<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM accounts a JOIN user_profiles p ON p.account_id = a.id WHERE ${whereSql}`,
        params
      );
      const total = Number(countRes.rows[0]?.cnt ?? 0);

      const listParams = [...params, pageSize, offset];
      const { rows } = await db.query<{
        id: string;
        role_code: RoleCode;
        email: string;
        username: string;
        status: AccountStatus;
        is_initial_setup_account: number | boolean;
        is_synthetic: number | boolean;
        last_login_at: string | null;
        created_at: string;
        updated_at: string;
        full_name: string;
        designation: string | null;
        country: string | null;
        preferred_currency: string;
      }>(
        `SELECT a.id, a.role_code, a.email, a.username, a.status,
                a.is_initial_setup_account, a.is_synthetic, a.last_login_at,
                a.created_at, a.updated_at,
                p.full_name, p.designation, p.country, p.preferred_currency
         FROM accounts a
         JOIN user_profiles p ON p.account_id = a.id
         WHERE ${whereSql}
         ORDER BY a.is_initial_setup_account DESC, a.created_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      );

      res.json({
        accounts: rows.map((r) => ({
          ...r,
          is_initial_setup_account: Boolean(r.is_initial_setup_account),
          is_synthetic: Boolean(r.is_synthetic),
        })),
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        },
      });
    } catch {
      res.status(500).json({ error: 'Unable to load account directory.' });
    }
  });

  // Exclusive Administrator creation of Financial Analyst (or Personal) accounts
  router.post('/accounts', async (req: Request, res: Response) => {
    const role = sanitizeText(req.body?.role, 32).toUpperCase() as RoleCode;
    const fullName = sanitizeText(req.body?.fullName, 120);
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const username = sanitizeText(req.body?.username, 64);
    const autoGenerate = Boolean(req.body?.autoGeneratePassword);
    const suppliedPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    const designation = sanitizeText(req.body?.designation, 120);
    const country = sanitizeText(req.body?.country, 80);
    const preferredCurrency = sanitizeText(req.body?.preferredCurrency || 'INR', 12).toUpperCase();

    if (role !== 'USER' && role !== 'FINANCIAL_ANALYST') {
      res.status(400).json({ error: 'Administrators may provision Financial Analyst or Personal accounts.' });
      return;
    }
    if (fullName.length < 2 || !isValidEmail(email) || !isValidUsername(username)) {
      res.status(400).json({ error: 'Valid full name, email, and username are required.' });
      return;
    }
    if (role === 'FINANCIAL_ANALYST' && designation.length < 2) {
      res.status(400).json({ error: 'Professional designation is required for analysts.' });
      return;
    }
    if (role === 'USER' && (country.length < 2 || !ALLOWED_CURRENCIES.includes(preferredCurrency))) {
      res.status(400).json({ error: 'Country and valid currency are required for personal accounts.' });
      return;
    }

    const effectivePassword = autoGenerate || !suppliedPassword ? generateSecureInitialPassword() : suppliedPassword;
    const pwErr = validatePasswordStrength(effectivePassword);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }

    try {
      const dup = await db.query<{ id: string }>(
        `SELECT id FROM accounts WHERE LOWER(email) = $1 OR LOWER(username) = $2`,
        [email, username.toLowerCase()]
      );
      if (dup.rows.length > 0) {
        res.status(409).json({ error: 'An account with this email or username already exists.' });
        return;
      }

      const id = newId(role === 'FINANCIAL_ANALYST' ? 'ana' : 'usr');
      const { hash, salt } = await hashPasswordAsync(effectivePassword);
      const nowIso = new Date().toISOString();

      await db.transaction(async (tx) => {
        await tx.execute(
          `INSERT INTO accounts (
            id, role_code, email, username, password_hash, password_salt, status,
            is_initial_setup_account, is_synthetic, created_by_account_id, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', FALSE, FALSE, $7, $8, $8)`,
          [id, role, email, username, hash, salt, req.auth!.accountId, nowIso]
        );
        await tx.execute(
          `INSERT INTO user_profiles (account_id, full_name, designation, country, preferred_currency, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $6)`,
          [
            id,
            fullName,
            role === 'FINANCIAL_ANALYST' ? designation : null,
            country || null,
            preferredCurrency,
            nowIso,
          ]
        );
        await tx.execute(
          `INSERT INTO notifications (
            id, recipient_account_id, recipient_role, kind, title, message, related_type, related_id, is_read, created_at
          ) VALUES ($1, $2, NULL, 'WELCOME', 'Account Activated', $3, 'ACCOUNT', $2, FALSE, $4)`,
          [
            newId('ntf'),
            id,
            `Your ${role === 'FINANCIAL_ANALYST' ? 'Financial Analyst' : 'Personal'} account has been activated by the administrator.`,
            nowIso,
          ]
        );
      });

      await recordAuditLog(db, {
        actorAccountId: req.auth!.accountId,
        actorRole: 'ADMIN',
        action: 'ACCOUNT_CREATED',
        targetType: 'ACCOUNT',
        targetId: id,
        outcome: 'SUCCESS',
        details: `Administrator created ${role} account (${username}).`,
        ipAddress: req.ip ?? null,
      });

      res.status(201).json({
        ok: true,
        id,
        generatedInitialPassword: autoGenerate || !suppliedPassword ? effectivePassword : null,
      });
    } catch {
      res.status(500).json({ error: 'Unable to provision account.' });
    }
  });

  // Edit account profile & identity fields
  router.patch('/accounts/:id', async (req: Request, res: Response) => {
    const targetId = sanitizeText(req.params.id, 80);
    const parsed = validateAdminAccountUpdatePayload(req.body ?? {});
    if (parsed.ok === false) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    try {
      const existingRes = await db.query<{
        id: string;
        email: string;
        username: string;
        role_code: RoleCode;
        full_name: string;
        designation: string | null;
        country: string | null;
        preferred_currency: string;
      }>(
        `SELECT a.id, a.email, a.username, a.role_code, p.full_name, p.designation, p.country, p.preferred_currency
         FROM accounts a JOIN user_profiles p ON p.account_id = a.id
         WHERE a.id = $1`,
        [targetId]
      );
      const current = existingRes.rows[0];
      if (!current) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      const nextEmail = parsed.data.email ?? current.email;
      const nextUsername = parsed.data.username ?? current.username;

      if (nextEmail.toLowerCase() !== current.email.toLowerCase() || nextUsername.toLowerCase() !== current.username.toLowerCase()) {
        const dup = await db.query<{ id: string }>(
          `SELECT id FROM accounts WHERE id <> $1 AND (LOWER(email) = $2 OR LOWER(username) = $3)`,
          [targetId, nextEmail.toLowerCase(), nextUsername.toLowerCase()]
        );
        if (dup.rows.length > 0) {
          res.status(409).json({ error: 'Another account already uses that email or username.' });
          return;
        }
      }

      const nowIso = new Date().toISOString();
      await db.transaction(async (tx) => {
        await tx.execute(
          `UPDATE accounts SET email = $1, username = $2, updated_at = $3 WHERE id = $4`,
          [nextEmail, nextUsername, nowIso, targetId]
        );
        await tx.execute(
          `UPDATE user_profiles
           SET full_name = $1,
               designation = $2,
               country = $3,
               preferred_currency = $4,
               updated_at = $5
           WHERE account_id = $6`,
          [
            parsed.data.fullName ?? current.full_name,
            parsed.data.designation !== undefined ? parsed.data.designation || null : current.designation,
            parsed.data.country !== undefined ? parsed.data.country || null : current.country,
            parsed.data.preferredCurrency ?? current.preferred_currency,
            nowIso,
            targetId,
          ]
        );
      });

      await recordAuditLog(db, {
        actorAccountId: req.auth!.accountId,
        actorRole: 'ADMIN',
        action: 'ACCOUNT_UPDATED',
        targetType: 'ACCOUNT',
        targetId,
        outcome: 'SUCCESS',
        details: `Updated account details for ${nextUsername}.`,
        ipAddress: req.ip ?? null,
      });

      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to update account.' });
    }
  });

  router.patch('/accounts/:id/status', async (req: Request, res: Response) => {
    const targetId = sanitizeText(req.params.id, 80);
    const nextStatus = sanitizeText(req.body?.status, 24).toUpperCase() as AccountStatus;

    if (!['ACTIVE', 'DEACTIVATED', 'REVOKED'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid account status.' });
      return;
    }
    if (targetId === req.auth!.accountId && nextStatus !== 'ACTIVE') {
      res.status(400).json({ error: 'Administrators cannot deactivate their own active session account.' });
      return;
    }

    try {
      const existing = await db.query<{ id: string; username: string; role_code: RoleCode; is_initial_setup_account: number | boolean }>(
        `SELECT id, username, role_code, is_initial_setup_account FROM accounts WHERE id = $1`,
        [targetId]
      );
      if (!existing.rows[0]) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      if (existing.rows[0].role_code === 'ADMIN' && Boolean(existing.rows[0].is_initial_setup_account) && nextStatus !== 'ACTIVE') {
        res.status(400).json({ error: 'The primary administrator account cannot be suspended or revoked.' });
        return;
      }

      const now = new Date().toISOString();
      await db.transaction(async (tx) => {
        await tx.execute(
          `UPDATE accounts SET status = $1, updated_at = $2 WHERE id = $3`,
          [nextStatus, now, targetId]
        );
        if (nextStatus !== 'ACTIVE') {
          await tx.execute(
            `UPDATE auth_sessions SET revoked_at = $1 WHERE account_id = $2 AND revoked_at IS NULL`,
            [now, targetId]
          );
        }
      });

      await recordAuditLog(db, {
        actorAccountId: req.auth!.accountId,
        actorRole: 'ADMIN',
        action: `ACCOUNT_${nextStatus}`,
        targetType: 'ACCOUNT',
        targetId,
        outcome: 'SUCCESS',
        details: `Updated ${existing.rows[0].username} status to ${nextStatus}.`,
        ipAddress: req.ip ?? null,
      });

      res.json({ ok: true, status: nextStatus });
    } catch {
      res.status(500).json({ error: 'Unable to update account status.' });
    }
  });

  // Delete an account (blocks self-delete and primary initial admin delete)
  router.delete('/accounts/:id', async (req: Request, res: Response) => {
    const targetId = sanitizeText(req.params.id, 80);
    if (targetId === req.auth!.accountId) {
      res.status(400).json({ error: 'You cannot delete your own active administrator account.' });
      return;
    }

    try {
      const existing = await db.query<{
        id: string;
        username: string;
        role_code: RoleCode;
        is_initial_setup_account: number | boolean;
      }>(
        `SELECT id, username, role_code, is_initial_setup_account FROM accounts WHERE id = $1`,
        [targetId]
      );
      const row = existing.rows[0];
      if (!row) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      if (row.role_code === 'ADMIN' && Boolean(row.is_initial_setup_account)) {
        res.status(400).json({ error: 'The primary initial administrator account cannot be removed.' });
        return;
      }

      await db.execute(`DELETE FROM accounts WHERE id = $1`, [targetId]);

      await recordAuditLog(db, {
        actorAccountId: req.auth!.accountId,
        actorRole: 'ADMIN',
        action: 'ACCOUNT_DELETED',
        targetType: 'ACCOUNT',
        targetId,
        outcome: 'SUCCESS',
        details: `Deleted ${row.role_code} account (${row.username}).`,
        ipAddress: req.ip ?? null,
      });

      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to delete account.' });
    }
  });

  // Password Recovery Requests review queue (never exposes password hashes/salts)
  router.get('/recovery-requests', async (req: Request, res: Response) => {
    const { page, pageSize, offset } = parsePagination(req.query, 15, 100);
    const statusFilter = sanitizeText(req.query.status, 24).toUpperCase();

    try {
      const nowIso = new Date().toISOString();
      await db.execute(
        `UPDATE password_recovery_requests SET status = 'EXPIRED', updated_at = $1 WHERE status = 'PENDING' AND expires_at <= $1`,
        [nowIso]
      );

      const conditions: string[] = ['1=1'];
      const params: unknown[] = [];
      if (['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED'].includes(statusFilter)) {
        params.push(statusFilter);
        conditions.push(`r.status = $${params.length}`);
      }
      const whereSql = conditions.join(' AND ');

      const countRes = await db.query<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM password_recovery_requests r WHERE ${whereSql}`,
        params
      );
      const total = Number(countRes.rows[0]?.cnt ?? 0);

      const listParams = [...params, pageSize, offset];
      const { rows } = await db.query(
        `SELECT r.id, r.account_id, r.role_code, r.email, r.status,
                r.reviewed_by, r.reviewed_at, r.review_notes, r.expires_at,
                r.created_at, r.updated_at,
                a.username, a.status AS account_status,
                p.full_name, p.designation,
                rev.username AS reviewer_username
         FROM password_recovery_requests r
         JOIN accounts a ON a.id = r.account_id
         JOIN user_profiles p ON p.account_id = r.account_id
         LEFT JOIN accounts rev ON rev.id = r.reviewed_by
         WHERE ${whereSql}
         ORDER BY CASE WHEN r.status = 'PENDING' THEN 0 ELSE 1 END, r.created_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      );

      res.json({
        requests: rows,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        },
      });
    } catch {
      res.status(500).json({ error: 'Unable to load password recovery requests.' });
    }
  });

  router.post('/recovery-requests/:id/review', async (req: Request, res: Response) => {
    const requestId = sanitizeText(req.params.id, 80);
    const decision = sanitizeText(req.body?.decision, 24).toUpperCase();
    const notes = sanitizeText(req.body?.notes, 300);

    if (decision !== 'APPROVE' && decision !== 'REJECT') {
      res.status(400).json({ error: 'Decision must be APPROVE or REJECT.' });
      return;
    }

    try {
      const nowIso = new Date().toISOString();
      let outcomeMeta: { accountId: string; roleCode: RoleCode; username: string; finalStatus: 'APPROVED' | 'REJECTED' } | null = null;

      await db.transaction(async (tx) => {
        const resReq = await tx.query<{
          id: string;
          account_id: string;
          role_code: RoleCode;
          proposed_password_hash: string;
          proposed_password_salt: string;
          status: string;
          expires_at: string;
          username: string;
        }>(
          `SELECT r.id, r.account_id, r.role_code, r.proposed_password_hash, r.proposed_password_salt,
                  r.status, r.expires_at, a.username
           FROM password_recovery_requests r
           JOIN accounts a ON a.id = r.account_id
           WHERE r.id = $1`,
          [requestId]
        );
        const rec = resReq.rows[0];
        if (!rec) throw new Error('NOT_FOUND');
        if (rec.status !== 'PENDING') throw new Error('ALREADY_REVIEWED');
        if (new Date(rec.expires_at).getTime() <= Date.now()) {
          await tx.execute(
            `UPDATE password_recovery_requests SET status = 'EXPIRED', updated_at = $1 WHERE id = $2`,
            [nowIso, requestId]
          );
          throw new Error('EXPIRED');
        }

        const finalStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';

        if (decision === 'APPROVE') {
          await tx.execute(
            `UPDATE accounts SET password_hash = $1, password_salt = $2, updated_at = $3 WHERE id = $4`,
            [rec.proposed_password_hash, rec.proposed_password_salt, nowIso, rec.account_id]
          );
          await tx.execute(
            `UPDATE auth_sessions SET revoked_at = $1 WHERE account_id = $2 AND revoked_at IS NULL`,
            [nowIso, rec.account_id]
          );
        }

        await tx.execute(
          `UPDATE password_recovery_requests
           SET status = $1, reviewed_by = $2, reviewed_at = $3, review_notes = $4, updated_at = $3
           WHERE id = $5`,
          [finalStatus, req.auth!.accountId, nowIso, notes || null, requestId]
        );

        await tx.execute(
          `INSERT INTO notifications (
            id, recipient_account_id, recipient_role, kind, title, message, related_type, related_id, is_read, created_at
          ) VALUES ($1, $2, NULL, $3, $4, $5, 'RECOVERY_REQUEST', $6, FALSE, $7)`,
          [
            newId('ntf'),
            rec.account_id,
            decision === 'APPROVE' ? 'PASSWORD_RECOVERY_APPROVED' : 'PASSWORD_RECOVERY_REJECTED',
            decision === 'APPROVE' ? 'Password Change Approved' : 'Password Change Declined',
            decision === 'APPROVE'
              ? 'An administrator approved your password change request. Please sign in with your new password.'
              : `Your password change request was declined. Your existing password remains active.${notes ? ` Note: ${notes}` : ''}`,
            requestId,
            nowIso,
          ]
        );

        outcomeMeta = {
          accountId: rec.account_id,
          roleCode: rec.role_code,
          username: rec.username,
          finalStatus,
        };
      });

      if (outcomeMeta) {
        const meta = outcomeMeta as { accountId: string; roleCode: RoleCode; username: string; finalStatus: 'APPROVED' | 'REJECTED' };
        await recordAuditLog(db, {
          actorAccountId: req.auth!.accountId,
          actorRole: 'ADMIN',
          action: meta.finalStatus === 'APPROVED' ? 'PASSWORD_RECOVERY_APPROVED' : 'PASSWORD_RECOVERY_REJECTED',
          targetType: 'RECOVERY_REQUEST',
          targetId: requestId,
          outcome: 'SUCCESS',
          details: `${meta.finalStatus} password recovery request for ${meta.username} (${meta.roleCode}).`,
          ipAddress: req.ip ?? null,
        });
      }

      res.json({ ok: true, status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'NOT_FOUND') {
        res.status(404).json({ error: 'Password recovery request not found.' });
        return;
      }
      if (msg === 'ALREADY_REVIEWED') {
        res.status(409).json({ error: 'This password recovery request has already been reviewed.' });
        return;
      }
      if (msg === 'EXPIRED') {
        res.status(410).json({ error: 'This password recovery request has expired.' });
        return;
      }
      res.status(500).json({ error: 'Unable to review password recovery request.' });
    }
  });

  // Paginated, searchable, multi-filter immutable audit log timeline
  router.get('/audit-logs', async (req: Request, res: Response) => {
    const { page, pageSize, offset } = parsePagination(req.query, 25, 100);
    const outcome = sanitizeText(req.query.outcome, 24).toUpperCase();
    const role = sanitizeText(req.query.role, 32).toUpperCase();
    const action = sanitizeText(req.query.action, 80).toUpperCase();
    const accountId = sanitizeText(req.query.accountId, 80);
    const search = sanitizeText(req.query.search, 120).toLowerCase();
    const fromDate = sanitizeText(req.query.fromDate, 40);
    const toDate = sanitizeText(req.query.toDate, 40);

    try {
      const conditions: string[] = ['1=1'];
      const params: unknown[] = [];

      if (['SUCCESS', 'DENIED', 'FAILURE'].includes(outcome)) {
        params.push(outcome);
        conditions.push(`l.outcome = $${params.length}`);
      }
      if (['ADMIN', 'FINANCIAL_ANALYST', 'USER'].includes(role)) {
        params.push(role);
        conditions.push(`l.actor_role = $${params.length}`);
      }
      if (action) {
        params.push(`%${action}%`);
        conditions.push(`UPPER(l.action) LIKE $${params.length}`);
      }
      if (accountId) {
        params.push(accountId);
        conditions.push(`(l.actor_account_id = $${params.length} OR l.target_id = $${params.length})`);
      }
      if (fromDate && !Number.isNaN(Date.parse(fromDate))) {
        params.push(new Date(fromDate).toISOString());
        conditions.push(`l.created_at >= $${params.length}`);
      }
      if (toDate && !Number.isNaN(Date.parse(toDate))) {
        const end = new Date(toDate);
        if (toDate.length <= 10) end.setUTCHours(23, 59, 59, 999);
        params.push(end.toISOString());
        conditions.push(`l.created_at <= $${params.length}`);
      }
      if (search) {
        params.push(`%${search}%`);
        const idx = params.length;
        conditions.push(
          `(LOWER(l.action) LIKE $${idx} OR LOWER(l.details) LIKE $${idx} OR LOWER(COALESCE(a.username, '')) LIKE $${idx} OR LOWER(COALESCE(a.email, '')) LIKE $${idx})`
        );
      }

      const whereSql = conditions.join(' AND ');
      const countRes = await db.query<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM audit_logs l LEFT JOIN accounts a ON a.id = l.actor_account_id WHERE ${whereSql}`,
        params
      );
      const total = Number(countRes.rows[0]?.cnt ?? 0);

      const listParams = [...params, pageSize, offset];
      const { rows } = await db.query(
        `SELECT l.*, a.username AS actor_username, a.email AS actor_email
         FROM audit_logs l
         LEFT JOIN accounts a ON a.id = l.actor_account_id
         WHERE ${whereSql}
         ORDER BY l.created_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      );

      res.json({
        logs: rows,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        },
      });
    } catch {
      res.status(500).json({ error: 'Unable to load audit logs.' });
    }
  });

  router.get('/alerts', async (_req: Request, res: Response) => {
    try {
      const { rows } = await db.query(
        `SELECT sa.*, t.merchant, t.amount, t.currency, t.category, t.occurred_at, a.username AS owner_username
         FROM suspicious_activity_alerts sa
         JOIN transactions t ON t.id = sa.transaction_id
         JOIN accounts a ON a.id = sa.account_id
         ORDER BY sa.created_at DESC LIMIT 150`
      );
      res.json({ alerts: rows });
    } catch {
      res.status(500).json({ error: 'Unable to load suspicious activity monitor.' });
    }
  });

  router.get('/config', async (_req: Request, res: Response) => {
    try {
      const { rows } = await db.query(`SELECT * FROM platform_config ORDER BY config_key ASC`);
      res.json({ config: rows });
    } catch {
      res.status(500).json({ error: 'Unable to load platform configuration.' });
    }
  });

  router.patch('/config', async (req: Request, res: Response) => {
    const key = sanitizeText(req.body?.configKey, 80);
    const value = sanitizeText(String(req.body?.configValue ?? ''), 120);
    if (!key || !value) {
      res.status(400).json({ error: 'Configuration key and value are required.' });
      return;
    }

    const numericKeys = [
      'risk_alert_threshold',
      'high_risk_threshold',
      'session_ttl_hours',
      'csv_max_rows',
      'recovery_request_ttl_hours',
    ];
    if (numericKeys.includes(key)) {
      const num = Number(value);
      if (!Number.isFinite(num) || num <= 0) {
        res.status(400).json({ error: 'Configuration value must be a positive number.' });
        return;
      }
    }

    try {
      const now = new Date().toISOString();
      const updated = await db.execute(
        `UPDATE platform_config SET config_value = $1, updated_by = $2, updated_at = $3 WHERE config_key = $4`,
        [value, req.auth!.accountId, now, key]
      );
      if (updated.rowCount === 0) {
        res.status(404).json({ error: 'Configuration key not found.' });
        return;
      }

      await recordAuditLog(db, {
        actorAccountId: req.auth!.accountId,
        actorRole: 'ADMIN',
        action: 'CONFIG_UPDATED',
        targetType: 'PLATFORM_CONFIG',
        targetId: key,
        outcome: 'SUCCESS',
        details: `Updated configuration ${key} to ${value}.`,
        ipAddress: req.ip ?? null,
      });

      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to update configuration.' });
    }
  });

  return router;
}
