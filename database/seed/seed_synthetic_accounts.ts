import fs from 'node:fs';
import path from 'node:path';
import { createDatabase, type KanakkuDatabase } from '../db.ts';
import { generateSecureInitialPassword, hashPasswordAsync, newId } from '../../backend/security/crypto.ts';

interface SeedAccountDef {
  role: 'FINANCIAL_ANALYST' | 'USER';
  fullName: string;
  username: string;
  email: string;
  designation?: string;
  country?: string;
  currency: string;
  status: 'ACTIVE' | 'DEACTIVATED';
}

const SYNTHETIC_ANALYSTS: SeedAccountDef[] = [
  { role: 'FINANCIAL_ANALYST', fullName: 'Meera Sundaram', username: 'meera.sundaram', email: 'meera.sundaram@kanakku-analyst.example', designation: 'Senior Fraud & Risk Analyst', country: 'India', currency: 'INR', status: 'ACTIVE' },
  { role: 'FINANCIAL_ANALYST', fullName: 'Daniel Okafor', username: 'daniel.okafor', email: 'daniel.okafor@kanakku-analyst.example', designation: 'Cross-Border Compliance Specialist', country: 'United Kingdom', currency: 'GBP', status: 'ACTIVE' },
  { role: 'FINANCIAL_ANALYST', fullName: 'Hannah Lindqvist', username: 'hannah.lindqvist', email: 'hannah.lindqvist@kanakku-analyst.example', designation: 'Quantitative Transaction Reviewer', country: 'Germany', currency: 'EUR', status: 'ACTIVE' },
  { role: 'FINANCIAL_ANALYST', fullName: 'Rajeshwari Nair', username: 'rajeshwari.nair', email: 'rajeshwari.nair@kanakku-analyst.example', designation: 'Anomaly Escalation Lead', country: 'Singapore', currency: 'SGD', status: 'ACTIVE' },
  { role: 'FINANCIAL_ANALYST', fullName: 'Tomasz Zielinski', username: 'tomasz.zielinski', email: 'tomasz.zielinski@kanakku-analyst.example', designation: 'Treasury Surveillance Analyst', country: 'United States', currency: 'USD', status: 'ACTIVE' },
];

const SYNTHETIC_USERS: SeedAccountDef[] = [
  { role: 'USER', fullName: 'Aarav Menon', username: 'aarav.menon', email: 'aarav.menon@kanakku-user.example', country: 'India', currency: 'INR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Priya Deshmukh', username: 'priya.deshmukh', email: 'priya.deshmukh@kanakku-user.example', country: 'India', currency: 'INR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Karthik Subramanian', username: 'karthik.subramanian', email: 'karthik.subramanian@kanakku-user.example', country: 'India', currency: 'INR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Ananya Chatterjee', username: 'ananya.chatterjee', email: 'ananya.chatterjee@kanakku-user.example', country: 'India', currency: 'INR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Rohan Kulkarni', username: 'rohan.kulkarni', email: 'rohan.kulkarni@kanakku-user.example', country: 'India', currency: 'INR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Sneha Krishnan', username: 'sneha.krishnan', email: 'sneha.krishnan@kanakku-user.example', country: 'India', currency: 'INR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Vikramaditya Rao', username: 'vikramaditya.rao', email: 'vikramaditya.rao@kanakku-user.example', country: 'India', currency: 'INR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Neha Sharma', username: 'neha.sharma', email: 'neha.sharma@kanakku-user.example', country: 'India', currency: 'INR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Claire Bennett', username: 'claire.bennett', email: 'claire.bennett@kanakku-user.example', country: 'United Kingdom', currency: 'GBP', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Oliver Grant', username: 'oliver.grant', email: 'oliver.grant@kanakku-user.example', country: 'United Kingdom', currency: 'GBP', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Amelie Laurent', username: 'amelie.laurent', email: 'amelie.laurent@kanakku-user.example', country: 'France', currency: 'EUR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Lukas Weber', username: 'lukas.weber', email: 'lukas.weber@kanakku-user.example', country: 'Germany', currency: 'EUR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Sofia Conti', username: 'sofia.conti', email: 'sofia.conti@kanakku-user.example', country: 'Italy', currency: 'EUR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Marcus Chen', username: 'marcus.chen', email: 'marcus.chen@kanakku-user.example', country: 'Singapore', currency: 'SGD', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Wei Ling Tan', username: 'weiling.tan', email: 'weiling.tan@kanakku-user.example', country: 'Singapore', currency: 'SGD', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Arjun Patel', username: 'arjun.patel', email: 'arjun.patel@kanakku-user.example', country: 'United States', currency: 'USD', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Maya Brooks', username: 'maya.brooks', email: 'maya.brooks@kanakku-user.example', country: 'United States', currency: 'USD', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Ethan Alvarez', username: 'ethan.alvarez', email: 'ethan.alvarez@kanakku-user.example', country: 'United States', currency: 'USD', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Zara Al-Mansoor', username: 'zara.almansoor', email: 'zara.almansoor@kanakku-user.example', country: 'UAE', currency: 'AED', status: 'ACTIVE' },
  { role: 'USER', fullName: 'David Kim', username: 'david.kim', email: 'david.kim@kanakku-user.example', country: 'Canada', currency: 'CAD', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Nadia Rahman', username: 'nadia.rahman', email: 'nadia.rahman@kanakku-user.example', country: 'Singapore', currency: 'SGD', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Siddharth Verma', username: 'siddharth.verma', email: 'siddharth.verma@kanakku-user.example', country: 'India', currency: 'INR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Divya Balaji', username: 'divya.balaji', email: 'divya.balaji@kanakku-user.example', country: 'India', currency: 'INR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Liam Gallagher', username: 'liam.gallagher', email: 'liam.gallagher@kanakku-user.example', country: 'United Kingdom', currency: 'GBP', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Elena Morales', username: 'elena.morales', email: 'elena.morales@kanakku-user.example', country: 'Spain', currency: 'EUR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Noah Fischer', username: 'noah.fischer', email: 'noah.fischer@kanakku-user.example', country: 'Germany', currency: 'EUR', status: 'DEACTIVATED' },
  { role: 'USER', fullName: 'Kavya Iyer', username: 'kavya.iyer', email: 'kavya.iyer@kanakku-user.example', country: 'India', currency: 'INR', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Samuel Mensah', username: 'samuel.mensah', email: 'samuel.mensah@kanakku-user.example', country: 'United Kingdom', currency: 'GBP', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Chloe Martin', username: 'chloe.martin', email: 'chloe.martin@kanakku-user.example', country: 'Australia', currency: 'AUD', status: 'ACTIVE' },
  { role: 'USER', fullName: 'Ishaan Gupta', username: 'ishaan.gupta', email: 'ishaan.gupta@kanakku-user.example', country: 'India', currency: 'INR', status: 'DEACTIVATED' },
];

const CURRENCY_SCALE: Record<string, number> = {
  INR: 1,
  USD: 0.012,
  EUR: 0.011,
  GBP: 0.0095,
  SGD: 0.016,
  AED: 0.044,
  CAD: 0.0165,
  AUD: 0.0185,
};

function roundCurrency(inrBase: number, currency: string): number {
  const scale = CURRENCY_SCALE[currency] ?? 1;
  return Math.max(10, Math.round(inrBase * scale * 100) / 100);
}

function daysAgoIso(days: number, hourOffset = 10): string {
  const d = new Date(Date.now() - days * 86_400_000);
  d.setUTCHours(hourOffset, (days * 17) % 60, 0, 0);
  return d.toISOString();
}

export interface SeedResult {
  createdAccounts: number;
  skippedAccounts: number;
  createdTransactions: number;
  createdBudgets: number;
  createdGoals: number;
  createdAlerts: number;
  createdInvestigations: number;
  createdAuditLogs: number;
  credentialsPath?: string;
}

export async function seedSyntheticDevelopmentData(
  db: KanakkuDatabase,
  options?: { writeCredentialsFile?: boolean; credentialsPath?: string }
): Promise<SeedResult> {
  const writeCreds = options?.writeCredentialsFile ?? true;
  const credsFile = options?.credentialsPath ?? path.resolve(process.cwd(), 'database/.synthetic_seed_credentials.json');

  const allDefs = [...SYNTHETIC_ANALYSTS, ...SYNTHETIC_USERS];
  const result: SeedResult = {
    createdAccounts: 0,
    skippedAccounts: 0,
    createdTransactions: 0,
    createdBudgets: 0,
    createdGoals: 0,
    createdAlerts: 0,
    createdInvestigations: 0,
    createdAuditLogs: 0,
  };

  let savedCreds: Array<{ role: string; fullName: string; username: string; email: string; password: string }> = [];
  if (writeCreds && fs.existsSync(credsFile)) {
    try {
      savedCreds = JSON.parse(fs.readFileSync(credsFile, 'utf-8'));
    } catch {
      savedCreds = [];
    }
  }

  const analystIds: string[] = [];
  const seededUserIds: Array<{ id: string; def: SeedAccountDef }> = [];

  for (let i = 0; i < allDefs.length; i += 1) {
    const def = allDefs[i];
    const existing = await db.query<{ id: string; is_synthetic: number | boolean }>(
      'SELECT id, is_synthetic FROM accounts WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2)',
      [def.email, def.username]
    );

    if (existing.rows.length > 0) {
      result.skippedAccounts += 1;
      const existingId = existing.rows[0].id;
      const isSynth = existing.rows[0].is_synthetic === true || existing.rows[0].is_synthetic === 1;
      if (isSynth) {
        if (def.role === 'FINANCIAL_ANALYST') analystIds.push(existingId);
        else seededUserIds.push({ id: existingId, def });
      }
      continue;
    }

    const accountId = newId(def.role === 'FINANCIAL_ANALYST' ? 'ana' : 'usr');
    const rawPassword = generateSecureInitialPassword();
    const { hash, salt } = await hashPasswordAsync(rawPassword);
    const createdAt = daysAgoIso(110 - (i * 2) % 90, 9);
    const lastLoginAt = def.status === 'ACTIVE' ? daysAgoIso((i * 3) % 18, 14) : daysAgoIso(45, 11);

    await db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO accounts (
          id, role_code, email, username, password_hash, password_salt, status,
          is_initial_setup_account, is_synthetic, created_by_account_id, last_login_at, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, TRUE, NULL, $8, $9, $9)`,
        [accountId, def.role, def.email, def.username, hash, salt, def.status, lastLoginAt, createdAt]
      );

      await tx.execute(
        `INSERT INTO user_profiles (account_id, full_name, designation, country, preferred_currency, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $6)`,
        [accountId, def.fullName, def.designation ?? null, def.country ?? null, def.currency, createdAt]
      );

      await tx.execute(
        `INSERT INTO audit_logs (id, actor_account_id, actor_role, action, target_type, target_id, outcome, details, ip_address, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'SUCCESS', $7, '127.0.0.1', $8)`,
        [
          newId('aud'),
          accountId,
          def.role,
          'ACCOUNT_CREATED',
          'ACCOUNT',
          accountId,
          `Development account provisioned (${def.role}).`,
          createdAt,
        ]
      );
      result.createdAuditLogs += 1;

      if (def.status === 'ACTIVE') {
        await tx.execute(
          `INSERT INTO audit_logs (id, actor_account_id, actor_role, action, target_type, target_id, outcome, details, ip_address, created_at)
           VALUES ($1, $2, $3, 'LOGIN_SUCCESS', 'SESSION', $4, 'SUCCESS', $5, '127.0.0.1', $6)`,
          [newId('aud'), accountId, def.role, newId('ses'), `${def.role} signed in.`, lastLoginAt]
        );
        result.createdAuditLogs += 1;
      }
    });

    result.createdAccounts += 1;
    if (def.role === 'FINANCIAL_ANALYST') analystIds.push(accountId);
    else seededUserIds.push({ id: accountId, def });

    savedCreds.push({
      role: def.role,
      fullName: def.fullName,
      username: def.username,
      email: def.email,
      password: rawPassword,
    });
  }

  // Seed multi-currency transactions, budgets, goals & anomaly alerts for synthetic personal accounts
  const recurringTemplates = [
    { type: 'INCOME', merchant: 'Horizon Tech Payroll', category: 'Salary', desc: 'Monthly salary credit', base: 112000 },
    { type: 'EXPENSE', merchant: 'Apex Metro Residences', category: 'Housing', desc: 'Monthly rent payment', base: 28000 },
    { type: 'EXPENSE', merchant: 'City Power Utility', category: 'Utilities', desc: 'Electricity & broadband', base: 4200 },
    { type: 'EXPENSE', merchant: 'GreenBasket Market', category: 'Food', desc: 'Weekly groceries', base: 6400 },
    { type: 'EXPENSE', merchant: 'TransitLink Pass', category: 'Travel', desc: 'Commute & rail pass', base: 3100 },
    { type: 'EXPENSE', merchant: 'StreamGrid Media', category: 'Entertainment', desc: 'Monthly subscription', base: 1199 },
  ];

  const currentMonth = new Date().toISOString().slice(0, 7);

  for (let uIdx = 0; uIdx < seededUserIds.length; uIdx += 1) {
    const { id: userId, def } = seededUserIds[uIdx];
    const txCountRes = await db.query<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM transactions WHERE account_id = $1',
      [userId]
    );
    if (Number(txCountRes.rows[0]?.cnt ?? 0) > 0) continue;

    // Seed 6–8 historical entries per synthetic user (~210+ total)
    const txTemplates = uIdx < 12 ? recurringTemplates : recurringTemplates.slice(0, 5);
    const createdTxIds: Array<{ id: string; risk: number; reason: string; severity: 'LOW' | 'MEDIUM' | 'HIGH' }> = [];

    for (let tIdx = 0; tIdx < txTemplates.length; tIdx += 1) {
      const tpl = txTemplates[tIdx];
      const txId = newId('tx');
      const amt = roundCurrency(tpl.base * (0.9 + ((uIdx + tIdx) % 5) * 0.08), def.currency);
      const occurredAt = daysAgoIso(3 + tIdx * 14 + (uIdx % 7), 10 + (tIdx % 8));
      await db.execute(
        `INSERT INTO transactions (
          id, account_id, tx_type, amount, currency, category, is_manual_category,
          merchant, description, occurred_at, source, risk_score, is_synthetic, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7, $8, $9, $10, $11, TRUE, $9, $9)`,
        [
          txId,
          userId,
          tpl.type,
          amt,
          def.currency,
          tpl.category,
          tpl.merchant,
          tpl.desc,
          occurredAt,
          tIdx % 3 === 0 ? 'CSV' : 'MANUAL',
          8 + ((uIdx + tIdx) % 12),
        ]
      );
      result.createdTransactions += 1;
    }

    // Add realistic unusual spike / duplicate anomaly cases for the first 8 accounts
    if (uIdx < 8) {
      const spikeId = newId('tx');
      const spikeAmt = roundCurrency(94000 + uIdx * 14000, def.currency);
      const spikeDate = daysAgoIso(2 + uIdx, 2);
      const severity: 'MEDIUM' | 'HIGH' = uIdx < 4 ? 'HIGH' : 'MEDIUM';
      const riskScore = uIdx < 4 ? 84 + uIdx * 3 : 62 + uIdx * 2;
      const reason = uIdx % 2 === 0
        ? 'Unusually large late-night overseas wire deviating significantly from baseline spending.'
        : 'Rapid high-value purchase burst from an unverified merchant.';

      await db.execute(
        `INSERT INTO transactions (
          id, account_id, tx_type, amount, currency, category, is_manual_category,
          merchant, description, occurred_at, source, risk_score, is_synthetic, created_at, updated_at
        ) VALUES ($1, $2, 'EXPENSE', $3, $4, 'Shopping', FALSE, $5, $6, $7, 'MANUAL', $8, TRUE, $7, $7)`,
        [
          spikeId,
          userId,
          spikeAmt,
          def.currency,
          uIdx % 2 === 0 ? 'Global Wire Remit' : 'Apex Luxury Exchange',
          'Cross-border expedited settlement',
          spikeDate,
          riskScore,
        ]
      );
      result.createdTransactions += 1;
      createdTxIds.push({ id: spikeId, risk: riskScore, reason, severity });

      // Duplicate payment burst on first 3 users
      if (uIdx < 3) {
        const dupAmt = roundCurrency(18500, def.currency);
        const dupDate = daysAgoIso(1, 22);
        const dupId = newId('tx');
        await db.execute(
          `INSERT INTO transactions (
            id, account_id, tx_type, amount, currency, category, is_manual_category,
            merchant, description, occurred_at, source, risk_score, is_synthetic, created_at, updated_at
          ) VALUES ($1, $2, 'EXPENSE', $3, $4, 'Travel', FALSE, 'SkyWing Air', 'Repeat charge within short window', $5, 'CSV', 71, TRUE, $5, $5)`,
          [dupId, userId, dupAmt, def.currency, dupDate]
        );
        result.createdTransactions += 1;
        createdTxIds.push({
          id: dupId,
          risk: 71,
          reason: 'Duplicate merchant amount detected within a compressed timeframe.',
          severity: 'MEDIUM',
        });
      }
    }

    // Alerts + Analyst investigations
    for (let aIdx = 0; aIdx < createdTxIds.length; aIdx += 1) {
      const flagged = createdTxIds[aIdx];
      const alertId = newId('alt');
      const statuses = ['OPEN', 'REVIEWING', 'CLEARED', 'ESCALATED'] as const;
      const status = statuses[(uIdx + aIdx) % statuses.length];
      await db.execute(
        `INSERT INTO suspicious_activity_alerts (
          id, transaction_id, account_id, risk_score, severity, reason, signals_json, status, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
        [
          alertId,
          flagged.id,
          userId,
          flagged.risk,
          flagged.severity,
          flagged.reason,
          JSON.stringify([
            { label: 'Amount Deviation', weight: 38 },
            { label: 'Timing Variance', weight: 22 },
          ]),
          status,
          daysAgoIso(1 + aIdx, 12),
        ]
      );
      result.createdAlerts += 1;

      if (status !== 'OPEN' && analystIds.length > 0) {
        const analystId = analystIds[uIdx % analystIds.length];
        await db.execute(
          `INSERT INTO investigations (id, alert_id, analyst_account_id, outcome, notes, created_at)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            newId('inv'),
            alertId,
            analystId,
            status,
            status === 'CLEARED'
              ? 'Verified directly with account holder; scheduled travel/settlement confirmed.'
              : 'Escalated for extended counterparty verification.',
            daysAgoIso(0, 16),
          ]
        );
        result.createdInvestigations += 1;

        await db.execute(
          `INSERT INTO audit_logs (id, actor_account_id, actor_role, action, target_type, target_id, outcome, details, ip_address, created_at)
           VALUES ($1, $2, 'FINANCIAL_ANALYST', 'INVESTIGATION_RECORDED', 'ALERT', $3, 'SUCCESS', $4, '127.0.0.1', $5)`,
          [newId('aud'), analystId, alertId, `Updated alert status to ${status}.`, daysAgoIso(0, 16)]
        );
        result.createdAuditLogs += 1;
      }
    }

    // Budgets & goals for first 12 users
    if (uIdx < 12) {
      for (const [cat, baseLimit] of [['Food', 12000], ['Travel', 10000]] as const) {
        await db.execute(
          `INSERT INTO budgets (id, account_id, category, monthly_limit, currency, period_month)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (account_id, category, period_month) DO NOTHING`,
          [newId('bdg'), userId, cat, roundCurrency(baseLimit, def.currency), def.currency, currentMonth]
        );
        result.createdBudgets += 1;
      }

      const targetDate = new Date(Date.now() + 180 * 86_400_000).toISOString().slice(0, 10);
      await db.execute(
        `INSERT INTO savings_goals (id, account_id, title, target_amount, current_amount, currency, target_date, status)
         VALUES ($1, $2, 'Emergency Reserve Fund', $3, $4, $5, $6, 'ACTIVE')`,
        [
          newId('gol'),
          userId,
          roundCurrency(250000, def.currency),
          roundCurrency(85000 + uIdx * 8000, def.currency),
          def.currency,
          targetDate,
        ]
      );
      result.createdGoals += 1;
    }
  }

  if (writeCreds && savedCreds.length > 0) {
    const dir = path.dirname(credsFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(credsFile, JSON.stringify(savedCreds, null, 2), { encoding: 'utf-8', mode: 0o600 });
    result.credentialsPath = credsFile;
  }

  return result;
}

export async function removeSyntheticDevelopmentData(db: KanakkuDatabase): Promise<{ removedAccounts: number; removedTransactions: number }> {
  const txRes = await db.execute('DELETE FROM transactions WHERE is_synthetic = TRUE');
  const accRes = await db.execute('DELETE FROM accounts WHERE is_synthetic = TRUE AND is_initial_setup_account = FALSE');
  return {
    removedAccounts: accRes.rowCount,
    removedTransactions: txRes.rowCount,
  };
}

// Allow direct CLI execution: npx tsx database/seed/seed_synthetic_accounts.ts [--remove]
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve('database/seed/seed_synthetic_accounts.ts');
if (isMain) {
  (async () => {
    const db = createDatabase();
    await db.init();
    try {
      if (process.argv.includes('--remove')) {
        const removed = await removeSyntheticDevelopmentData(db);
        const credsFile = path.resolve(process.cwd(), 'database/.synthetic_seed_credentials.json');
        if (fs.existsSync(credsFile)) fs.unlinkSync(credsFile);
        console.log('Removed synthetic development records:', removed);
      } else {
        const summary = await seedSyntheticDevelopmentData(db);
        console.log('Seeded synthetic development records:', {
          createdAccounts: summary.createdAccounts,
          skippedAccounts: summary.skippedAccounts,
          createdTransactions: summary.createdTransactions,
          createdBudgets: summary.createdBudgets,
          createdGoals: summary.createdGoals,
          createdAlerts: summary.createdAlerts,
          createdInvestigations: summary.createdInvestigations,
          createdAuditLogs: summary.createdAuditLogs,
          credentialsSavedToGitIgnoredFile: Boolean(summary.credentialsPath),
        });
      }
    } finally {
      await db.close();
    }
  })().catch((err) => {
    console.error('Synthetic seed failed:', err);
    process.exit(1);
  });
}
