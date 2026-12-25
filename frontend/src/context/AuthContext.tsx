import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  apiRequest,
  setAuthToken,
  type AccountProfile,
  type RoleCode,
  type SetupStatusMap,
} from '../lib/api';

interface AuthContextValue {
  account: AccountProfile | null;
  adminInitialized: boolean;
  setupCompleted: SetupStatusMap;
  loading: boolean;
  refreshSetupStatus: () => Promise<void>;
  refreshAccount: () => Promise<AccountProfile | null>;
  signIn: (payload: { role: RoleCode; identifier: string; password: string }) => Promise<AccountProfile>;
  initialAdminSetup: (payload: Record<string, unknown>) => Promise<AccountProfile>;
  signUpPersonal: (payload: Record<string, unknown>) => Promise<AccountProfile>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const [adminInitialized, setAdminInitialized] = useState(true);
  const [setupCompleted, setSetupCompleted] = useState<SetupStatusMap>({
    ADMIN: true,
    FINANCIAL_ANALYST: true,
    USER: true,
  });
  const [loading, setLoading] = useState(true);

  const setupInFlightRef = useRef<Promise<void> | null>(null);
  const accountInFlightRef = useRef<Promise<AccountProfile | null> | null>(null);

  const refreshSetupStatus = useCallback(async () => {
    if (setupInFlightRef.current) return setupInFlightRef.current;
    const req = (async () => {
      try {
        const res = await apiRequest<{ adminInitialized?: boolean; setupCompleted: SetupStatusMap }>(
          '/api/auth/setup-status'
        );
        const isInit = Boolean(res.adminInitialized ?? res.setupCompleted?.ADMIN);
        setAdminInitialized(isInit);
        setSetupCompleted({
          ADMIN: isInit,
          FINANCIAL_ANALYST: true,
          USER: true,
        });
      } catch {
        // keep existing state on transient error
      } finally {
        setupInFlightRef.current = null;
      }
    })();
    setupInFlightRef.current = req;
    return req;
  }, []);

  const refreshAccount = useCallback(async () => {
    if (accountInFlightRef.current) return accountInFlightRef.current;
    const req = (async () => {
      try {
        const res = await apiRequest<{ authenticated: boolean; account: AccountProfile | null }>(
          '/api/auth/session'
        );
        if (res.authenticated && res.account) {
          setAccount(res.account);
          return res.account;
        }
        setAccount(null);
        setAuthToken(null);
        return null;
      } catch {
        setAccount(null);
        setAuthToken(null);
        return null;
      } finally {
        accountInFlightRef.current = null;
      }
    })();
    accountInFlightRef.current = req;
    return req;
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await Promise.all([refreshSetupStatus(), refreshAccount()]);
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refreshSetupStatus, refreshAccount]);

  const signIn = useCallback(async (payload: { role: RoleCode; identifier: string; password: string }) => {
    const res = await apiRequest<{ token: string; account: AccountProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    setAccount(res.account);
    return res.account;
  }, []);

  const initialAdminSetup = useCallback(
    async (payload: Record<string, unknown>) => {
      const res = await apiRequest<{ token: string; account: AccountProfile }>(
        '/api/auth/initial-setup',
        {
          method: 'POST',
          body: JSON.stringify({ ...payload, role: 'ADMIN' }),
        }
      );
      setAuthToken(res.token);
      setAccount(res.account);
      await refreshSetupStatus();
      return res.account;
    },
    [refreshSetupStatus]
  );

  const signUpPersonal = useCallback(async (payload: Record<string, unknown>) => {
    const res = await apiRequest<{ token: string; account: AccountProfile }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ ...payload, role: 'USER' }),
    });
    setAuthToken(res.token);
    setAccount(res.account);
    return res.account;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore if already expired
    }
    setAuthToken(null);
    setAccount(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      account,
      adminInitialized,
      setupCompleted,
      loading,
      refreshSetupStatus,
      refreshAccount,
      signIn,
      initialAdminSetup,
      signUpPersonal,
      signOut,
    }),
    [
      account,
      adminInitialized,
      setupCompleted,
      loading,
      refreshSetupStatus,
      refreshAccount,
      signIn,
      initialAdminSetup,
      signUpPersonal,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
