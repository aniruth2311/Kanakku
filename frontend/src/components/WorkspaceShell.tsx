import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, LogOut, Menu, X } from 'lucide-react';
import {
  apiRequest,
  formatDateTime,
  type AccountProfile,
  type NotificationItem,
} from '../lib/api';

export interface NavTab {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface WorkspaceShellProps {
  portalTitle: string;
  account: AccountProfile;
  tabs: NavTab[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  onSignOut: () => void;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  portalTitle,
  account,
  tabs,
  activeTab,
  onSelectTab,
  onSignOut,
  headerAction,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifBusy, setNotifBusy] = useState(false);

  const currentTabLabel = tabs.find((t) => t.id === activeTab)?.label ?? 'Overview';

  const notifWrapRef = React.useRef<HTMLDivElement | null>(null);
  const notifAbortRef = React.useRef<AbortController | null>(null);

  const loadNotifications = useCallback(async () => {
    notifAbortRef.current?.abort();
    const controller = new AbortController();
    notifAbortRef.current = controller;
    try {
      const res = await apiRequest<{ notifications: NotificationItem[]; unreadCount: number }>(
        '/api/auth/notifications',
        { signal: controller.signal }
      );
      if (!controller.signal.aborted) {
        setNotifications(res.notifications);
        setUnreadCount(res.unreadCount);
      }
    } catch {
      // keep existing notifications on transient error or abort
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        void loadNotifications();
      }
    }, 30000);
    return () => {
      window.clearInterval(interval);
      notifAbortRef.current?.abort();
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!notifOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (notifWrapRef.current && !notifWrapRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [notifOpen]);

  const handleMarkRead = async (id: string) => {
    try {
      await apiRequest(`/api/auth/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore transient error
    }
  };

  const handleMarkAllRead = async () => {
    if (notifBusy || unreadCount === 0) return;
    setNotifBusy(true);
    try {
      await apiRequest('/api/auth/notifications/read-all', { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch {
      // ignore transient error
    } finally {
      setNotifBusy(false);
    }
  };

  const navContent = (
    <div className="flex flex-col h-full justify-between p-4">
      <div className="space-y-6">
        <div className="px-3 pt-2 pb-4 border-b border-white/10">
          <span className="font-display text-xl font-bold text-[#EEF2FF] block">Kanakku</span>
          <span className="text-xs text-[#9AA6D1] mt-0.5 block">{portalTitle}</span>
        </div>

        <nav className="space-y-1" aria-label={`${portalTitle} navigation`}>
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  onSelectTab(tab.id);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                  isActive
                    ? 'bg-[#22D3EE]/12 text-[#22D3EE] border border-[#22D3EE]/30'
                    : 'text-[#9AA6D1] hover:text-[#EEF2FF] hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{tab.label}</span>
                </span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-amber-400/20 text-amber-300 text-[11px] font-mono-num font-semibold flex items-center justify-center">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="pt-4 border-t border-white/10 space-y-3">
        <div className="px-3">
          <p className="text-sm font-medium text-[#EEF2FF] truncate">{account.fullName}</p>
          <p className="text-xs text-[#9AA6D1] truncate">@{account.username}</p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-medium text-rose-300 hover:bg-rose-500/10 transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#070914] text-[#EEF2FF] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-white/10 bg-[#0B0E1F]">
        <div className="sticky top-0 h-screen overflow-y-auto">{navContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] bg-[#0B0E1F] border-r border-white/10 h-full">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-4 right-4 p-1.5 rounded-lg text-[#9AA6D1] hover:text-[#EEF2FF]"
            >
              <X className="w-5 h-5" />
            </button>
            {navContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#070914]/90 backdrop-blur-md px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg border border-white/10 text-[#9AA6D1] hover:text-[#EEF2FF]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm text-[#9AA6D1] truncate">
              <span>{portalTitle}</span>
              <span className="mx-2" aria-hidden="true">/</span>
              <span className="text-[#EEF2FF] font-medium">{currentTabLabel}</span>
            </div>
          </div>

          <div ref={notifWrapRef} className="flex items-center gap-3 shrink-0 relative">
            <button
              type="button"
              aria-label="Open notifications"
              onClick={() => {
                setNotifOpen((prev) => !prev);
                if (!notifOpen) void loadNotifications();
              }}
              className="relative p-2 rounded-lg border border-white/10 text-[#9AA6D1] hover:text-[#EEF2FF] hover:bg-white/[0.04] transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span
                  data-testid="notification-unread-badge"
                  className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#22D3EE] text-[#070914] text-[10px] font-bold flex items-center justify-center"
                >
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div
                role="dialog"
                aria-label="Notifications"
                className="fixed sm:absolute right-4 sm:right-0 top-16 sm:top-12 w-[calc(100vw-2rem)] sm:w-96 max-h-[70vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#0B0E1F] shadow-2xl z-50"
              >
                <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                  <span className="text-xs font-semibold text-[#EEF2FF]">
                    Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
                  </span>
                  <div className="flex items-center gap-2">
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        disabled={notifBusy}
                        onClick={() => void handleMarkAllRead()}
                        className="inline-flex items-center gap-1 text-[11px] text-[#22D3EE] hover:underline disabled:opacity-50"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Mark all read</span>
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Close notifications"
                      onClick={() => setNotifOpen(false)}
                      className="text-[#9AA6D1] hover:text-[#EEF2FF]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-white/5">
                  {notifications.length === 0 ? (
                    <p className="px-4 py-8 text-center text-xs text-[#9AA6D1]">
                      No notifications yet.
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          if (!n.is_read) void handleMarkRead(n.id);
                        }}
                        className={`w-full text-left px-4 py-3 transition-colors hover:bg-white/[0.03] ${
                          n.is_read ? 'opacity-70' : 'bg-[#22D3EE]/[0.04]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#EEF2FF]">{n.title}</span>
                          {!n.is_read && (
                            <span className="w-2 h-2 rounded-full bg-[#22D3EE] shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-[#9AA6D1] mt-1 leading-relaxed">{n.message}</p>
                        <p className="text-[10px] text-[#9AA6D1]/70 mt-1 font-mono-num">
                          {formatDateTime(n.created_at)}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {headerAction && <div className="shrink-0">{headerAction}</div>}
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-8">
          {children}
        </main>
      </div>
    </div>
  );
};
