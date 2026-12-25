import { Pool, type PoolClient } from 'pg';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export type DbEngine = 'postgres' | 'sqlite';

export interface DbTransaction {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[]; rowCount: number }>;
  execute(sql: string, params?: unknown[]): Promise<{ rowCount: number }>;
}

export interface KanakkuDatabase {
  engine: DbEngine;
  init(): Promise<void>;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[]; rowCount: number }>;
  execute(sql: string, params?: unknown[]): Promise<{ rowCount: number }>;
  transaction<T>(fn: (tx: DbTransaction) => Promise<T>): Promise<T>;
  healthCheck(): Promise<{ ok: boolean; engine: DbEngine }>;
  close(): Promise<void>;
}

const SQLITE_TABLES_SQL = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS roles (
  code TEXT PRIMARY KEY CHECK (code IN ('ADMIN', 'FINANCIAL_ANALYST', 'USER')),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS account_setup_status (
  role_code TEXT PRIMARY KEY REFERENCES roles(code) ON DELETE CASCADE,
  is_completed INTEGER NOT NULL DEFAULT 0,
  completed_account_id TEXT NULL,
  completed_at TEXT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  role_code TEXT NOT NULL REFERENCES roles(code),
  email TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DEACTIVATED', 'REVOKED')),
  is_initial_setup_account INTEGER NOT NULL DEFAULT 0,
  is_synthetic INTEGER NOT NULL DEFAULT 0,
  created_by_account_id TEXT NULL,
  last_login_at TEXT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS user_profiles (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  designation TEXT NULL,
  country TEXT NULL,
  preferred_currency TEXT NOT NULL DEFAULT 'INR',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  role_code TEXT NOT NULL REFERENCES roles(code),
  expires_at TEXT NOT NULL,
  revoked_at TEXT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS password_recovery_requests (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  role_code TEXT NOT NULL REFERENCES roles(code),
  email TEXT NOT NULL,
  proposed_password_hash TEXT NOT NULL,
  proposed_password_salt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED')),
  reviewed_by TEXT NULL REFERENCES accounts(id) ON DELETE SET NULL,
  reviewed_at TEXT NULL,
  review_notes TEXT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  recipient_account_id TEXT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  recipient_role TEXT NULL REFERENCES roles(code),
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  related_type TEXT NULL,
  related_id TEXT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS expense_categories (
  id TEXT PRIMARY KEY,
  account_id TEXT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'EXPENSE' CHECK (kind IN ('INCOME', 'EXPENSE', 'BOTH')),
  is_system INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('INCOME', 'EXPENSE')),
  amount REAL NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  category TEXT NOT NULL,
  is_manual_category INTEGER NOT NULL DEFAULT 0,
  merchant TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  occurred_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL', 'CSV')),
  risk_score REAL NOT NULL DEFAULT 0 CHECK (risk_score >= 0 AND risk_score <= 100),
  is_synthetic INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS budgets (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  monthly_limit REAL NOT NULL CHECK (monthly_limit > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  period_month TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (account_id, category, period_month)
);

CREATE TABLE IF NOT EXISTS savings_goals (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  target_amount REAL NOT NULL CHECK (target_amount > 0),
  current_amount REAL NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  target_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'PAUSED')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS suspicious_activity_alerts (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  risk_score REAL NOT NULL CHECK (risk_score >= 0 AND risk_score <= 100),
  severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH')),
  reason TEXT NOT NULL,
  signals_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'REVIEWING', 'CLEARED', 'CONFIRMED_SUSPICIOUS', 'ESCALATED')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS investigations (
  id TEXT PRIMARY KEY,
  alert_id TEXT NOT NULL REFERENCES suspicious_activity_alerts(id) ON DELETE CASCADE,
  analyst_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  outcome TEXT NOT NULL CHECK (outcome IN ('REVIEWING', 'CLEARED', 'CONFIRMED_SUSPICIOUS', 'ESCALATED')),
  notes TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS financial_insights (
  id TEXT PRIMARY KEY,
  account_id TEXT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('USER', 'ANALYST')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  category TEXT NOT NULL,
  source_mode TEXT NOT NULL CHECK (source_mode IN ('AI_ENHANCED', 'DETERMINISTIC_FALLBACK')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS forecasts (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  horizon_months INTEGER NOT NULL CHECK (horizon_months > 0 AND horizon_months <= 24),
  forecast_json TEXT NOT NULL,
  confidence_level TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_account_id TEXT NULL REFERENCES accounts(id) ON DELETE SET NULL,
  actor_role TEXT NULL,
  action TEXT NOT NULL,
  target_type TEXT NULL,
  target_id TEXT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('SUCCESS', 'DENIED', 'FAILURE')),
  details TEXT NOT NULL DEFAULT '',
  ip_address TEXT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS platform_config (
  config_key TEXT PRIMARY KEY,
  config_value TEXT NOT NULL,
  description TEXT NOT NULL,
  updated_by TEXT NULL REFERENCES accounts(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
`;

const SQLITE_INDEXES_SQL = `
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_initial_role_account
  ON accounts (role_code)
  WHERE is_initial_setup_account = 1;

CREATE INDEX IF NOT EXISTS idx_accounts_role ON accounts (role_code);
CREATE INDEX IF NOT EXISTS idx_accounts_status ON accounts (status);
CREATE INDEX IF NOT EXISTS idx_accounts_synthetic ON accounts (is_synthetic);
CREATE INDEX IF NOT EXISTS idx_accounts_created ON accounts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_accounts_last_login ON accounts (last_login_at DESC);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_account ON auth_sessions (account_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions (expires_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_pending_recovery
  ON password_recovery_requests (account_id)
  WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_recovery_requests_status ON password_recovery_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_recovery_requests_account ON password_recovery_requests (account_id);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications (recipient_account_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_role ON notifications (recipient_role, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_expense_categories_account ON expense_categories (account_id);

CREATE INDEX IF NOT EXISTS idx_transactions_account_date ON transactions (account_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_category ON transactions (account_id, category);
CREATE INDEX IF NOT EXISTS idx_transactions_occurred ON transactions (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_synthetic ON transactions (is_synthetic);

CREATE INDEX IF NOT EXISTS idx_alerts_account_status ON suspicious_activity_alerts (account_id, status);
CREATE INDEX IF NOT EXISTS idx_alerts_created ON suspicious_activity_alerts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_investigations_alert ON investigations (alert_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_role ON audit_logs (actor_role, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_account ON audit_logs (actor_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action, created_at DESC);
`;

function convertPgParamsToSqlite(sql: string, params: unknown[]): { sql: string; params: (string | number | bigint | Uint8Array | null)[] } {
  const orderedParams: (string | number | bigint | Uint8Array | null)[] = [];
  const normalizedSql = sql.replace(/\$(\d+)/g, (_, indexStr) => {
    const idx = Number(indexStr) - 1;
    const raw = params[idx];
    if (typeof raw === 'boolean') {
      orderedParams.push(raw ? 1 : 0);
    } else if (raw === undefined) {
      orderedParams.push(null);
    } else {
      orderedParams.push(raw as string | number | bigint | Uint8Array | null);
    }
    return '?';
  });
  return { sql: normalizedSql, params: orderedParams };
}

class SqliteDatabase implements KanakkuDatabase {
  public readonly engine: DbEngine = 'sqlite';
  private db: DatabaseSync;
  private initialized = false;

  constructor(filePath: string) {
    if (filePath !== ':memory:') {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
    this.db = new DatabaseSync(filePath);
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    this.db.exec(SQLITE_TABLES_SQL);

    // Safe forward migrations for existing local SQLite databases
    this.ensureColumn('accounts', 'is_synthetic', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('accounts', 'created_by_account_id', 'TEXT NULL');
    this.ensureColumn('accounts', 'last_login_at', 'TEXT NULL');
    this.ensureColumn('transactions', 'is_synthetic', 'INTEGER NOT NULL DEFAULT 0');

    // Cleanly drop deprecated recovery-key table if present from v1
    this.db.exec('DROP TABLE IF EXISTS password_recovery_tokens');

    this.db.exec(SQLITE_INDEXES_SQL);

    const seedPath = path.resolve(process.cwd(), 'database/seed/seed_defaults.sql');
    if (fs.existsSync(seedPath)) {
      const seedSql = fs.readFileSync(seedPath, 'utf-8');
      this.db.exec(seedSql);
    }
    this.initialized = true;
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<{ rows: T[]; rowCount: number }> {
    const converted = convertPgParamsToSqlite(sql, params);
    const stmt = this.db.prepare(converted.sql);
    const rows = stmt.all(...converted.params) as T[];
    return { rows, rowCount: rows.length };
  }

  async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
    const converted = convertPgParamsToSqlite(sql, params);
    const stmt = this.db.prepare(converted.sql);
    const result = stmt.run(...converted.params);
    return { rowCount: Number(result.changes ?? 0) };
  }

  async transaction<T>(fn: (tx: DbTransaction) => Promise<T>): Promise<T> {
    this.db.exec('BEGIN IMMEDIATE');
    const tx: DbTransaction = {
      query: <R = Record<string, unknown>>(sql: string, params: unknown[] = []) => this.query<R>(sql, params),
      execute: (sql: string, params: unknown[] = []) => this.execute(sql, params),
    };
    try {
      const result = await fn(tx);
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  async healthCheck(): Promise<{ ok: boolean; engine: DbEngine }> {
    try {
      this.db.prepare('SELECT 1 AS ok').get();
      return { ok: true, engine: 'sqlite' };
    } catch {
      return { ok: false, engine: 'sqlite' };
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

class PostgresDatabase implements KanakkuDatabase {
  public readonly engine: DbEngine = 'postgres';
  private pool: Pool;
  private initialized = false;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      ssl: connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
      max: 12,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      statement_timeout: 15000,
      query_timeout: 15000,
      keepAlive: true,
    });
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    const schemaPath = path.resolve(process.cwd(), 'database/schema.sql');
    const migrationPath = path.resolve(process.cwd(), 'database/migrations/002_kanakku_v2.sql');
    const seedPath = path.resolve(process.cwd(), 'database/seed/seed_defaults.sql');

    // If upgrading an existing v1 database, apply idempotent migration before creating v2 indexes
    const existsRes = await this.pool.query<{ reg: string | null }>("SELECT to_regclass('public.accounts') AS reg");
    if (existsRes.rows[0]?.reg && fs.existsSync(migrationPath)) {
      await this.pool.query(fs.readFileSync(migrationPath, 'utf-8'));
    }

    const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
    await this.pool.query(schemaSql);

    if (fs.existsSync(seedPath)) {
      const seedSql = fs.readFileSync(seedPath, 'utf-8');
      await this.pool.query(seedSql);
    }
    this.initialized = true;
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<{ rows: T[]; rowCount: number }> {
    const res = await this.pool.query(sql, params);
    return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
  }

  async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
    const res = await this.pool.query(sql, params);
    return { rowCount: res.rowCount ?? 0 };
  }

  async transaction<T>(fn: (tx: DbTransaction) => Promise<T>): Promise<T> {
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      const tx: DbTransaction = {
        query: async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
          const res = await client.query(sql, params);
          return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
        },
        execute: async (sql: string, params: unknown[] = []) => {
          const res = await client.query(sql, params);
          return { rowCount: res.rowCount ?? 0 };
        },
      };
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async healthCheck(): Promise<{ ok: boolean; engine: DbEngine }> {
    try {
      await this.pool.query('SELECT 1');
      return { ok: true, engine: 'postgres' };
    } catch {
      return { ok: false, engine: 'postgres' };
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export function createDatabase(options?: { sqlitePath?: string; postgresUrl?: string }): KanakkuDatabase {
  const pgUrl = options?.postgresUrl ?? process.env.DATABASE_URL?.trim();
  if (pgUrl) {
    return new PostgresDatabase(pgUrl);
  }
  const sqliteFile = options?.sqlitePath ?? path.resolve(process.cwd(), 'database/kanakku.db');
  return new SqliteDatabase(sqliteFile);
}
