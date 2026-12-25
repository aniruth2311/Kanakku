# Kanakku — AI-Powered Financial Intelligence Platform

\<p align="center">
&#x20; \<strong>Understand Your Money. Detect Financial Risks. Make Smarter Decisions.\</strong>
\</p>

\<p align="center">
&#x20; A full-stack financial intelligence platform combining intelligent transaction categorization, suspicious activity detection, cash-flow forecasting, and secure multi-role financial management.
\</p>

---

## 1. Project Overview

**Kanakku** is an intelligent financial management and analytics platform designed to help individuals and financial professionals understand financial activity, identify unusual transactions, analyze spending patterns, and make informed financial decisions.

Rather than functioning as a conventional expense tracker, Kanakku integrates a dedicated financial intelligence pipeline with a modern web application and a governed account-management system.

The platform combines:

- Full-stack web application development.
- Artificial intelligence and machine learning.
- Financial transaction analytics.
- Anomaly and suspicious activity detection.
- Predictive cash-flow forecasting.
- Role-based access control.
- Secure account management.
- Interactive dashboards and visual analytics.

Kanakku is built with a modular architecture that separates the frontend, backend, database, and intelligence-processing components.

## 2. Project Objectives

The primary objectives of Kanakku are:

1. Simplify financial activity monitoring and transaction management.
2. Automatically categorize financial transactions.
3. Identify potentially suspicious or unusual financial activity.
4. Forecast future cash-flow patterns using historical transaction information.
5. Provide understandable insights into financial behavior.
6. Offer dedicated workspaces for users, financial analysts, and administrators.
7. Protect financial information through authentication, authorization, and ownership isolation.
8. Maintain accountability through platform-wide audit logging.

## 3. Core Features

### 3.1 Intelligent Financial Management

- Financial transaction categorization across 11 categories.
- Transaction analysis and spending-pattern identification.
- Manual category overrides.
- Multi-currency synthetic benchmark transaction support.
- Financial summaries and interactive visual analytics.
- Personalized financial activity monitoring.

### 3.2 AI-Powered Transaction Categorization

The categorization engine automatically identifies suitable financial categories using the project's trained lexical profiles and classification logic.

Capabilities include:

- Automated transaction classification.
- Eleven supported financial categories.
- Confidence-aware categorization.
- Manual correction of automatically assigned categories.
- Reusable intelligence-processing components.

### 3.3 Suspicious Activity and Anomaly Detection

Kanakku includes an explainable anomaly-detection engine designed to identify potentially unusual financial transactions.

The detection pipeline incorporates multiple signals to generate anomaly scores.

Capabilities include:

- Multi-signal anomaly scoring.
- Unusual transaction identification.
- Explainable detection results.
- Risk-oriented financial activity analysis.
- Structured intelligence outputs for dashboard consumption.

An anomaly score is an analytical indicator, not proof of fraud. Results should be reviewed before any financial or administrative action is taken.

### 3.4 Cash-Flow Forecasting

The forecasting engine analyzes available financial activity to estimate future cash-flow patterns.

Capabilities include:

- Historical financial data analysis.
- Predictive cash-flow estimation.
- Confidence-banded forecasts.
- Structured forecast outputs.
- Financial trend analysis.

Forecasts are estimates and should not be treated as guaranteed future financial outcomes.

### 3.5 AI-Assisted Financial Insights

Kanakku supports optional server-side Gemini-powered insight enhancement.

The intelligence architecture also provides deterministic fallback behavior when optional AI enhancement is unavailable.

This helps maintain application functionality without making the entire platform dependent on an external generative AI service.

### 3.6 Interactive Financial Dashboards

The frontend combines interactive dashboard components, data visualizations, and a Three.js-powered financial visual experience.

Dashboard capabilities include:

- Financial summaries.
- Transaction analytics.
- Chart-based data visualization.
- Intelligence results.
- Role-specific workspaces.
- Interactive 3D financial visualization.

### 3.7 Multi-Role Account Management

Kanakku implements three distinct account roles.

| Role              | Access and responsibilities                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------ |
| ADMIN             | Platform administration, account governance, analyst provisioning, recovery approvals, and audit monitoring. |
| FINANCIAL_ANALYST | Dedicated financial analyst workspace and authorized investigation functionality.                            |
| USER              | Personal account, financial activity, and user-specific workspace.                                           |

**Administrator**

- One-time initial administrator setup.
- Create financial analyst accounts.
- Generate optional strong initial passwords.
- Edit, suspend, revoke, and delete accounts.
- Review password recovery requests.
- Approve or reject recovery requests.
- Monitor platform-wide activity logs.

**Financial Analyst**

- No public registration.
- Account creation and activation controlled by the administrator.
- Access to authorized analyst functionality.
- Role-restricted investigation capabilities.

**Personal User**

- Public account registration.
- Personal account workspace.
- User-specific financial information.
- Ownership-restricted access to personal records.
- Password recovery request submission.

### 3.8 Administrator-Approved Password Recovery

The platform uses a controlled password recovery workflow.

1. A user or financial analyst submits a password recovery request.
2. The requested new password is processed asynchronously before storage.
3. The administrator reviews the request.
4. The administrator approves or rejects it.
5. Notifications are provided to the administrator and requester.

The existing password remains active until the recovery request is approved.

---

## 4. Technology Stack

### Frontend

| Technology   | Purpose                                    |
| ------------ | ------------------------------------------ |
| React 19     | Component-based user interface             |
| TypeScript   | Static typing                              |
| Vite         | Development server and build tooling       |
| Tailwind CSS | UI styling                                 |
| Three.js     | Interactive 3D visualization               |
| Charts       | Financial analytics and data visualization |

### Backend

| Technology               | Purpose                      |
| ------------------------ | ---------------------------- |
| Node.js                  | JavaScript runtime           |
| Express.js               | REST API framework           |
| TypeScript               | Backend type safety          |
| JWT-based authentication | Signed authentication tokens |
| RBAC                     | Role-based authorization     |
| scrypt                   | Password hashing             |
| HMAC-SHA256              | Token signing                |

### Database

| Technology       | Purpose                          |
| ---------------- | -------------------------------- |
| PostgreSQL       | Relational database              |
| Neon             | Hosted PostgreSQL database       |
| SQL              | Schema management and migrations |
| Database adapter | Database access abstraction      |

### Artificial Intelligence and Machine Learning

| Technology     | Purpose                       |
| -------------- | ----------------------------- |
| Python         | Intelligence processing       |
| NumPy / Pandas | Data processing               |
| Scikit-learn   | Machine learning utilities    |
| Joblib         | Model artifact handling       |
| Gemini API     | Optional AI-assisted insights |

### Development and Testing

- Git and GitHub
- npm
- Python
- TypeScript compiler
- ESLint
- Automated application tests

---

## 5. System Architecture

Kanakku follows a modular full-stack architecture.

```text
                  KANAKKU PLATFORM
                         |
             +-----------+-----------+
             |                       |
        FRONTEND                 BACKEND
             |                       |
       React + Vite             Express API
       TypeScript                TypeScript
       Tailwind CSS                  |
       Three.js                      |
       Charts                        |
             |                       |
             +-----------+-----------+
                         |
                 DATABASE LAYER
                         |
                    PostgreSQL
                       Neon
                         |
             +-----------+-----------+
             |                       |
       FINANCIAL AI              SECURITY
       INTELLIGENCE              LAYER
             |                       |
       Python Pipeline          Authentication
       Categorization           Authorization
       Anomaly Detection        Validation
       Forecasting              Audit Logging
       AI Insights              Session Security
```

### Architecture Components

**Frontend Layer**

Responsible for user interaction, account portals, financial dashboards, visualization, and API communication.

**Backend Layer**

Handles authentication, authorization, business logic, API routing, financial operations, and communication with the intelligence pipeline.

**Database Layer**

Stores application records and provides relational persistence through the database adapter.

**Intelligence Layer**

Processes financial information using Python-based categorization, anomaly detection, and forecasting modules.

**Security Layer**

Enforces authentication, authorization, password protection, input validation, and activity auditing.

---

## 6. Repository Structure

```text
KANAKKU/
│
├── frontend/
│   └── src/
│       ├── components/
│       │   ├── charts/
│       │   └── ...
│       ├── context/
│       ├── lib/
│       ├── pages/
│       └── ...
│
├── backend/
│   ├── middleware/
│   ├── routes/
│   ├── security/
│   ├── services/
│   ├── app.ts
│   ├── server.ts
│   └── types.ts
│
├── database/
│   ├── migrations/
│   ├── seed/
│   └── db.ts
│
├── intelligence/
│   ├── artifacts/
│   ├── data/
│   ├── anomaly_detector.py
│   ├── categorizer.py
│   ├── data_generator.py
│   ├── forecaster.py
│   ├── pipeline.py
│   └── train_and_evaluate.py
│
├── docs/
│   ├── API.md
│   ├── ARCHITECTURE.md
│   ├── DEPLOYMENT.md
│   └── SECURITY.md
│
├── tests/
│   ├── api.test.ts
│   ├── auth.test.ts
│   ├── firestore.rules.test.ts
│   └── intelligence.test.ts
│
├── src/
│   └── assets/
│
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── server.ts
└── README.md
```

---

## 7. Security Architecture

Security is a core part of the Kanakku architecture.

### Authentication

- Secure password hashing using asynchronous salted scrypt.
- HMAC-SHA256 signed authentication tokens.
- HttpOnly cookie support.
- Bearer-token authentication.
- Controlled account provisioning.

### Authorization

- Server-side role-based access control.
- Separate administrator, analyst, and user permissions.
- Role-scoped route protection.
- User ownership isolation.
- Restricted administrative operations.

### Application Security

- Input validation.
- Rate limiting for password recovery requests.
- Secure session handling.
- CORS configuration.
- Secure HTTP headers.
- Audit logging.

### Audit and Accountability

The platform provides administrative activity monitoring through multi-filter audit logs.

These records support review of platform activity and account-management operations.

For additional implementation details, see [Security Documentation](docs/SECURITY.md).

---

## 8. Database Design

Kanakku uses a relational database architecture with PostgreSQL as its configured hosted database.

Database responsibilities include:

- Application account persistence.
- Role and account governance.
- Financial application data.
- Password recovery workflows.
- Audit records.
- Intelligence-related application records.

### Database Components

- Initial database schema.
- Versioned SQL migrations.
- Default seed data.
- Synthetic development data.
- Database connection abstraction.

The project includes synthetic data generation for development and testing. Synthetic benchmark data should not be confused with real financial account information.

---

## 9. Installation and Local Setup

### Prerequisites

Install the following tools:

| Requirement         | Purpose                      |
| ------------------- | ---------------------------- |
| Node.js             | Backend and frontend runtime |
| npm                 | Package management           |
| Python 3            | Intelligence pipeline        |
| Git                 | Version control              |
| PostgreSQL database | Application persistence      |

### Step 1 — Clone the Repository

```powershell
git clone https://github.com/aniruth2311/Kanakku.git
cd Kanakku
```

### Step 2 — Install Dependencies

```powershell
npm install
```

### Step 3 — Configure Environment Variables

Create a local `.env` file using `.env.example` as the reference.

Configure the required environment variables:

```env
DATABASE_URL=your_postgresql_connection_string
CORS_ORIGIN=your_frontend_origin
GEMINI_API_KEY=your_gemini_api_key
APP_URL=your_application_url
```

Use your own environment values. Never commit `.env` or publish database credentials, API keys, or authentication secrets.

### Step 4 — Prepare the Python Environment

Install the Python dependencies required by the intelligence modules using the project's dependency configuration.

Run the intelligence evaluation and training script:

```powershell
python intelligence/train_and_evaluate.py
```

### Step 5 — Optional Synthetic Account Seeding

To generate synthetic development accounts:

```powershell
npx tsx database/seed/seed_synthetic_accounts.ts
```

To remove those synthetic development accounts:

```powershell
npx tsx database/seed/seed_synthetic_accounts.ts --remove
```

### Step 6 — Run the Application Tests

```powershell
npm test
```

### Step 7 — Start the Application

```powershell
npm run dev
```

Open:

[**http://localhost:3000**](http://localhost:3000)

---

## 10. Testing and Quality Assurance

Kanakku includes automated tests covering application functionality, authentication, security controls, and intelligence modules.

The test suite covers:

- Role-based access isolation.
- User ownership restrictions.
- Analyst investigation functionality.
- Administrator account management.
- Audit log filtering.
- Synthetic data seeding.
- Cryptographic helpers.
- Initial administrator setup restrictions.
- Public signup and analyst provisioning.
- Password recovery workflows.
- Firestore rules and blueprint checks.
- Financial categorization.
- Anomaly detection.
- Cash-flow forecasting.

### Verified Build Results

| Quality Check                | Result       |
| ---------------------------- | ------------ |
| TypeScript lint / type check | Passed       |
| Production build             | Passed       |
| Automated tests              | 11/11 passed |
| Test failures                | 0            |

These results represent the recorded local verification of the project.

---

## 11. Documentation

Additional technical documentation is maintained in the `docs/` directory.

| Document                               | Description                                         |
| -------------------------------------- | --------------------------------------------------- |
| [Architecture](docs/ARCHITECTURE.md)   | Application architecture and component organization |
| [API Reference](docs/API.md)           | Backend API documentation                           |
| [Security](docs/SECURITY.md)           | Authentication and security implementation          |
| [Deployment Guide](docs/DEPLOYMENT.md) | Deployment-related technical reference              |

---

## 12. Configuration and Privacy

- Never publish `.env` files.
- Keep database credentials private.
- Keep API keys outside source code.
- Use synthetic data for demonstrations and testing.
- Do not upload real financial records to public repositories.
- Do not expose administrator credentials.
- Review access permissions before sharing the application.

The repository includes `.env.example` for configuration reference.

---

## 13. Project Status

**Development and Local Verification:** Completed

**Database:** PostgreSQL through Neon

**Version Control:** Git

**Repository:** GitHub

**Deployment:** Not currently planned.

GitHub repository:

[https://github.com/aniruth2311/Kanakku](https://github.com/aniruth2311/Kanakku)

---

## 14. Future Enhancement Opportunities

Potential areas for future development include:

- More advanced financial prediction models.
- Additional anomaly-detection strategies.
- Expanded financial analytics.
- Improved model evaluation and monitoring.
- More detailed financial reporting.
- Additional interactive visualization modules.
- Enhanced explainability for intelligence results.
- Expanded automated security testing.

These are possible future improvements, not claims of currently implemented functionality.

---

## 15. License and Usage

Add a license before treating this repository as open-source software.

Until a license is selected and added, all rights remain with the copyright holder.

---

\<p align="center">   \<strong>Kanakku\</strong>   \<br/>   Intelligent Financial Management and Analytics   \<br/>   Built with React, TypeScript, Node.js, PostgreSQL, and Python. \</p>
