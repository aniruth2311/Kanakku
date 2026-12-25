-- Seed only system roles, initial setup locks (unset), system categories, and platform configuration.
-- Zero default user accounts or hardcoded credentials are seeded.

INSERT INTO roles (code, name, description) VALUES
  ('ADMIN', 'Administrator', 'Governs account lifecycle, platform configuration, security monitoring, and audit logs.'),
  ('FINANCIAL_ANALYST', 'Financial Analyst', 'Investigates suspicious activity, analyzes cash-flow trends, and compiles analytical reports.'),
  ('USER', 'Personal Account', 'Manages personal income, expenses, budgets, savings goals, alerts, and financial insights.')
ON CONFLICT (code) DO NOTHING;

INSERT INTO account_setup_status (role_code, is_completed) VALUES
  ('ADMIN', FALSE),
  ('FINANCIAL_ANALYST', FALSE),
  ('USER', FALSE)
ON CONFLICT (role_code) DO NOTHING;

INSERT INTO expense_categories (id, account_id, name, kind, is_system) VALUES
  ('cat_food', NULL, 'Food', 'EXPENSE', TRUE),
  ('cat_shopping', NULL, 'Shopping', 'EXPENSE', TRUE),
  ('cat_travel', NULL, 'Travel', 'EXPENSE', TRUE),
  ('cat_healthcare', NULL, 'Healthcare', 'EXPENSE', TRUE),
  ('cat_education', NULL, 'Education', 'EXPENSE', TRUE),
  ('cat_utilities', NULL, 'Utilities', 'EXPENSE', TRUE),
  ('cat_entertainment', NULL, 'Entertainment', 'EXPENSE', TRUE),
  ('cat_housing', NULL, 'Housing', 'EXPENSE', TRUE),
  ('cat_salary', NULL, 'Salary', 'INCOME', TRUE),
  ('cat_investment', NULL, 'Investment', 'INCOME', TRUE),
  ('cat_others', NULL, 'Others', 'BOTH', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO platform_config (config_key, config_value, description) VALUES
  ('risk_alert_threshold', '55', 'Risk score threshold (0-100) for flagging suspicious transaction alerts'),
  ('high_risk_threshold', '78', 'Risk score threshold (0-100) for high-severity alerts'),
  ('session_ttl_hours', '12', 'Authenticated session expiration duration in hours'),
  ('csv_max_rows', '500', 'Maximum transaction rows accepted per CSV import request'),
  ('ai_insights_enabled', 'true', 'Whether narrative insight enrichment is enabled when configured'),
  ('recovery_request_ttl_hours', '48', 'Hours before an unreviewed password recovery request automatically expires')
ON CONFLICT (config_key) DO NOTHING;
