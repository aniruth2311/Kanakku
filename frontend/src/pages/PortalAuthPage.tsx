import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, type RoleCode } from '../lib/api';

interface PortalAuthPageProps {
  initialView?: 'portal' | 'signup';
  onBackHome: () => void;
  onNavigatePortal?: () => void;
  onNavigateSignup?: () => void;
  onAuthenticated: (role: RoleCode) => void;
}

const ROLE_META: Record<
  RoleCode,
  {
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  ADMIN: {
    title: 'Administrator',
    subtitle: 'Account governance, analyst provisioning, recovery approvals, and audit oversight.',
    icon: ShieldCheck,
  },
  FINANCIAL_ANALYST: {
    title: 'Financial Analyst',
    subtitle: 'Cash-flow diagnostics, suspicious activity investigation, and trend analysis.',
    icon: UserCheck,
  },
  USER: {
    title: 'Personal Account',
    subtitle: 'Personal income, expenses, budgets, savings goals, alerts, and insights.',
    icon: Wallet,
  },
};

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'CAD', 'AUD', 'JPY'];

export const PortalAuthPage: React.FC<PortalAuthPageProps> = ({
  initialView = 'portal',
  onBackHome,
  onNavigatePortal,
  onNavigateSignup,
  onAuthenticated,
}) => {
  const { adminInitialized, refreshSetupStatus, signIn, initialAdminSetup, signUpPersonal } =
    useAuth();

  const [selectedRole, setSelectedRole] = useState<RoleCode | null>(
    initialView === 'signup' ? 'USER' : null
  );
  const [mode, setMode] = useState<'login' | 'setup' | 'signup' | 'forgot'>(
    initialView === 'signup' ? 'signup' : 'login'
  );
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Shared Registration / Admin Initial Setup state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [designation, setDesignation] = useState('');
  const [country, setCountry] = useState('');
  const [preferredCurrency, setPreferredCurrency] = useState('INR');

  // Admin-approved password recovery state (NO recovery key!)
  const [recEmail, setRecEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  useEffect(() => {
    if (initialView === 'signup') {
      setSelectedRole('USER');
      setMode('signup');
    } else {
      setSelectedRole(null);
      setMode('login');
    }
    setError('');
    setSuccessMsg('');
  }, [initialView]);

  const handleSelectRole = (role: RoleCode) => {
    setSelectedRole(role);
    setError('');
    setSuccessMsg('');
    if (role === 'ADMIN' && !adminInitialized) {
      setMode('setup');
    } else {
      setMode('login');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRole || submitting) return;
    setError('');
    setSuccessMsg('');
    if (!identifier.trim() || !password) {
      setError('Please enter both username/email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const account = await signIn({
        role: selectedRole,
        identifier: identifier.trim(),
        password,
      });
      onAuthenticated(account.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || adminInitialized) return;
    setError('');
    setSuccessMsg('');

    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username.trim())) {
      setError('Username must be 3–40 characters (letters, numbers, ., _, -).');
      return;
    }
    if (
      regPassword.length < 8 ||
      !/[A-Z]/.test(regPassword) ||
      !/[a-z]/.test(regPassword) ||
      !/[0-9]/.test(regPassword)
    ) {
      setError('Password must be 8+ characters and include uppercase, lowercase, and a number.');
      return;
    }
    if (regPassword !== confirmPassword) {
      setError('Password and confirmation do not match.');
      return;
    }
    if (designation.trim().length < 2) {
      setError('Administrative designation is required.');
      return;
    }

    setSubmitting(true);
    try {
      const account = await initialAdminSetup({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        username: username.trim(),
        password: regPassword,
        confirmPassword,
        designation: designation.trim(),
      });
      onAuthenticated(account.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete administrator setup.');
      await refreshSetupStatus();
    } finally {
      setSubmitting(false);
    }
  };

  const handlePersonalSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSuccessMsg('');

    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username.trim())) {
      setError('Username must be 3–40 characters (letters, numbers, ., _, -).');
      return;
    }
    if (
      regPassword.length < 8 ||
      !/[A-Z]/.test(regPassword) ||
      !/[a-z]/.test(regPassword) ||
      !/[0-9]/.test(regPassword)
    ) {
      setError('Password must be 8+ characters and include uppercase, lowercase, and a number.');
      return;
    }
    if (regPassword !== confirmPassword) {
      setError('Password and confirm password do not match.');
      return;
    }
    if (country.trim().length < 2) {
      setError('Country is required for personal accounts.');
      return;
    }

    setSubmitting(true);
    try {
      const account = await signUpPersonal({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        username: username.trim(),
        password: regPassword,
        confirmPassword,
        country: country.trim(),
        preferredCurrency,
      });
      onAuthenticated(account.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create personal account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPasswordRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSuccessMsg('');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(recEmail.trim())) {
      setError('Please enter a valid registered email address.');
      return;
    }
    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword)
    ) {
      setError('New password must be 8+ characters and include uppercase, lowercase, and a number.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('New password and confirm password do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({
          email: recEmail.trim().toLowerCase(),
          newPassword,
          confirmPassword: confirmNewPassword,
        }),
      });
      setNewPassword('');
      setConfirmNewPassword('');
      setSuccessMsg(
        res.message ||
          'Your password change request has been submitted for administrator review. Your existing password remains active until approved.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit password change request.');
    } finally {
      setSubmitting(false);
    }
  };

  const isDirectSignup = initialView === 'signup' && selectedRole === 'USER' && mode === 'signup';

  return (
    <div className="min-h-screen bg-[#070914] text-[#EEF2FF] flex flex-col">
      <header className="border-b border-white/10 px-4 sm:px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-sm text-[#9AA6D1] hover:text-[#EEF2FF] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Back to Home</span>
          </button>
          <span className="font-display text-base sm:text-lg font-bold text-[#EEF2FF] whitespace-nowrap shrink-0">
            {isDirectSignup ? 'Create Personal Account' : 'Kanakku Portal'}
          </span>
          {isDirectSignup && onNavigatePortal ? (
            <button
              type="button"
              onClick={onNavigatePortal}
              className="text-sm text-[#22D3EE] hover:underline whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          ) : onNavigateSignup && !selectedRole ? (
            <button
              type="button"
              onClick={onNavigateSignup}
              className="text-sm text-[#22D3EE] hover:underline whitespace-nowrap shrink-0"
            >
              Personal Signup
            </button>
          ) : (
            <span className="hidden sm:block w-24" aria-hidden="true" />
          )}
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-12 space-y-10">
        {!selectedRole ? (
          <div className="space-y-8">
            <div className="max-w-2xl space-y-2">
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#EEF2FF]">
                Select Your Workspace Role
              </h1>
              <p className="text-sm sm:text-base text-[#9AA6D1]">
                Sign into your assigned Kanakku workspace or create a new Personal Account.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              {(['ADMIN', 'FINANCIAL_ANALYST', 'USER'] as RoleCode[]).map((role) => {
                const meta = ROLE_META[role];
                const Icon = meta.icon;
                const badgeLabel =
                  role === 'ADMIN'
                    ? adminInitialized
                      ? 'Sign In Only'
                      : 'One-Time Setup'
                    : role === 'FINANCIAL_ANALYST'
                    ? 'Admin Provisioned'
                    : 'Sign In or Sign Up';
                const ctaLabel =
                  role === 'ADMIN'
                    ? adminInitialized
                      ? 'Proceed to Sign In →'
                      : 'Configure Administrator →'
                    : role === 'FINANCIAL_ANALYST'
                    ? 'Proceed to Sign In →'
                    : 'Open Personal Access →';

                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => handleSelectRole(role)}
                    data-testid={`role-card-${role}`}
                    className="surface-card rounded-2xl p-6 text-left hover:border-[#22D3EE]/50 transition-colors flex flex-col justify-between gap-6"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <Icon className="w-6 h-6 text-[#22D3EE] shrink-0" aria-hidden="true" />
                        <span className="text-xs font-medium text-[#9AA6D1] whitespace-nowrap">
                          {badgeLabel}
                        </span>
                      </div>
                      <h2 className="font-display text-xl font-semibold text-[#EEF2FF]">
                        {meta.title}
                      </h2>
                      <p className="text-sm text-[#9AA6D1] leading-relaxed">{meta.subtitle}</p>
                    </div>
                    <span className="text-xs font-semibold text-[#22D3EE]">{ctaLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="max-w-xl mx-auto space-y-6">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  if (initialView === 'signup' && onNavigatePortal) {
                    onNavigatePortal();
                  } else {
                    setSelectedRole(null);
                    setError('');
                    setSuccessMsg('');
                  }
                }}
                className="text-xs text-[#9AA6D1] hover:text-[#EEF2FF] transition-colors"
              >
                {initialView === 'signup' ? '← Other Role Sign In' : '← Choose Another Role'}
              </button>
              <span className="text-xs text-[#E5C17B] font-medium">
                {ROLE_META[selectedRole].title}
              </span>
            </div>

            <div className="surface-card rounded-2xl p-8 space-y-6">
              {/* Role-specific Mode Switcher */}
              <div className="flex items-center gap-2 p-1 rounded-lg bg-white/[0.04] border border-white/10">
                {selectedRole === 'ADMIN' && !adminInitialized && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('setup');
                      setError('');
                      setSuccessMsg('');
                    }}
                    className={`flex-1 py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                      mode === 'setup'
                        ? 'bg-[#22D3EE] text-[#070914]'
                        : 'text-[#9AA6D1] hover:text-[#EEF2FF]'
                    }`}
                  >
                    Initial Setup
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setSuccessMsg('');
                  }}
                  className={`flex-1 py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-[#22D3EE] text-[#070914]'
                      : 'text-[#9AA6D1] hover:text-[#EEF2FF]'
                  }`}
                >
                  Sign In
                </button>

                {selectedRole === 'USER' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setError('');
                      setSuccessMsg('');
                    }}
                    className={`flex-1 py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                      mode === 'signup'
                        ? 'bg-[#22D3EE] text-[#070914]'
                        : 'text-[#9AA6D1] hover:text-[#EEF2FF]'
                    }`}
                  >
                    Create Account
                  </button>
                )}

                {selectedRole !== 'ADMIN' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError('');
                      setSuccessMsg('');
                    }}
                    className={`flex-1 py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                      mode === 'forgot'
                        ? 'bg-[#22D3EE] text-[#070914]'
                        : 'text-[#9AA6D1] hover:text-[#EEF2FF]'
                    }`}
                  >
                    Forgot Password
                  </button>
                )}
              </div>

              {selectedRole === 'FINANCIAL_ANALYST' && mode === 'login' && (
                <p className="text-xs text-[#9AA6D1]">
                  Financial Analyst accounts are created and activated exclusively by the
                  Administrator. Contact your administrator if you need access.
                </p>
              )}

              {selectedRole === 'ADMIN' && adminInitialized && mode === 'login' && (
                <p className="text-xs text-[#9AA6D1]">
                  One-time administrator setup is complete. Sign in with your administrator
                  credentials.
                </p>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
                >
                  {error}
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              {/* Sign In Form */}
              {mode === 'login' && (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-identifier"
                      className="block text-xs font-medium text-[#9AA6D1]"
                    >
                      Username or Email
                    </label>
                    <input
                      id="login-identifier"
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      required
                      autoComplete="username"
                      className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2.5 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      placeholder="Enter username or email"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-[#9AA6D1]"
                    >
                      Password
                    </label>
                    <input
                      id="login-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2.5 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      placeholder="Enter password"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 rounded-lg bg-[#22D3EE] text-[#070914] text-sm font-semibold hover:bg-[#38BDF8] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <Lock className="w-4 h-4" />
                    <span>
                      {submitting ? 'Signing In...' : `Sign In as ${ROLE_META[selectedRole].title}`}
                    </span>
                  </button>
                </form>
              )}

              {/* One-Time Administrator Initial Setup ONLY */}
              {mode === 'setup' && selectedRole === 'ADMIN' && !adminInitialized && (
                <form onSubmit={handleAdminInitialSetup} className="space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="setup-fullname"
                        className="block text-xs font-medium text-[#9AA6D1]"
                      >
                        Full Name
                      </label>
                      <input
                        id="setup-fullname"
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                        className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="setup-username"
                        className="block text-xs font-medium text-[#9AA6D1]"
                      >
                        Username
                      </label>
                      <input
                        id="setup-username"
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        required
                        className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-email"
                      className="block text-xs font-medium text-[#9AA6D1]"
                    >
                      Email Address
                    </label>
                    <input
                      id="setup-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-designation"
                      className="block text-xs font-medium text-[#9AA6D1]"
                    >
                      Administrative Designation
                    </label>
                    <input
                      id="setup-designation"
                      type="text"
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      required
                      placeholder="e.g. Chief Governance Officer"
                      className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                    />
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="setup-password"
                        className="block text-xs font-medium text-[#9AA6D1]"
                      >
                        Password
                      </label>
                      <input
                        id="setup-password"
                        type="password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        required
                        className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="setup-confirm"
                        className="block text-xs font-medium text-[#9AA6D1]"
                      >
                        Confirm Password
                      </label>
                      <input
                        id="setup-confirm"
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-[#9AA6D1]">
                    Password requires 8+ characters with uppercase, lowercase, and a number. Only
                    one initial administrator account can ever be configured.
                  </p>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 rounded-lg bg-[#22D3EE] text-[#070914] text-sm font-semibold hover:bg-[#38BDF8] disabled:opacity-60 transition-colors"
                  >
                    {submitting ? 'Creating Administrator...' : 'Complete Administrator Setup'}
                  </button>
                </form>
              )}

              {/* Public Personal Account Signup */}
              {mode === 'signup' && selectedRole === 'USER' && (
                <form onSubmit={handlePersonalSignup} className="space-y-4">
                  <p className="text-xs text-[#9AA6D1]">
                    Create your personal Kanakku workspace to track income, expenses, budgets, and
                    savings goals.
                  </p>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="signup-fullname"
                        className="block text-xs font-medium text-[#9AA6D1]"
                      >
                        Full Name
                      </label>
                      <input
                        id="signup-fullname"
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                        className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="signup-username"
                        className="block text-xs font-medium text-[#9AA6D1]"
                      >
                        Username
                      </label>
                      <input
                        id="signup-username"
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        required
                        className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-email"
                      className="block text-xs font-medium text-[#9AA6D1]"
                    >
                      Email Address
                    </label>
                    <input
                      id="signup-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                    />
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="signup-country"
                        className="block text-xs font-medium text-[#9AA6D1]"
                      >
                        Country
                      </label>
                      <input
                        id="signup-country"
                        type="text"
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        required
                        placeholder="e.g. India"
                        className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="signup-currency"
                        className="block text-xs font-medium text-[#9AA6D1]"
                      >
                        Preferred Currency
                      </label>
                      <select
                        id="signup-currency"
                        value={preferredCurrency}
                        onChange={(e) => setPreferredCurrency(e.target.value)}
                        className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="signup-password"
                        className="block text-xs font-medium text-[#9AA6D1]"
                      >
                        Password
                      </label>
                      <input
                        id="signup-password"
                        type="password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        required
                        autoComplete="new-password"
                        className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="signup-confirm"
                        className="block text-xs font-medium text-[#9AA6D1]"
                      >
                        Confirm Password
                      </label>
                      <input
                        id="signup-confirm"
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        autoComplete="new-password"
                        className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-[#9AA6D1]">
                    Password requires 8+ characters with uppercase, lowercase, and a number.
                  </p>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 rounded-lg bg-[#22D3EE] text-[#070914] text-sm font-semibold hover:bg-[#38BDF8] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{submitting ? 'Creating Account...' : 'Create Personal Account'}</span>
                  </button>
                </form>
              )}

              {/* Admin-Approved Password Recovery Request (NO Recovery Keys) */}
              {mode === 'forgot' && selectedRole !== 'ADMIN' && (
                <form onSubmit={handleForgotPasswordRequest} className="space-y-4">
                  <p className="text-xs text-[#9AA6D1] leading-relaxed">
                    Enter your registered email address and your proposed new password. An
                    administrator will review and approve or decline your request. Your current
                    password stays active until approved.
                  </p>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="rec-email"
                      className="block text-xs font-medium text-[#9AA6D1]"
                    >
                      Registered Email Address
                    </label>
                    <input
                      id="rec-email"
                      type="email"
                      value={recEmail}
                      onChange={(e) => setRecEmail(e.target.value)}
                      required
                      autoComplete="email"
                      className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2.5 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      placeholder="name@example.com"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="new-pw" className="block text-xs font-medium text-[#9AA6D1]">
                      New Password
                    </label>
                    <input
                      id="new-pw"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      autoComplete="new-password"
                      className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2.5 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      placeholder="8+ chars with uppercase, lowercase, number"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="confirm-new-pw"
                      className="block text-xs font-medium text-[#9AA6D1]"
                    >
                      Confirm New Password
                    </label>
                    <input
                      id="confirm-new-pw"
                      type="password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      required
                      autoComplete="new-password"
                      className="w-full rounded-lg bg-[#070914] border border-white/15 px-3.5 py-2.5 text-sm text-[#EEF2FF] focus:outline-none focus:border-[#22D3EE]"
                      placeholder="Re-enter new password"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 rounded-lg bg-[#22D3EE] text-[#070914] text-sm font-semibold hover:bg-[#38BDF8] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{submitting ? 'Submitting Request...' : 'Change Password'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
