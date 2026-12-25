-- Kanakku Financial Intelligence Platform — Normalized PostgreSQL Schema (v2)
-- Compatible with PostgreSQL 15+ and Neon Serverless PostgreSQL

CREATE TABLE IF NOT EXISTS roles (
  code VARCHAR(32) PRIMARY KEY CHECK (code IN ('ADMIN', 'FINANCIAL_ANALYST', 'USER')),
  name VARCHAR(64) NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS account_setup_status (
  role_code VARCHAR(32) PRIMARY KEY REFERENCES roles(code) ON DELETE CASCADE,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_account_id TEXT NULL,
  completed_at TIMESTAMPTZ NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  role_code VARCHAR(32) NOT NULL REFERENCES roles(code),
  email VARCHAR(160) NOT NULL UNIQUE,
  username VARCHAR(64) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DEACTIVATED', 'REVOKED')),
  is_initial_setup_account BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_account_id TEXT NULL,
  last_login_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enforce at most one initial setup account per role at the database constraint level
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_initial_role_account
  ON accounts (role_code)
  WHERE is_initial_setup_account = TRUE;

CREATE INDEX IF NOT EXISTS idx_accounts_role ON accounts (role_code);
CREATE INDEX IF NOT EXISTS idx_accounts_status ON accounts (status);
CREATE INDEX IF NOT EXISTS idx_accounts_synthetic ON accounts (is_synthetic);
CREATE INDEX IF NOT EXISTS idx_accounts_created ON accounts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_accounts_last_login ON accounts (last_login_at DESC);

CREATE TABLE IF NOT EXISTS user_profiles (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  full_name VARCHAR(120) NOT NULL,
  designation VARCHAR(120) NULL,
  country VARCHAR(80) NULL,
  preferred_currency VARCHAR(12) NOT NULL DEFAULT 'INR',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  role_code VARCHAR(32) NOT NULL REFERENCES roles(code),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_account ON auth_sessions (account_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions (expires_at);

CREATE TABLE IF NOT EXISTS password_recovery_requests (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  role_code VARCHAR(32) NOT NULL REFERENCES roles(code),
  email VARCHAR(160) NOT NULL,
  proposed_password_hash TEXT NOT NULL,
  proposed_password_salt TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED')),
  reviewed_by TEXT NULL REFERENCES accounts(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ NULL,
  review_notes TEXT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_pending_recovery
  ON password_recovery_requests (account_id)
  WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_recovery_requests_status ON password_recovery_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_recovery_requests_account ON password_recovery_requests (account_id);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  recipient_account_id TEXT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  recipient_role VARCHAR(32) NULL REFERENCES roles(code),
  kind VARCHAR(48) NOT NULL,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  related_type VARCHAR(48) NULL,
  related_id TEXT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications (recipient_account_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_role ON notifications (recipient_role, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS expense_categories (
  id TEXT PRIMARY KEY,
  account_id TEXT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name VARCHAR(64) NOT NULL,
  kind VARCHAR(16) NOT NULL DEFAULT 'EXPENSE' CHECK (kind IN ('INCOME', 'EXPENSE', 'BOTH')),
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expense_categories_account ON expense_categories (account_id);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  tx_type VARCHAR(16) NOT NULL CHECK (tx_type IN ('INCOME', 'EXPENSE')),
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  currency VARCHAR(12) NOT NULL DEFAULT 'INR',
  category VARCHAR(64) NOT NULL,
  is_manual_category BOOLEAN NOT NULL DEFAULT FALSE,
  merchant VARCHAR(140) NOT NULL,
  description VARCHAR(300) NOT NULL DEFAULT '',
  occurred_at TIMESTAMPTZ NOT NULL,
  source VARCHAR(16) NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL', 'CSV')),
  risk_score NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (risk_score >= 0 AND risk_score <= 100),
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_account_date ON transactions (account_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_category ON transactions (account_id, category);
CREATE INDEX IF NOT EXISTS idx_transactions_occurred ON transactions (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_synthetic ON transactions (is_synthetic);

CREATE TABLE IF NOT EXISTS budgets (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  category VARCHAR(64) NOT NULL,
  monthly_limit NUMERIC(14, 2) NOT NULL CHECK (monthly_limit > 0),
  currency VARCHAR(12) NOT NULL DEFAULT 'INR',
  period_month VARCHAR(16) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, category, period_month)
);

CREATE TABLE IF NOT EXISTS savings_goals (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  title VARCHAR(120) NOT NULL,
  target_amount NUMERIC(14, 2) NOT NULL CHECK (target_amount > 0),
  current_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
  currency VARCHAR(12) NOT NULL DEFAULT 'INR',
  target_date VARCHAR(40) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'PAUSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS suspicious_activity_alerts (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  risk_score NUMERIC(5, 2) NOT NULL CHECK (risk_score >= 0 AND risk_score <= 100),
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH')),
  reason TEXT NOT NULL,
  signals_json TEXT NOT NULL DEFAULT '[]',
  status VARCHAR(32) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'REVIEWING', 'CLEARED', 'CONFIRMED_SUSPICIOUS', 'ESCALATED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alerts_account_status ON suspicious_activity_alerts (account_id, status);
CREATE INDEX IF NOT EXISTS idx_alerts_created ON suspicious_activity_alerts (created_at DESC);

CREATE TABLE IF NOT EXISTS investigations (
  id TEXT PRIMARY KEY,
  alert_id TEXT NOT NULL REFERENCES suspicious_activity_alerts(id) ON DELETE CASCADE,
  analyst_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  outcome VARCHAR(32) NOT NULL CHECK (outcome IN ('REVIEWING', 'CLEARED', 'CONFIRMED_SUSPICIOUS', 'ESCALATED')),
  notes TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_investigations_alert ON investigations (alert_id);

CREATE TABLE IF NOT EXISTS financial_insights (
  id TEXT PRIMARY KEY,
  account_id TEXT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  scope VARCHAR(24) NOT NULL CHECK (scope IN ('USER', 'ANALYST')),
  title VARCHAR(160) NOT NULL,
  summary TEXT NOT NULL,
  category VARCHAR(64) NOT NULL,
  source_mode VARCHAR(32) NOT NULL CHECK (source_mode IN ('AI_ENHANCED', 'DETERMINISTIC_FALLBACK')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS forecasts (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  horizon_months INTEGER NOT NULL CHECK (horizon_months > 0 AND horizon_months <= 24),
  forecast_json TEXT NOT NULL,
  confidence_level VARCHAR(24) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_account_id TEXT NULL REFERENCES accounts(id) ON DELETE SET NULL,
  actor_role VARCHAR(32) NULL,
  action VARCHAR(80) NOT NULL,
  target_type VARCHAR(48) NULL,
  target_id TEXT NULL,
  outcome VARCHAR(24) NOT NULL CHECK (outcome IN ('SUCCESS', 'DENIED', 'FAILURE')),
  details TEXT NOT NULL DEFAULT '',
  ip_address VARCHAR(64) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_role ON audit_logs (actor_role, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_account ON audit_logs (actor_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action, created_at DESC);

CREATE TABLE IF NOT EXISTS platform_config (
  config_key VARCHAR(80) PRIMARY KEY,
  config_value TEXT NOT NULL,
  description TEXT NOT NULL,
  updated_by TEXT NULL REFERENCES accounts(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
