# Kanakku — Financial Intelligence Platform

Kanakku is a full-stack financial intelligence platform designed for personal financial clarity, suspicious activity detection, cash-flow forecasting, and governed multi-role administration.

## Project Structure

```text
KANAKKU/
├── frontend/               # React 19 + TypeScript + Tailwind CSS + Three.js client
│   └── src/
│       ├── components/     # 3D canvas, charts, workspace shell & notifications, error boundaries
│       ├── context/        # Authenticated session provider
│       ├── lib/            # Timeout-protected API client and formatters
│       └── pages/          # Public landing, role gateway & personal signup, User, Analyst, and Admin workspaces
├── backend/                # Express.js + TypeScript REST API & RBAC middleware
│   ├── middleware/         # Bearer/cookie authentication, RBAC guards, audit logging
│   ├── routes/             # Auth, User, Financial Analyst, and Admin route modules
│   ├── security/           # Async scrypt password hashing, HMAC-SHA256 tokens, input validation
│   └── services/           # Intelligence pipeline bridge with short-TTL caching
├── database/               # Relational schemas, migrations, seed scripts, dual-engine DB adapter
│   ├── migrations/         # Idempotent SQL schema migrations
│   └── seed/               # Non-sensitive defaults & synthetic development account/data seeders
├── intelligence/           # CPU-based Python financial categorization, anomaly, and forecasting workers
│   ├── artifacts/          # Fitted lexical profiles and evaluation metrics
│   └── data/               # Multi-currency synthetic benchmark transactions (no real user data)
├── tests/                  # Automated unit, intelligence, API, and security-rule tests
├── docs/                   # Architecture, API, Security, and Deployment guides
├── server.ts               # Unified HTTP server mounting API routes and frontend client
└── .env.example            # Environment variable reference (no secrets)
```

## Key Capabilities

- **Public Landing Experience (`/`)**: **Login** opens the role gateway (`/portal`); **Get Started** opens direct Personal Account signup (`/signup`).
- **Account Governance**:
  - **Administrator (`ADMIN`)**: Single one-time initial setup account. Exclusive permission to create Financial Analyst accounts (with optional auto-generated strong initial password shown once), edit/suspend/revoke/delete accounts, review password recovery requests, and monitor platform-wide activity logs.
  - **Financial Analyst (`FINANCIAL_ANALYST`)**: No public signup or first-time self-registration. Created and activated exclusively by the Administrator.
  - **Personal Account (`USER`)**: Open public signup (`/signup`) collecting full name, username, email, password, confirm password, country, and preferred currency.
- **Administrator-Approved Password Recovery**: Users and Analysts submit a new password request (hashed asynchronously before storage); Administrators approve or reject requests from the **Password Recovery** tab. Both Administrators and requesters receive in-app notifications.
- **Financial Intelligence Engine**: Automated categorization across 11 categories with manual overrides, explainable multi-signal anomaly scoring, confidence-banded cash-flow forecasting, and optional server-side insight enhancement with deterministic fallback.
- **Security & Auditing**: Async salted `scrypt` password hashing, HMAC-SHA256 signed bearer tokens, `HttpOnly` cookies, role-scoped authorization checks, rate-limited password recovery requests, and multi-filter immutable audit logs.

## Local Development

```bash
npm install
python3 intelligence/train_and_evaluate.py
npx tsx database/seed/seed_synthetic_accounts.ts   # Optional: seed 5 synthetic analysts & 30 personal accounts
npm test
npm run dev
```

To remove synthetic development accounts without affecting real accounts:

```bash
npx tsx database/seed/seed_synthetic_accounts.ts --remove
```

Visit `http://localhost:3000`.
