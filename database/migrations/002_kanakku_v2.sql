-- Migration 002: Admin-approval password recovery, internal notifications, synthetic flags, last_login_at, and performance indexes.
-- Safe and idempotent; preserves all existing customer accounts and records.

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS is_synthetic BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS created_by_account_id TEXT NULL;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ NULL;

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS is_synthetic BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_accounts_synthetic ON accounts (is_synthetic);
CREATE INDEX IF NOT EXISTS idx_accounts_created ON accounts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_accounts_last_login ON accounts (last_login_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_occurred ON transactions (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_synthetic ON transactions (is_synthetic);
CREATE INDEX IF NOT EXISTS idx_alerts_created ON suspicious_activity_alerts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_role ON audit_logs (actor_role, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_account ON audit_logs (actor_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action, created_at DESC);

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

INSERT INTO platform_config (config_key, config_value, description) VALUES
  ('recovery_request_ttl_hours', '48', 'Hours before an unreviewed password recovery request automatically expires')
ON CONFLICT (config_key) DO NOTHING;
