import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('firestore.rules exists and enforces default deny + verified auth + Eight Pillars', () => {
  const rules = fs.readFileSync(rulesPath, 'utf-8');
  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rules, /email_verified == true/);
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /function isValidTransaction\(/);
  assert.match(rules, /function isValidUserPublic\(/);
  assert.match(rules, /function isValidUserPrivate\(/);
  assert.match(rules, /hasAll\(/);
  assert.match(rules, /hasOnly\(/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /request\.time/);
  assert.match(rules, /existing\(\)\.ownerId == request\.auth\.uid/);
});

test('firebase-blueprint.json defines all collections matched in firestore.rules', () => {
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8'));
  const rules = fs.readFileSync(rulesPath, 'utf-8');
  assert.ok(blueprint.entities.TransactionRecord);
  assert.ok(blueprint.entities.UserPublicProfile);
  assert.ok(blueprint.entities.UserPrivateProfile);
  assert.ok(blueprint.entities.BudgetRecord);
  assert.ok(blueprint.entities.SavingsGoalRecord);
  assert.ok(blueprint.entities.SuspiciousAlertRecord);
  for (const colPath of Object.keys(blueprint.firestore)) {
    const segment = colPath.split('/')[1];
    assert.ok(rules.includes(segment), `Rules must match ${colPath}`);
  }
});

test('Dirty Dozen structural checks block shadow fields, self-admin, and cross-owner reads', () => {
  const rules = fs.readFileSync(rulesPath, 'utf-8');
  // 1. Self-assigned role prevention
  assert.ok(rules.includes("incoming().role == 'USER'"), 'Non-admins must only create USER role');
  // 2. PII isolation under /private/profile
  assert.ok(rules.includes('match /private/profile'), 'PII must be isolated in private/profile');
  // 3. Terminal alert lock
  assert.ok(rules.includes("!(existing().status in ['CLEARED', 'CONFIRMED_SUSPICIOUS'])"));
});
