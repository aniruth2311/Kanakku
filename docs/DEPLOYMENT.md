# Kanakku Deployment Guide (Zero-Cost Production Setup)

## 1. Prerequisites
- Node.js 22+
- Python 3.10+ (standard library only; no paid external ML packages required)
- Free-tier Neon PostgreSQL database (`DATABASE_URL`) for hosted persistence (optional locally, where built-in SQLite operates automatically)
- Optional: Free-tier `GEMINI_API_KEY` for server-side narrative insight enhancement

## 2. Database Setup & Migrations (Neon PostgreSQL)
1. Create a free project in Neon and copy the pooled connection string (`postgresql://...`).
2. Apply the v2 schema and default configuration rows (or let `server.ts` run `db.init()` automatically on boot):
   ```bash
   psql "$DATABASE_URL" -f database/schema.sql
   psql "$DATABASE_URL" -f database/seed/seed_defaults.sql
   ```
   When upgrading an existing v1 deployment, apply the idempotent migration script first:
   ```bash
   psql "$DATABASE_URL" -f database/migrations/002_kanakku_v2.sql
   ```
3. Configure environment variables:
   - `DATABASE_URL`: Neon PostgreSQL connection string
   - `AUTH_TOKEN_SECRET`: Cryptographically random 32+ character signing key
   - `APP_URL`: Public HTTPS origin of your deployment
   - `GEMINI_API_KEY`: Optional server-side key

## 3. Build & Run
```bash
npm install
python3 intelligence/train_and_evaluate.py
npm run build
npm test
npm start
```

`npm start` launches `tsx server.ts`, serving the built frontend bundle from `/dist` and mounting all `/api/*` endpoints on port `3000` (or `process.env.PORT`).

## 4. First-Time Production Initialization
1. Open your deployed application URL and click **Login** to open `/portal`.
2. Select **Administrator** and complete the one-time initial setup form. Once completed, administrator setup locks permanently.
3. From the Administrator console, create **Financial Analyst** accounts (optionally using the auto-generated one-time initial password generator) and share credentials securely.
4. Personal Account users register directly via **Get Started** (`/signup`).
5. Never run `database/seed/seed_synthetic_accounts.ts` against a live customer production database; it is intended for development and verification only.
