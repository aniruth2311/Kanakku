import React, { Suspense, lazy, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Lock,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

const FinancialLattice3D = lazy(() =>
  import('../components/FinancialLattice3D').then((m) => ({ default: m.FinancialLattice3D }))
);

interface LandingPageProps {
  onNavigatePortal: () => void;
  onNavigateSignup: () => void;
}

const CAPABILITIES = [
  {
    index: '01',
    title: 'Expense Intelligence',
    description:
      'Automated transaction classification across everyday categories while preserving manual refinements whenever you recategorize an entry.',
    icon: BarChart3,
  },
  {
    index: '02',
    title: 'Financial Activity Analysis',
    description:
      'Unified monthly and yearly cash-flow visibility across inflows, recurring commitments, discretionary spend, and savings targets.',
    icon: Activity,
  },
  {
    index: '03',
    title: 'Suspicious Activity Identification',
    description:
      'Explainable risk scoring evaluates amount outliers, rapid transaction velocity, off-hour patterns, and near-duplicate charges for review.',
    icon: ShieldAlert,
  },
  {
    index: '04',
    title: 'Financial Trend Forecasting',
    description:
      'Forward-looking cash-flow projections with explicit confidence bands and clear safeguards when historical history is still emerging.',
    icon: TrendingUp,
  },
  {
    index: '05',
    title: 'Intelligent Financial Insights',
    description:
      'Plain-language monthly summaries, budget alerts, and savings recommendations designed for clarity without claiming guaranteed outcomes.',
    icon: Sparkles,
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onNavigatePortal,
  onNavigateSignup,
}) => {
  const [prismError, setPrismError] = useState(false);
  const [vaultError, setVaultError] = useState(false);
  const [policyModal, setPolicyModal] = useState<'privacy' | 'security' | null>(null);

  return (
    <div className="min-h-screen bg-[#070914] text-[#EEF2FF]">
      {/* Top Navigation — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#070914]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-xl font-bold tracking-tight text-[#EEF2FF] whitespace-nowrap shrink-0"
          >
            Kanakku
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#9AA6D1]">
            <a
              href="#capabilities"
              className="hover:text-[#EEF2FF] transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#intelligence"
              className="hover:text-[#EEF2FF] transition-colors whitespace-nowrap shrink-0"
            >
              Intelligence
            </a>
            <a
              href="#forecasting"
              className="hover:text-[#EEF2FF] transition-colors whitespace-nowrap shrink-0"
            >
              Forecasting
            </a>
            <a
              href="#security"
              className="hover:text-[#EEF2FF] transition-colors whitespace-nowrap shrink-0"
            >
              Security
            </a>
          </nav>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onNavigatePortal}
              className="text-sm font-medium text-[#9AA6D1] hover:text-[#EEF2FF] transition-colors whitespace-nowrap shrink-0"
            >
              Login
            </button>
            <button
              type="button"
              onClick={onNavigateSignup}
              className="px-4 py-2 rounded-lg bg-[#22D3EE] text-[#070914] text-sm font-semibold hover:bg-[#38BDF8] transition-colors whitespace-nowrap shrink-0"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-white/8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-40 right-0 w-[620px] h-[620px] rounded-full bg-[#8B5CF6]/12 blur-[140px]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-32 -left-24 w-[520px] h-[520px] rounded-full bg-[#22D3EE]/10 blur-[130px]"
          />

          <div className="max-w-7xl mx-auto px-6 py-14 lg:py-20 grid lg:grid-cols-12 gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="lg:col-span-6 flex flex-col justify-center space-y-6"
            >
              <p className="text-xs font-medium tracking-wide text-[#22D3EE]">
                Financial Clarity · Anomaly Vigilance · Forward Planning
              </p>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold leading-[1.08] tracking-tight text-[#EEF2FF] text-balance">
                Precision financial intelligence for every decision.
              </h1>

              <p className="text-base sm:text-lg text-[#9AA6D1] leading-relaxed max-w-xl">
                Kanakku brings automated expense categorization, unusual activity detection,
                cash-flow forecasting, and clear financial insights together in one disciplined workspace.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={onNavigateSignup}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#22D3EE] text-[#070914] text-sm font-semibold hover:bg-[#38BDF8] transition-colors whitespace-nowrap"
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onNavigatePortal}
                  className="px-6 py-3 rounded-lg border border-white/15 bg-white/[0.03] text-[#EEF2FF] text-sm font-medium hover:bg-white/[0.07] transition-colors whitespace-nowrap"
                >
                  Login to Workspace
                </button>
              </div>
            </motion.div>

            <div className="lg:col-span-6 min-h-[380px] lg:min-h-[460px] rounded-2xl border border-white/10 bg-[#0B0E1F] overflow-hidden">
              <Suspense
                fallback={
                  <div className="w-full h-full min-h-[340px] flex items-center justify-center">
                    <svg viewBox="0 0 240 240" className="w-48 h-48 opacity-75" aria-hidden="true">
                      <circle cx="120" cy="120" r="88" fill="none" stroke="#22D3EE" strokeOpacity="0.25" strokeWidth="1.5" />
                      <circle cx="120" cy="120" r="64" fill="none" stroke="#8B5CF6" strokeOpacity="0.3" strokeWidth="1.5" />
                      <polygon points="120,46 168,120 120,194 72,120" fill="#E5C17B" fillOpacity="0.16" stroke="#E5C17B" strokeOpacity="0.6" strokeWidth="1.5" />
                    </svg>
                  </div>
                }
              >
                <FinancialLattice3D />
              </Suspense>
            </div>
          </div>

          {/* Quantified Highlights Strip */}
          <div className="max-w-7xl mx-auto px-6 pb-14">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 border-t border-white/10 pt-8">
              <div>
                <p className="font-mono-num text-2xl font-semibold text-[#E5C17B]">11 Categories</p>
                <p className="text-sm text-[#9AA6D1] mt-1">Automated classification with manual overrides</p>
              </div>
              <div>
                <p className="font-mono-num text-2xl font-semibold text-[#22D3EE]">4 Risk Signals</p>
                <p className="text-sm text-[#9AA6D1] mt-1">Outliers, velocity bursts, duplicates, off-hours</p>
              </div>
              <div>
                <p className="font-mono-num text-2xl font-semibold text-[#EEF2FF]">Up to 12 Mo</p>
                <p className="text-sm text-[#9AA6D1] mt-1">Confidence-banded cash-flow projections</p>
              </div>
              <div>
                <p className="font-mono-num text-2xl font-semibold text-[#8B5CF6]">CSV & Manual</p>
                <p className="text-sm text-[#9AA6D1] mt-1">Validated ledger import and exportable reports</p>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Section */}
        <section id="capabilities" className="max-w-7xl mx-auto px-6 py-20 space-y-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-medium text-[#E5C17B]">Core Capabilities</p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#EEF2FF] text-balance">
              Built to turn raw transaction streams into structured financial judgment.
            </h2>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {CAPABILITIES.map((cap, idx) => {
              const Icon = cap.icon;
              return (
                <motion.div
                  key={cap.index}
                  initial={{ opacity: 0.92, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.1 }}
                  transition={{ duration: 0.35, delay: idx * 0.04 }}
                  className={`surface-card rounded-2xl p-7 space-y-4 ${
                    idx === 0 ? 'lg:col-span-2' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-[#9AA6D1]">
                    <span className="font-mono-num text-[#E5C17B]">{cap.index}</span>
                    <Icon className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-xl font-semibold text-[#EEF2FF]">
                    {cap.index}. {cap.title}
                  </h3>
                  <p className="text-sm text-[#9AA6D1] leading-relaxed">{cap.description}</p>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* Intelligence & Forecasting Showcase */}
        <section id="intelligence" className="border-y border-white/8 bg-[#0B0E1F]/60">
          <div className="max-w-7xl mx-auto px-6 py-20 grid lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-white/10 bg-[#0E1227]">
              {!prismError ? (
                <img
                  src="/src/assets/images/kanakku_intelligence_prism_1798141826058.jpg"
                  alt="Refracting obsidian glass prism representing multi-layered financial intelligence"
                  referrerPolicy="no-referrer"
                  onError={() => setPrismError(true)}
                  className="w-full h-full object-cover aspect-video"
                />
              ) : (
                <div className="aspect-video flex items-center justify-center bg-gradient-to-br from-[#121733] to-[#070914] p-8">
                  <BarChart3 className="w-12 h-12 text-[#22D3EE]" />
                </div>
              )}
            </div>

            <div id="forecasting" className="lg:col-span-6 space-y-6">
              <p className="text-xs font-medium text-[#22D3EE]">
                Activity Analysis · Forecasting · Insights
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#EEF2FF] text-balance">
                Understand spending patterns before they compound.
              </h2>
              <p className="text-sm sm:text-base text-[#9AA6D1] leading-relaxed">
                Kanakku tracks category-level momentum, evaluates monthly budgets in real time, and
                identifies unusual outliers for review without jumping to unsupported conclusions.
              </p>

              <div className="space-y-4 border-t border-white/10 pt-6 text-sm">
                <div className="flex items-start justify-between gap-4">
                  <span className="font-medium text-[#EEF2FF]">Explainable Risk Scoring</span>
                  <span className="text-[#9AA6D1] text-right">
                    Clear rationale for every flagged entry
                  </span>
                </div>
                <div className="flex items-start justify-between gap-4 border-t border-white/8 pt-4">
                  <span className="font-medium text-[#EEF2FF]">Confidence-Aware Projections</span>
                  <span className="text-[#9AA6D1] text-right">
                    Explicit ranges and insufficient-data safeguards
                  </span>
                </div>
                <div className="flex items-start justify-between gap-4 border-t border-white/8 pt-4">
                  <span className="font-medium text-[#EEF2FF]">Actionable Recommendations</span>
                  <span className="text-[#9AA6D1] text-right">
                    Plain-language budgeting and savings guidance
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Security & Privacy Section */}
        <section id="security" className="max-w-7xl mx-auto px-6 py-20 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <p className="text-xs font-medium text-[#E5C17B]">Security & Privacy</p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#EEF2FF] text-balance">
              Engineered for strict ownership isolation and verifiable access governance.
            </h2>
            <p className="text-sm sm:text-base text-[#9AA6D1] leading-relaxed">
              Every financial record is scoped strictly to its authenticated owner. Passwords are
              salted and hashed before storage, sessions expire automatically, and sensitive bank
              PINs or external card credentials are never requested.
            </p>

            <div className="grid sm:grid-cols-2 gap-6 pt-2">
              <div className="surface-card rounded-xl p-5 space-y-2">
                <Lock className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
                <h3 className="font-display text-base font-semibold text-[#EEF2FF]">
                  Isolated Ledger Boundaries
                </h3>
                <p className="text-xs text-[#9AA6D1] leading-relaxed">
                  Server-side authorization verifies account ownership on every read, mutation, and
                  report export.
                </p>
              </div>
              <div className="surface-card rounded-xl p-5 space-y-2">
                <ShieldAlert className="w-5 h-5 text-[#E5C17B]" aria-hidden="true" />
                <h3 className="font-display text-base font-semibold text-[#EEF2FF]">
                  Tamper-Resistant Audit Trail
                </h3>
                <p className="text-xs text-[#9AA6D1] leading-relaxed">
                  Authentication events, access denials, and alert reviews are continuously logged
                  for accountability.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-white/10 bg-[#0E1227]">
            {!vaultError ? (
              <img
                src="/src/assets/images/kanakku_security_vault_1798141826739.jpg"
                alt="Precision dark titanium and champagne gold security mechanism"
                referrerPolicy="no-referrer"
                onError={() => setVaultError(true)}
                className="w-full h-full object-cover aspect-square"
              />
            ) : (
              <div className="aspect-square flex items-center justify-center bg-gradient-to-br from-[#121733] to-[#070914] p-8">
                <Lock className="w-12 h-12 text-[#E5C17B]" />
              </div>
            )}
          </div>
        </section>

        {/* Final CTA */}
        <section className="max-w-7xl mx-auto px-6 pb-20">
          <div className="surface-card rounded-2xl p-10 sm:p-14 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
            <div className="space-y-2 max-w-xl">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#EEF2FF]">
                Ready to bring disciplined intelligence to your financial records?
              </h2>
              <p className="text-sm text-[#9AA6D1]">
                Enter the Kanakku access gateway to configure or sign into your workspace.
              </p>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={onNavigateSignup}
                className="px-6 py-3 rounded-lg bg-[#22D3EE] text-[#070914] text-sm font-semibold hover:bg-[#38BDF8] transition-colors whitespace-nowrap"
              >
                Get Started
              </button>
              <button
                type="button"
                onClick={onNavigatePortal}
                className="px-6 py-3 rounded-lg border border-white/15 text-sm font-medium text-[#EEF2FF] hover:bg-white/[0.06] transition-colors whitespace-nowrap"
              >
                Login
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Professional Footer */}
      <footer className="border-t border-white/10 bg-[#070914]">
        <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-[#9AA6D1]">
          <div className="space-y-1">
            <span className="font-display text-base font-semibold text-[#EEF2FF]">Kanakku</span>
            <p>Financial Intelligence Platform · © {new Date().getFullYear()} Kanakku</p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#capabilities" className="hover:text-[#EEF2FF] transition-colors">
              Capabilities
            </a>
            <a href="#intelligence" className="hover:text-[#EEF2FF] transition-colors">
              Intelligence
            </a>
            <button
              type="button"
              onClick={() => setPolicyModal('privacy')}
              className="hover:text-[#EEF2FF] transition-colors"
            >
              Privacy Notice
            </button>
            <button
              type="button"
              onClick={() => setPolicyModal('security')}
              className="hover:text-[#EEF2FF] transition-colors"
            >
              Security Practices
            </button>
          </div>
        </div>
      </footer>

      {policyModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={policyModal === 'privacy' ? 'Privacy Notice' : 'Security Practices'}
        >
          <div className="surface-card rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold text-[#EEF2FF]">
              {policyModal === 'privacy' ? 'Privacy Notice' : 'Security Practices'}
            </h3>
            <p className="text-sm text-[#9AA6D1] leading-relaxed">
              {policyModal === 'privacy'
                ? 'Kanakku isolates financial records to authenticated owners and never requests banking passwords, card PINs, or payment credentials. Analytical summaries and forecasts are informational aids and do not guarantee financial outcomes.'
                : 'Kanakku enforces server-side session expiration, salted cryptographic password hashing, role-isolated API checks, and audit logging. Automated risk indicators highlight unusual patterns for human review rather than making unilateral fraud determinations.'}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPolicyModal(null)}
                className="px-4 py-2 rounded-lg bg-[#22D3EE] text-[#070914] text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
