import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  School,
  Users,
  CreditCard,
  Wallet,
  TrendingUp,
  BookOpen,
  Video,
  FileText,
  HardDrive,
  Bell,
  Headset,
  Tag,
  ToggleRight,
  Activity,
  Shield,
  ClipboardList,
  BarChart3,
  Settings,
  UserCog,
  Sparkles,
  LogOut,
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { api, formatCurrency } from '../../lib/api';
import type { UserProfile } from '../../types';
import { DashboardShell, type NavItem } from './DashboardShell';
import { StatCard, StatusText } from '../ui';

const GLOBAL_NAV: NavItem[] = [
  { id: 'overview', label: 'Dashboard Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'schools', label: 'School Management', icon: <School className="h-4 w-4" /> },
  { id: 'users', label: 'User Management', icon: <Users className="h-4 w-4" /> },
  { id: 'plans', label: 'Subscription Plans', icon: <CreditCard className="h-4 w-4" /> },
  { id: 'payments', label: 'Payments', icon: <Wallet className="h-4 w-4" /> },
  { id: 'revenue', label: 'Revenue Analytics', icon: <TrendingUp className="h-4 w-4" /> },
  { id: 'academics', label: 'Academic Management', icon: <BookOpen className="h-4 w-4" /> },
  { id: 'live_classes', label: 'Live Classrooms', icon: <Video className="h-4 w-4" /> },
  { id: 'assessments', label: 'Assessment Monitoring', icon: <FileText className="h-4 w-4" /> },
  { id: 'storage', label: 'Storage Management', icon: <HardDrive className="h-4 w-4" /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" /> },
  { id: 'support', label: 'Support Centre', icon: <Headset className="h-4 w-4" /> },
  { id: 'promotions', label: 'Promotions and Discounts', icon: <Tag className="h-4 w-4" /> },
  { id: 'features', label: 'Feature Management', icon: <ToggleRight className="h-4 w-4" /> },
  { id: 'monitoring', label: 'System Monitoring', icon: <Activity className="h-4 w-4" /> },
  { id: 'security', label: 'Security', icon: <Shield className="h-4 w-4" /> },
  { id: 'audit_logs', label: 'Audit Logs', icon: <ClipboardList className="h-4 w-4" /> },
  { id: 'ai_centre', label: 'AI Management Centre', icon: <Sparkles className="h-4 w-4" /> },
  { id: 'reports', label: 'Reports', icon: <BarChart3 className="h-4 w-4" /> },
  { id: 'settings', label: 'Platform Settings', icon: <Settings className="h-4 w-4" /> },
  { id: 'admin_roles', label: 'Administrator Management', icon: <UserCog className="h-4 w-4" /> },
  { id: 'logout', label: 'Logout', icon: <LogOut className="h-4 w-4" /> },
];

export function GlobalAdminDashboard({
  user,
  onLogout,
  onModuleChange,
  onToast,
}: {
  user: UserProfile;
  onLogout: () => void;
  onModuleChange: (m: string) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [section, setSection] = useState('overview');
  const [stats, setStats] = useState<Record<string, number>>({});
  const [revenueSeries, setRevenueSeries] = useState<Array<{ month: string; revenue: number; subscriptions: number }>>([]);
  const [schools, setSchools] = useState<Array<Record<string, unknown>>>([]);
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [plans, setPlans] = useState<Array<Record<string, unknown>>>([]);
  const [payments, setPayments] = useState<Array<Record<string, unknown>>>([]);
  const [liveClasses, setLiveClasses] = useState<Array<Record<string, unknown>>>([]);
  const [assessments, setAssessments] = useState<Array<Record<string, unknown>>>([]);
  const [promotions, setPromotions] = useState<Array<Record<string, unknown>>>([]);
  const [flags, setFlags] = useState<Array<Record<string, unknown>>>([]);
  const [health, setHealth] = useState<{ services: Array<{ name: string; status: string }>; activeSessions: number; enquiries: Array<Record<string, unknown>> }>({ services: [], activeSessions: 0, enquiries: [] });
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [tickets, setTickets] = useState<Array<Record<string, unknown>>>([]);
  const [adminRoles, setAdminRoles] = useState<Array<Record<string, unknown>>>([]);
  const [aiOverview, setAiOverview] = useState<{ totals: Record<string, number>; byRole: Array<{ role: string; count: number }>; quotas: Array<Record<string, unknown>>; recentLogs: Array<Record<string, unknown>> }>({ totals: {}, byRole: [], quotas: [], recentLogs: [] });
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [notifForm, setNotifForm] = useState({ title: '', message: '', recipientType: 'all_schools' });
  const [planForm, setPlanForm] = useState({ name: '', description: '', monthlyPrice: 50000, annualPrice: 500000, studentLimit: 500, teacherLimit: 40, storageLimitMb: 20480, aiQuotaLimit: 1000 });
  const [promoForm, setPromoForm] = useState({ name: '', code: '', discountType: 'percentage', discountValue: 20, startDate: '2026-12-01', expiryDate: '2027-03-31', usageLimit: 100 });
  const [revRange, setRevRange] = useState('This Year');

  const goTo = useCallback((id: string) => { setSection(id); onModuleChange(id); }, [onModuleChange]);

  const loadAll = useCallback(async () => {
    try {
      const [ov, sc, us, pl, py, lc, asm, prm, fl, sh, al, tk, ar, ai, st] = await Promise.all([
        api<{ stats: Record<string, number>; revenueSeries: Array<{ month: string; revenue: number; subscriptions: number }> }>('/global-admin/overview'),
        api<{ schools: Array<Record<string, unknown>> }>('/global-admin/schools'),
        api<{ users: Array<Record<string, unknown>> }>('/global-admin/users'),
        api<{ plans: Array<Record<string, unknown>> }>('/global-admin/plans'),
        api<{ payments: Array<Record<string, unknown>> }>('/global-admin/payments'),
        api<{ liveClasses: Array<Record<string, unknown>> }>('/live-classes'),
        api<{ assessments: Array<Record<string, unknown>> }>('/assessments'),
        api<{ promotions: Array<Record<string, unknown>> }>('/global-admin/promotions'),
        api<{ flags: Array<Record<string, unknown>> }>('/global-admin/feature-flags'),
        api<{ services: Array<{ name: string; status: string }>; activeSessions: number; enquiries: Array<Record<string, unknown>> }>('/global-admin/system-health'),
        api<{ logs: Array<Record<string, unknown>> }>('/global-admin/audit-logs'),
        api<{ tickets: Array<Record<string, unknown>> }>('/tickets'),
        api<{ roles: Array<Record<string, unknown>> }>('/global-admin/admin-roles'),
        api<{ totals: Record<string, number>; byRole: Array<{ role: string; count: number }>; quotas: Array<Record<string, unknown>>; recentLogs: Array<Record<string, unknown>> }>('/ai/admin-overview'),
        api<{ settings: Record<string, string> }>('/global-admin/settings'),
      ]);
      setStats(ov.stats || {});
      setRevenueSeries(ov.revenueSeries || []);
      setSchools(sc.schools || []);
      setUsers(us.users || []);
      setPlans(pl.plans || []);
      setPayments(py.payments || []);
      setLiveClasses(lc.liveClasses || []);
      setAssessments(asm.assessments || []);
      setPromotions(prm.promotions || []);
      setFlags(fl.flags || []);
      setHealth({ services: sh.services || [], activeSessions: sh.activeSessions || 0, enquiries: sh.enquiries || [] });
      setAuditLogs(al.logs || []);
      setTickets(tk.tickets || []);
      setAdminRoles(ar.roles || []);
      setAiOverview(ai);
      setSettings(st.settings || {});
    } catch {
      onToast('error', 'Failed to refresh Global Admin data.');
    }
  }, [onToast]);

  useEffect(() => { loadAll(); }, [loadAll]);

  return (
    <DashboardShell
      user={user}
      navItems={GLOBAL_NAV}
      activeId={section}
      onSelect={goTo}
      onLogout={onLogout}
      showThemeToggle
      sessionLabel="Global Platform Operations"
    >
      {section === 'overview' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">Dashboard Overview</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Platform performance and multi-tenant management.</p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total Schools" value={stats.total_schools || 0} meta={`${stats.active_schools || 0} active · ${stats.trial_schools || 0} trial`} icon={<School className="h-5 w-5" />} onClick={() => goTo('schools')} />
            <StatCard label="Total Users" value={stats.total_users || 0} meta={`${stats.total_students || 0} students · ${stats.total_teachers || 0} teachers`} icon={<Users className="h-5 w-5" />} onClick={() => goTo('users')} />
            <StatCard label="Active Subscriptions" value={stats.active_subscriptions || 0} meta={`${stats.expired_subscriptions || 0} expired`} icon={<CreditCard className="h-5 w-5" />} onClick={() => goTo('plans')} />
            <StatCard label="Verified Revenue" value={formatCurrency(stats.total_revenue || 0)} meta={`${stats.pending_payments || 0} pending verification`} icon={<Wallet className="h-5 w-5" />} onClick={() => goTo('payments')} />
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Revenue Overview</h2>
                <select value={revRange} onChange={(e) => setRevRange(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs">
                  {['Today', 'This Week', 'This Month', 'Last Month', 'This Quarter', 'This Year'].map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={revenueSeries}>
                    <defs>
                      <linearGradient id="enxRev" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="revenue" stroke="#2563EB" strokeWidth={2.5} fill="url(#enxRev)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Recent Schools</h2>
              {schools.slice(0, 5).map((s) => (
                <div key={String(s.id)} className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5 last:border-0 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{String(s.school_name)}</p>
                    <p className="text-slate-500">{String(s.plan_name || 'Trial')} · {String(s.student_count || 0)} students</p>
                  </div>
                  <StatusText status={String(s.status)} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === 'schools' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr><th className="px-4 py-3">School</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Plan</th><th className="px-4 py-3">Students</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {schools.map((s) => (
                <tr key={String(s.id)}>
                  <td className="px-4 py-3 font-semibold">{String(s.school_name)}</td>
                  <td className="px-4 py-3">{String(s.institution_type)}</td>
                  <td className="px-4 py-3">{String(s.plan_name || 'Trial')}</td>
                  <td className="px-4 py-3 tabular-nums">{String(s.student_count || 0)}</td>
                  <td className="px-4 py-3"><StatusText status={String(s.status)} /></td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button type="button" onClick={async () => { await api(`/global-admin/schools/${s.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: s.status === 'suspended' ? 'active' : 'suspended' }) }); loadAll(); }} className="text-blue-600 font-semibold hover:underline">
                      {s.status === 'suspended' ? 'Restore' : 'Suspend'}
                    </button>
                    <button type="button" onClick={async () => { await api(`/global-admin/schools/${s.id}/extend-subscription`, { method: 'POST', body: JSON.stringify({ days: 30 }) }); onToast('success', 'Subscription extended by 30 days.'); loadAll(); }} className="text-emerald-700 font-semibold hover:underline">
                      +30 Days
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {section === 'users' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-500"><tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">School</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <tr key={String(u.id)}>
                  <td className="px-4 py-3 font-semibold">{String(u.full_name)}</td>
                  <td className="px-4 py-3">{String(u.email)}</td>
                  <td className="px-4 py-3 capitalize">{String(u.role).replace(/_/g, ' ')}</td>
                  <td className="px-4 py-3">{String(u.school_name || 'Platform')}</td>
                  <td className="px-4 py-3"><StatusText status={String(u.account_status)} /></td>
                  <td className="px-4 py-3 text-right">
                    {u.role !== 'global_admin' && (
                      <button type="button" onClick={async () => { await api(`/global-admin/users/${u.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: u.account_status === 'active' ? 'suspended' : 'active' }) }); loadAll(); }} className="text-blue-600 font-semibold hover:underline">
                        {u.account_status === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {section === 'plans' && (
        <div className="space-y-5">
          <form onSubmit={async (e) => { e.preventDefault(); await api('/global-admin/plans', { method: 'POST', body: JSON.stringify(planForm) }); onToast('success', 'Subscription plan created.'); loadAll(); }} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid sm:grid-cols-4 gap-3 text-xs">
            <input required placeholder="Plan name" value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" />
            <input type="number" placeholder="Monthly price" value={planForm.monthlyPrice} onChange={(e) => setPlanForm({ ...planForm, monthlyPrice: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" />
            <input type="number" placeholder="Annual price" value={planForm.annualPrice} onChange={(e) => setPlanForm({ ...planForm, annualPrice: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" />
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white">Create Plan</button>
          </form>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {plans.map((p) => (
              <div key={String(p.id)} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1 text-xs">
                <p className="text-base font-bold text-slate-900 dark:text-white">{String(p.name)}</p>
                <p className="text-lg font-bold text-blue-600 tabular-nums">{formatCurrency(Number(p.monthly_price))}/mo</p>
                <p className="text-slate-500">Students: {String(p.student_limit)} · Teachers: {String(p.teacher_limit)}</p>
                <p className="text-slate-500">AI Quota: {String(p.ai_quota_limit)} req/mo</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'payments' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-500"><tr><th className="px-4 py-3">Ref</th><th className="px-4 py-3">School</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {payments.map((p) => (
                <tr key={String(p.id)}>
                  <td className="px-4 py-3 font-mono text-[11px]">{String(p.transaction_reference)}</td>
                  <td className="px-4 py-3 font-semibold">{String(p.school_name)}</td>
                  <td className="px-4 py-3 tabular-nums">{formatCurrency(Number(p.amount), String(p.currency || 'NGN'))}</td>
                  <td className="px-4 py-3"><StatusText status={String(p.payment_status)} /></td>
                  <td className="px-4 py-3 text-right space-x-2">
                    {p.payment_status === 'pending' && <button type="button" onClick={async () => { await api(`/global-admin/payments/${p.id}/action`, { method: 'POST', body: JSON.stringify({ action: 'verify' }) }); loadAll(); }} className="text-emerald-700 font-semibold">Verify</button>}
                    {p.payment_status === 'successful' && <button type="button" onClick={async () => { await api(`/global-admin/payments/${p.id}/action`, { method: 'POST', body: JSON.stringify({ action: 'refund' }) }); loadAll(); }} className="text-rose-600 font-semibold">Refund</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {section === 'revenue' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="text-base font-bold mb-4">Revenue Analytics (Verified Payments)</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip />
                <Area type="monotone" dataKey="revenue" stroke="#2563EB" fill="#DBEAFE" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {(section === 'academics' || section === 'assessments' || section === 'reports') && (
        <div className="space-y-4">
          <h1 className="text-xl font-bold capitalize">{section} Oversight</h1>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60"><tr><th className="px-4 py-3">Assessment</th><th className="px-4 py-3">School</th><th className="px-4 py-3">Course</th><th className="px-4 py-3">Attempts</th><th className="px-4 py-3">Status</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {assessments.map((a) => <tr key={String(a.id)}><td className="px-4 py-3 font-semibold">{String(a.title)}</td><td className="px-4 py-3">{String(a.school_name)}</td><td className="px-4 py-3">{String(a.course_title)}</td><td className="px-4 py-3 tabular-nums">{String(a.attempt_count || 0)}</td><td className="px-4 py-3"><StatusText status={String(a.status)} /></td></tr>)}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'live_classes' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60"><tr><th className="px-4 py-3">Session</th><th className="px-4 py-3">School</th><th className="px-4 py-3">Teacher</th><th className="px-4 py-3">Active</th><th className="px-4 py-3">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {liveClasses.map((l) => <tr key={String(l.id)}><td className="px-4 py-3 font-semibold">{String(l.title)}</td><td className="px-4 py-3">{String(l.school_name)}</td><td className="px-4 py-3">{String(l.teacher_name)}</td><td className="px-4 py-3 tabular-nums">{String(l.active_participants || 0)}</td><td className="px-4 py-3"><StatusText status={String(l.status)} /></td></tr>)}
            </tbody>
          </table>
        </div>
      )}

      {section === 'storage' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {schools.map((s) => (
            <div key={String(s.id)} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-xs">
              <p className="font-bold text-slate-900 dark:text-white">{String(s.school_name)}</p>
              <p className="text-slate-500 mt-1 tabular-nums">Recordings used: {Math.round(Number(s.storage_mb || 0))} MB</p>
            </div>
          ))}
        </div>
      )}

      {section === 'notifications' && (
        <form onSubmit={async (e) => { e.preventDefault(); await api('/global-admin/notifications', { method: 'POST', body: JSON.stringify(notifForm) }); setNotifForm({ title: '', message: '', recipientType: 'all_schools' }); onToast('success', 'Platform notification broadcast.'); }} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 max-w-xl space-y-3 text-xs">
          <h2 className="text-base font-bold">Broadcast Platform Notification</h2>
          <input required placeholder="Title" value={notifForm.title} onChange={(e) => setNotifForm({ ...notifForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" />
          <textarea required rows={3} placeholder="Message..." value={notifForm.message} onChange={(e) => setNotifForm({ ...notifForm, message: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" />
          <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white">Send Now</button>
        </form>
      )}

      {section === 'support' && (
        <div className="space-y-3">
          {tickets.map((t) => (
            <div key={String(t.id)} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap justify-between gap-3 text-xs">
              <div><p className="font-bold">{String(t.subject)} · {String(t.school_name || 'Public')}</p><p className="text-slate-500 mt-0.5">{String(t.description)}</p></div>
              <div className="flex items-center gap-2">
                <StatusText status={String(t.status)} />
                <button type="button" onClick={async () => { await api(`/tickets/${t.id}/reply`, { method: 'POST', body: JSON.stringify({ message: 'Resolved by Global Support.', status: 'resolved' }) }); loadAll(); }} className="text-blue-600 font-semibold hover:underline">Resolve</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {section === 'promotions' && (
        <div className="space-y-4">
          <form onSubmit={async (e) => { e.preventDefault(); await api('/global-admin/promotions', { method: 'POST', body: JSON.stringify(promoForm) }); onToast('success', 'Promotion created.'); loadAll(); }} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap gap-2 text-xs">
            <input required placeholder="Promotion name" value={promoForm.name} onChange={(e) => setPromoForm({ ...promoForm, name: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-1.5" />
            <input required placeholder="CODE20" value={promoForm.code} onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-1.5" />
            <input type="number" value={promoForm.discountValue} onChange={(e) => setPromoForm({ ...promoForm, discountValue: Number(e.target.value) })} className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-1.5" />
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-1.5 font-semibold text-white">Create Promo</button>
          </form>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {promotions.map((p) => (
              <div key={String(p.id)} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs">
                <p className="font-mono font-bold text-blue-600">{String(p.code)}</p>
                <p className="font-semibold mt-1">{String(p.name)}</p>
                <p className="text-slate-500 tabular-nums">{String(p.discount_value)}{p.discount_type === 'percentage' ? '%' : ' NGN'} off · Limit {String(p.usage_limit)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'features' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {flags.map((f) => (
            <div key={String(f.id)} className="px-5 py-3.5 flex items-center justify-between text-xs">
              <div><p className="font-semibold capitalize">{String(f.feature_name).replace(/_/g, ' ')}</p><p className="text-slate-500">Scope: {String(f.scope)}</p></div>
              <button
                type="button"
                onClick={async () => { await api(`/global-admin/feature-flags/${f.id}`, { method: 'PATCH', body: JSON.stringify({ enabled: !f.enabled, scope: f.scope }) }); onToast('success', 'Feature flag updated.'); loadAll(); }}
                className={`rounded-lg px-3 py-1.5 font-semibold ${f.enabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}`}
              >
                {f.enabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      )}

      {section === 'monitoring' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {health.services.map((s) => (
            <div key={s.name} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs">
              <p className="font-semibold">{s.name}</p>
              <div className="mt-2"><StatusText status={s.status} /></div>
            </div>
          ))}
        </div>
      )}

      {section === 'security' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 max-w-xl space-y-4 text-xs">
          <h2 className="text-base font-bold">Security Management</h2>
          <p className="text-slate-600 dark:text-slate-400">Active authenticated sessions across the platform: <strong className="tabular-nums">{health.activeSessions}</strong></p>
          <button
            type="button"
            onClick={async () => { const res = await api<{ message: string }>('/global-admin/sessions/revoke-all', { method: 'POST' }); onToast('success', res.message); loadAll(); }}
            className="rounded-lg bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-700"
          >
            Revoke All Other Active Sessions
          </button>
        </div>
      )}

      {section === 'audit_logs' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60"><tr><th className="px-4 py-3">Action</th><th className="px-4 py-3">Actor</th><th className="px-4 py-3">Resource</th><th className="px-4 py-3">Time</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((l) => <tr key={String(l.id)}><td className="px-4 py-3 font-mono text-[11px]">{String(l.action)}</td><td className="px-4 py-3">{String(l.administrator_name || l.administrator_id)}</td><td className="px-4 py-3">{String(l.resource_type)}</td><td className="px-4 py-3 tabular-nums text-slate-500">{String(l.created_at)}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}

      {section === 'ai_centre' && (
        <div className="space-y-5">
          <h1 className="text-xl font-bold">AI Management Centre</h1>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total AI Requests" value={aiOverview.totals.total_requests || 0} meta="Centralized backend" icon={<Sparkles className="h-5 w-5" />} />
            <StatCard label="Active AI Users" value={aiOverview.totals.active_ai_users || 0} meta="Across schools" icon={<Users className="h-5 w-5" />} />
            <StatCard label="Avg Latency" value={`${Math.round(aiOverview.totals.avg_latency_ms || 0)} ms`} meta="Gemini server engine" icon={<Activity className="h-5 w-5" />} />
            <StatCard label="Failed Requests" value={aiOverview.totals.failed_requests || 0} meta="Gracefully handled" icon={<Shield className="h-5 w-5" />} />
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 text-xs font-bold">School AI Quotas</div>
            <table className="w-full text-left text-xs">
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {aiOverview.quotas.map((q) => <tr key={String(q.id)}><td className="px-4 py-3 font-semibold">{String(q.school_name)}</td><td className="px-4 py-3">{String(q.plan_name || 'Trial')}</td><td className="px-4 py-3 tabular-nums">{String(q.usage_consumed)} / {String(q.usage_limit)}</td></tr>)}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'settings' && (
        <form onSubmit={async (e) => { e.preventDefault(); await api('/global-admin/settings', { method: 'PUT', body: JSON.stringify(settings) }); onToast('success', 'Platform settings updated.'); }} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 max-w-xl space-y-3 text-xs">
          <h2 className="text-base font-bold">Platform Settings</h2>
          {Object.entries(settings).map(([k, v]) => (
            <label key={k} className="block capitalize font-semibold">{k.replace(/_/g, ' ')}<input value={v} onChange={(e) => setSettings({ ...settings, [k]: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" /></label>
          ))}
          <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white">Save Settings</button>
        </form>
      )}

      {section === 'admin_roles' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {adminRoles.map((r) => (
            <div key={String(r.id)} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-xs">
              <p className="text-sm font-bold">{String(r.role_name)}</p>
              <p className="text-slate-500 mt-1">{String(r.description || r.permissions)}</p>
            </div>
          ))}
        </div>
      )}
    </DashboardShell>
  );
}
