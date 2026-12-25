import { Router, type Request, type Response } from 'express';
import type { KanakkuDatabase } from '../../database/db.ts';
import { recordAuditLog, requireAuth, requireRole } from '../middleware/auth.ts';
import { newId } from '../security/crypto.ts';
import { ALLOWED_CURRENCIES, sanitizeText, validateTransactionInput } from '../security/validation.ts';
import {
  analyzeTransaction,
  analyzeTransactionBatch,
  generateInsightsAndForecast,
} from '../services/intelligenceService.ts';
import type { AlertRow, TransactionRow } from '../types.ts';

async function getConfigThresholds(db: KanakkuDatabase) {
  const { rows } = await db.query<{ config_key: string; config_value: string }>(
    `SELECT config_key, config_value FROM platform_config`
  );
  const map: Record<string, string> = {};
  for (const r of rows) map[r.config_key] = r.config_value;
  return {
    alertThreshold: Number(map.risk_alert_threshold ?? 55),
    highThreshold: Number(map.high_risk_threshold ?? 78),
    csvMaxRows: Number(map.csv_max_rows ?? 500),
    aiEnabled: map.ai_insights_enabled !== 'false',
  };
}

function parseCsvLines(csvText: string): Array<Record<string, string>> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitRow = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitRow(lines[i]);
    if (cols.length < 2) continue;
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    rows.push(obj);
  }
  return rows;
}

export function createUserRouter(db: KanakkuDatabase): Router {
  const router = Router();
  const intelCache = new Map<string, { expiresAt: number; payload: unknown }>();
  const invalidateIntel = (accountId: string) => {
    intelCache.delete(accountId);
  };
  router.use(requireAuth(db), requireRole(db, 'USER'));

  router.get('/overview', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    try {
      const [profileRes, txRes, budgetRes, goalRes, alertRes] = await Promise.all([
        db.query<{ preferred_currency: string; country: string; full_name: string }>(
          `SELECT preferred_currency, country, full_name FROM user_profiles WHERE account_id = $1`,
          [accountId]
        ),
        db.query<TransactionRow>(
          `SELECT * FROM transactions WHERE account_id = $1 ORDER BY occurred_at DESC`,
          [accountId]
        ),
        db.query<{ id: string; category: string; monthly_limit: number; currency: string; period_month: string }>(
          `SELECT * FROM budgets WHERE account_id = $1 ORDER BY period_month DESC`,
          [accountId]
        ),
        db.query<{ id: string; title: string; target_amount: number; current_amount: number; currency: string; target_date: string; status: string }>(
          `SELECT * FROM savings_goals WHERE account_id = $1 ORDER BY created_at DESC`,
          [accountId]
        ),
        db.query<AlertRow>(
          `SELECT * FROM suspicious_activity_alerts WHERE account_id = $1 ORDER BY created_at DESC`,
          [accountId]
        ),
      ]);

      const txs = txRes.rows;
      let totalIncome = 0;
      let totalExpense = 0;
      const categoryTotals: Record<string, number> = {};
      const monthlyMap: Record<string, { month: string; income: number; expense: number }> = {};

      for (const tx of txs) {
        const amt = Number(tx.amount);
        const month = String(tx.occurred_at).slice(0, 7);
        if (!monthlyMap[month]) monthlyMap[month] = { month, income: 0, expense: 0 };
        if (tx.tx_type === 'INCOME') {
          totalIncome += amt;
          monthlyMap[month].income += amt;
        } else {
          totalExpense += amt;
          monthlyMap[month].expense += amt;
          categoryTotals[tx.category] = (categoryTotals[tx.category] ?? 0) + amt;
        }
      }

      const categoryBreakdown = Object.entries(categoryTotals)
        .map(([category, total]) => ({ category, total: Math.round(total * 100) / 100 }))
        .sort((a, b) => b.total - a.total);

      const monthlySeries = Object.values(monthlyMap).sort((a, b) => a.month.localeCompare(b.month));

      res.json({
        currency: profileRes.rows[0]?.preferred_currency ?? 'INR',
        summary: {
          totalIncome: Math.round(totalIncome * 100) / 100,
          totalExpense: Math.round(totalExpense * 100) / 100,
          netBalance: Math.round((totalIncome - totalExpense) * 100) / 100,
          savingsRate: totalIncome > 0 ? Math.round(((totalIncome - totalExpense) / totalIncome) * 1000) / 10 : 0,
          transactionCount: txs.length,
          openAlertsCount: alertRes.rows.filter((a) => ['OPEN', 'REVIEWING', 'ESCALATED'].includes(a.status)).length,
        },
        categoryBreakdown,
        monthlySeries,
        recentTransactions: txs.slice(0, 10),
        budgets: budgetRes.rows,
        goals: goalRes.rows,
        alerts: alertRes.rows,
      });
    } catch {
      res.status(500).json({ error: 'Unable to load personal financial overview.' });
    }
  });

  router.get('/transactions', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    try {
      const { rows } = await db.query<TransactionRow>(
        `SELECT * FROM transactions WHERE account_id = $1 ORDER BY occurred_at DESC`,
        [accountId]
      );
      res.json({ transactions: rows });
    } catch {
      res.status(500).json({ error: 'Unable to load transactions.' });
    }
  });

  router.post('/transactions', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    try {
      const profRes = await db.query<{ preferred_currency: string }>(
        `SELECT preferred_currency FROM user_profiles WHERE account_id = $1`,
        [accountId]
      );
      const defaultCurrency = profRes.rows[0]?.preferred_currency ?? 'INR';
      const parsed = validateTransactionInput(req.body ?? {}, defaultCurrency);
      if (parsed.ok === false) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      const data = parsed.data;
      const cfg = await getConfigThresholds(db);
      const { rows: history } = await db.query<TransactionRow>(
        `SELECT * FROM transactions WHERE account_id = $1 ORDER BY occurred_at DESC LIMIT 250`,
        [accountId]
      );

      const txId = newId('tx');
      const analysis = await analyzeTransaction({
        transaction: {
          id: txId,
          tx_type: data.txType,
          amount: data.amount,
          category: data.category,
          is_manual_category: data.isManualCategory,
          merchant: data.merchant,
          description: data.description,
          occurred_at: data.occurredAt,
        },
        history: history as unknown as Record<string, unknown>[],
        alertThreshold: cfg.alertThreshold,
        highThreshold: cfg.highThreshold,
      });

      const resolvedCategory = data.isManualCategory && data.category ? data.category : analysis.categorization.category;
      const now = new Date().toISOString();

      await db.transaction(async (tx) => {
        await tx.execute(
          `INSERT INTO transactions (id, account_id, tx_type, amount, currency, category, is_manual_category, merchant, description, occurred_at, source, risk_score, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13)`,
          [
            txId,
            accountId,
            data.txType,
            data.amount,
            data.currency,
            resolvedCategory,
            data.isManualCategory,
            data.merchant,
            data.description,
            data.occurredAt,
            'MANUAL',
            analysis.risk.risk_score,
            now,
          ]
        );

        if (analysis.risk.flagged) {
          await tx.execute(
            `INSERT INTO suspicious_activity_alerts (id, transaction_id, account_id, risk_score, severity, reason, signals_json, status, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
            [
              newId('alt'),
              txId,
              accountId,
              analysis.risk.risk_score,
              analysis.risk.severity,
              analysis.risk.reason,
              JSON.stringify(analysis.risk.signals),
              'OPEN',
              now,
            ]
          );
        }
      });

      const { rows: createdRows } = await db.query<TransactionRow>(
        `SELECT * FROM transactions WHERE id = $1 AND account_id = $2`,
        [txId, accountId]
      );

      invalidateIntel(accountId);
      await recordAuditLog(db, {
        actorAccountId: accountId,
        actorRole: 'USER',
        action: 'TRANSACTION_CREATED',
        targetType: 'TRANSACTION',
        targetId: txId,
        outcome: 'SUCCESS',
        details: `Added ${data.txType} transaction (${data.currency} ${data.amount}) at ${data.merchant}.`,
        ipAddress: req.ip ?? null,
      });

      res.status(201).json({
        transaction: createdRows[0],
        intelligence: analysis,
      });
    } catch {
      res.status(500).json({ error: 'Unable to save transaction.' });
    }
  });

  router.patch('/transactions/:id', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    const txId = sanitizeText(req.params.id, 80);
    const category = sanitizeText(req.body?.category, 64);

    if (!category) {
      res.status(400).json({ error: 'Category is required.' });
      return;
    }

    try {
      const existing = await db.query<TransactionRow>(
        `SELECT * FROM transactions WHERE id = $1 AND account_id = $2`,
        [txId, accountId]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: 'Transaction not found.' });
        return;
      }

      await db.execute(
        `UPDATE transactions SET category = $1, is_manual_category = $2, updated_at = $3 WHERE id = $4 AND account_id = $5`,
        [category, true, new Date().toISOString(), txId, accountId]
      );

      const updated = await db.query<TransactionRow>(
        `SELECT * FROM transactions WHERE id = $1 AND account_id = $2`,
        [txId, accountId]
      );
      invalidateIntel(accountId);
      await recordAuditLog(db, {
        actorAccountId: accountId,
        actorRole: 'USER',
        action: 'CATEGORY_OVERRIDDEN',
        targetType: 'TRANSACTION',
        targetId: txId,
        outcome: 'SUCCESS',
        details: `Overrode transaction category to ${category}.`,
        ipAddress: req.ip ?? null,
      });
      res.json({ transaction: updated.rows[0] });
    } catch {
      res.status(500).json({ error: 'Unable to update transaction category.' });
    }
  });

  router.delete('/transactions/:id', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    const txId = sanitizeText(req.params.id, 80);
    try {
      const result = await db.execute(
        `DELETE FROM transactions WHERE id = $1 AND account_id = $2`,
        [txId, accountId]
      );
      if (result.rowCount === 0) {
        res.status(404).json({ error: 'Transaction not found.' });
        return;
      }
      invalidateIntel(accountId);
      await recordAuditLog(db, {
        actorAccountId: accountId,
        actorRole: 'USER',
        action: 'TRANSACTION_DELETED',
        targetType: 'TRANSACTION',
        targetId: txId,
        outcome: 'SUCCESS',
        details: 'Deleted transaction record from personal ledger.',
        ipAddress: req.ip ?? null,
      });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to delete transaction.' });
    }
  });

  router.post('/transactions/import-csv', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    const csvText = typeof req.body?.csvText === 'string' ? req.body.csvText : '';
    if (!csvText.trim()) {
      res.status(400).json({ error: 'CSV content is empty.' });
      return;
    }

    try {
      const cfg = await getConfigThresholds(db);
      const rawRows = parseCsvLines(csvText);
      if (rawRows.length === 0) {
        res.status(400).json({ error: 'CSV must include a header row and at least one transaction row.' });
        return;
      }
      if (rawRows.length > cfg.csvMaxRows) {
        res.status(400).json({ error: `CSV exceeds maximum row limit of ${cfg.csvMaxRows}.` });
        return;
      }

      const profRes = await db.query<{ preferred_currency: string }>(
        `SELECT preferred_currency FROM user_profiles WHERE account_id = $1`,
        [accountId]
      );
      const defaultCurrency = profRes.rows[0]?.preferred_currency ?? 'INR';

      const validItems: Array<{
        id: string;
        txType: 'INCOME' | 'EXPENSE';
        amount: number;
        currency: string;
        category?: string;
        isManualCategory: boolean;
        merchant: string;
        description: string;
        occurredAt: string;
      }> = [];
      const errors: string[] = [];

      rawRows.forEach((row, index) => {
        const candidate = {
          txType: row.type || row.tx_type || 'EXPENSE',
          amount: row.amount,
          currency: row.currency || defaultCurrency,
          category: row.category || '',
          merchant: row.merchant || row.payee || row.title || '',
          description: row.description || row.notes || '',
          occurredAt: row.date || row.occurred_at || row.timestamp || new Date().toISOString(),
        };
        const check = validateTransactionInput(candidate, defaultCurrency);
        if (check.ok === false) {
          errors.push(`Row ${index + 2}: ${check.error}`);
        } else {
          validItems.push({ id: newId('tx'), ...check.data });
        }
      });

      if (validItems.length === 0) {
        res.status(400).json({ error: errors[0] ?? 'No valid transaction rows found in CSV.' });
        return;
      }

      const { rows: history } = await db.query<TransactionRow>(
        `SELECT * FROM transactions WHERE account_id = $1 ORDER BY occurred_at DESC LIMIT 250`,
        [accountId]
      );

      const batchAnalysis = await analyzeTransactionBatch({
        transactions: validItems.map((item) => ({
          id: item.id,
          tx_type: item.txType,
          amount: item.amount,
          category: item.category,
          is_manual_category: item.isManualCategory,
          merchant: item.merchant,
          description: item.description,
          occurred_at: item.occurredAt,
        })),
        history: history as unknown as Record<string, unknown>[],
        alertThreshold: cfg.alertThreshold,
        highThreshold: cfg.highThreshold,
      });

      const analysisMap = new Map(batchAnalysis.results.map((r) => [r.id, r]));
      const now = new Date().toISOString();
      let flaggedCount = 0;

      await db.transaction(async (tx) => {
        for (const item of validItems) {
          const analysis = analysisMap.get(item.id);
          const category = item.isManualCategory && item.category
            ? item.category
            : analysis?.categorization.category ?? 'Others';
          const riskScore = analysis?.risk.risk_score ?? 0;

          await tx.execute(
            `INSERT INTO transactions (id, account_id, tx_type, amount, currency, category, is_manual_category, merchant, description, occurred_at, source, risk_score, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13)`,
            [
              item.id,
              accountId,
              item.txType,
              item.amount,
              item.currency,
              category,
              item.isManualCategory,
              item.merchant,
              item.description,
              item.occurredAt,
              'CSV',
              riskScore,
              now,
            ]
          );

          if (analysis?.risk.flagged) {
            flaggedCount++;
            await tx.execute(
              `INSERT INTO suspicious_activity_alerts (id, transaction_id, account_id, risk_score, severity, reason, signals_json, status, created_at, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
              [
                newId('alt'),
                item.id,
                accountId,
                analysis.risk.risk_score,
                analysis.risk.severity,
                analysis.risk.reason,
                JSON.stringify(analysis.risk.signals),
                'OPEN',
                now,
              ]
            );
          }
        }
      });

      await recordAuditLog(db, {
        actorAccountId: accountId,
        actorRole: 'USER',
        action: 'CSV_IMPORT',
        targetType: 'TRANSACTIONS',
        targetId: accountId,
        outcome: 'SUCCESS',
        details: `Imported ${validItems.length} CSV rows (${errors.length} skipped, ${flaggedCount} alerts).`,
        ipAddress: req.ip ?? null,
      });

      invalidateIntel(accountId);
      res.status(201).json({
        importedCount: validItems.length,
        skippedCount: errors.length,
        flaggedCount,
        errors: errors.slice(0, 10),
      });
    } catch {
      res.status(500).json({ error: 'Unable to import CSV transactions.' });
    }
  });

  router.get('/categories', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    try {
      const { rows } = await db.query<{ id: string; name: string; kind: string; is_system: number | boolean }>(
        `SELECT id, name, kind, is_system FROM expense_categories WHERE is_system = $1 OR account_id = $2 ORDER BY is_system DESC, name ASC`,
        [true, accountId]
      );
      res.json({ categories: rows });
    } catch {
      res.status(500).json({ error: 'Unable to load categories.' });
    }
  });

  router.post('/categories', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    const name = sanitizeText(req.body?.name, 64);
    const kind = sanitizeText(req.body?.kind || 'EXPENSE', 16).toUpperCase();
    if (name.length < 2 || !['INCOME', 'EXPENSE', 'BOTH'].includes(kind)) {
      res.status(400).json({ error: 'Valid category name and kind are required.' });
      return;
    }

    try {
      const existing = await db.query<{ id: string }>(
        `SELECT id FROM expense_categories WHERE LOWER(name) = $1 AND (is_system = $2 OR account_id = $3)`,
        [name.toLowerCase(), true, accountId]
      );
      if (existing.rows.length > 0) {
        res.status(409).json({ error: 'This category already exists.' });
        return;
      }

      const id = newId('cat');
      await db.execute(
        `INSERT INTO expense_categories (id, account_id, name, kind, is_system) VALUES ($1, $2, $3, $4, $5)`,
        [id, accountId, name, kind, false]
      );
      res.status(201).json({ category: { id, name, kind, is_system: false } });
    } catch {
      res.status(500).json({ error: 'Unable to create custom category.' });
    }
  });

  router.get('/budgets', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    try {
      const { rows } = await db.query(
        `SELECT * FROM budgets WHERE account_id = $1 ORDER BY period_month DESC, category ASC`,
        [accountId]
      );
      res.json({ budgets: rows });
    } catch {
      res.status(500).json({ error: 'Unable to load budgets.' });
    }
  });

  router.post('/budgets', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    const category = sanitizeText(req.body?.category, 64);
    const monthlyLimit = Number(req.body?.monthlyLimit);
    const currency = sanitizeText(req.body?.currency || 'INR', 12).toUpperCase();
    const periodMonth = sanitizeText(req.body?.periodMonth, 16) || new Date().toISOString().slice(0, 7);

    if (!category || !Number.isFinite(monthlyLimit) || monthlyLimit <= 0 || !ALLOWED_CURRENCIES.includes(currency)) {
      res.status(400).json({ error: 'Category, positive monthly limit, and currency are required.' });
      return;
    }

    try {
      const now = new Date().toISOString();
      const existing = await db.query<{ id: string }>(
        `SELECT id FROM budgets WHERE account_id = $1 AND category = $2 AND period_month = $3`,
        [accountId, category, periodMonth]
      );
      if (existing.rows[0]) {
        await db.execute(
          `UPDATE budgets SET monthly_limit = $1, currency = $2, updated_at = $3 WHERE id = $4 AND account_id = $5`,
          [monthlyLimit, currency, now, existing.rows[0].id, accountId]
        );
        invalidateIntel(accountId);
        await recordAuditLog(db, {
          actorAccountId: accountId,
          actorRole: 'USER',
          action: 'BUDGET_UPDATED',
          targetType: 'BUDGET',
          targetId: existing.rows[0].id,
          outcome: 'SUCCESS',
          details: `Updated ${category} budget for ${periodMonth} to ${currency} ${monthlyLimit}.`,
          ipAddress: req.ip ?? null,
        });
        res.json({ ok: true, id: existing.rows[0].id });
        return;
      }

      const id = newId('bdg');
      await db.execute(
        `INSERT INTO budgets (id, account_id, category, monthly_limit, currency, period_month, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7)`,
        [id, accountId, category, monthlyLimit, currency, periodMonth, now]
      );
      invalidateIntel(accountId);
      await recordAuditLog(db, {
        actorAccountId: accountId,
        actorRole: 'USER',
        action: 'BUDGET_CREATED',
        targetType: 'BUDGET',
        targetId: id,
        outcome: 'SUCCESS',
        details: `Created ${category} budget for ${periodMonth} (${currency} ${monthlyLimit}).`,
        ipAddress: req.ip ?? null,
      });
      res.status(201).json({ ok: true, id });
    } catch {
      res.status(500).json({ error: 'Unable to save budget.' });
    }
  });

  router.delete('/budgets/:id', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    const id = sanitizeText(req.params.id, 80);
    try {
      const resDel = await db.execute(`DELETE FROM budgets WHERE id = $1 AND account_id = $2`, [id, accountId]);
      if (resDel.rowCount === 0) {
        res.status(404).json({ error: 'Budget not found.' });
        return;
      }
      invalidateIntel(accountId);
      await recordAuditLog(db, {
        actorAccountId: accountId,
        actorRole: 'USER',
        action: 'BUDGET_DELETED',
        targetType: 'BUDGET',
        targetId: id,
        outcome: 'SUCCESS',
        details: 'Removed monthly budget rule.',
        ipAddress: req.ip ?? null,
      });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to remove budget.' });
    }
  });

  router.get('/goals', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    try {
      const { rows } = await db.query(
        `SELECT * FROM savings_goals WHERE account_id = $1 ORDER BY created_at DESC`,
        [accountId]
      );
      res.json({ goals: rows });
    } catch {
      res.status(500).json({ error: 'Unable to load savings goals.' });
    }
  });

  router.post('/goals', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    const title = sanitizeText(req.body?.title, 120);
    const targetAmount = Number(req.body?.targetAmount);
    const currentAmount = Number(req.body?.currentAmount ?? 0);
    const currency = sanitizeText(req.body?.currency || 'INR', 12).toUpperCase();
    const targetDate = sanitizeText(req.body?.targetDate, 40);

    if (title.length < 2 || !Number.isFinite(targetAmount) || targetAmount <= 0 || !Number.isFinite(currentAmount) || currentAmount < 0 || !targetDate) {
      res.status(400).json({ error: 'Valid goal title, target amount, and target date are required.' });
      return;
    }

    try {
      const id = newId('gol');
      const status = currentAmount >= targetAmount ? 'COMPLETED' : 'ACTIVE';
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO savings_goals (id, account_id, title, target_amount, current_amount, currency, target_date, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
        [id, accountId, title, targetAmount, currentAmount, currency, targetDate, status, now]
      );
      await recordAuditLog(db, {
        actorAccountId: accountId,
        actorRole: 'USER',
        action: 'GOAL_CREATED',
        targetType: 'SAVINGS_GOAL',
        targetId: id,
        outcome: 'SUCCESS',
        details: `Created savings goal "${title}" (${currency} ${targetAmount}).`,
        ipAddress: req.ip ?? null,
      });
      res.status(201).json({ ok: true, id });
    } catch {
      res.status(500).json({ error: 'Unable to create savings goal.' });
    }
  });

  router.patch('/goals/:id', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    const id = sanitizeText(req.params.id, 80);
    const currentAmount = Number(req.body?.currentAmount);
    if (!Number.isFinite(currentAmount) || currentAmount < 0) {
      res.status(400).json({ error: 'Saved amount must be zero or positive.' });
      return;
    }

    try {
      const { rows } = await db.query<{ target_amount: number }>(
        `SELECT target_amount FROM savings_goals WHERE id = $1 AND account_id = $2`,
        [id, accountId]
      );
      if (!rows[0]) {
        res.status(404).json({ error: 'Savings goal not found.' });
        return;
      }
      const nextStatus = currentAmount >= Number(rows[0].target_amount) ? 'COMPLETED' : 'ACTIVE';
      await db.execute(
        `UPDATE savings_goals SET current_amount = $1, status = $2, updated_at = $3 WHERE id = $4 AND account_id = $5`,
        [currentAmount, nextStatus, new Date().toISOString(), id, accountId]
      );
      await recordAuditLog(db, {
        actorAccountId: accountId,
        actorRole: 'USER',
        action: 'GOAL_UPDATED',
        targetType: 'SAVINGS_GOAL',
        targetId: id,
        outcome: 'SUCCESS',
        details: `Updated savings goal balance to ${currentAmount} (${nextStatus}).`,
        ipAddress: req.ip ?? null,
      });
      res.json({ ok: true, status: nextStatus });
    } catch {
      res.status(500).json({ error: 'Unable to update savings goal.' });
    }
  });

  router.delete('/goals/:id', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    const id = sanitizeText(req.params.id, 80);
    try {
      const resDel = await db.execute(`DELETE FROM savings_goals WHERE id = $1 AND account_id = $2`, [id, accountId]);
      if (resDel.rowCount === 0) {
        res.status(404).json({ error: 'Goal not found.' });
        return;
      }
      await recordAuditLog(db, {
        actorAccountId: accountId,
        actorRole: 'USER',
        action: 'GOAL_DELETED',
        targetType: 'SAVINGS_GOAL',
        targetId: id,
        outcome: 'SUCCESS',
        details: 'Deleted savings goal.',
        ipAddress: req.ip ?? null,
      });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to delete savings goal.' });
    }
  });

  router.get('/alerts', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    try {
      const { rows } = await db.query(
        `SELECT a.*, t.merchant, t.amount, t.currency, t.category, t.occurred_at
         FROM suspicious_activity_alerts a
         JOIN transactions t ON t.id = a.transaction_id
         WHERE a.account_id = $1
         ORDER BY a.created_at DESC`,
        [accountId]
      );
      res.json({ alerts: rows });
    } catch {
      res.status(500).json({ error: 'Unable to load alerts.' });
    }
  });

  router.patch('/alerts/:id', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    const id = sanitizeText(req.params.id, 80);
    const status = sanitizeText(req.body?.status, 32).toUpperCase();
    if (!['REVIEWING', 'CLEARED'].includes(status)) {
      res.status(400).json({ error: 'Invalid status update.' });
      return;
    }

    try {
      const existing = await db.query<{ status: string }>(
        `SELECT status FROM suspicious_activity_alerts WHERE id = $1 AND account_id = $2`,
        [id, accountId]
      );
      if (!existing.rows[0]) {
        res.status(404).json({ error: 'Alert not found.' });
        return;
      }
      if (['CLEARED', 'CONFIRMED_SUSPICIOUS'].includes(existing.rows[0].status)) {
        res.status(409).json({ error: 'Finalized alerts cannot be modified.' });
        return;
      }

      await db.execute(
        `UPDATE suspicious_activity_alerts SET status = $1, updated_at = $2 WHERE id = $3 AND account_id = $4`,
        [status, new Date().toISOString(), id, accountId]
      );
      invalidateIntel(accountId);
      await recordAuditLog(db, {
        actorAccountId: accountId,
        actorRole: 'USER',
        action: 'ALERT_STATUS_UPDATED',
        targetType: 'ALERT',
        targetId: id,
        outcome: 'SUCCESS',
        details: `Personal alert status updated to ${status}.`,
        ipAddress: req.ip ?? null,
      });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Unable to update alert.' });
    }
  });

  router.get('/intelligence', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    const cached = intelCache.get(accountId);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }
    try {
      const [profRes, txRes, budgetRes, alertRes, cfg] = await Promise.all([
        db.query<{ preferred_currency: string }>(
          `SELECT preferred_currency FROM user_profiles WHERE account_id = $1`,
          [accountId]
        ),
        db.query<TransactionRow>(
          `SELECT * FROM transactions WHERE account_id = $1 ORDER BY occurred_at ASC`,
          [accountId]
        ),
        db.query(`SELECT * FROM budgets WHERE account_id = $1`, [accountId]),
        db.query(`SELECT * FROM suspicious_activity_alerts WHERE account_id = $1`, [accountId]),
        getConfigThresholds(db),
      ]);

      const currency = profRes.rows[0]?.preferred_currency ?? 'INR';
      const intel = await generateInsightsAndForecast({
        transactions: txRes.rows as unknown as Record<string, unknown>[],
        budgets: budgetRes.rows as unknown as Record<string, unknown>[],
        alerts: alertRes.rows as unknown as Record<string, unknown>[],
        currency,
        scope: 'USER',
        aiEnabled: cfg.aiEnabled,
      });

      intelCache.set(accountId, { expiresAt: Date.now() + 8000, payload: intel });
      res.json(intel);
    } catch {
      res.status(500).json({ error: 'Unable to generate financial intelligence.' });
    }
  });

  router.get('/report/export', async (req: Request, res: Response) => {
    const accountId = req.auth!.accountId;
    const format = sanitizeText(req.query.format || 'csv', 10).toLowerCase();
    try {
      const { rows } = await db.query<TransactionRow>(
        `SELECT id, tx_type, amount, currency, category, merchant, description, occurred_at, source, risk_score
         FROM transactions WHERE account_id = $1 ORDER BY occurred_at DESC`,
        [accountId]
      );

      await recordAuditLog(db, {
        actorAccountId: accountId,
        actorRole: 'USER',
        action: 'REPORT_EXPORTED',
        targetType: 'REPORT',
        targetId: format.toUpperCase(),
        outcome: 'SUCCESS',
        details: `Exported personal financial ledger (${rows.length} entries) as ${format.toUpperCase()}.`,
        ipAddress: req.ip ?? null,
      });

      if (format === 'json') {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', 'attachment; filename="kanakku-personal-report.json"');
        res.send(JSON.stringify({ exportedAt: new Date().toISOString(), transactions: rows }, null, 2));
        return;
      }

      const header = 'id,type,amount,currency,category,merchant,description,occurred_at,source,risk_score';
      const lines = rows.map((r) =>
        [
          r.id,
          r.tx_type,
          r.amount,
          r.currency,
          `"${String(r.category).replace(/"/g, '""')}"`,
          `"${String(r.merchant).replace(/"/g, '""')}"`,
          `"${String(r.description).replace(/"/g, '""')}"`,
          r.occurred_at,
          r.source,
          r.risk_score,
        ].join(',')
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="kanakku-personal-report.csv"');
      res.send([header, ...lines].join('\n'));
    } catch {
      res.status(500).json({ error: 'Unable to export financial report.' });
    }
  });

  return router;
}
