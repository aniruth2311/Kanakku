export type RoleCode = 'ADMIN' | 'FINANCIAL_ANALYST' | 'USER';
export type AccountStatus = 'ACTIVE' | 'DEACTIVATED' | 'REVOKED';
export type TxType = 'INCOME' | 'EXPENSE';
export type AlertStatus = 'OPEN' | 'REVIEWING' | 'CLEARED' | 'CONFIRMED_SUSPICIOUS' | 'ESCALATED';
export type RecoveryRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

export interface AuthenticatedPrincipal {
  accountId: string;
  sessionId: string;
  role: RoleCode;
  username: string;
  email: string;
  fullName: string;
}

export interface SetupStatusMap {
  ADMIN: boolean;
  FINANCIAL_ANALYST: boolean;
  USER: boolean;
}

export interface TransactionRow {
  id: string;
  account_id: string;
  tx_type: TxType;
  amount: number;
  currency: string;
  category: string;
  is_manual_category: number | boolean;
  merchant: string;
  description: string;
  occurred_at: string;
  source: 'MANUAL' | 'CSV';
  risk_score: number;
  is_synthetic?: number | boolean;
  created_at: string;
  updated_at: string;
}

export interface AlertRow {
  id: string;
  transaction_id: string;
  account_id: string;
  risk_score: number;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  reason: string;
  signals_json: string;
  status: AlertStatus;
  created_at: string;
  updated_at: string;
}

export interface RecoveryRequestRow {
  id: string;
  account_id: string;
  role_code: RoleCode;
  email: string;
  proposed_password_hash: string;
  proposed_password_salt: string;
  status: RecoveryRequestStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface NotificationRow {
  id: string;
  recipient_account_id: string | null;
  recipient_role: RoleCode | null;
  kind: string;
  title: string;
  message: string;
  related_type: string | null;
  related_id: string | null;
  is_read: number | boolean;
  created_at: string;
}
