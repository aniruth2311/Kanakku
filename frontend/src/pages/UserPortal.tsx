import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  ListOrdered,
  PiggyBank,
  Plus,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  apiRequest,
  formatCurrency,
  formatShortDate,
  getAuthToken,
} from '../lib/api';
import { WorkspaceShell, type NavTab } from '../components/WorkspaceShell';
import {
  AnimatedCounter,
  CashFlowChart,
  CategoryBreakdownChart,
} from '../components/charts/Charts';

const USER_TABS: NavTab[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', icon: ListOrdered },
  { id: 'budgets', label: 'Budgets & Goals', icon: PiggyBank },
  { id: 'intelligence', label: 'Trends & Insights', icon: Sparkles },
  { id: 'alerts', label: 'Activity Alerts', icon: AlertTriangle },
  { id: 'settings', label: 'Reports & Settings', icon: Settings },
];

interface UserOverviewData {
  currency: string;
  summary: {
    totalIncome: number;
    totalExpense: number;
    netBalance: number;
    savingsRate: number;
    transactionCount: number;
    openAlertsCount: number;
  };
  categoryBreakdown: Array<{ category: string; total: number }>;
  monthlySeries: Array<{ month: string; income: number; expense: number }>;
  recentTransactions: TransactionItem[];
  budgets: BudgetItem[];
  goals: GoalItem[];
  alerts: AlertItem[];
}

interface TransactionItem {
  id: string;
  tx_type: 'INCOME' | 'EXPENSE';
  amount: number;
  currency: string;
  category: string;
  is_manual_category: number | boolean;
  merchant: string;
  description: string;
  occurred_at: string;
  source: string;
  risk_score: number;
}

interface CategoryItem {
  id: string;
  name: string;
  kind: string;
  is_system: number | boolean;
}

interface BudgetItem {
  id: string;
  category: string;
  monthly_limit: number;
  currency: string;
  period_month: string;
}

interface GoalItem {
  id: string;
  title: string;
  target_amount: number;
  current_amount: number;
  currency: string;
  target_date: string;
  status: string;
}

interface AlertItem {
  id: string;
  transaction_id: string;
  risk_score: number;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  reason: string;
  status: string;
  merchant?: string;
  amount?: number;
  currency?: string;
  category?: string;
  occurred_at?: string;
}

interface IntelligenceResponse {
  forecast: {
    sufficient_data: boolean;
    confidence_level: string;
    trend_direction?: string;
    months_analyzed: number;
    historical: Array<{ month: string; income: number; expense: number; net: number }>;
    projections: Array<{
      month: string;
      projected_income: number;
      projected_expense: number;
      projected_net: number;
      expense_lower_bound: number;
      expense_upper_bound: number;
    }>;
    trend_summary: string;
    limitations: string[];
  };
  insights: Array<{ title: string; summary: string; category: string }>;
  sourceMode: string;
}

export const UserPortal: React.FC = () => {
  const { account, signOut, refreshAccount } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [overview, setOverview] = useState<UserOverviewData | null>(null);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [intel, setIntel] = useState<IntelligenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [bannerError, setBannerError] = useState('');
  const [bannerSuccess, setBannerSuccess] = useState('');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'INCOME' | 'EXPENSE'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  // Manual Transaction Form
  const [txType, setTxType] = useState<'INCOME' | 'EXPENSE'>('EXPENSE');
  const [txAmount, setTxAmount] = useState('');
  const [txMerchant, setTxMerchant] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [txCategory, setTxCategory] = useState('AUTO');
  const [submittingTx, setSubmittingTx] = useState(false);

  // CSV Import
  const [csvText, setCsvText] = useState('');
  const [importingCsv, setImportingCsv] = useState(false);

  // Custom Category
  const [newCatName, setNewCatName] = useState('');

  // Budget Form
  const [budgetCat, setBudgetCat] = useState('Food');
  const [budgetLimit, setBudgetLimit] = useState('');
  const [budgetMonth, setBudgetMonth] = useState(() => new Date().toISOString().slice(0, 7));

  // Goal Form
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('0');
  const [goalDate, setGoalDate] = useState('2027-06-30');

  // Profile Form
  const [profName, setProfName] = useState(account?.fullName ?? '');
  const [profCountry, setProfCountry] = useState(account?.country ?? '');
  const [profCurrency, setProfCurrency] = useState(account?.preferredCurrency ?? 'INR');
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'json' | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const loadAll = useCallback(async () => {
    setBannerError('');
    try {
      const [ov, txRes, catRes, altRes] = await Promise.all([
        apiRequest<UserOverviewData>('/api/user/overview'),
        apiRequest<{ transactions: TransactionItem[] }>('/api/user/transactions'),
        apiRequest<{ categories: CategoryItem[] }>('/api/user/categories'),
        apiRequest<{ alerts: AlertItem[] }>('/api/user/alerts'),
      ]);
      setOverview(ov);
      setTransactions(txRes.transactions);
      setCategories(catRes.categories);
      setAlerts(altRes.alerts);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to load workspace data.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadIntelligence = useCallback(async () => {
    try {
      const data = await apiRequest<IntelligenceResponse>('/api/user/intelligence');
      setIntel(data);
    } catch {
      // ignore if empty
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (activeTab === 'intelligence' || activeTab === 'overview') {
      void loadIntelligence();
    }
  }, [activeTab, loadIntelligence]);

  useEffect(() => {
    if (account) {
      setProfName(account.fullName);
      setProfCountry(account.country ?? '');
      setProfCurrency(account.preferredCurrency);
    }
  }, [account]);

  if (!account) return null;
  const currency = overview?.currency ?? account.preferredCurrency ?? 'INR';

  const handleCreateTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError('');
    setBannerSuccess('');
    setSubmittingTx(true);
    try {
      const res = await apiRequest<{ transaction: TransactionItem }>('/api/user/transactions', {
        method: 'POST',
        body: JSON.stringify({
          txType,
          amount: Number(txAmount),
          currency,
          merchant: txMerchant.trim(),
          description: txDesc.trim(),
          occurredAt: new Date(txDate).toISOString(),
          category: txCategory,
        }),
      });
      setTxAmount('');
      setTxMerchant('');
      setTxDesc('');
      setTxCategory('AUTO');
      setBannerSuccess(`Recorded ${res.transaction.category} transaction.`);
      await Promise.all([loadAll(), loadIntelligence()]);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to add transaction.');
    } finally {
      setSubmittingTx(false);
    }
  };

  const handleUpdateCategory = async (txId: string, category: string) => {
    setBannerError('');
    try {
      await apiRequest(`/api/user/transactions/${txId}`, {
        method: 'PATCH',
        body: JSON.stringify({ category }),
      });
      setBannerSuccess(`Updated category to ${category} (manual override preserved).`);
      await loadAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to update category.');
    }
  };

  const handleDeleteTx = async (txId: string) => {
    setBannerError('');
    try {
      await apiRequest(`/api/user/transactions/${txId}`, { method: 'DELETE' });
      await Promise.all([loadAll(), loadIntelligence()]);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to delete transaction.');
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError('');
    setBannerSuccess('');
    setImportingCsv(true);
    try {
      const res = await apiRequest<{
        importedCount: number;
        skippedCount: number;
        flaggedCount: number;
      }>('/api/user/transactions/import-csv', {
        method: 'POST',
        body: JSON.stringify({ csvText }),
      });
      setCsvText('');
      setBannerSuccess(
        `Imported ${res.importedCount} transaction(s)` +
          (res.flaggedCount > 0 ? ` · ${res.flaggedCount} flagged for review.` : '.')
      );
      await Promise.all([loadAll(), loadIntelligence()]);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setImportingCsv(false);
    }
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCsvText(reader.result);
    };
    reader.readAsText(file);
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setBannerError('');
    try {
      await apiRequest('/api/user/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName.trim(), kind: 'EXPENSE' }),
      });
      setNewCatName('');
      await loadAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to add category.');
    }
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError('');
    try {
      await apiRequest('/api/user/budgets', {
        method: 'POST',
        body: JSON.stringify({
          category: budgetCat,
          monthlyLimit: Number(budgetLimit),
          currency,
          periodMonth: budgetMonth,
        }),
      });
      setBudgetLimit('');
      setBannerSuccess(`Saved monthly budget for ${budgetCat}.`);
      await loadAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to save budget.');
    }
  };

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError('');
    try {
      await apiRequest('/api/user/goals', {
        method: 'POST',
        body: JSON.stringify({
          title: goalTitle.trim(),
          targetAmount: Number(goalTarget),
          currentAmount: Number(goalCurrent || 0),
          currency,
          targetDate: goalDate,
        }),
      });
      setGoalTitle('');
      setGoalTarget('');
      setGoalCurrent('0');
      setBannerSuccess('Savings goal created.');
      await loadAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to create savings goal.');
    }
  };

  const handleIncrementGoal = async (goal: GoalItem, delta: number) => {
    try {
      await apiRequest(`/api/user/goals/${goal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ currentAmount: Number(goal.current_amount) + delta }),
      });
      await loadAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to update goal.');
    }
  };

  const handleUpdateAlert = async (alertId: string, status: 'REVIEWING' | 'CLEARED') => {
    try {
      await apiRequest(`/api/user/alerts/${alertId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to update alert.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    setBannerError('');
    setBannerSuccess('');
    setSavingProfile(true);
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: profName.trim(),
          country: profCountry.trim(),
          preferredCurrency: profCurrency,
        }),
      });
      await refreshAccount();
      await loadAll();
      setBannerSuccess('Profile settings updated.');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDownloadReport = async (format: 'csv' | 'json') => {
    if (exportingFormat) return;
    setExportingFormat(format);
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/user/report/export?format=${format}`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Report export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kanakku-personal-report.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to export report.');
    } finally {
      setExportingFormat(null);
    }
  };

  const filteredTransactions = transactions.filter((tx) => {
    if (typeFilter !== 'ALL' && tx.tx_type !== typeFilter) return false;
    if (categoryFilter !== 'ALL' && tx.category !== categoryFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        tx.merchant.toLowerCase().includes(q) ||
        tx.description.toLowerCase().includes(q) ||
        tx.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const combinedChartData = [
    ...(overview?.monthlySeries ?? []).map((m) => ({
      label: m.month,
      income: m.income,
      expense: m.expense,
      isProjected: false,
    })),
    ...(intel?.forecast.projections ?? []).map((p) => ({
      label: `${p.month} (Est.)`,
      income: p.projected_income,
      expense: p.projected_expense,
      isProjected: true,
    })),
  ];

  const categorySpendMap: Record<string, number> = {};
  for (const item of overview?.categoryBreakdown ?? []) {
    categorySpendMap[item.category] = item.total;
  }

  return (
    <WorkspaceShell
      portalTitle="Personal Finance"
      account={account}
      tabs={USER_TABS}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onSignOut={signOut}
      headerAction={
        <button
          type="button"
          onClick={() => setActiveTab('transactions')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#22D3EE] text-[#070914] text-xs font-semibold hover:bg-[#38BDF8] transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Add Transaction</span>
        </button>
      }
    >
      {bannerError && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {bannerError}
        </div>
      )}
      {bannerSuccess && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {bannerSuccess}
        </div>
      )}

      {loading && !overview ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="surface-card rounded-xl p-6 h-28 animate-pulse bg-white/[0.03]" />
          ))}
        </div>
      ) : null}

      {activeTab === 'overview' && overview && (
        <div className="space-y-8">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="surface-card rounded-xl p-5 space-y-2">
              <span className="text-xs text-[#9AA6D1]">Total Income</span>
              <p className="text-2xl font-semibold text-[#22D3EE]">
                <AnimatedCounter value={overview.summary.totalIncome} currency={currency} />
              </p>
            </div>
            <div className="surface-card rounded-xl p-5 space-y-2">
              <span className="text-xs text-[#9AA6D1]">Total Expenses</span>
              <p className="text-2xl font-semibold text-[#E5C17B]">
                <AnimatedCounter value={overview.summary.totalExpense} currency={currency} />
              </p>
            </div>
            <div className="surface-card rounded-xl p-5 space-y-2">
              <span className="text-xs text-[#9AA6D1]">Net Balance</span>
              <p className="text-2xl font-semibold text-[#EEF2FF]">
                <AnimatedCounter value={overview.summary.netBalance} currency={currency} />
              </p>
            </div>
            <div className="surface-card rounded-xl p-5 space-y-2">
              <span className="text-xs text-[#9AA6D1]">Savings Rate · Open Alerts</span>
              <p className="text-2xl font-semibold font-mono-num text-[#8B5CF6]">
                {overview.summary.savingsRate}% · {overview.summary.openAlertsCount}
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 surface-card rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                  Income & Expense Trajectory
                </h2>
                <span className="text-xs text-[#9AA6D1]">Monthly Overview</span>
              </div>
              <CashFlowChart
                data={combinedChartData}
                currency={currency}
                emptyText="Record your first income or expense entries to plot cash flow."
              />
            </div>

            <div className="lg:col-span-5 surface-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                Spending by Category
              </h2>
              <CategoryBreakdownChart items={overview.categoryBreakdown} currency={currency} />
            </div>
          </div>

          <div className="surface-card rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                Recent Transactions
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('transactions')}
                className="text-xs text-[#22D3EE] hover:underline"
              >
                Manage All ({overview.summary.transactionCount})
              </button>
            </div>
            {overview.recentTransactions.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm text-[#9AA6D1]">
                  No transactions recorded yet. Add a manual entry or import a CSV statement.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('transactions')}
                  className="px-4 py-2 rounded-lg bg-[#22D3EE] text-[#070914] text-xs font-semibold"
                >
                  Log First Entry
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-left text-xs text-[#9AA6D1]">
                      <th className="py-2.5 pr-4">Date</th>
                      <th className="py-2.5 pr-4">Merchant</th>
                      <th className="py-2.5 pr-4">Category</th>
                      <th className="py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.recentTransactions.map((tx) => (
                      <tr key={tx.id} className="border-b border-white/5 hover:bg-white/[0.02]">
                        <td className="py-3 pr-4 font-mono-num text-xs text-[#9AA6D1]">
                          {formatShortDate(tx.occurred_at)}
                        </td>
                        <td className="py-3 pr-4 font-medium text-[#EEF2FF]">{tx.merchant}</td>
                        <td className="py-3 pr-4 text-xs text-[#9AA6D1]">{tx.category}</td>
                        <td
                          className={`py-3 text-right font-mono-num font-medium ${
                            tx.tx_type === 'INCOME' ? 'text-emerald-300' : 'text-[#EEF2FF]'
                          }`}
                        >
                          {tx.tx_type === 'INCOME' ? '+' : '-'}
                          {formatCurrency(tx.amount, tx.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'transactions' && (
        <div className="space-y-8">
          <div className="grid lg:grid-cols-12 gap-6">
            {/* Manual Entry */}
            <form
              onSubmit={handleCreateTransaction}
              className="lg:col-span-7 surface-card rounded-2xl p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                Manual Transaction Entry
              </h2>
              <div className="grid sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label htmlFor="tx-type" className="text-xs text-[#9AA6D1]">Type</label>
                  <select
                    id="tx-type"
                    value={txType}
                    onChange={(e) => setTxType(e.target.value as 'INCOME' | 'EXPENSE')}
                    className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
                  >
                    <option value="EXPENSE">Expense</option>
                    <option value="INCOME">Income</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="tx-amount" className="text-xs text-[#9AA6D1]">
                    Amount ({currency})
                  </label>
                  <input
                    id="tx-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm font-mono-num text-[#EEF2FF]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="tx-date" className="text-xs text-[#9AA6D1]">Date</label>
                  <input
                    id="tx-date"
                    type="date"
                    required
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm font-mono-num text-[#EEF2FF]"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label htmlFor="tx-merchant" className="text-xs text-[#9AA6D1]">
                    Merchant or Income Source
                  </label>
                  <input
                    id="tx-merchant"
                    type="text"
                    required
                    value={txMerchant}
                    onChange={(e) => setTxMerchant(e.target.value)}
                    placeholder="e.g. Fresh Basket Market"
                    className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="tx-category" className="text-xs text-[#9AA6D1]">Category</label>
                  <select
                    id="tx-category"
                    value={txCategory}
                    onChange={(e) => setTxCategory(e.target.value)}
                    className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
                  >
                    <option value="AUTO">Auto-Categorize</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="tx-desc" className="text-xs text-[#9AA6D1]">Notes / Description</label>
                <input
                  id="tx-desc"
                  type="text"
                  value={txDesc}
                  onChange={(e) => setTxDesc(e.target.value)}
                  placeholder="Optional details for categorization and review"
                  className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
                />
              </div>

              <button
                type="submit"
                disabled={submittingTx}
                className="px-5 py-2.5 rounded-lg bg-[#22D3EE] text-[#070914] text-xs font-semibold hover:bg-[#38BDF8] disabled:opacity-60"
              >
                {submittingTx ? 'Recording...' : 'Record Transaction'}
              </button>
            </form>

            {/* CSV Import + Custom Category */}
            <div className="lg:col-span-5 space-y-6">
              <form onSubmit={handleImportCsv} className="surface-card rounded-2xl p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-semibold text-[#EEF2FF] inline-flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-[#22D3EE]" />
                    <span>CSV Import</span>
                  </h2>
                  <label className="text-xs text-[#22D3EE] cursor-pointer hover:underline">
                    Upload CSV
                    <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="sr-only" />
                  </label>
                </div>
                <p className="text-xs text-[#9AA6D1]">
                  Headers: <span className="font-mono-num">date,type,amount,merchant,description</span>
                </p>
                <textarea
                  rows={4}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder={'date,type,amount,merchant,description\n2026-12-10,EXPENSE,640,Blue Tokai Coffee,Breakfast'}
                  className="w-full rounded-lg bg-[#070914] border border-white/15 p-3 text-xs font-mono-num text-[#EEF2FF]"
                />
                <button
                  type="submit"
                  disabled={importingCsv || !csvText.trim()}
                  className="w-full py-2 rounded-lg border border-[#22D3EE]/40 text-[#22D3EE] text-xs font-semibold hover:bg-[#22D3EE]/10 disabled:opacity-50"
                >
                  {importingCsv ? 'Importing...' : 'Validate & Import CSV'}
                </button>
              </form>

              <form onSubmit={handleAddCategory} className="surface-card rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-sm font-semibold text-[#EEF2FF]">
                  Add Custom Category
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="e.g. Subscriptions"
                    className="flex-1 rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-xs text-[#EEF2FF]"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-white/10 text-xs font-semibold text-[#EEF2FF] hover:bg-white/15"
                  >
                    Add
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Transaction History Table */}
          <div className="surface-card rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                Transaction History ({filteredTransactions.length})
              </h2>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search merchant or note..."
                  aria-label="Search transactions"
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-1.5 text-xs text-[#EEF2FF]"
                />
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as 'ALL' | 'INCOME' | 'EXPENSE')}
                  aria-label="Filter by type"
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-1.5 text-xs text-[#EEF2FF]"
                >
                  <option value="ALL">All Types</option>
                  <option value="INCOME">Income</option>
                  <option value="EXPENSE">Expense</option>
                </select>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filter by category"
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-1.5 text-xs text-[#EEF2FF]"
                >
                  <option value="ALL">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>

            {filteredTransactions.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#9AA6D1]">
                No matching transactions found.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-left text-xs text-[#9AA6D1]">
                      <th className="py-2.5 pr-4">Date</th>
                      <th className="py-2.5 pr-4">Merchant & Notes</th>
                      <th className="py-2.5 pr-4">Category (Editable)</th>
                      <th className="py-2.5 pr-4 text-right">Risk Score</th>
                      <th className="py-2.5 pr-4 text-right">Amount</th>
                      <th className="py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTransactions.map((tx) => (
                      <tr key={tx.id} className="border-b border-white/5 hover:bg-white/[0.02]">
                        <td className="py-3 pr-4 font-mono-num text-xs text-[#9AA6D1] whitespace-nowrap">
                          {formatShortDate(tx.occurred_at)}
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2 font-medium text-[#EEF2FF]">
                            {tx.tx_type === 'INCOME' ? (
                              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <ArrowUpRight className="w-3.5 h-3.5 text-[#E5C17B] shrink-0" />
                            )}
                            <span>{tx.merchant}</span>
                          </div>
                          {tx.description && (
                            <p className="text-xs text-[#9AA6D1] truncate max-w-xs">{tx.description}</p>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <select
                            value={tx.category}
                            onChange={(e) => handleUpdateCategory(tx.id, e.target.value)}
                            aria-label={`Category for ${tx.merchant}`}
                            className="rounded-md bg-[#070914] border border-white/15 px-2.5 py-1 text-xs text-[#EEF2FF]"
                          >
                            {categories.map((c) => (
                              <option key={c.id} value={c.name}>{c.name}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 pr-4 text-right font-mono-num text-xs">
                          <span className={tx.risk_score >= 55 ? 'text-amber-300' : 'text-[#9AA6D1]'}>
                            {tx.risk_score}
                          </span>
                        </td>
                        <td
                          className={`py-3 pr-4 text-right font-mono-num font-medium whitespace-nowrap ${
                            tx.tx_type === 'INCOME' ? 'text-emerald-300' : 'text-[#EEF2FF]'
                          }`}
                        >
                          {tx.tx_type === 'INCOME' ? '+' : '-'}
                          {formatCurrency(tx.amount, tx.currency)}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteTx(tx.id)}
                            aria-label={`Delete ${tx.merchant}`}
                            className="p-1.5 rounded-md text-[#9AA6D1] hover:text-rose-300 hover:bg-rose-500/10"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'budgets' && overview && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 space-y-6">
            <form onSubmit={handleSaveBudget} className="surface-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                Monthly Category Budget
              </h2>
              <div className="grid sm:grid-cols-3 gap-3">
                <select
                  value={budgetCat}
                  onChange={(e) => setBudgetCat(e.target.value)}
                  aria-label="Budget category"
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
                >
                  {categories
                    .filter((c) => c.kind !== 'INCOME')
                    .map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                </select>
                <input
                  type="number"
                  min="1"
                  required
                  value={budgetLimit}
                  onChange={(e) => setBudgetLimit(e.target.value)}
                  placeholder={`Limit (${currency})`}
                  aria-label="Monthly budget limit"
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm font-mono-num text-[#EEF2FF]"
                />
                <input
                  type="month"
                  required
                  value={budgetMonth}
                  onChange={(e) => setBudgetMonth(e.target.value)}
                  aria-label="Budget month"
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm font-mono-num text-[#EEF2FF]"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#22D3EE] text-[#070914] text-xs font-semibold"
              >
                Save Budget
              </button>
            </form>

            <div className="surface-card rounded-2xl p-6 space-y-4">
              <h3 className="font-display text-base font-semibold text-[#EEF2FF]">
                Active Budgets ({overview.budgets.length})
              </h3>
              {overview.budgets.length === 0 ? (
                <p className="text-sm text-[#9AA6D1]">No budgets configured yet.</p>
              ) : (
                <div className="space-y-4">
                  {overview.budgets.map((b) => {
                    const spent = categorySpendMap[b.category] ?? 0;
                    const pct = Math.min(100, Math.round((spent / b.monthly_limit) * 100));
                    const over = spent > b.monthly_limit;
                    return (
                      <div key={b.id} className="space-y-2 border-b border-white/5 pb-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#EEF2FF]">
                            {b.category} · {b.period_month}
                          </span>
                          <span className={`font-mono-num ${over ? 'text-rose-300' : 'text-[#9AA6D1]'}`}>
                            {formatCurrency(spent, b.currency)} / {formatCurrency(b.monthly_limit, b.currency)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${over ? 'bg-rose-400' : 'bg-[#22D3EE]'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-6">
            <form onSubmit={handleCreateGoal} className="surface-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                Create Savings Goal
              </h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="Goal title (e.g. Emergency Reserve)"
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
                />
                <input
                  type="date"
                  required
                  value={goalDate}
                  onChange={(e) => setGoalDate(e.target.value)}
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm font-mono-num text-[#EEF2FF]"
                />
                <input
                  type="number"
                  min="1"
                  required
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  placeholder={`Target (${currency})`}
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm font-mono-num text-[#EEF2FF]"
                />
                <input
                  type="number"
                  min="0"
                  value={goalCurrent}
                  onChange={(e) => setGoalCurrent(e.target.value)}
                  placeholder={`Initial saved (${currency})`}
                  className="rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm font-mono-num text-[#EEF2FF]"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#E5C17B] text-[#070914] text-xs font-semibold"
              >
                Create Goal
              </button>
            </form>

            <div className="surface-card rounded-2xl p-6 space-y-4">
              <h3 className="font-display text-base font-semibold text-[#EEF2FF]">
                Savings Goals ({overview.goals.length})
              </h3>
              {overview.goals.length === 0 ? (
                <p className="text-sm text-[#9AA6D1]">No savings goals added yet.</p>
              ) : (
                <div className="space-y-4">
                  {overview.goals.map((g) => {
                    const pct = Math.min(100, Math.round((g.current_amount / g.target_amount) * 100));
                    return (
                      <div key={g.id} className="space-y-2 border-b border-white/5 pb-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#EEF2FF]">
                            {g.title} · {g.status}
                          </span>
                          <span className="font-mono-num text-[#E5C17B]">
                            {formatCurrency(g.current_amount, g.currency)} / {formatCurrency(g.target_amount, g.currency)} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                          <div className="h-full rounded-full bg-[#E5C17B]" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="flex items-center justify-between text-xs pt-1">
                          <span className="text-[#9AA6D1]">Target: {g.target_date}</span>
                          <button
                            type="button"
                            onClick={() => handleIncrementGoal(g, Math.max(500, Math.round(g.target_amount * 0.1)))}
                            className="text-[#22D3EE] hover:underline"
                          >
                            + Add Contribution
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'intelligence' && (
        <div className="space-y-6">
          <div className="surface-card rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                  Financial Trend Forecast
                </h2>
                <p className="text-xs text-[#9AA6D1]">
                  Confidence Level: <span className="text-[#E5C17B] font-medium">{intel?.forecast.confidence_level ?? 'Loading'}</span>
                </p>
              </div>
              <span className="text-xs text-[#9AA6D1]">
                Months Analyzed: {intel?.forecast.months_analyzed ?? 0}
              </span>
            </div>

            {intel?.forecast.sufficient_data ? (
              <div className="space-y-4">
                <CashFlowChart data={combinedChartData} currency={currency} />
                <p className="text-sm text-[#EEF2FF]">{intel.forecast.trend_summary}</p>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/15 p-6 text-sm text-[#9AA6D1]">
                {intel?.forecast.trend_summary ||
                  'Add transactions spanning at least 2 distinct months to generate forward projections.'}
              </div>
            )}

            {intel?.forecast.limitations && (
              <div className="border-t border-white/10 pt-3 space-y-1 text-xs text-[#9AA6D1]">
                {intel.forecast.limitations.map((lim, i) => (
                  <p key={i}>• {lim}</p>
                ))}
              </div>
            )}
          </div>

          <div className="surface-card rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                Personalized Financial Insights
              </h2>
              <span className="text-xs text-[#9AA6D1]">Informational guidance only</span>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              {(intel?.insights ?? []).map((item, idx) => (
                <div key={idx} className="rounded-xl border border-white/10 bg-[#070914]/60 p-4 space-y-1.5">
                  <span className="text-xs font-medium text-[#22D3EE]">{item.category}</span>
                  <h3 className="font-display text-base font-semibold text-[#EEF2FF]">{item.title}</h3>
                  <p className="text-xs text-[#9AA6D1] leading-relaxed">{item.summary}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'alerts' && (
        <div className="surface-card rounded-2xl p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
              Suspicious Activity Alerts ({alerts.length})
            </h2>
            <p className="text-xs text-[#9AA6D1]">
              Automated indicators identify unusual spending patterns for review and do not confirm fraud on their own.
            </p>
          </div>
          {alerts.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#9AA6D1]">
              No unusual transaction alerts currently flagged on your account.
            </p>
          ) : (
            <div className="space-y-3">
              {alerts.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-white/10 bg-[#070914]/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-amber-300">{a.severity} RISK</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num text-[#9AA6D1]">Score {a.risk_score}/100</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#EEF2FF]">{a.status}</span>
                    </div>
                    <p className="text-sm font-medium text-[#EEF2FF]">
                      {a.merchant} {a.amount ? `(${formatCurrency(a.amount, a.currency || currency)})` : ''}
                    </p>
                    <p className="text-xs text-[#9AA6D1]">{a.reason}</p>
                  </div>
                  {!['CLEARED', 'CONFIRMED_SUSPICIOUS'].includes(a.status) && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleUpdateAlert(a.id, 'REVIEWING')}
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-[#EEF2FF] hover:bg-white/[0.06]"
                      >
                        Mark Reviewing
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateAlert(a.id, 'CLEARED')}
                        className="px-3 py-1.5 rounded-lg bg-[#22D3EE] text-[#070914] text-xs font-semibold"
                      >
                        Confirm Authorized
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'settings' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={handleSaveProfile} className="lg:col-span-6 surface-card rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
              Profile & Currency Preferences
            </h2>
            <div className="space-y-1">
              <label htmlFor="prof-name" className="text-xs text-[#9AA6D1]">Full Name</label>
              <input
                id="prof-name"
                type="text"
                required
                value={profName}
                onChange={(e) => setProfName(e.target.value)}
                className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="prof-country" className="text-xs text-[#9AA6D1]">Country</label>
                <input
                  id="prof-country"
                  type="text"
                  value={profCountry}
                  onChange={(e) => setProfCountry(e.target.value)}
                  className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="prof-currency" className="text-xs text-[#9AA6D1]">Preferred Currency</label>
                <select
                  id="prof-currency"
                  value={profCurrency}
                  onChange={(e) => setProfCurrency(e.target.value)}
                  className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
                >
                  {['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'CAD', 'AUD', 'JPY'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 rounded-lg bg-[#22D3EE] text-[#070914] text-xs font-semibold disabled:opacity-60"
            >
              {savingProfile ? 'Saving...' : 'Save Preferences'}
            </button>
          </form>

          <div className="lg:col-span-6 space-y-6">
            <div className="surface-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                Downloadable Financial Reports
              </h2>
              <p className="text-xs text-[#9AA6D1]">
                Export your complete personal transaction ledger and risk scores for external archival.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={Boolean(exportingFormat)}
                  onClick={() => handleDownloadReport('csv')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#22D3EE] text-[#070914] text-xs font-semibold disabled:opacity-60"
                >
                  <Download className="w-4 h-4" />
                  <span>{exportingFormat === 'csv' ? 'Preparing CSV...' : 'Download CSV Report'}</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(exportingFormat)}
                  onClick={() => handleDownloadReport('json')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-[#EEF2FF] hover:bg-white/[0.06] disabled:opacity-60"
                >
                  <Download className="w-4 h-4" />
                  <span>{exportingFormat === 'json' ? 'Preparing JSON...' : 'Download JSON Report'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
};
