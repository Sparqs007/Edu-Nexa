import React, { useEffect, useState } from 'react';
import {
  Menu,
  X,
  Search,
  Bell,
  MessageCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Sun,
  Moon,
  Trash2,
  CheckCheck,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { NotificationItem, UserProfile } from '../../types';
import { BrandLogo } from '../ui';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
}

export function DashboardShell({
  user,
  navItems,
  activeId,
  onSelect,
  onLogout,
  children,
  showMessagesShortcut = false,
  showThemeToggle = false,
  sessionLabel = '2026/2027 · First Term',
}: {
  user: UserProfile;
  navItems: NavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
  showMessagesShortcut?: boolean;
  showThemeToggle?: boolean;
  sessionLabel?: string;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isDark, setIsDark] = useState(false);

  async function loadNotifications() {
    try {
      const data = await api<{ notifications: NotificationItem[] }>('/notifications');
      setNotifications(data.notifications || []);
    } catch {
      // Ignore silently
    }
  }

  useEffect(() => {
    loadNotifications();
  }, [activeId]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  function toggleTheme() {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle('dark', next);
  }

  async function markRead(id: string) {
    await api(`/notifications/${id}/read`, { method: 'POST' }).catch(() => undefined);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
  }

  async function markAllRead() {
    await api('/notifications/read-all', { method: 'POST' }).catch(() => undefined);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
  }

  async function removeNotif(id: string) {
    await api(`/notifications/${id}`, { method: 'DELETE' }).catch(() => undefined);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }

  const filteredNav = searchQuery.trim()
    ? navItems.filter((item) => item.label.toLowerCase().includes(searchQuery.toLowerCase()))
    : navItems;

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[248px]'
        } print:hidden`}
      >
        <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          {!collapsed && <BrandLogo className="h-8" onClick={() => onSelect(navItems[0]?.id || 'overview')} />}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white ml-auto"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
          {navItems.map((item) => {
            const active = activeId === item.id;
            const isLogout = item.id === 'logout';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => (isLogout ? onLogout() : onSelect(item.id))}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : isLogout
                    ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                } ${collapsed ? 'justify-center px-2' : ''}`}
              >
                <span className="shrink-0">{item.icon}</span>
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Mobile Slide-out Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[82vw] bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800 shadow-2xl">
            <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <BrandLogo className="h-8" onClick={() => { onSelect(navItems[0]?.id || 'overview'); setMobileOpen(false); }} />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
              {navItems.map((item) => {
                const active = activeId === item.id;
                const isLogout = item.id === 'logout';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      if (isLogout) onLogout();
                      else onSelect(item.id);
                    }}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium ${
                      active
                        ? 'bg-blue-600 text-white'
                        : isLogout
                        ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm px-4 sm:px-6 flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {user.school_name || 'EduNexa Global Administration'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{sessionLabel}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Search */}
            <div className="relative">
              {searchOpen ? (
                <div className="flex items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5">
                  <Search className="h-3.5 w-3.5 text-slate-400 mr-2" />
                  <input
                    autoFocus
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Jump to page..."
                    className="w-32 sm:w-44 bg-transparent text-xs focus:outline-none text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      setSearchQuery('');
                    }}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
                    aria-label="Close search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  {searchQuery.trim() && (
                    <div className="absolute right-0 top-10 w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 z-40">
                      {filteredNav.length === 0 ? (
                        <p className="px-3 py-2 text-xs text-slate-500">No matching section</p>
                      ) : (
                        filteredNav.slice(0, 6).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              onSelect(item.id);
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2"
                          >
                            {item.icon}
                            <span>{item.label}</span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Search navigation"
                >
                  <Search className="h-4 w-4" />
                </button>
              )}
            </div>

            {showMessagesShortcut && (
              <button
                type="button"
                onClick={() => onSelect('messages')}
                className="rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Messages"
              >
                <MessageCircle className="h-4 w-4" />
              </button>
            )}

            {showThemeToggle && (
              <button
                type="button"
                onClick={toggleTheme}
                className="rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                title={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
                aria-label="Toggle theme"
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            )}

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                className="relative rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-40 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">Notifications</p>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="text-[11px] font-medium text-blue-600 hover:underline flex items-center gap-1"
                      >
                        <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-xs text-slate-500 text-center">No notifications right now.</p>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <div
                          key={n.id}
                          className={`px-4 py-3 text-xs ${n.is_read ? '' : 'bg-blue-50/50 dark:bg-blue-950/30'}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                markRead(n.id);
                                if (n.link_section) onSelect(n.link_section);
                                setNotifOpen(false);
                              }}
                              className="text-left min-w-0 flex-1"
                            >
                              <p className="font-semibold text-slate-900 dark:text-white truncate">{n.title}</p>
                              <p className="text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">{n.message}</p>
                            </button>
                            <button
                              type="button"
                              onClick={() => removeNotif(n.id)}
                              className="text-slate-400 hover:text-rose-600 shrink-0"
                              aria-label="Delete notification"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-lg pl-2 pr-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <div className="h-8 w-8 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {user.full_name.slice(0, 2).toUpperCase()}
                </div>
                <div className="hidden sm:block text-left min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate max-w-[140px]">
                    {user.full_name}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize truncate">
                    {user.role.replace(/_/g, ' ')}
                  </p>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-slate-500 hidden sm:block" />
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 z-40">
                  {navItems.some((n) => n.id === 'profile') && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelect('profile');
                        setProfileOpen(false);
                      }}
                      className="w-full text-left px-4 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      My Profile & Settings
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onLogout();
                    }}
                    className="w-full text-left px-4 py-2 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Scroll Area */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
