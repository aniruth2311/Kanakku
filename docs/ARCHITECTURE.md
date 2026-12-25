# Kanakku System Architecture

## 1. Layered Separation

Kanakku enforces strict directory and responsibility boundaries:

1. **Presentation Layer (`/frontend/src/`)**:
   - Single-page application compiled with Vite and served over Express on port `3000`.
   - Keeps session bearer tokens in memory (`ApiClient`) alongside `HttpOnly` session cookies (`credentials: 'include'`), avoiding `localStorage` persistence for authentication truth.
   - Separates public product marketing (`LandingPage`), authentication/first-time setup (`PortalAuthPage`), and role-specific workspaces (`UserPortal`, `AnalystPortal`, `AdminPortal`).

2. **Application & Security Layer (`/backend/`)**:
   - Express.js REST API (`backend/app.ts`) applying `helmet`, strict origin-checked `cors`, `cookie-parser`, and rate limiting (`/api/auth` and `/api`).
   - Authentication middleware verifies both HMAC-SHA256 signatures and active database session records (`auth_sessions` where `revoked_at IS NULL AND expires_at > now`).
   - Role guards (`requireRole`) isolate `/api/user/*`, `/api/analyst/*`, and `/api/admin/*`.

3. **Persistence Layer (`/database/`)**:
   - Normalized 16-table schema (`database/schema.sql`) supporting **Neon PostgreSQL** via `DATABASE_URL` (`pg.Pool` with `SERIALIZABLE` transactions) and zero-cost local **SQLite** fallback via Node's built-in `node:sqlite` (`BEGIN IMMEDIATE` transactions) when `DATABASE_URL` is omitted.
   - Database-level partial unique index (`idx_unique_initial_role_account`) guarantees at most one initial setup account per role even under concurrent submissions.

4. **Financial Intelligence Layer (`/intelligence/`)**:
   - Executed as an isolated child process (`python3 intelligence/pipeline.py`, `shell: false`) communicating strictly via structured JSON over `stdin`/`stdout`.
   - Three core CPU modules:
     - `categorizer.py`: Tokenized Naive Bayes + lexical rules preserving manual category flags.
     - `anomaly_detector.py`: Explainable composite risk scorer across robust z-score outliers, burst velocity, near-duplicates, and off-hour triggers.
     - `forecaster.py`: Weighted linear trend projection with uncertainty bands and explicit insufficient-data guards.
   - `intelligenceService.ts` optionally enhances insights server-side using `@google/genai` when `GEMINI_API_KEY` is configured and `ai_insights_enabled` is true, always falling back transparently to `pipeline.py` deterministic summaries.
