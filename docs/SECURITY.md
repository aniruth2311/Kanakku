# Kanakku Security Architecture

## 1. Password & Credential Protection
- Passwords are never stored in plaintext and never returned by any API endpoint (including administrative directories and recovery queues).
- Password hashing and verification use asynchronous `crypto.scrypt` (`N = 16384`, `r = 8`, `p = 1`, 64-byte derived key) with unique per-account 16-byte random salts and constant-time comparison via `crypto.timingSafeEqual`.
- Administrator-provisioned accounts can generate a cryptographically random 16+ character initial password shown once at creation time.

## 2. Administrator-Approved Password Recovery
- Recovery keys and recovery-key verification flows have been completely removed.
- Users and Financial Analysts submit a registered email address and proposed new password via `POST /api/auth/forgot-password` (rate-limited to 10 requests per 15 minutes per IP).
- Proposed passwords are hashed asynchronously before storage in `password_recovery_requests`; plaintext passwords are never persisted or logged.
- A partial unique index ensures at most one active `PENDING` request per account. Stale requests expire automatically after `recovery_request_ttl_hours` (default `48` hours).
- The endpoint returns a uniform neutral `202` response to prevent account email enumeration.
- Only an authenticated `ADMIN` can approve or reject requests. Approval atomically replaces the account's hash/salt and invalidates all active sessions for that account.

## 3. Session Management & Bearer Tokens
- Authenticated sessions issue HMAC-SHA256 signed bearer tokens (`kanakku_session` `HttpOnly` cookie + JSON token for memory-held Authorization header).
- Every protected route verifies the signature, expiration, database session revocation state, and active account status.

## 4. Account Governance & Atomic One-Time Admin Setup
- Only the single initial `ADMIN` account supports one-time public setup (enforced via `SERIALIZABLE` / `BEGIN IMMEDIATE` transaction isolation and the partial unique index `idx_unique_initial_role_account`).
- `FINANCIAL_ANALYST` accounts have no public signup or initial setup; only an authenticated `ADMIN` can create them.
- `USER` accounts support public registration strictly limited to the `USER` role.

## 5. Role-Based Access Control, Ownership Isolation & Auditing
- Middleware `requireRole` rejects cross-role access with HTTP `403 Forbidden` and logs `RBAC_ACCESS_DENIED` events.
- Personal endpoints (`/api/user/*`) scope all queries, updates, and deletions to `req.auth.accountId`.
- All sensitive authentication, provisioning, recovery review, transaction, budget, goal, alert, investigation, and report export actions write immutable entries to `audit_logs`.
- Python intelligence execution uses `child_process.spawn` with `shell: false` and structured JSON `stdin` payloads.
