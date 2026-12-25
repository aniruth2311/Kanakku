# Kanakku Firestore Security Specification

## 1. Data Invariants
1. Every personal financial document (`transactions`, `budgets`, `goals`, `alerts`) under `/users/{userId}/...` must carry `ownerId == request.auth.uid` and `ownerId == userId` on creation, and `ownerId` is immutable on update.
2. Users cannot assign or escalate their own RBAC `role` in `/users/{userId}` (`role` must default to `'USER'` unless created by a verified `isAdmin()`).
3. PII (`email`, `fullName`, `username`, `designation`, `country`, `preferredCurrency`) is isolated under `/users/{userId}/private/profile` and readable/writable only by the owner or a verified admin.
4. All document IDs (`userId`, `transactionId`, `budgetId`, `goalId`, `alertId`) must pass `isValidId()` (`^[a-zA-Z0-9_-]+$`, max 128 chars).
5. All `createdAt` and `updatedAt` timestamps must match `request.time`, and `createdAt` is immutable on updates.
6. Terminal alert outcomes (`CLEARED`, `CONFIRMED_SUSPICIOUS`) cannot be overwritten by standard users (only admins can override).
7. Every `list` query evaluates `resource.data.ownerId == request.auth.uid || isAdmin()` at rule level.

## 2. Adversarial "Dirty Dozen" Payloads
1. **Unauthenticated read/write**: `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified email write**: `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
3. **Cross-user transaction create**: `userA` writes to `/users/userB/transactions/tx1` -> `PERMISSION_DENIED`.
4. **Owner spoofing inside payload**: `userA` writes to `/users/userA/transactions/tx1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
5. **Self-assigned ADMIN role**: `userA` creates `/users/userA` with `role: "ADMIN"` -> `PERMISSION_DENIED`.
6. **Shadow/ghost field injection**: `userA` creates transaction with extra key `isVerified: true` -> `PERMISSION_DENIED`.
7. **Oversized string DoW poisoning**: `description` with 2,000 characters (> 300 max) -> `PERMISSION_DENIED`.
8. **Malformed path variable ID**: `transactionId = "bad/../../id"` or > 128 chars -> `PERMISSION_DENIED`.
9. **Timestamp forgery**: `createdAt` set to client date instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immutable field mutation**: `update` changes `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
11. **PII cross-read**: `userA` reads `/users/userB/private/profile` -> `PERMISSION_DENIED`.
12. **Terminal alert tamper**: `userA` modifies an alert after `status == "CLEARED"` -> `PERMISSION_DENIED`.
