import { Router, type Request, type Response } from 'express';
import type { KanakkuDatabase } from '../../database/db.ts';
import { recordAuditLog, requireAuth, requireRole } from '../middleware/auth.ts';
import { newId } from '../security/crypto.ts';
import { sanitizeText } from '../security/validation.ts';
import { generateInsightsAndForecast } from '../services/intelligenceService.ts';
import type { TransactionRow } from '../types.ts';

export function createAnalystRouter(db: KanakkuDatabase): Router {
  const router = Router();
  let analystIntelCache: { expiresAt: number; payload: unknown } | null = null;
  router.use(requireAuth(db), requireRole(db, 'FINANCIAL_ANALYST'));

  router.get('/overview', async (_req: Request, res: Response) => {
    try {
      const [txRes, alertRes, invRes] = await Promise.all([
        db.query<TransactionRow & { owner_username: string }>(
          `SELECT t.*, a.username AS owner_username
           FROM transactions t
           JOIN accounts a ON a.id = t.account_id
           ORDER BY t.occurred_at DESC`
        ),
        db.query(
          `SELECT sa.*, t.merchant, t.amount, t.currency, t.category, t.occurred_at, a.username AS owner_username
           FROM suspicious_activity_alerts sa
           JOIN transactions t ON t.id = sa.transaction_id
           JOIN accounts a ON a.id = sa.account_id
           ORDER BY sa.risk_score DESC, sa.created_at DESC`
        ),
        db.query(
          `SELECT i.*, a.username AS analyst_username
           FROM investigations i
           JOIN accounts a ON a.id = i.analyst_account_id
           ORDER BY i.created_at DESC LIMIT 30`
        ),
      ]);

      const txs = txRes.rows;
      let totalInflow = 0;
      let totalOutflow = 0;
      const categoryTotals: Record<string, number> = {};
      const monthlyCashFlow: Record<string, { month: string; inflow: number; outflow: number; net: number }> = {};

      for (const tx of txs) {
        const amt = Number(tx.amount);
        const month = String(tx.occurred_at).slice(0, 7);
        if (!monthlyCashFlow[month]) monthlyCashFlow[month] = { month, inflow: 0, outflow: 0, net: 0 };
        if (tx.tx_type === 'INCOME') {
          totalInflow += amt;
          monthlyCashFlow[month].inflow += amt;
        } else {
          totalOutflow += amt;
          monthlyCashFlow[month].outflow += amt;
          categoryTotals[tx.category] = (categoryTotals[tx.category] ?? 0) + amt;
        }
        monthlyCashFlow[month].net = Math.round((monthlyCashFlow[month].inflow - monthlyCashFlow[month].outflow) * 100) / 100;
      }

      const categoryBreakdown = Object.entries(categoryTotals)
        .map(([category, total]) => ({ category, total: Math.round(total * 100) / 100 }))
        .sort((a, b) => b.total - a.total);

      const alerts = alertRes.rows as Array<{ status: string; severity: string }>;

      res.json({
        summary: {
          totalTransactions: txs.length,
          totalInflow: Math.round(totalInflow * 100) / 100,
          totalOutflow: Math.round(totalOutflow * 100) / 100,
          netCashFlow: Math.round((totalInflow - totalOutflow) * 100) / 100,
          openAlerts: alerts.filter((a) => ['OPEN', 'REVIEWING', 'ESCALATED'].includes(a.status)).length,
          highSeverityAlerts: alerts.filter((a) => a.severity === 'HIGH' && a.status !== 'CLEARED').length,
          investigationsCompleted: invRes.rows.length,
        },
        categoryBreakdown,
        cashFlowSeries: Object.values(monthlyCashFlow).sort((a, b) => a.month.localeCompare(b.month)),
        recentTransactions: txs.slice(0, 25),
        alerts: alertRes.rows,
        recentInvestigations: invRes.rows,
      });
    } catch {
      res.status(500).json({ error: 'Unable to load financial analyst workspace.' });
    }
  });

  router.get('/transactions', async (req: Request, res: Response) => {
    const category = sanitizeText(req.query.category, 64);
    const txType = sanitizeText(req.query.txType, 16).toUpperCase();
    try {
      let sql = `SELECT t.*, a.username AS owner_username FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE 1=1`;
      const params: unknown[] = [];
      if (category) {
        params.push(category);
        sql += ` AND t.category = $${params.length}`;
      }
      if (txType === 'INCOME' || txType === 'EXPENSE') {
        params.push(txType);
        sql += ` AND t.tx_type = $${params.length}`;
      }
      sql += ` ORDER BY t.occurred_at DESC LIMIT 250`;

      const { rows } = await db.query(sql, params);
      res.json({ transactions: rows });
    } catch {
      res.status(500).json({ error: 'Unable to load transaction ledger.' });
    }
  });

  router.get('/alerts', async (_req: Request, res: Response) => {
    try {
      const [alertsRes, invRes] = await Promise.all([
        db.query(
          `SELECT sa.*, t.merchant, t.amount, t.currency, t.category, t.description, t.occurred_at, a.username AS owner_username
           FROM suspicious_activity_alerts sa
           JOIN transactions t ON t.id = sa.transaction_id
           JOIN accounts a ON a.id = sa.account_id
           ORDER BY sa.created_at DESC`
        ),
        db.query(
          `SELECT i.*, a.username AS analyst_username
           FROM investigations i
           JOIN accounts a ON a.id = i.analyst_account_id
           ORDER BY i.created_at DESC`
        ),
      ]);
      res.json({ alerts: alertsRes.rows, investigations: invRes.rows });
    } catch {
      res.status(500).json({ error: 'Unable to load suspicious activity queue.' });
    }
  });

  router.post('/alerts/:id/investigate', async (req: Request, res: Response) => {
    const alertId = sanitizeText(req.params.id, 80);
    const outcome = sanitizeText(req.body?.outcome, 32).toUpperCase();
    const notes = sanitizeText(req.body?.notes, 600);

    if (!['REVIEWING', 'CLEARED', 'CONFIRMED_SUSPICIOUS', 'ESCALATED'].includes(outcome)) {
      res.status(400).json({ error: 'Invalid investigation outcome.' });
      return;
    }
    if (notes.length < 4) {
      res.status(400).json({ error: 'Please include brief investigation notes (at least 4 characters).' });
      return;
    }

    try {
      const existing = await db.query<{ id: string }>(
        `SELECT id FROM suspicious_activity_alerts WHERE id = $1`,
        [alertId]
      );
      if (!existing.rows[0]) {
        res.status(404).json({ error: 'Alert record not found.' });
        return;
      }

      const now = new Date().toISOString();
      const invId = newId('inv');

      await db.transaction(async (tx) => {
        await tx.execute(
          `INSERT INTO investigations (id, alert_id, analyst_account_id, outcome, notes, created_at)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [invId, alertId, req.auth!.accountId, outcome, notes, now]
        );
        await tx.execute(
          `UPDATE suspicious_activity_alerts SET status = $1, updated_at = $2 WHERE id = $3`,
          [outcome, now, alertId]
        );
      });

      await recordAuditLog(db, {
        actorAccountId: req.auth!.accountId,
        actorRole: 'FINANCIAL_ANALYST',
        action: 'ALERT_INVESTIGATED',
        targetType: 'ALERT',
        targetId: alertId,
        outcome: 'SUCCESS',
        details: `Analyst recorded outcome ${outcome}.`,
        ipAddress: req.ip ?? null,
      });

      analystIntelCache = null;
      res.status(201).json({ ok: true, investigationId: invId, outcome });
    } catch {
      res.status(500).json({ error: 'Unable to record investigation outcome.' });
    }
  });

  router.get('/intelligence', async (_req: Request, res: Response) => {
    if (analystIntelCache && analystIntelCache.expiresAt > Date.now()) {
      res.json(analystIntelCache.payload);
      return;
    }
    try {
      const [txRes, alertRes, cfgRes] = await Promise.all([
        db.query<TransactionRow>(`SELECT * FROM transactions ORDER BY occurred_at ASC`),
        db.query(`SELECT * FROM suspicious_activity_alerts`),
        db.query<{ config_value: string }>(
          `SELECT config_value FROM platform_config WHERE config_key = $1`,
          ['ai_insights_enabled']
        ),
      ]);

      const intel = await generateInsightsAndForecast({
        transactions: txRes.rows as unknown as Record<string, unknown>[],
        budgets: [],
        alerts: alertRes.rows as unknown as Record<string, unknown>[],
        currency: 'INR',
        scope: 'ANALYST',
        aiEnabled: cfgRes.rows[0]?.config_value !== 'false',
      });

      analystIntelCache = { expiresAt: Date.now() + 8000, payload: intel };
      res.json(intel);
    } catch {
      res.status(500).json({ error: 'Unable to generate analytical insights and projections.' });
    }
  });

  router.get('/report/export', async (req: Request, res: Response) => {
    const format = sanitizeText(req.query.format || 'csv', 10).toLowerCase();
    try {
      const [txRes, alertRes] = await Promise.all([
        db.query<TransactionRow & { owner_username: string }>(
          `SELECT t.*, a.username AS owner_username FROM transactions t JOIN accounts a ON a.id = t.account_id ORDER BY t.occurred_at DESC`
        ),
        db.query(`SELECT * FROM suspicious_activity_alerts ORDER BY created_at DESC`),
      ]);

      await recordAuditLog(db, {
        actorAccountId: req.auth!.accountId,
        actorRole: 'FINANCIAL_ANALYST',
        action: 'REPORT_EXPORTED',
        targetType: 'REPORT',
        targetId: format.toUpperCase(),
        outcome: 'SUCCESS',
        details: `Exported analytical portfolio report (${txRes.rows.length} entries, ${alertRes.rows.length} alerts) as ${format.toUpperCase()}.`,
        ipAddress: req.ip ?? null,
      });

      if (format === 'json') {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', 'attachment; filename="kanakku-analyst-report.json"');
        res.send(
          JSON.stringify(
            {
              exportedAt: new Date().toISOString(),
              transactionCount: txRes.rows.length,
              alertCount: alertRes.rows.length,
              transactions: txRes.rows,
              alerts: alertRes.rows,
            },
            null,
            2
          )
        );
        return;
      }

      const header = 'id,owner,type,amount,currency,category,merchant,occurred_at,risk_score';
      const lines = txRes.rows.map((r) =>
        [
          r.id,
          r.owner_username,
          r.tx_type,
          r.amount,
          r.currency,
          `"${String(r.category).replace(/"/g, '""')}"`,
          `"${String(r.merchant).replace(/"/g, '""')}"`,
          r.occurred_at,
          r.risk_score,
        ].join(',')
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="kanakku-analyst-report.csv"');
      res.send([header, ...lines].join('\n'));
    } catch {
      res.status(500).json({ error: 'Unable to export analyst report.' });
    }
  });

  return router;
}
