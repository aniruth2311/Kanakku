import type { Request, Response, NextFunction } from 'express';
import type { KanakkuDatabase } from '../../database/db.ts';
import type { AuthenticatedPrincipal, RoleCode } from '../types.ts';
import { hashToken, newId, verifyBearerToken } from '../security/crypto.ts';

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedPrincipal;
    }
  }
}

export function extractBearerOrCookieToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = (req as Request & { cookies?: Record<string, string> }).cookies;
  if (cookies && typeof cookies.kanakku_session === 'string' && cookies.kanakku_session.trim()) {
    return cookies.kanakku_session.trim();
  }
  return null;
}

export async function recordAuditLog(
  db: KanakkuDatabase,
  entry: {
    actorAccountId?: string | null;
    actorRole?: string | null;
    action: string;
    targetType?: string | null;
    targetId?: string | null;
    outcome: 'SUCCESS' | 'DENIED' | 'FAILURE';
    details: string;
    ipAddress?: string | null;
  }
): Promise<void> {
  try {
    await db.execute(
      `INSERT INTO audit_logs (id, actor_account_id, actor_role, action, target_type, target_id, outcome, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        newId('aud'),
        entry.actorAccountId ?? null,
        entry.actorRole ?? null,
        entry.action,
        entry.targetType ?? null,
        entry.targetId ?? null,
        entry.outcome,
        entry.details.slice(0, 500),
        entry.ipAddress ?? null,
      ]
    );
  } catch {
    // Audit logging should not crash primary request path
  }
}

export function requireAuth(db: KanakkuDatabase) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const rawToken = extractBearerOrCookieToken(req);
    if (!rawToken) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const claims = verifyBearerToken(rawToken);
    if (!claims) {
      res.status(401).json({ error: 'Invalid or expired authentication session.' });
      return;
    }

    try {
      const tokenHash = hashToken(rawToken);
      const { rows } = await db.query<{
        session_id: string;
        account_id: string;
        role_code: RoleCode;
        expires_at: string;
        revoked_at: string | null;
        status: string;
        username: string;
        email: string;
        full_name: string;
      }>(
        `SELECT s.id AS session_id, s.account_id, s.role_code, s.expires_at, s.revoked_at,
                a.status, a.username, a.email, p.full_name
         FROM auth_sessions s
         JOIN accounts a ON a.id = s.account_id
         JOIN user_profiles p ON p.account_id = a.id
         WHERE s.id = $1 AND s.token_hash = $2`,
        [claims.sid, tokenHash]
      );

      const row = rows[0];
      if (!row || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) {
        res.status(401).json({ error: 'Session is no longer active. Please sign in again.' });
        return;
      }

      if (row.status !== 'ACTIVE') {
        res.status(403).json({ error: 'Account access has been suspended or revoked.' });
        return;
      }

      req.auth = {
        accountId: row.account_id,
        sessionId: row.session_id,
        role: row.role_code,
        username: row.username,
        email: row.email,
        fullName: row.full_name,
      };
      next();
    } catch {
      res.status(500).json({ error: 'Authentication verification failed.' });
    }
  };
}

export function requireRole(db: KanakkuDatabase, ...allowedRoles: RoleCode[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      await recordAuditLog(db, {
        actorAccountId: req.auth.accountId,
        actorRole: req.auth.role,
        action: 'RBAC_ACCESS_DENIED',
        targetType: 'ROUTE',
        targetId: req.originalUrl,
        outcome: 'DENIED',
        details: `Role ${req.auth.role} attempted unauthorized access to ${req.originalUrl}`,
        ipAddress: req.ip ?? null,
      });
      res.status(403).json({ error: 'You do not have permission to access this workspace.' });
      return;
    }
    next();
  };
}
