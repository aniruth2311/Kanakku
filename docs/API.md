# Kanakku REST API Reference

All endpoints accept and return `application/json` (except CSV/JSON file exports) and reside under `/api`.

## Authentication, Signup, Recovery & Notifications (`/api/auth`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Returns service & database connectivity health. |
| `GET` | `/api/auth/setup-status` | Public | Returns `{ adminInitialized, setupCompleted }`. |
| `POST` | `/api/auth/initial-setup` | Public (1x `ADMIN` only) | Atomically creates the single initial Administrator account and permanently locks initial setup. Rejects non-`ADMIN` roles with `403`. |
| `POST` | `/api/auth/signup` | Public (`USER` only) | Registers a Personal Account (`USER`), creates a session, logs `ACCOUNT_CREATED`, and notifies the user and Administrator. |
| `POST` | `/api/auth/login` | Public | Authenticates an active account against role + email/username + password using async `scrypt` and updates `last_login_at`. |
| `POST` | `/api/auth/logout` | Authenticated | Revokes the active session and clears the session cookie. |
| `GET` | `/api/auth/me` | Authenticated | Returns the authenticated account and profile summary. |
| `PUT` | `/api/auth/profile` | Authenticated | Updates full name, country, designation, or preferred currency. |
| `POST` | `/api/auth/forgot-password` | Public (rate-limited) | Validates `email`, `newPassword`, and `confirmPassword`; hashes proposed password asynchronously; stores a `PENDING` admin-review request and notifies `ADMIN`. Always returns a uniform `202` response. |
| `GET` | `/api/auth/notifications` | Authenticated | Lists internal in-app notifications for the current user or role along with `unreadCount`. |
| `PATCH` | `/api/auth/notifications/:id/read` | Authenticated | Marks an individual notification as read. |
| `PATCH` | `/api/auth/notifications/read-all` | Authenticated | Marks all matching notifications as read. |

## Personal User Workspace (`/api/user`) — Requires `USER` Role

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/overview` | Aggregated income, expense, net balance, category breakdown, monthly trend, budgets, goals, and alerts scoped to the signed-in user. |
| `GET` | `/transactions` | Lists owner's transactions sorted newest first. |
| `POST` | `/transactions` | Creates a manual transaction, auto-categorizes (unless manually chosen), scores risk, opens an alert if threshold exceeded, and logs `TRANSACTION_CREATED`. |
| `PATCH` | `/transactions/:id` | Applies a manual category override (`is_manual_category = true`) and logs `CATEGORY_OVERRIDDEN`. |
| `DELETE` | `/transactions/:id` | Deletes an owner-scoped transaction and logs `TRANSACTION_DELETED`. |
| `POST` | `/transactions/import-csv` | Validates CSV rows, performs batch categorization + anomaly detection, and persists inside one transaction. |
| `GET` / `POST` | `/categories` | Lists system + user custom categories, or creates a custom category. |
| `GET` / `POST` / `DELETE` | `/budgets`, `/budgets/:id` | Creates, updates, lists, or removes monthly category budgets. |
| `GET` / `POST` / `PATCH` / `DELETE` | `/goals`, `/goals/:id` | Creates, updates saved progress, lists, or removes savings goals. |
| `GET` / `PATCH` | `/alerts`, `/alerts/:id` | Lists owner's suspicious activity alerts and allows marking as `REVIEWING` or `CLEARED`. |
| `GET` | `/intelligence` | Runs trend forecasting and generates financial insights (cached briefly per account and invalidated on mutation). |
| `GET` | `/report/export?format=csv\|json` | Downloads owner's ledger report in CSV or JSON format and logs `REPORT_EXPORTED`. |

## Financial Analyst Workspace (`/api/analyst`) — Requires `FINANCIAL_ANALYST` Role

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/overview` | Cross-portfolio inflows, outflows, alert metrics, cash-flow series, and recent investigations. |
| `GET` | `/transactions` | Filterable ledger explorer (`category`, `txType`). |
| `GET` | `/alerts` | Full suspicious activity investigation queue and historical investigation log. |
| `POST` | `/alerts/:id/investigate` | Records an investigation outcome (`REVIEWING`, `CLEARED`, `CONFIRMED_SUSPICIOUS`, `ESCALATED`) with analyst notes and audit log entry. |
| `GET` | `/intelligence` | Portfolio-wide trend projections and insights (short-TTL cached). |
| `GET` | `/report/export?format=csv\|json` | Downloads aggregated portfolio transaction and alert report and logs `REPORT_EXPORTED`. |

## Administrator Workspace (`/api/admin`) — Requires `ADMIN` Role

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/overview` | Role counts, active sessions, pending password recovery count, unread notifications, transaction volume, system health, and recent audit logs. |
| `GET` | `/accounts` | Paginated, searchable, filterable account directory (`page`, `pageSize`, `search`, `role`, `status`, `synthetic`). Never exposes password hashes or salts. |
| `POST` | `/accounts` | Exclusively creates `FINANCIAL_ANALYST` (or `USER`) accounts; optionally auto-generates a strong initial password returned once. |
| `PATCH` | `/accounts/:id` | Edits account identity/profile fields with uniqueness checks. |
| `PATCH` | `/accounts/:id/status` | Updates status (`ACTIVE`, `DEACTIVATED`, `REVOKED`) and revokes active sessions on suspension. |
| `DELETE` | `/accounts/:id` | Permanently deletes an account (blocks self-deletion and primary initial Administrator deletion). |
| `GET` | `/recovery-requests` | Paginated queue of password recovery requests (`status`, `page`, `pageSize`). Never exposes proposed password hashes or salts. |
| `POST` | `/recovery-requests/:id/review` | Atomically approves (`APPROVE`, updates hash, revokes sessions) or declines (`REJECT`, retains existing password) a pending request and notifies the requester. |
| `GET` | `/audit-logs` | Paginated immutable audit trail filterable by `search`, `role`, `outcome`, `action`, `accountId`, `fromDate`, `toDate`. |
| `GET` | `/alerts` | Platform-wide suspicious activity monitor. |
| `GET` / `PATCH` | `/config` | Reads or updates risk alert thresholds, CSV row limits, session TTL, recovery request TTL, and insight flags. |
