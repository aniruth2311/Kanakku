import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createDatabase } from '../database/db.ts';
import { createKanakkuApp } from '../backend/app.ts';
import {
  generateSecureInitialPassword,
  hashPasswordAsync,
  signBearerToken,
  verifyBearerToken,
  verifyPasswordAsync,
} from '../backend/security/crypto.ts';

async function startTestServer() {
  const db = createDatabase({ sqlitePath: ':memory:' });
  await db.init();
  const app = createKanakkuApp(db, { disableRateLimit: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    db,
    baseUrl,
    close: async () => {
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
      await db.close();
    },
  };
}

test('async crypto helpers hash passwords with scrypt, generate strong initial passwords, and verify HMAC tokens', async () => {
  const { hash, salt } = await hashPasswordAsync('Kanakku#Strong1');
  assert.equal(await verifyPasswordAsync('Kanakku#Strong1', hash, salt), true);
  assert.equal(await verifyPasswordAsync('WrongPass123', hash, salt), false);

  const generated = generateSecureInitialPassword();
  assert.ok(generated.length >= 16);
  assert.match(generated, /[A-Z]/);
  assert.match(generated, /[a-z]/);
  assert.match(generated, /[0-9]/);

  const nowSec = Math.floor(Date.now() / 1000);
  const token = signBearerToken(
    { sid: 'ses_1', sub: 'acc_1', role: 'USER', iat: nowSec, exp: nowSec + 3600 },
    'test-secret-key-at-least-16-chars'
  );
  const verified = verifyBearerToken(token, 'test-secret-key-at-least-16-chars');
  assert.ok(verified);
  assert.equal(verified.sub, 'acc_1');
  assert.equal(verified.role, 'USER');

  const tampered = `${token.slice(0, -4)}AAAA`;
  assert.equal(verifyBearerToken(tampered, 'test-secret-key-at-least-16-chars'), null);
});

test('initial setup is restricted exclusively to one atomic ADMIN account', async () => {
  const ctx = await startTestServer();
  try {
    const statusRes = await fetch(`${ctx.baseUrl}/api/auth/setup-status`);
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as {
      adminInitialized: boolean;
      setupCompleted: Record<string, boolean>;
    };
    assert.equal(statusJson.adminInitialized, false);
    assert.equal(statusJson.setupCompleted.ADMIN, false);
    assert.equal(statusJson.setupCompleted.FINANCIAL_ANALYST, true);
    assert.equal(statusJson.setupCompleted.USER, true);

    // Public analyst self-setup must be denied
    const analystSetup = await fetch(`${ctx.baseUrl}/api/auth/initial-setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'FINANCIAL_ANALYST',
        fullName: 'Unauth Analyst',
        email: 'unauth.analyst@kanakku.test',
        username: 'unauth_analyst',
        password: 'AnalystPass#2026',
        confirmPassword: 'AnalystPass#2026',
        designation: 'Analyst',
      }),
    });
    assert.equal(analystSetup.status, 403);

    // Public signup requesting ADMIN or FINANCIAL_ANALYST must be denied
    const escalatedSignup = await fetch(`${ctx.baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'FINANCIAL_ANALYST',
        fullName: 'Bad Actor',
        email: 'bad@kanakku.test',
        username: 'bad_actor',
        password: 'Password#2026',
        confirmPassword: 'Password#2026',
        country: 'India',
        preferredCurrency: 'INR',
      }),
    });
    assert.equal(escalatedSignup.status, 403);

    const payloadA = {
      role: 'ADMIN',
      fullName: 'Priya Menon',
      email: 'priya.admin@kanakku.test',
      username: 'priya_admin',
      password: 'AdminPass#2026',
      confirmPassword: 'AdminPass#2026',
      designation: 'Chief Security Officer',
    };
    const payloadB = {
      role: 'ADMIN',
      fullName: 'Second Admin',
      email: 'second.admin@kanakku.test',
      username: 'second_admin',
      password: 'AdminPass#2026',
      confirmPassword: 'AdminPass#2026',
      designation: 'Platform Lead',
    };

    const [resA, resB] = await Promise.all([
      fetch(`${ctx.baseUrl}/api/auth/initial-setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadA),
      }),
      fetch(`${ctx.baseUrl}/api/auth/initial-setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadB),
      }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    const afterStatus = await fetch(`${ctx.baseUrl}/api/auth/setup-status`);
    const afterJson = (await afterStatus.json()) as { adminInitialized: boolean };
    assert.equal(afterJson.adminInitialized, true);

    const winnerBody = (await (resA.status === 201 ? resA : resB).json()) as Record<string, unknown>;
    assert.equal('recoveryKey' in winnerBody, false);
  } finally {
    await ctx.close();
  }
});

test('public personal signup, admin-provisioned analyst, and admin-approved password recovery work end-to-end', async () => {
  const ctx = await startTestServer();
  try {
    // 1. Setup sole ADMIN
    const adminSetupRes = await fetch(`${ctx.baseUrl}/api/auth/initial-setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'ADMIN',
        fullName: 'Chief Admin',
        email: 'admin@kanakku.test',
        username: 'chief_admin',
        password: 'AdminPass#2026',
        confirmPassword: 'AdminPass#2026',
        designation: 'Governance Lead',
      }),
    });
    assert.equal(adminSetupRes.status, 201);
    const adminData = (await adminSetupRes.json()) as { token: string };

    // 2. Public personal account signup
    const signupRes = await fetch(`${ctx.baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Arjun Nair',
        email: 'arjun@kanakku.test',
        username: 'arjun_nair',
        password: 'UserPass#2026',
        confirmPassword: 'UserPass#2026',
        country: 'India',
        preferredCurrency: 'INR',
      }),
    });
    assert.equal(signupRes.status, 201);
    const userSession = (await signupRes.json()) as { token: string; account: { role: string } };
    assert.equal(userSession.account.role, 'USER');

    // Duplicate email rejected
    const dupSignup = await fetch(`${ctx.baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Arjun Dup',
        email: 'arjun@kanakku.test',
        username: 'arjun_dup',
        password: 'UserPass#2026',
        confirmPassword: 'UserPass#2026',
        country: 'India',
        preferredCurrency: 'INR',
      }),
    });
    assert.equal(dupSignup.status, 409);

    // 3. Admin provisions Financial Analyst with auto-generated password
    const createAnalystRes = await fetch(`${ctx.baseUrl}/api/admin/accounts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminData.token}`,
      },
      body: JSON.stringify({
        role: 'FINANCIAL_ANALYST',
        fullName: 'Meera Analyst',
        email: 'meera@kanakku.test',
        username: 'meera_analyst',
        designation: 'Risk Reviewer',
        autoGeneratePassword: true,
      }),
    });
    assert.equal(createAnalystRes.status, 201);
    const analystCreated = (await createAnalystRes.json()) as { generatedInitialPassword: string };
    assert.ok(analystCreated.generatedInitialPassword.length >= 16);
    assert.equal('recoveryKey' in analystCreated, false);

    // Analyst signs in with generated initial password
    const analystLogin = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'FINANCIAL_ANALYST',
        identifier: 'meera@kanakku.test',
        password: analystCreated.generatedInitialPassword,
      }),
    });
    assert.equal(analystLogin.status, 200);
    const analystSession = (await analystLogin.json()) as { token: string };

    // 4. Forgot password returns uniform neutral 202 for unknown email (no enumeration)
    const unknownRecovery = await fetch(`${ctx.baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'nobody@kanakku.test',
        newPassword: 'NewPass#2026',
        confirmPassword: 'NewPass#2026',
      }),
    });
    assert.equal(unknownRecovery.status, 202);

    // 5. Real user submits password recovery request
    const recoveryRes = await fetch(`${ctx.baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'arjun@kanakku.test',
        newPassword: 'UpdatedPass#2026',
        confirmPassword: 'UpdatedPass#2026',
      }),
    });
    assert.equal(recoveryRes.status, 202);

    // Duplicate pending request stays neutral and does not create a second pending record
    const dupRecoveryRes = await fetch(`${ctx.baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'arjun@kanakku.test',
        newPassword: 'AnotherPass#2026',
        confirmPassword: 'AnotherPass#2026',
      }),
    });
    assert.equal(dupRecoveryRes.status, 202);

    // Old password still works while request is pending
    const stillOldPw = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'USER',
        identifier: 'arjun@kanakku.test',
        password: 'UserPass#2026',
      }),
    });
    assert.equal(stillOldPw.status, 200);

    // Non-admin cannot view or approve recovery requests
    const userViewQueue = await fetch(`${ctx.baseUrl}/api/admin/recovery-requests`, {
      headers: { Authorization: `Bearer ${userSession.token}` },
    });
    assert.equal(userViewQueue.status, 403);
    const analystViewQueue = await fetch(`${ctx.baseUrl}/api/admin/recovery-requests`, {
      headers: { Authorization: `Bearer ${analystSession.token}` },
    });
    assert.equal(analystViewQueue.status, 403);

    // Admin fetches queue and confirms hashes/salts are never exposed
    const queueRes = await fetch(`${ctx.baseUrl}/api/admin/recovery-requests?status=PENDING`, {
      headers: { Authorization: `Bearer ${adminData.token}` },
    });
    assert.equal(queueRes.status, 200);
    const queueJson = (await queueRes.json()) as {
      requests: Array<Record<string, unknown> & { id: string }>;
    };
    assert.equal(queueJson.requests.length, 1);
    assert.equal('proposed_password_hash' in queueJson.requests[0], false);
    assert.equal('proposed_password_salt' in queueJson.requests[0], false);

    // Admin approves request
    const approveRes = await fetch(
      `${ctx.baseUrl}/api/admin/recovery-requests/${queueJson.requests[0].id}/review`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminData.token}`,
        },
        body: JSON.stringify({ decision: 'APPROVE', notes: 'Identity confirmed.' }),
      }
    );
    assert.equal(approveRes.status, 200);

    // Prior user session is invalidated after approval
    const staleMe = await fetch(`${ctx.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${userSession.token}` },
    });
    assert.equal(staleMe.status, 401);

    // Login with new password succeeds
    const reloginNew = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'USER',
        identifier: 'arjun@kanakku.test',
        password: 'UpdatedPass#2026',
      }),
    });
    assert.equal(reloginNew.status, 200);
    const newUserSession = (await reloginNew.json()) as { token: string };

    // Requester receives internal approval notification
    const notifRes = await fetch(`${ctx.baseUrl}/api/auth/notifications`, {
      headers: { Authorization: `Bearer ${newUserSession.token}` },
    });
    assert.equal(notifRes.status, 200);
    const notifJson = (await notifRes.json()) as {
      notifications: Array<{ kind: string }>;
    };
    assert.ok(notifJson.notifications.some((n) => n.kind === 'PASSWORD_RECOVERY_APPROVED'));

    // 6. Test REJECT flow on analyst account preserves existing password
    const rejectReq = await fetch(`${ctx.baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'meera@kanakku.test',
        newPassword: 'DeclinedPass#2026',
        confirmPassword: 'DeclinedPass#2026',
      }),
    });
    assert.equal(rejectReq.status, 202);

    const queue2 = (await (
      await fetch(`${ctx.baseUrl}/api/admin/recovery-requests?status=PENDING`, {
        headers: { Authorization: `Bearer ${adminData.token}` },
      })
    ).json()) as { requests: Array<{ id: string }> };
    assert.equal(queue2.requests.length, 1);

    const rejectReview = await fetch(
      `${ctx.baseUrl}/api/admin/recovery-requests/${queue2.requests[0].id}/review`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminData.token}`,
        },
        body: JSON.stringify({ decision: 'REJECT', notes: 'Unverified request.' }),
      }
    );
    assert.equal(rejectReview.status, 200);

    const analystOldStillWorks = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'FINANCIAL_ANALYST',
        identifier: 'meera@kanakku.test',
        password: analystCreated.generatedInitialPassword,
      }),
    });
    assert.equal(analystOldStillWorks.status, 200);

    // Deprecated /reset-password route no longer exists
    const goneReset = await fetch(`${ctx.baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(goneReset.status, 404);
  } finally {
    await ctx.close();
  }
});
