import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeTransaction,
  generateForecast,
  generateInsightsAndForecast,
} from '../backend/services/intelligenceService.ts';

test('auto-categorizer classifies merchants accurately and preserves manual overrides', async () => {
  const autoResult = await analyzeTransaction({
    transaction: {
      id: 'tx_auto_1',
      tx_type: 'EXPENSE',
      amount: 420,
      merchant: 'Swiggy Instamart',
      description: 'Dinner order and groceries',
      occurred_at: '2026-04-12T13:15:00.000Z',
      is_manual_category: false,
    },
    history: [],
  });
  assert.equal(autoResult.categorization.category, 'Food');
  assert.equal(autoResult.categorization.preserved_manual, false);

  const manualResult = await analyzeTransaction({
    transaction: {
      id: 'tx_manual_1',
      tx_type: 'EXPENSE',
      amount: 420,
      merchant: 'Swiggy Instamart',
      description: 'Team lunch reimbursement',
      category: 'Business Travel',
      occurred_at: '2026-04-12T13:15:00.000Z',
      is_manual_category: true,
    },
    history: [],
  });
  assert.equal(manualResult.categorization.category, 'Business Travel');
  assert.equal(manualResult.categorization.preserved_manual, true);
});

test('anomaly detector flags unusual spikes, duplicates, and off-hour outliers with reasons', async () => {
  const baselineHistory = [
    { id: 'h1', tx_type: 'EXPENSE', amount: 350, category: 'Food', merchant: 'Swiggy', occurred_at: '2026-03-01T12:00:00.000Z' },
    { id: 'h2', tx_type: 'EXPENSE', amount: 420, category: 'Food', merchant: 'Zomato', occurred_at: '2026-03-05T14:00:00.000Z' },
    { id: 'h3', tx_type: 'EXPENSE', amount: 390, category: 'Food', merchant: 'Cafe Day', occurred_at: '2026-03-10T11:00:00.000Z' },
    { id: 'h4', tx_type: 'EXPENSE', amount: 500, category: 'Travel', merchant: 'Uber', occurred_at: '2026-03-15T18:00:00.000Z' },
    { id: 'h5', tx_type: 'EXPENSE', amount: 460, category: 'Food', merchant: 'FreshMenu', occurred_at: '2026-03-20T13:30:00.000Z' },
    { id: 'h6', tx_type: 'EXPENSE', amount: 410, category: 'Food', merchant: 'BigBasket', occurred_at: '2026-03-25T16:00:00.000Z' },
    { id: 'h7', tx_type: 'EXPENSE', amount: 1850, category: 'Shopping', merchant: 'Unknown Wire Transfer', occurred_at: '2026-04-02T02:30:00.000Z' },
  ];

  // Duplicate + off-hour + large spike against baseline
  const flagged = await analyzeTransaction({
    transaction: {
      id: 'tx_anom_1',
      tx_type: 'EXPENSE',
      amount: 145000,
      merchant: 'Unknown Wire Transfer',
      description: 'Urgent midnight international remittance',
      occurred_at: '2026-04-02T02:35:00.000Z',
      is_manual_category: false,
    },
    history: baselineHistory,
  });

  assert.equal(flagged.risk.flagged, true);
  assert.ok(flagged.risk.risk_score >= 55);
  assert.ok(flagged.risk.signals.length > 0);
  assert.ok(flagged.risk.reason.length > 10);
});

test('forecast engine handles insufficient history safely and generates projections when multi-month data exists', async () => {
  const sparse = await generateForecast([
    { tx_type: 'EXPENSE', amount: 800, occurred_at: '2026-04-01T10:00:00.000Z' },
  ]);
  assert.equal(sparse.sufficient_data, false);
  assert.equal(sparse.confidence_level, 'INSUFFICIENT_DATA');
  assert.ok(sparse.limitations.length > 0);

  const multiMonthTxs = [
    { tx_type: 'INCOME', amount: 85000, category: 'Salary', occurred_at: '2026-01-05T09:00:00.000Z' },
    { tx_type: 'EXPENSE', amount: 32000, category: 'Housing', occurred_at: '2026-01-10T12:00:00.000Z' },
    { tx_type: 'INCOME', amount: 86000, category: 'Salary', occurred_at: '2026-02-05T09:00:00.000Z' },
    { tx_type: 'EXPENSE', amount: 34500, category: 'Housing', occurred_at: '2026-02-11T12:00:00.000Z' },
    { tx_type: 'INCOME', amount: 88000, category: 'Salary', occurred_at: '2026-03-05T09:00:00.000Z' },
    { tx_type: 'EXPENSE', amount: 36000, category: 'Food', occurred_at: '2026-03-14T12:00:00.000Z' },
    { tx_type: 'INCOME', amount: 89000, category: 'Salary', occurred_at: '2026-04-05T09:00:00.000Z' },
    { tx_type: 'EXPENSE', amount: 37500, category: 'Food', occurred_at: '2026-04-16T12:00:00.000Z' },
  ];

  const forecast = await generateForecast(multiMonthTxs, 4);
  assert.equal(forecast.sufficient_data, true);
  assert.equal(forecast.projections.length, 4);
  assert.ok(forecast.projections[0].expense_upper_bound >= forecast.projections[0].projected_expense);

  // Insights graceful deterministic fallback when AI disabled
  const intel = await generateInsightsAndForecast({
    transactions: multiMonthTxs,
    budgets: [{ category: 'Food', monthly_limit: 30000 }],
    alerts: [],
    currency: 'INR',
    scope: 'USER',
    aiEnabled: false,
  });
  assert.equal(intel.sourceMode, 'DETERMINISTIC_FALLBACK');
  assert.ok(intel.insights.length >= 2);
});
