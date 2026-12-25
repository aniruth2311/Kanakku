import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createDatabase } from '../database/db.ts';
import { createKanakkuApp } from '../backend/app.ts';
import {
  removeSyntheticDevelopmentData,
  seedSyntheticDevelopmentData,
} from '../database/seed/seed_synthetic_accounts.ts';

async function startTestApp() {
  const db = createDatabase({ sqlitePath: ':memory:' });
  await db.init();
  const app = createKanakkuApp(db, { disableRateLimit: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Bind failed');
  return {
    db,
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: async () => {
      await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
      await db.close();
    },
  };
}

test('RBAC isolation, user data ownership, analyst investigation, admin account edit/delete, and filtered audit logs', async () => {
  const ctx = await startTestApp();
  try {
    // 1. Setup sole ADMIN
    const adminRes = await fetch(`${ctx.baseUrl}/api/auth/initial-setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'ADMIN',
        fullName: 'Admin One',
        email: 'admin1@kanakku.test',
        username: 'admin_one',
        password: 'Password#1',
        confirmPassword: 'Password#1',
        designation: 'Security Admin',
      }),
    });
    assert.equal(adminRes.status, 201);
    const admin = (await adminRes.json()) as { token: string; account: { id: string } };

    // 2. Admin provisions Financial Analyst
    const createAnalystRes = await fetch(`${ctx.baseUrl}/api/admin/accounts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${admin.token}`,
      },
      body: JSON.stringify({
        role: 'FINANCIAL_ANALYST',
        fullName: 'Analyst One',
        email: 'analyst1@kanakku.test',
        username: 'analyst_one',
        password: 'Password#1',
        designation: 'Senior Risk Analyst',
      }),
    });
    assert.equal(createAnalystRes.status, 201);

    const analystLogin = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'FINANCIAL_ANALYST',
        identifier: 'analyst_one',
        password: 'Password#1',
      }),
    });
    const analyst = (await analystLogin.json()) as { token: string };

    // 3. Public personal signup for User 1 & User 2
    const user1Res = await fetch(`${ctx.baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'User One',
        email: 'user1@kanakku.test',
        username: 'user_one',
        password: 'Password#1',
        confirmPassword: 'Password#1',
        country: 'India',
        preferredCurrency: 'INR',
      }),
    });
    assert.equal(user1Res.status, 201);
    const user1 = (await user1Res.json()) as { token: string; account: { id: string } };

    const user2Res = await fetch(`${ctx.baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'User Two',
        email: 'user2@kanakku.test',
        username: 'user_two',
        password: 'Password#1',
        confirmPassword: 'Password#1',
        country: 'India',
        preferredCurrency: 'INR',
      }),
    });
    assert.equal(user2Res.status, 201);
    const user2 = (await user2Res.json()) as { token: string; account: { id: string } };

    // Cross-role access must return 403
    assert.equal(
      (await fetch(`${ctx.baseUrl}/api/admin/overview`, { headers: { Authorization: `Bearer ${user1.token}` } })).status,
      403
    );
    assert.equal(
      (await fetch(`${ctx.baseUrl}/api/admin/accounts`, { headers: { Authorization: `Bearer ${analyst.token}` } })).status,
      403
    );
    assert.equal(
      (await fetch(`${ctx.baseUrl}/api/user/overview`, { headers: { Authorization: `Bearer ${admin.token}` } })).status,
      403
    );

    // Confirm admin accounts directory never leaks password hashes or salts
    const dirRes = await fetch(`${ctx.baseUrl}/api/admin/accounts?page=1&pageSize=20`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert.equal(dirRes.status, 200);
    const dirJson = (await dirRes.json()) as {
      accounts: Array<Record<string, unknown>>;
      pagination: { total: number };
    };
    assert.equal(dirJson.pagination.total, 4);
    for (const acc of dirJson.accounts) {
      assert.equal('password_hash' in acc, false);
      assert.equal('password_salt' in acc, false);
    }

    // User 1 CSV import + anomalous transaction
    const baselineCsv = [
      'type,amount,currency,merchant,description,date',
      'INCOME,95000,INR,Acme Tech Payroll,Monthly salary,2026-01-02T09:00:00Z',
      'EXPENSE,450,INR,Swiggy,Lunch order,2026-01-10T13:00:00Z',
      'EXPENSE,600,INR,Uber,Airport cab,2026-02-14T11:00:00Z',
      'EXPENSE,520,INR,BigBasket,Groceries,2026-03-18T17:00:00Z',
    ].join('\n');

    const csvRes = await fetch(`${ctx.baseUrl}/api/user/transactions/import-csv`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user1.token}`,
      },
      body: JSON.stringify({ csvText: baselineCsv }),
    });
    assert.equal(csvRes.status, 201);

    const anomRes = await fetch(`${ctx.baseUrl}/api/user/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user1.token}`,
      },
      body: JSON.stringify({
        txType: 'EXPENSE',
        amount: 225000,
        currency: 'INR',
        merchant: 'Offshore Wire Exchange',
        description: 'Late night unverified transfer',
        occurredAt: '2026-04-02T02:15:00.000Z',
      }),
    });
    assert.equal(anomRes.status, 201);
    const anomJson = (await anomRes.json()) as {
      transaction: { id: string };
      intelligence: { risk: { flagged: boolean } };
    };
    assert.equal(anomJson.intelligence.risk.flagged, true);

    // User 1 overrides category
    const patchCatRes = await fetch(`${ctx.baseUrl}/api/user/transactions/${anomJson.transaction.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user1.token}`,
      },
      body: JSON.stringify({ category: 'Travel' }),
    });
    assert.equal(patchCatRes.status, 200);

    // User 2 isolation
    assert.equal(
      (
        await fetch(`${ctx.baseUrl}/api/user/transactions/${anomJson.transaction.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${user2.token}` },
        })
      ).status,
      404
    );

    // Analyst investigates alert
    const alertsRes = await fetch(`${ctx.baseUrl}/api/analyst/alerts`, {
      headers: { Authorization: `Bearer ${analyst.token}` },
    });
    const alertsJson = (await alertsRes.json()) as { alerts: Array<{ id: string }> };
    assert.ok(alertsJson.alerts.length >= 1);

    const invRes = await fetch(
      `${ctx.baseUrl}/api/analyst/alerts/${alertsJson.alerts[0].id}/investigate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${analyst.token}`,
        },
        body: JSON.stringify({
          outcome: 'CONFIRMED_SUSPICIOUS',
          notes: 'Verified midnight outlier.',
        }),
      }
    );
    assert.equal(invRes.status, 201);

    // Admin edits User 2 profile details
    const editRes = await fetch(`${ctx.baseUrl}/api/admin/accounts/${user2.account.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${admin.token}`,
      },
      body: JSON.stringify({ fullName: 'User Two Updated', country: 'Singapore', preferredCurrency: 'SGD' }),
    });
    assert.equal(editRes.status, 200);

    // Admin cannot delete primary initial admin account
    const selfDelete = await fetch(`${ctx.baseUrl}/api/admin/accounts/${admin.account.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert.equal(selfDelete.status, 400);

    // Admin deletes User 2 cleanly
    const delRes = await fetch(`${ctx.baseUrl}/api/admin/accounts/${user2.account.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert.equal(delRes.status, 200);

    // Filtered audit logs capture real actions
    const auditRes = await fetch(
      `${ctx.baseUrl}/api/admin/audit-logs?role=ADMIN&action=ACCOUNT_DELETED&page=1&pageSize=10`,
      { headers: { Authorization: `Bearer ${admin.token}` } }
    );
    assert.equal(auditRes.status, 200);
    const auditJson = (await auditRes.json()) as {
      logs: Array<{ action: string }>;
      pagination: { total: number };
    };
    assert.equal(auditJson.pagination.total, 1);
    assert.equal(auditJson.logs[0].action, 'ACCOUNT_DELETED');

    const userAuditRes = await fetch(
      `${ctx.baseUrl}/api/admin/audit-logs?role=USER&action=CATEGORY_OVERRIDDEN`,
      { headers: { Authorization: `Bearer ${admin.token}` } }
    );
    const userAuditJson = (await userAuditRes.json()) as { pagination: { total: number } };
    assert.ok(userAuditJson.pagination.total >= 1);
  } finally {
    await ctx.close();
  }
});

test('synthetic seeding creates 5 analysts and 30 personal accounts idempotently and removes cleanly', async () => {
  const ctx = await startTestApp();
  try {
    const first = await seedSyntheticDevelopmentData(ctx.db, { writeCredentialsFile: false });
    assert.equal(first.createdAccounts, 35);
    assert.ok(first.createdTransactions >= 150);

    // Re-run is strictly idempotent
    const second = await seedSyntheticDevelopmentData(ctx.db, { writeCredentialsFile: false });
    assert.equal(second.createdAccounts, 0);
    assert.equal(second.skippedAccounts, 35);

    const roleCounts = await ctx.db.query<{ role_code: string; cnt: number }>(
      `SELECT role_code, COUNT(*) AS cnt FROM accounts WHERE is_synthetic = TRUE GROUP BY role_code`
    );
    const map = Object.fromEntries(roleCounts.rows.map((r) => [r.role_code, Number(r.cnt)]));
    assert.equal(map.FINANCIAL_ANALYST, 5);
    assert.equal(map.USER, 30);
    assert.equal(map.ADMIN, undefined);

    const removed = await removeSyntheticDevelopmentData(ctx.db);
    assert.equal(removed.removedAccounts, 35);
  } finally {
    await ctx.close();
  }
});
