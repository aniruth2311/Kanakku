import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './pages/LandingPage';
import { PortalAuthPage } from './pages/PortalAuthPage';
import type { RoleCode } from './lib/api';

const UserPortal = lazy(() =>
  import('./pages/UserPortal').then((m) => ({ default: m.UserPortal }))
);
const AnalystPortal = lazy(() =>
  import('./pages/AnalystPortal').then((m) => ({ default: m.AnalystPortal }))
);
const AdminPortal = lazy(() =>
  import('./pages/AdminPortal').then((m) => ({ default: m.AdminPortal }))
);

function roleToPath(role: RoleCode): string {
  if (role === 'ADMIN') return '/admin';
  if (role === 'FINANCIAL_ANALYST') return '/analyst';
  return '/user';
}

function PortalLoadingFallback() {
  return (
    <div className="min-h-screen bg-[#070914] text-[#EEF2FF] flex items-center justify-center">
      <p className="text-sm text-[#9AA6D1]">Loading workspace...</p>
    </div>
  );
}

function KanakkuRouter() {
  const { account, loading } = useAuth();
  const [pathname, setPathname] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [accessNotice, setAccessNotice] = useState('');

  const navigate = useCallback((nextPath: string) => {
    setAccessNotice('');
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(nextPath);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPop = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Strict route protection & cross-role isolation
  useEffect(() => {
    if (loading) return;
    const isProtectedPath = ['/admin', '/analyst', '/user'].includes(pathname);
    if (isProtectedPath && !account) {
      navigate('/portal');
      return;
    }
    if (account && isProtectedPath) {
      const allowedPath = roleToPath(account.role);
      if (pathname !== allowedPath) {
        setAccessNotice('Access denied: you cannot open another role workspace.');
        window.history.replaceState({}, '', allowedPath);
        setPathname(allowedPath);
      }
    }
    if ((pathname === '/portal' || pathname === '/signup') && account) {
      const allowedPath = roleToPath(account.role);
      window.history.replaceState({}, '', allowedPath);
      setPathname(allowedPath);
    }
  }, [loading, account, pathname, navigate]);

  if (loading && ['/admin', '/analyst', '/user'].includes(pathname)) {
    return (
      <div className="min-h-screen bg-[#070914] text-[#EEF2FF] flex items-center justify-center">
        <p className="text-sm text-[#9AA6D1]">Verifying authenticated session...</p>
      </div>
    );
  }

  if (pathname === '/signup') {
    return (
      <PortalAuthPage
        initialView="signup"
        onBackHome={() => navigate('/')}
        onNavigatePortal={() => navigate('/portal')}
        onAuthenticated={(role) => navigate(roleToPath(role))}
      />
    );
  }

  if (pathname === '/portal') {
    return (
      <PortalAuthPage
        initialView="portal"
        onBackHome={() => navigate('/')}
        onNavigateSignup={() => navigate('/signup')}
        onAuthenticated={(role) => navigate(roleToPath(role))}
      />
    );
  }

  if (pathname === '/admin' && account?.role === 'ADMIN') {
    return (
      <Suspense fallback={<PortalLoadingFallback />}>
        {accessNotice && (
          <div className="bg-rose-500/20 text-rose-200 text-xs px-6 py-2 text-center">
            {accessNotice}
          </div>
        )}
        <AdminPortal />
      </Suspense>
    );
  }

  if (pathname === '/analyst' && account?.role === 'FINANCIAL_ANALYST') {
    return (
      <Suspense fallback={<PortalLoadingFallback />}>
        {accessNotice && (
          <div className="bg-rose-500/20 text-rose-200 text-xs px-6 py-2 text-center">
            {accessNotice}
          </div>
        )}
        <AnalystPortal />
      </Suspense>
    );
  }

  if (pathname === '/user' && account?.role === 'USER') {
    return (
      <Suspense fallback={<PortalLoadingFallback />}>
        {accessNotice && (
          <div className="bg-rose-500/20 text-rose-200 text-xs px-6 py-2 text-center">
            {accessNotice}
          </div>
        )}
        <UserPortal />
      </Suspense>
    );
  }

  return (
    <LandingPage
      onNavigatePortal={() => navigate('/portal')}
      onNavigateSignup={() => navigate('/signup')}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <KanakkuRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
