import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Copy,
  FileText,
  KeyRound,
  LayoutDashboard,
  Pencil,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  apiRequest,
  formatCurrency,
  formatDateTime,
  type PaginationMeta,
  type RoleCode,
} from '../lib/api';
import { WorkspaceShell, type NavTab } from '../components/WorkspaceShell';
import { AnimatedCounter } from '../components/charts/Charts';

interface AdminOverview {
  summary: {
    totalAccounts: number;
    activeAccounts: number;
    suspendedAccounts: number;
    adminAccounts: number;
    userAccounts: number;
    analystAccounts: number;
    syntheticAccounts: number;
    activeSessions: number;
    pendingRecoveryRequests: number;
    unreadNotifications: number;
    totalTransactions: number;
    totalTransactionVolume: number;
    openAlerts: number;
    highAlerts: number;
  };
  health: {
    apiOperational: boolean;
    databaseConnected: boolean;
    uptimeSeconds: number;
  };
  recentAuditLogs: AuditLogRow[];
}

interface AccountRow {
  id: string;
  role_code: RoleCode;
  email: string;
  username: string;
  status: 'ACTIVE' | 'DEACTIVATED' | 'REVOKED';
  is_initial_setup_account: boolean;
  is_synthetic: boolean;
  last_login_at: string | null;
  created_at: string;
  full_name: string;
  designation: string | null;
  country: string | null;
  preferred_currency: string;
}

interface RecoveryRequestItem {
  id: string;
  account_id: string;
  role_code: RoleCode;
  email: string;
  username: string;
  full_name: string;
  designation: string | null;
  account_status: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  reviewer_username: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  expires_at: string;
  created_at: string;
}

interface AuditLogRow {
  id: string;
  actor_username: string | null;
  actor_email?: string | null;
  actor_role: string | null;
  action: string;
  target_type: string | null;
  outcome: 'SUCCESS' | 'DENIED' | 'FAILURE';
  details: string;
  created_at: string;
}

interface AdminAlertRow {
  id: string;
  owner_username: string;
  risk_score: number;
  severity: string;
  reason: string;
  status: string;
  merchant: string;
  amount: number;
  currency: string;
  created_at: string;
}

interface ConfigRow {
  config_key: string;
  config_value: string;
  description: string;
}

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'CAD', 'AUD', 'JPY'];

export const AdminPortal: React.FC = () => {
  const { account, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewRefreshing, setOverviewRefreshing] = useState(false);

  // Accounts directory state (paginated + filtered)
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [accPagination, setAccPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: 15,
    total: 0,
    totalPages: 1,
  });
  const [accSearchInput, setAccSearchInput] = useState('');
  const [accSearch, setAccSearch] = useState('');
  const [accRoleFilter, setAccRoleFilter] = useState('ALL');
  const [accStatusFilter, setAccStatusFilter] = useState('ALL');
  const [accSynthFilter, setAccSynthFilter] = useState('all');

  // Password Recovery Requests state
  const [recoveryRequests, setRecoveryRequests] = useState<RecoveryRequestItem[]>([]);
  const [recPagination, setRecPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: 15,
    total: 0,
    totalPages: 1,
  });
  const [recStatusFilter, setRecStatusFilter] = useState('ALL');
  const [reviewNotesMap, setReviewNotesMap] = useState<Record<string, string>>({});

  // Audit logs state (paginated + filtered)
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [logPagination, setLogPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 1,
  });
  const [logSearchInput, setLogSearchInput] = useState('');
  const [logSearch, setLogSearch] = useState('');
  const [logRoleFilter, setLogRoleFilter] = useState('ALL');
  const [logOutcomeFilter, setLogOutcomeFilter] = useState('ALL');
  const [logActionFilter, setLogActionFilter] = useState('');
  const [logFromDate, setLogFromDate] = useState('');
  const [logToDate, setLogToDate] = useState('');

  // Alerts & config
  const [alerts, setAlerts] = useState<AdminAlertRow[]>([]);
  const [configs, setConfigs] = useState<ConfigRow[]>([]);

  // Feedback & busy states
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [issuedInitialPassword, setIssuedInitialPassword] = useState<{
    username: string;
    role: string;
    password: string;
  } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Create Financial Analyst / Personal Account form
  const [newRole, setNewRole] = useState<'FINANCIAL_ANALYST' | 'USER'>('FINANCIAL_ANALYST');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [autoGeneratePw, setAutoGeneratePw] = useState(true);
  const [newPassword, setNewPassword] = useState('');
  const [newExtra, setNewExtra] = useState('');
  const [newCurrency, setNewCurrency] = useState('INR');

  // Edit & Delete modals
  const [editingAccount, setEditingAccount] = useState<AccountRow | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editDesignation, setEditDesignation] = useState('');
  const [editCountry, setEditCountry] = useState('');
  const [editCurrency, setEditCurrency] = useState('INR');
  const [deletingAccount, setDeletingAccount] = useState<AccountRow | null>(null);

  const accDebounceMounted = useRef(false);
  const logDebounceMounted = useRef(false);
  const overviewAbortRef = useRef<AbortController | null>(null);
  const accountsAbortRef = useRef<AbortController | null>(null);
  const recoveryAbortRef = useRef<AbortController | null>(null);
  const auditAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      overviewAbortRef.current?.abort();
      accountsAbortRef.current?.abort();
      recoveryAbortRef.current?.abort();
      auditAbortRef.current?.abort();
    };
  }, []);

  // Debounce search inputs without forcing a redundant fetch on initial mount
  useEffect(() => {
    if (!accDebounceMounted.current) {
      accDebounceMounted.current = true;
      return;
    }
    const t = window.setTimeout(() => {
      const next = accSearchInput.trim();
      setAccSearch((prev) => (prev === next ? prev : next));
      setAccPagination((p) => (p.page === 1 ? p : { ...p, page: 1 }));
    }, 280);
    return () => window.clearTimeout(t);
  }, [accSearchInput]);

  useEffect(() => {
    if (!logDebounceMounted.current) {
      logDebounceMounted.current = true;
      return;
    }
    const t = window.setTimeout(() => {
      const next = logSearchInput.trim();
      setLogSearch((prev) => (prev === next ? prev : next));
      setLogPagination((p) => (p.page === 1 ? p : { ...p, page: 1 }));
    }, 280);
    return () => window.clearTimeout(t);
  }, [logSearchInput]);

  const loadOverview = useCallback(async (isManualRefresh = false) => {
    overviewAbortRef.current?.abort();
    const controller = new AbortController();
    overviewAbortRef.current = controller;
    if (isManualRefresh) {
      setOverviewRefreshing(true);
    }
    try {
      const ov = await apiRequest<AdminOverview>('/api/admin/overview', {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setOverview(ov);
        setError('');
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : 'Unable to load administrative overview.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setOverviewLoading(false);
        setOverviewRefreshing(false);
      }
    }
  }, []);

  const loadAccounts = useCallback(
    async (page: number) => {
      accountsAbortRef.current?.abort();
      const controller = new AbortController();
      accountsAbortRef.current = controller;
      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: String(accPagination.pageSize),
        });
        if (accSearch) params.set('search', accSearch);
        if (accRoleFilter !== 'ALL') params.set('role', accRoleFilter);
        if (accStatusFilter !== 'ALL') params.set('status', accStatusFilter);
        if (accSynthFilter !== 'all') params.set('synthetic', accSynthFilter);

        const res = await apiRequest<{ accounts: AccountRow[]; pagination: PaginationMeta }>(
          `/api/admin/accounts?${params.toString()}`,
          { signal: controller.signal }
        );
        if (!controller.signal.aborted) {
          setAccounts(res.accounts);
          setAccPagination(res.pagination);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load accounts directory.');
        }
      }
    },
    [accPagination.pageSize, accSearch, accRoleFilter, accStatusFilter, accSynthFilter]
  );

  const loadRecoveryRequests = useCallback(
    async (page: number) => {
      recoveryAbortRef.current?.abort();
      const controller = new AbortController();
      recoveryAbortRef.current = controller;
      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: String(recPagination.pageSize),
        });
        if (recStatusFilter !== 'ALL') params.set('status', recStatusFilter);
        const res = await apiRequest<{
          requests: RecoveryRequestItem[];
          pagination: PaginationMeta;
        }>(`/api/admin/recovery-requests?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setRecoveryRequests(res.requests);
          setRecPagination(res.pagination);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load password recovery queue.');
        }
      }
    },
    [recPagination.pageSize, recStatusFilter]
  );

  const loadAuditLogs = useCallback(
    async (page: number) => {
      auditAbortRef.current?.abort();
      const controller = new AbortController();
      auditAbortRef.current = controller;
      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: String(logPagination.pageSize),
        });
        if (logSearch) params.set('search', logSearch);
        if (logRoleFilter !== 'ALL') params.set('role', logRoleFilter);
        if (logOutcomeFilter !== 'ALL') params.set('outcome', logOutcomeFilter);
        if (logActionFilter.trim()) params.set('action', logActionFilter.trim());
        if (logFromDate) params.set('fromDate', logFromDate);
        if (logToDate) params.set('toDate', logToDate);

        const res = await apiRequest<{ logs: AuditLogRow[]; pagination: PaginationMeta }>(
          `/api/admin/audit-logs?${params.toString()}`,
          { signal: controller.signal }
        );
        if (!controller.signal.aborted) {
          setLogs(res.logs);
          setLogPagination(res.pagination);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load audit logs.');
        }
      }
    },
    [
      logPagination.pageSize,
      logSearch,
      logRoleFilter,
      logOutcomeFilter,
      logActionFilter,
      logFromDate,
      logToDate,
    ]
  );

  const loadAlerts = useCallback(async () => {
    try {
      const res = await apiRequest<{ alerts: AdminAlertRow[] }>('/api/admin/alerts');
      setAlerts(res.alerts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load suspicious activity alerts.');
    }
  }, []);

  const loadConfigs = useCallback(async () => {
    try {
      const res = await apiRequest<{ config: ConfigRow[] }>('/api/admin/config');
      setConfigs(res.config);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load platform configuration.');
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === 'accounts') void loadAccounts(accPagination.page);
  }, [activeTab, accPagination.page, loadAccounts]);

  useEffect(() => {
    if (activeTab === 'recovery') void loadRecoveryRequests(recPagination.page);
  }, [activeTab, recPagination.page, loadRecoveryRequests]);

  useEffect(() => {
    if (activeTab === 'audit') void loadAuditLogs(logPagination.page);
  }, [activeTab, logPagination.page, loadAuditLogs]);

  useEffect(() => {
    if (activeTab === 'alerts') void loadAlerts();
    if (activeTab === 'config') void loadConfigs();
  }, [activeTab, loadAlerts, loadConfigs]);

  const pendingRecoveryCount = overview?.summary.pendingRecoveryRequests ?? 0;

  const adminTabs = useMemo<NavTab[]>(
    () => [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'accounts', label: 'Accounts & Roles', icon: Users },
      {
        id: 'recovery',
        label: 'Password Recovery',
        icon: KeyRound,
        badge: pendingRecoveryCount,
      },
      { id: 'audit', label: 'Activity & Audit Logs', icon: FileText },
      { id: 'alerts', label: 'Suspicious Activity', icon: ShieldAlert },
      { id: 'config', label: 'Configuration', icon: Settings },
    ],
    [pendingRecoveryCount]
  );

  if (!account) return null;

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyKey) return;
    setError('');
    setSuccess('');
    setIssuedInitialPassword(null);
    setBusyKey('create-account');
    try {
      const createdUsername = newUsername.trim();
      const createdRole = newRole;
      const res = await apiRequest<{ ok: boolean; generatedInitialPassword: string | null }>(
        '/api/admin/accounts',
        {
          method: 'POST',
          body: JSON.stringify({
            role: newRole,
            fullName: newName.trim(),
            email: newEmail.trim().toLowerCase(),
            username: createdUsername,
            autoGeneratePassword: autoGeneratePw,
            password: autoGeneratePw ? undefined : newPassword,
            designation: newRole === 'FINANCIAL_ANALYST' ? newExtra.trim() : undefined,
            country: newRole === 'USER' ? newExtra.trim() : undefined,
            preferredCurrency: newCurrency,
          }),
        }
      );
      setNewName('');
      setNewEmail('');
      setNewUsername('');
      setNewPassword('');
      setNewExtra('');
      if (res.generatedInitialPassword) {
        setIssuedInitialPassword({
          username: createdUsername,
          role: createdRole === 'FINANCIAL_ANALYST' ? 'Financial Analyst' : 'Personal Account',
          password: res.generatedInitialPassword,
        });
      }
      setSuccess(`Successfully created ${createdRole === 'FINANCIAL_ANALYST' ? 'Financial Analyst' : 'Personal'} account (@${createdUsername}).`);
      await Promise.all([loadAccounts(1), loadOverview()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleStatusChange = async (
    targetId: string,
    status: 'ACTIVE' | 'DEACTIVATED' | 'REVOKED'
  ) => {
    if (busyKey) return;
    setError('');
    setSuccess('');
    setBusyKey(`status-${targetId}`);
    try {
      await apiRequest(`/api/admin/accounts/${targetId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setSuccess(`Account access updated to ${status}.`);
      await Promise.all([loadAccounts(accPagination.page), loadOverview()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update account status.');
    } finally {
      setBusyKey(null);
    }
  };

  const openEditModal = (acc: AccountRow) => {
    setEditingAccount(acc);
    setEditFullName(acc.full_name);
    setEditEmail(acc.email);
    setEditUsername(acc.username);
    setEditDesignation(acc.designation ?? '');
    setEditCountry(acc.country ?? '');
    setEditCurrency(acc.preferred_currency || 'INR');
  };

  const handleSaveEditAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount || busyKey) return;
    setError('');
    setSuccess('');
    setBusyKey('edit-account');
    try {
      await apiRequest(`/api/admin/accounts/${editingAccount.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editFullName.trim(),
          email: editEmail.trim().toLowerCase(),
          username: editUsername.trim(),
          designation: editDesignation.trim(),
          country: editCountry.trim(),
          preferredCurrency: editCurrency,
        }),
      });
      setEditingAccount(null);
      setSuccess('Account details updated.');
      await loadAccounts(accPagination.page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update account details.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deletingAccount || busyKey) return;
    setError('');
    setSuccess('');
    setBusyKey('delete-account');
    try {
      const targetName = deletingAccount.username;
      await apiRequest(`/api/admin/accounts/${deletingAccount.id}`, { method: 'DELETE' });
      setDeletingAccount(null);
      setSuccess(`Account @${targetName} removed permanently.`);
      await Promise.all([loadAccounts(1), loadOverview()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove account.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleReviewRecovery = async (
    requestId: string,
    decision: 'APPROVE' | 'REJECT'
  ) => {
    if (busyKey) return;
    setError('');
    setSuccess('');
    setBusyKey(`rec-${requestId}-${decision}`);
    try {
      await apiRequest(`/api/admin/recovery-requests/${requestId}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          notes: (reviewNotesMap[requestId] ?? '').trim(),
        }),
      });
      setSuccess(
        decision === 'APPROVE'
          ? 'Password change request approved. Prior sessions were invalidated and the account holder was notified.'
          : 'Password change request declined. The existing password remains unchanged.'
      );
      await Promise.all([loadRecoveryRequests(recPagination.page), loadOverview()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to review recovery request.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateConfig = async (configKey: string, configValue: string) => {
    if (busyKey) return;
    setError('');
    setSuccess('');
    setBusyKey(`cfg-${configKey}`);
    try {
      await apiRequest('/api/admin/config', {
        method: 'PATCH',
        body: JSON.stringify({ configKey, configValue }),
      });
      setSuccess(`Updated ${configKey}.`);
      await loadConfigs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update setting.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <WorkspaceShell
      portalTitle="Administration"
      account={account}
      tabs={adminTabs}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onSignOut={signOut}
      headerAction={
        <button
          type="button"
          onClick={() => void loadOverview(true)}
          disabled={overviewRefreshing}
          aria-label="Refresh dashboard overview"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 text-xs text-[#9AA6D1] hover:text-[#EEF2FF] hover:bg-white/[0.04] disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${overviewRefreshing ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">{overviewRefreshing ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      }
    >
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          {error}
        </div>
      )}
      {success && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200"
        >
          {success}
        </div>
      )}

      {issuedInitialPassword && (
        <div className="rounded-xl border border-[#E5C17B]/40 bg-[#E5C17B]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#E5C17B]">
              One-Time Initial Password for @{issuedInitialPassword.username} ({issuedInitialPassword.role})
            </p>
            <p
              data-testid="generated-initial-password"
              className="font-mono-num text-base font-semibold text-[#EEF2FF] tracking-wide"
            >
              {issuedInitialPassword.password}
            </p>
            <p className="text-[11px] text-[#9AA6D1]">
              Share securely with the account holder now. It is hashed in storage and will not be shown again.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(issuedInitialPassword.password).catch(() => undefined);
                setSuccess('Initial password copied to clipboard.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E5C17B] text-[#070914] text-xs font-semibold"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>
            <button
              type="button"
              onClick={() => setIssuedInitialPassword(null)}
              className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-[#EEF2FF]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && overviewLoading && !overview && (
        <div className="space-y-8" aria-busy="true" aria-label="Loading administrative overview">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="surface-card rounded-xl p-5 min-h-[124px] flex flex-col justify-between gap-3 animate-pulse"
              >
                <div className="h-3.5 w-32 rounded bg-white/10" />
                <div className="h-7 w-24 rounded bg-white/10" />
                <div className="h-3 w-36 rounded bg-white/5" />
              </div>
            ))}
          </div>
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 surface-card rounded-2xl p-6 h-56 animate-pulse bg-white/[0.02]" />
            <div className="lg:col-span-8 surface-card rounded-2xl p-6 h-56 animate-pulse bg-white/[0.02]" />
          </div>
        </div>
      )}

      {activeTab === 'overview' && overview && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch">
            <div className="surface-card rounded-xl p-5 min-h-[124px] flex flex-col justify-between gap-3 min-w-0">
              <p className="text-xs font-medium text-[#9AA6D1] leading-snug truncate">
                Accounts · Analysts · Personal
              </p>
              <p className="text-2xl font-semibold font-mono-num tabular-nums text-[#EEF2FF] leading-none tracking-tight whitespace-nowrap">
                {overview.summary.totalAccounts} · {overview.summary.analystAccounts} · {overview.summary.userAccounts}
              </p>
              <p className="text-[11px] text-[#9AA6D1] leading-snug truncate">
                {overview.summary.activeAccounts} active · {overview.summary.suspendedAccounts} restricted
              </p>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('recovery')}
              data-testid="pending-recovery-card"
              className={`surface-card rounded-xl p-5 min-h-[124px] flex flex-col justify-between gap-3 min-w-0 w-full text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]/60 group ${
                pendingRecoveryCount > 0
                  ? 'border-amber-400/35 hover:border-amber-300/60'
                  : 'hover:border-white/25'
              }`}
            >
              <div className="flex items-start justify-between gap-1.5 w-full min-w-0">
                <span className="text-xs xl:text-[11px] 2xl:text-xs font-medium text-[#9AA6D1] leading-snug">
                  Pending Password Recoveries
                </span>
                <KeyRound
                  aria-hidden="true"
                  className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                    pendingRecoveryCount > 0 ? 'text-amber-300' : 'text-[#9AA6D1]/70'
                  }`}
                />
              </div>
              <p
                data-testid="pending-recovery-count"
                className={`text-2xl font-semibold font-mono-num tabular-nums leading-none tracking-tight ${
                  pendingRecoveryCount > 0 ? 'text-amber-300' : 'text-[#EEF2FF]'
                }`}
              >
                {pendingRecoveryCount}
              </p>
              <div className="flex items-center justify-between gap-2 w-full min-w-0">
                <p className="text-[11px] text-[#9AA6D1] leading-snug truncate">
                  {pendingRecoveryCount === 0
                    ? 'Awaiting administrator review'
                    : pendingRecoveryCount === 1
                    ? '1 request awaiting review'
                    : `${pendingRecoveryCount} requests awaiting review`}
                </p>
                <ArrowRight
                  aria-hidden="true"
                  className="w-3.5 h-3.5 shrink-0 text-[#9AA6D1]/70 group-hover:text-[#22D3EE] group-hover:translate-x-0.5 transition-all"
                />
              </div>
            </button>

            <div className="surface-card rounded-xl p-5 min-h-[124px] flex flex-col justify-between gap-3 min-w-0">
              <p className="text-xs font-medium text-[#9AA6D1] leading-snug truncate">
                Platform Ledger Volume
              </p>
              <p className="text-2xl font-semibold text-[#E5C17B] leading-none tracking-tight whitespace-nowrap">
                <AnimatedCounter value={overview.summary.totalTransactionVolume} currency="INR" />
              </p>
              <p className="text-[11px] text-[#9AA6D1] leading-snug truncate">
                {overview.summary.totalTransactions} recorded entries
              </p>
            </div>

            <div className="surface-card rounded-xl p-5 min-h-[124px] flex flex-col justify-between gap-3 min-w-0">
              <p className="text-xs font-medium text-[#9AA6D1] leading-snug truncate">
                Open Alerts · High Risk
              </p>
              <p className="text-2xl font-semibold font-mono-num tabular-nums text-[#22D3EE] leading-none tracking-tight whitespace-nowrap">
                {overview.summary.openAlerts} · {overview.summary.highAlerts}
              </p>
              <p className="text-[11px] text-[#9AA6D1] leading-snug truncate">
                {overview.summary.activeSessions} active session(s)
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 min-w-0 surface-card rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Activity className="w-5 h-5 text-[#22D3EE]" />
                <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">System Health</h2>
              </div>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between border-b border-white/5 pb-2">
                  <span className="text-[#9AA6D1]">Service Availability</span>
                  <span className="text-emerald-300 font-medium">
                    {overview.health.apiOperational ? 'Operational' : 'Degraded'}
                  </span>
                </div>
                <div className="flex justify-between border-b border-white/5 pb-2">
                  <span className="text-[#9AA6D1]">Data Persistence</span>
                  <span className="text-emerald-300 font-medium">
                    {overview.health.databaseConnected ? 'Healthy' : 'Unavailable'}
                  </span>
                </div>
                <div className="flex justify-between border-b border-white/5 pb-2">
                  <span className="text-[#9AA6D1]">Unread Alerts</span>
                  <span className="font-mono-num text-[#EEF2FF]">
                    {overview.summary.unreadNotifications}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9AA6D1]">Uptime</span>
                  <span className="font-mono-num text-[#EEF2FF]">
                    {overview.health.uptimeSeconds}s
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-8 min-w-0 surface-card rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                  Recent Activity & Security Events
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('audit')}
                  className="text-xs text-[#22D3EE] hover:underline"
                >
                  View full timeline →
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-left text-[#9AA6D1]">
                      <th className="py-2 pr-3">Time</th>
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2 pr-3">Outcome</th>
                      <th className="py-2">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.recentAuditLogs.slice(0, 8).map((l) => (
                      <tr key={l.id} className="border-b border-white/5">
                        <td className="py-2.5 pr-3 font-mono-num text-[#9AA6D1] whitespace-nowrap">
                          {formatDateTime(l.created_at)}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-[#EEF2FF]">{l.action}</td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={
                              l.outcome === 'SUCCESS'
                                ? 'text-emerald-300'
                                : l.outcome === 'DENIED'
                                ? 'text-amber-300'
                                : 'text-rose-300'
                            }
                          >
                            {l.outcome}
                          </span>
                        </td>
                        <td className="py-2.5 text-[#9AA6D1]">{l.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ACCOUNTS & ROLES TAB */}
      {activeTab === 'accounts' && (
        <div className="space-y-8">
          <form onSubmit={handleCreateAccount} className="surface-card rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#EEF2FF] inline-flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-[#22D3EE]" />
              <span>Create Financial Analyst or Personal Account</span>
            </h2>
            <div className="grid sm:grid-cols-3 gap-4">
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as 'FINANCIAL_ANALYST' | 'USER')}
                aria-label="New account role"
                className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
              >
                <option value="FINANCIAL_ANALYST">Financial Analyst</option>
                <option value="USER">Personal Account</option>
              </select>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Full Name"
                className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
              />
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Email Address"
                className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
              />
              <input
                type="text"
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="Username"
                className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
              />
              <input
                type="text"
                required
                value={newExtra}
                onChange={(e) => setNewExtra(e.target.value)}
                placeholder={
                  newRole === 'FINANCIAL_ANALYST'
                    ? 'Professional Designation'
                    : 'Country (e.g. India)'
                }
                className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
              />
              <select
                value={newCurrency}
                onChange={(e) => setNewCurrency(e.target.value)}
                aria-label="Preferred currency"
                className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-[#9AA6D1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoGeneratePw}
                  onChange={(e) => setAutoGeneratePw(e.target.checked)}
                  className="rounded border-white/20 bg-[#070914]"
                />
                <span>Generate secure initial password automatically (shown once)</span>
              </label>

              {!autoGeneratePw && (
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Initial Password (8+ chars, Aa1)"
                  className="flex-1 min-w-[240px] max-w-xs rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-xs text-[#EEF2FF]"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={busyKey === 'create-account'}
              className="px-5 py-2.5 rounded-lg bg-[#22D3EE] text-[#070914] text-xs font-semibold hover:bg-[#38BDF8] disabled:opacity-60 transition-colors"
            >
              {busyKey === 'create-account' ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>

          <div className="surface-card rounded-2xl p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                Account Directory ({accPagination.total})
              </h2>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#9AA6D1] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={accSearchInput}
                    onChange={(e) => setAccSearchInput(e.target.value)}
                    placeholder="Search name, email, username..."
                    className="rounded-lg bg-[#070914] border border-white/15 pl-8 pr-3 py-1.5 text-xs text-[#EEF2FF] w-56"
                  />
                </div>
                <select
                  value={accRoleFilter}
                  onChange={(e) => {
                    setAccRoleFilter(e.target.value);
                    setAccPagination((p) => ({ ...p, page: 1 }));
                  }}
                  aria-label="Filter by role"
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-1.5 text-xs text-[#EEF2FF]"
                >
                  <option value="ALL">All Roles</option>
                  <option value="ADMIN">Administrators</option>
                  <option value="FINANCIAL_ANALYST">Financial Analysts</option>
                  <option value="USER">Personal Accounts</option>
                </select>
                <select
                  value={accStatusFilter}
                  onChange={(e) => {
                    setAccStatusFilter(e.target.value);
                    setAccPagination((p) => ({ ...p, page: 1 }));
                  }}
                  aria-label="Filter by status"
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-1.5 text-xs text-[#EEF2FF]"
                >
                  <option value="ALL">All Status</option>
                  <option value="ACTIVE">Active</option>
                  <option value="DEACTIVATED">Deactivated</option>
                  <option value="REVOKED">Revoked</option>
                </select>
                <select
                  value={accSynthFilter}
                  onChange={(e) => {
                    setAccSynthFilter(e.target.value);
                    setAccPagination((p) => ({ ...p, page: 1 }));
                  }}
                  aria-label="Filter by account origin"
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-1.5 text-xs text-[#EEF2FF]"
                >
                  <option value="all">All Records</option>
                  <option value="real">Standard</option>
                  <option value="synthetic">Sample Set</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-left text-xs text-[#9AA6D1]">
                    <th className="py-2.5 pr-4">Account</th>
                    <th className="py-2.5 pr-4">Role</th>
                    <th className="py-2.5 pr-4">Created / Last Sign-In</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-[#9AA6D1]">
                        No accounts match your current filters.
                      </td>
                    </tr>
                  ) : (
                    accounts.map((acc) => {
                      const isPrimaryAdmin =
                        acc.role_code === 'ADMIN' && acc.is_initial_setup_account;
                      const isSelf = acc.id === account.id;
                      const busyRow = busyKey === `status-${acc.id}`;
                      return (
                        <tr key={acc.id} className="border-b border-white/5">
                          <td className="py-3 pr-4">
                            <div className="flex items-center gap-2">
                              <p className="font-medium text-[#EEF2FF]">{acc.full_name}</p>
                              {acc.is_synthetic && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200">
                                  Sample
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#9AA6D1]">
                              @{acc.username} · {acc.email}
                            </p>
                            <p className="text-[11px] text-[#9AA6D1]/80">
                              {acc.designation || `${acc.country ?? 'Global'} · ${acc.preferred_currency}`}
                            </p>
                          </td>
                          <td className="py-3 pr-4 text-xs text-[#E5C17B] whitespace-nowrap">
                            {acc.role_code === 'FINANCIAL_ANALYST'
                              ? 'Financial Analyst'
                              : acc.role_code === 'ADMIN'
                              ? 'Administrator'
                              : 'Personal Account'}
                          </td>
                          <td className="py-3 pr-4 text-[11px] font-mono-num text-[#9AA6D1] whitespace-nowrap">
                            <p>Created: {formatDateTime(acc.created_at)}</p>
                            <p>Last login: {acc.last_login_at ? formatDateTime(acc.last_login_at) : 'Never'}</p>
                          </td>
                          <td className="py-3 pr-4 text-xs whitespace-nowrap">
                            <span
                              className={
                                acc.status === 'ACTIVE'
                                  ? 'text-emerald-300'
                                  : acc.status === 'DEACTIVATED'
                                  ? 'text-amber-300'
                                  : 'text-rose-300'
                              }
                            >
                              {acc.status}
                            </span>
                          </td>
                          <td className="py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(acc)}
                                aria-label={`Edit ${acc.username}`}
                                className="p-1.5 rounded-md border border-white/10 text-[#9AA6D1] hover:text-[#EEF2FF]"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {acc.status !== 'ACTIVE' && (
                                <button
                                  type="button"
                                  disabled={busyRow}
                                  onClick={() => handleStatusChange(acc.id, 'ACTIVE')}
                                  className="px-2.5 py-1 rounded-md bg-emerald-500/20 text-emerald-200 text-xs font-medium disabled:opacity-50"
                                >
                                  Restore
                                </button>
                              )}
                              {acc.status === 'ACTIVE' && !isSelf && !isPrimaryAdmin && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyRow}
                                    onClick={() => handleStatusChange(acc.id, 'DEACTIVATED')}
                                    className="px-2.5 py-1 rounded-md bg-amber-500/20 text-amber-200 text-xs font-medium disabled:opacity-50"
                                  >
                                    Deactivate
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyRow}
                                    onClick={() => handleStatusChange(acc.id, 'REVOKED')}
                                    className="px-2.5 py-1 rounded-md bg-rose-500/20 text-rose-200 text-xs font-medium disabled:opacity-50"
                                  >
                                    Revoke
                                  </button>
                                </>
                              )}
                              {!isSelf && !isPrimaryAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setDeletingAccount(acc)}
                                  aria-label={`Delete ${acc.username}`}
                                  className="p-1.5 rounded-md border border-rose-500/30 text-rose-300 hover:bg-rose-500/15"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <PaginationBar
              pagination={accPagination}
              onChangePage={(p) => setAccPagination((prev) => ({ ...prev, page: p }))}
            />
          </div>
        </div>
      )}

      {/* PASSWORD RECOVERY REQUESTS TAB */}
      {activeTab === 'recovery' && (
        <div className="surface-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                Password Recovery Requests ({recPagination.total})
              </h2>
              <p className="text-xs text-[#9AA6D1]">
                Review proposed password change requests. Approving updates the hashed credential
                and signs out existing sessions for that account.
              </p>
            </div>
            <select
              value={recStatusFilter}
              onChange={(e) => {
                setRecStatusFilter(e.target.value);
                setRecPagination((p) => ({ ...p, page: 1 }));
              }}
              aria-label="Filter recovery requests by status"
              className="rounded-lg bg-[#070914] border border-white/15 px-3 py-1.5 text-xs text-[#EEF2FF]"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="EXPIRED">Expired</option>
            </select>
          </div>

          {recoveryRequests.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#9AA6D1]">
              No password recovery requests found.
            </p>
          ) : (
            <div className="space-y-4">
              {recoveryRequests.map((reqItem) => {
                const isPending = reqItem.status === 'PENDING';
                const approving = busyKey === `rec-${reqItem.id}-APPROVE`;
                const rejecting = busyKey === `rec-${reqItem.id}-REJECT`;
                return (
                  <div
                    key={reqItem.id}
                    className="rounded-xl border border-white/10 bg-[#070914]/60 p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#EEF2FF]">
                          {reqItem.full_name} (@{reqItem.username})
                        </p>
                        <p className="text-xs text-[#9AA6D1]">
                          {reqItem.email} ·{' '}
                          {reqItem.role_code === 'FINANCIAL_ANALYST'
                            ? 'Financial Analyst'
                            : 'Personal Account'}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          reqItem.status === 'PENDING'
                            ? 'text-amber-300'
                            : reqItem.status === 'APPROVED'
                            ? 'text-emerald-300'
                            : 'text-rose-300'
                        }`}
                      >
                        {reqItem.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-4 text-[11px] font-mono-num text-[#9AA6D1]">
                      <span>Submitted: {formatDateTime(reqItem.created_at)}</span>
                      <span>Expires: {formatDateTime(reqItem.expires_at)}</span>
                      {reqItem.reviewed_at && (
                        <span>
                          Reviewed: {formatDateTime(reqItem.reviewed_at)}
                          {reqItem.reviewer_username ? ` by @${reqItem.reviewer_username}` : ''}
                        </span>
                      )}
                    </div>

                    {reqItem.review_notes && (
                      <p className="text-xs text-[#9AA6D1]">Note: {reqItem.review_notes}</p>
                    )}

                    {isPending && (
                      <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-white/5">
                        <input
                          type="text"
                          value={reviewNotesMap[reqItem.id] ?? ''}
                          onChange={(e) =>
                            setReviewNotesMap((prev) => ({ ...prev, [reqItem.id]: e.target.value }))
                          }
                          placeholder="Optional review note for the requester..."
                          className="flex-1 rounded-lg bg-[#070914] border border-white/15 px-3 py-1.5 text-xs text-[#EEF2FF]"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={approving || rejecting}
                            onClick={() => handleReviewRecovery(reqItem.id, 'APPROVE')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-200 text-xs font-semibold hover:bg-emerald-500/30 disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{approving ? 'Approving...' : 'Approve'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={approving || rejecting}
                            onClick={() => handleReviewRecovery(reqItem.id, 'REJECT')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-500/20 text-rose-200 text-xs font-semibold hover:bg-rose-500/30 disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{rejecting ? 'Rejecting...' : 'Reject'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <PaginationBar
            pagination={recPagination}
            onChangePage={(p) => setRecPagination((prev) => ({ ...prev, page: p }))}
          />
        </div>
      )}

      {/* ACTIVITY & AUDIT LOGS TAB */}
      {activeTab === 'audit' && (
        <div className="surface-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
              Activity & Security Audit Timeline ({logPagination.total})
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#9AA6D1] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={logSearchInput}
                onChange={(e) => setLogSearchInput(e.target.value)}
                placeholder="Search details or user..."
                className="w-full rounded-lg bg-[#070914] border border-white/15 pl-8 pr-3 py-1.5 text-xs text-[#EEF2FF]"
              />
            </div>
            <select
              value={logRoleFilter}
              onChange={(e) => {
                setLogRoleFilter(e.target.value);
                setLogPagination((p) => ({ ...p, page: 1 }));
              }}
              aria-label="Filter audit logs by role"
              className="rounded-lg bg-[#070914] border border-white/15 px-3 py-1.5 text-xs text-[#EEF2FF]"
            >
              <option value="ALL">All Roles</option>
              <option value="ADMIN">Administrator</option>
              <option value="FINANCIAL_ANALYST">Financial Analyst</option>
              <option value="USER">Personal Account</option>
            </select>
            <select
              value={logOutcomeFilter}
              onChange={(e) => {
                setLogOutcomeFilter(e.target.value);
                setLogPagination((p) => ({ ...p, page: 1 }));
              }}
              aria-label="Filter audit logs by outcome"
              className="rounded-lg bg-[#070914] border border-white/15 px-3 py-1.5 text-xs text-[#EEF2FF]"
            >
              <option value="ALL">All Outcomes</option>
              <option value="SUCCESS">Success</option>
              <option value="DENIED">Denied</option>
              <option value="FAILURE">Failure</option>
            </select>
            <input
              type="text"
              value={logActionFilter}
              onChange={(e) => {
                setLogActionFilter(e.target.value);
                setLogPagination((p) => ({ ...p, page: 1 }));
              }}
              placeholder="Action (e.g. LOGIN, RECOVERY)"
              className="rounded-lg bg-[#070914] border border-white/15 px-3 py-1.5 text-xs text-[#EEF2FF]"
            />
            <div className="flex gap-2">
              <input
                type="date"
                value={logFromDate}
                onChange={(e) => {
                  setLogFromDate(e.target.value);
                  setLogPagination((p) => ({ ...p, page: 1 }));
                }}
                aria-label="From date"
                className="w-1/2 rounded-lg bg-[#070914] border border-white/15 px-2 py-1.5 text-[11px] text-[#EEF2FF]"
              />
              <input
                type="date"
                value={logToDate}
                onChange={(e) => {
                  setLogToDate(e.target.value);
                  setLogPagination((p) => ({ ...p, page: 1 }));
                }}
                aria-label="To date"
                className="w-1/2 rounded-lg bg-[#070914] border border-white/15 px-2 py-1.5 text-[11px] text-[#EEF2FF]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-white/10 text-left text-[#9AA6D1]">
                  <th className="py-2.5 pr-4">Timestamp</th>
                  <th className="py-2.5 pr-4">Actor & Role</th>
                  <th className="py-2.5 pr-4">Action</th>
                  <th className="py-2.5 pr-4">Outcome</th>
                  <th className="py-2.5">Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#9AA6D1]">
                      No audit events match the selected filters.
                    </td>
                  </tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.id} className="border-b border-white/5">
                      <td className="py-2.5 pr-4 font-mono-num text-[#9AA6D1] whitespace-nowrap">
                        {formatDateTime(l.created_at)}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        <p className="text-[#EEF2FF]">
                          {l.actor_username ? `@${l.actor_username}` : 'System'}
                        </p>
                        <p className="text-[10px] text-[#9AA6D1]">{l.actor_role || 'SYSTEM'}</p>
                      </td>
                      <td className="py-2.5 pr-4 font-medium text-[#22D3EE] whitespace-nowrap">
                        {l.action}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        <span
                          className={
                            l.outcome === 'SUCCESS'
                              ? 'text-emerald-300'
                              : l.outcome === 'DENIED'
                              ? 'text-amber-300'
                              : 'text-rose-300'
                          }
                        >
                          {l.outcome}
                        </span>
                      </td>
                      <td className="py-2.5 text-[#9AA6D1]">{l.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <PaginationBar
            pagination={logPagination}
            onChangePage={(p) => setLogPagination((prev) => ({ ...prev, page: p }))}
          />
        </div>
      )}

      {/* ALERTS TAB */}
      {activeTab === 'alerts' && (
        <div className="surface-card rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
            Platform Suspicious Activity Monitor ({alerts.length})
          </h2>
          {alerts.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#9AA6D1]">No alerts recorded.</p>
          ) : (
            <div className="space-y-3">
              {alerts.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-white/10 bg-[#070914]/60 p-4 space-y-1"
                >
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-amber-300">
                      {a.severity} · Risk {a.risk_score}/100
                    </span>
                    <span className="text-[#9AA6D1]">{a.status}</span>
                  </div>
                  <p className="text-sm text-[#EEF2FF]">
                    {a.merchant} · {formatCurrency(a.amount, a.currency)} (@{a.owner_username})
                  </p>
                  <p className="text-xs text-[#9AA6D1]">{a.reason}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CONFIG TAB */}
      {activeTab === 'config' && (
        <div className="surface-card rounded-2xl p-6 space-y-5 max-w-3xl">
          <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
            Platform Governance Configuration
          </h2>
          <div className="space-y-4">
            {configs.map((cfg) => (
              <ConfigEditorRow
                key={cfg.config_key}
                cfg={cfg}
                busy={busyKey === `cfg-${cfg.config_key}`}
                onSave={handleUpdateConfig}
              />
            ))}
          </div>
        </div>
      )}

      {/* EDIT ACCOUNT MODAL */}
      {editingAccount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Account"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveEditAccount}
            className="surface-card rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-semibold text-[#EEF2FF]">
              Edit @{editingAccount.username}
            </h3>
            <div className="space-y-3">
              <input
                type="text"
                required
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                placeholder="Full Name"
                className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
              />
              <input
                type="text"
                required
                value={editUsername}
                onChange={(e) => setEditUsername(e.target.value)}
                placeholder="Username"
                className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
              />
              <input
                type="email"
                required
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                placeholder="Email Address"
                className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
              />
              {editingAccount.role_code !== 'USER' && (
                <input
                  type="text"
                  value={editDesignation}
                  onChange={(e) => setEditDesignation(e.target.value)}
                  placeholder="Designation"
                  className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
                />
              )}
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={editCountry}
                  onChange={(e) => setEditCountry(e.target.value)}
                  placeholder="Country"
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
                />
                <select
                  value={editCurrency}
                  onChange={(e) => setEditCurrency(e.target.value)}
                  aria-label="Edit currency"
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingAccount(null)}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs text-[#EEF2FF]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyKey === 'edit-account'}
                className="px-4 py-2 rounded-lg bg-[#22D3EE] text-[#070914] text-xs font-semibold disabled:opacity-60"
              >
                {busyKey === 'edit-account' ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deletingAccount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Account Deletion"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <div className="surface-card rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold text-[#EEF2FF]">
              Remove Account Permanently?
            </h3>
            <p className="text-sm text-[#9AA6D1] leading-relaxed">
              This will permanently remove <strong className="text-[#EEF2FF]">{deletingAccount.full_name}</strong>{' '}
              (@{deletingAccount.username}) and revoke any active sessions. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingAccount(null)}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs text-[#EEF2FF]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyKey === 'delete-account'}
                onClick={() => void handleConfirmDeleteAccount()}
                className="px-4 py-2 rounded-lg bg-rose-500 text-white text-xs font-semibold disabled:opacity-60"
              >
                {busyKey === 'delete-account' ? 'Removing...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
};

const PaginationBar: React.FC<{
  pagination: PaginationMeta;
  onChangePage: (page: number) => void;
}> = ({ pagination, onChangePage }) => {
  if (pagination.totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between pt-3 border-t border-white/10 text-xs text-[#9AA6D1]">
      <span>
        Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={pagination.page <= 1}
          onClick={() => onChangePage(pagination.page - 1)}
          className="px-3 py-1 rounded-md border border-white/15 text-[#EEF2FF] disabled:opacity-40"
        >
          Previous
        </button>
        <button
          type="button"
          disabled={pagination.page >= pagination.totalPages}
          onClick={() => onChangePage(pagination.page + 1)}
          className="px-3 py-1 rounded-md border border-white/15 text-[#EEF2FF] disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </div>
  );
};

const ConfigEditorRow: React.FC<{
  cfg: ConfigRow;
  busy: boolean;
  onSave: (key: string, val: string) => Promise<void>;
}> = ({ cfg, busy, onSave }) => {
  const [val, setVal] = useState(cfg.config_value);
  useEffect(() => {
    setVal(cfg.config_value);
  }, [cfg.config_value]);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
      <div className="space-y-0.5">
        <p className="text-sm font-medium text-[#EEF2FF]">{cfg.config_key}</p>
        <p className="text-xs text-[#9AA6D1]">{cfg.description}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <input
          type="text"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          aria-label={cfg.config_key}
          className="w-28 rounded-lg bg-[#070914] border border-white/15 px-3 py-1.5 text-xs font-mono-num text-[#EEF2FF]"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => onSave(cfg.config_key, val)}
          className="px-3.5 py-1.5 rounded-lg bg-[#22D3EE] text-[#070914] text-xs font-semibold disabled:opacity-60"
        >
          {busy ? 'Saving...' : 'Update'}
        </button>
      </div>
    </div>
  );
};
