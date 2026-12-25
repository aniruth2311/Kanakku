import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Download,
  FileSearch,
  LayoutDashboard,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  apiRequest,
  formatCurrency,
  formatDateTime,
  formatShortDate,
  getAuthToken,
} from '../lib/api';
import { WorkspaceShell, type NavTab } from '../components/WorkspaceShell';
import {
  AnimatedCounter,
  CashFlowChart,
  CategoryBreakdownChart,
} from '../components/charts/Charts';

const ANALYST_TABS: NavTab[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transaction Explorer', icon: Activity },
  { id: 'investigations', label: 'Suspicious Activity', icon: ShieldAlert },
  { id: 'forecast', label: 'Trends & Insights', icon: TrendingUp },
  { id: 'reports', label: 'Reports & Export', icon: FileSearch },
];

interface AnalystOverview {
  summary: {
    totalTransactions: number;
    totalInflow: number;
    totalOutflow: number;
    netCashFlow: number;
    openAlerts: number;
    highSeverityAlerts: number;
    investigationsCompleted: number;
  };
  categoryBreakdown: Array<{ category: string; total: number }>;
  cashFlowSeries: Array<{ month: string; inflow: number; outflow: number; net: number }>;
  recentTransactions: Array<{
    id: string;
    owner_username: string;
    tx_type: 'INCOME' | 'EXPENSE';
    amount: number;
    currency: string;
    category: string;
    merchant: string;
    occurred_at: string;
    risk_score: number;
  }>;
  alerts: AnalystAlert[];
  recentInvestigations: InvestigationEntry[];
}

interface AnalystAlert {
  id: string;
  transaction_id: string;
  owner_username: string;
  risk_score: number;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  reason: string;
  status: string;
  merchant: string;
  amount: number;
  currency: string;
  category: string;
  occurred_at: string;
}

interface InvestigationEntry {
  id: string;
  alert_id: string;
  analyst_username: string;
  outcome: string;
  notes: string;
  created_at: string;
}

interface AnalystIntelligence {
  forecast: {
    sufficient_data: boolean;
    confidence_level: string;
    months_analyzed: number;
    historical: Array<{ month: string; income: number; expense: number; net: number }>;
    projections: Array<{ month: string; projected_income: number; projected_expense: number; projected_net: number }>;
    trend_summary: string;
    limitations: string[];
  };
  insights: Array<{ title: string; summary: string; category: string }>;
}

export const AnalystPortal: React.FC = () => {
  const { account, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [overview, setOverview] = useState<AnalystOverview | null>(null);
  const [intel, setIntel] = useState<AnalystIntelligence | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Investigation form state
  const [selectedAlertId, setSelectedAlertId] = useState<string>('');
  const [outcome, setOutcome] = useState<'REVIEWING' | 'CLEARED' | 'CONFIRMED_SUSPICIOUS' | 'ESCALATED'>('REVIEWING');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'json' | null>(null);

  // Explorer filter
  const [catFilter, setCatFilter] = useState('ALL');

  const loadWorkspace = useCallback(async () => {
    setError('');
    try {
      const ov = await apiRequest<AnalystOverview>('/api/analyst/overview');
      setOverview(ov);
      if (ov.alerts.length > 0) {
        setSelectedAlertId((prev) => prev || ov.alerts[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analyst workspace.');
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    void loadWorkspace();
    (async () => {
      try {
        const intelRes = await apiRequest<AnalystIntelligence>('/api/analyst/intelligence');
        if (mounted) setIntel(intelRes);
      } catch {
        // deterministic insights handled cleanly on next refresh
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadWorkspace]);

  if (!account) return null;

  const handleInvestigate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAlertId) return;
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      await apiRequest(`/api/analyst/alerts/${selectedAlertId}/investigate`, {
        method: 'POST',
        body: JSON.stringify({ outcome, notes: notes.trim() }),
      });
      setNotes('');
      setSuccess(`Recorded investigation outcome: ${outcome}.`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit investigation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = async (format: 'csv' | 'json') => {
    if (exportingFormat) return;
    setExportingFormat(format);
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/analyst/report/export?format=${format}`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kanakku-analyst-report.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download report.');
    } finally {
      setExportingFormat(null);
    }
  };

  const chartSeries = [
    ...(overview?.cashFlowSeries ?? []).map((m) => ({
      label: m.month,
      income: m.inflow,
      expense: m.outflow,
      isProjected: false,
    })),
    ...(intel?.forecast.projections ?? []).map((p) => ({
      label: `${p.month} (Est.)`,
      income: p.projected_income,
      expense: p.projected_expense,
      isProjected: true,
    })),
  ];

  const categories = Array.from(
    new Set((overview?.recentTransactions ?? []).map((t) => t.category))
  );
  const filteredTx = (overview?.recentTransactions ?? []).filter(
    (t) => catFilter === 'ALL' || t.category === catFilter
  );

  return (
    <WorkspaceShell
      portalTitle="Financial Analysis Workspace"
      account={account}
      tabs={ANALYST_TABS}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onSignOut={signOut}
      headerAction={
        <button
          type="button"
          disabled={Boolean(exportingFormat)}
          onClick={() => handleExport('csv')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8B5CF6] text-white text-xs font-semibold hover:bg-[#7C3AED] disabled:opacity-60 whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          <span>{exportingFormat === 'csv' ? 'Exporting...' : 'Export CSV'}</span>
        </button>
      }
    >
      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {success}
        </div>
      )}

      {activeTab === 'overview' && overview && (
        <div className="space-y-8">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="surface-card rounded-xl p-5 space-y-2">
              <span className="text-xs text-[#9AA6D1]">Total Inflow</span>
              <p className="text-2xl font-semibold text-[#22D3EE]">
                <AnimatedCounter value={overview.summary.totalInflow} currency="INR" />
              </p>
            </div>
            <div className="surface-card rounded-xl p-5 space-y-2">
              <span className="text-xs text-[#9AA6D1]">Total Outflow</span>
              <p className="text-2xl font-semibold text-[#E5C17B]">
                <AnimatedCounter value={overview.summary.totalOutflow} currency="INR" />
              </p>
            </div>
            <div className="surface-card rounded-xl p-5 space-y-2">
              <span className="text-xs text-[#9AA6D1]">Open Alerts · High Risk</span>
              <p className="text-2xl font-semibold font-mono-num text-amber-300">
                {overview.summary.openAlerts} · {overview.summary.highSeverityAlerts}
              </p>
            </div>
            <div className="surface-card rounded-xl p-5 space-y-2">
              <span className="text-xs text-[#9AA6D1]">Investigations Logged</span>
              <p className="text-2xl font-semibold font-mono-num text-[#8B5CF6]">
                {overview.summary.investigationsCompleted}
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 surface-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                Cash-Flow & Projection Analysis
              </h2>
              <CashFlowChart
                data={chartSeries}
                currency="INR"
                emptyText="No platform transactions have been recorded yet."
              />
            </div>
            <div className="lg:col-span-5 surface-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                Expenditure Concentration
              </h2>
              <CategoryBreakdownChart items={overview.categoryBreakdown} currency="INR" />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'transactions' && overview && (
        <div className="surface-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
              Transaction Ledger ({filteredTx.length})
            </h2>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              aria-label="Filter transactions by category"
              className="rounded-lg bg-[#070914] border border-white/15 px-3 py-1.5 text-xs text-[#EEF2FF]"
            >
              <option value="ALL">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          {filteredTx.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#9AA6D1]">
              No transactions available for analysis yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-left text-xs text-[#9AA6D1]">
                    <th className="py-2.5 pr-4">Date</th>
                    <th className="py-2.5 pr-4">Account</th>
                    <th className="py-2.5 pr-4">Merchant</th>
                    <th className="py-2.5 pr-4">Category</th>
                    <th className="py-2.5 pr-4 text-right">Risk Score</th>
                    <th className="py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTx.map((tx) => (
                    <tr key={tx.id} className="border-b border-white/5">
                      <td className="py-3 pr-4 font-mono-num text-xs text-[#9AA6D1]">
                        {formatShortDate(tx.occurred_at)}
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#9AA6D1]">@{tx.owner_username}</td>
                      <td className="py-3 pr-4 font-medium text-[#EEF2FF]">{tx.merchant}</td>
                      <td className="py-3 pr-4 text-xs text-[#9AA6D1]">{tx.category}</td>
                      <td className="py-3 pr-4 text-right font-mono-num text-xs">
                        <span className={tx.risk_score >= 55 ? 'text-amber-300' : 'text-[#9AA6D1]'}>
                          {tx.risk_score}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono-num text-[#EEF2FF]">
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
      )}

      {activeTab === 'investigations' && overview && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 surface-card rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
              Flagged Activity Queue ({overview.alerts.length})
            </h2>
            {overview.alerts.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#9AA6D1]">
                No suspicious activity alerts pending investigation.
              </p>
            ) : (
              <div className="space-y-3">
                {overview.alerts.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedAlertId(a.id)}
                    className={`w-full text-left rounded-xl border p-4 transition-colors ${
                      selectedAlertId === a.id
                        ? 'border-[#22D3EE] bg-[#22D3EE]/10'
                        : 'border-white/10 bg-[#070914]/60 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-amber-300">
                        {a.severity} · Score {a.risk_score}
                      </span>
                      <span className="text-[#9AA6D1]">{a.status}</span>
                    </div>
                    <p className="text-sm font-medium text-[#EEF2FF] mt-1">
                      {a.merchant} · {formatCurrency(a.amount, a.currency)} (@{a.owner_username})
                    </p>
                    <p className="text-xs text-[#9AA6D1] mt-1">{a.reason}</p>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-6">
            <form onSubmit={handleInvestigate} className="surface-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
                Record Investigation Outcome
              </h2>
              <div className="space-y-1">
                <label htmlFor="inv-outcome" className="text-xs text-[#9AA6D1]">Determination</label>
                <select
                  id="inv-outcome"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as typeof outcome)}
                  className="w-full rounded-lg bg-[#070914] border border-white/15 px-3 py-2 text-sm text-[#EEF2FF]"
                >
                  <option value="REVIEWING">Under Review</option>
                  <option value="CLEARED">Cleared (Authorized Pattern)</option>
                  <option value="CONFIRMED_SUSPICIOUS">Confirmed Suspicious Activity</option>
                  <option value="ESCALATED">Escalate for Governance Review</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="inv-notes" className="text-xs text-[#9AA6D1]">Investigation Notes</label>
                <textarea
                  id="inv-notes"
                  rows={4}
                  required
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Document evidence, merchant verification, and rationale..."
                  className="w-full rounded-lg bg-[#070914] border border-white/15 p-3 text-sm text-[#EEF2FF]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || !selectedAlertId}
                className="w-full py-2.5 rounded-lg bg-[#22D3EE] text-[#070914] text-xs font-semibold disabled:opacity-50"
              >
                {submitting ? 'Recording...' : 'Submit Investigation Outcome'}
              </button>
            </form>

            <div className="surface-card rounded-2xl p-6 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#EEF2FF]">
                Investigation History
              </h3>
              {overview.recentInvestigations.length === 0 ? (
                <p className="text-xs text-[#9AA6D1]">No outcomes recorded yet.</p>
              ) : (
                <div className="space-y-3 max-h-64 overflow-y-auto">
                  {overview.recentInvestigations.map((inv) => (
                    <div key={inv.id} className="border-b border-white/5 pb-2 text-xs space-y-1">
                      <div className="flex justify-between text-[#E5C17B]">
                        <span className="font-semibold">{inv.outcome}</span>
                        <span className="font-mono-num text-[#9AA6D1]">
                          {formatDateTime(inv.created_at)}
                        </span>
                      </div>
                      <p className="text-[#EEF2FF]">{inv.notes}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'forecast' && (
        <div className="space-y-6">
          <div className="surface-card rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
              Portfolio Trend Projection ({intel?.forecast.confidence_level ?? 'Pending'})
            </h2>
            {intel?.forecast.sufficient_data ? (
              <CashFlowChart data={chartSeries} currency="INR" />
            ) : (
              <p className="text-sm text-[#9AA6D1]">
                {intel?.forecast.trend_summary || 'Insufficient historical activity for projection.'}
              </p>
            )}
          </div>

          <div className="surface-card rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#EEF2FF]">
              Analytical Insights
            </h2>
            <div className="grid md:grid-cols-2 gap-4">
              {(intel?.insights ?? []).map((item, idx) => (
                <div key={idx} className="rounded-xl border border-white/10 bg-[#070914]/60 p-4 space-y-1.5">
                  <span className="text-xs font-medium text-[#8B5CF6]">{item.category}</span>
                  <h3 className="font-display text-base font-semibold text-[#EEF2FF]">{item.title}</h3>
                  <p className="text-xs text-[#9AA6D1] leading-relaxed">{item.summary}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'reports' && overview && (
        <div className="surface-card rounded-2xl p-8 space-y-4 max-w-2xl">
          <h2 className="font-display text-xl font-semibold text-[#EEF2FF]">
            Financial Performance & Investigation Reports
          </h2>
          <p className="text-sm text-[#9AA6D1]">
            Download structured datasets covering {overview.summary.totalTransactions} recorded
            transactions and {overview.alerts.length} suspicious activity reviews.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#22D3EE] text-[#070914] text-xs font-semibold"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV Ledger</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('json')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-white/15 text-xs font-medium text-[#EEF2FF]"
            >
              <Download className="w-4 h-4" />
              <span>Export JSON Audit Package</span>
            </button>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
};
