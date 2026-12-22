import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  UserRoundCheck,
  UsersRound,
  School,
  Building2,
  BookOpen,
  CalendarDays,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  FileText,
  GraduationCap,
  Wallet,
  FolderOpen,
  Megaphone,
  MessageCircle,
  BarChart3,
  CreditCard,
  ShieldCheck,
  Settings,
  Headset,
  LogOut,
  Plus,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { api, formatCurrency } from '../../lib/api';
import type { UserProfile } from '../../types';
import { DashboardShell, type NavItem } from './DashboardShell';
import { Modal, StatCard, StatusText } from '../ui';
import { ChatRoomsPanel } from '../ChatRoomsPanel';

const ADMIN_NAV: NavItem[] = [
  { id: 'overview', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'students', label: 'Students', icon: <Users className="h-4 w-4" /> },
  { id: 'teachers', label: 'Teachers and Staff', icon: <UserRoundCheck className="h-4 w-4" /> },
  { id: 'parents', label: 'Parents and Guardians', icon: <UsersRound className="h-4 w-4" /> },
  { id: 'classes', label: 'Classes', icon: <School className="h-4 w-4" /> },
  { id: 'departments', label: 'Departments', icon: <Building2 className="h-4 w-4" /> },
  { id: 'courses', label: 'Courses and Subjects', icon: <BookOpen className="h-4 w-4" /> },
  { id: 'sessions', label: 'Academic Sessions', icon: <CalendarDays className="h-4 w-4" /> },
  { id: 'timetable', label: 'Timetable', icon: <CalendarClock className="h-4 w-4" /> },
  { id: 'attendance', label: 'Attendance', icon: <ClipboardCheck className="h-4 w-4" /> },
  { id: 'assignments', label: 'Assignments', icon: <ClipboardList className="h-4 w-4" /> },
  { id: 'examinations', label: 'Examinations', icon: <FileText className="h-4 w-4" /> },
  { id: 'results', label: 'Results and Report Cards', icon: <GraduationCap className="h-4 w-4" /> },
  { id: 'fees', label: 'Fees and Payments', icon: <Wallet className="h-4 w-4" /> },
  { id: 'materials', label: 'Learning Materials', icon: <FolderOpen className="h-4 w-4" /> },
  { id: 'announcements', label: 'Announcements', icon: <Megaphone className="h-4 w-4" /> },
  { id: 'messages', label: 'Messages', icon: <MessageCircle className="h-4 w-4" /> },
  { id: 'reports', label: 'Reports and Analytics', icon: <BarChart3 className="h-4 w-4" /> },
  { id: 'subscription', label: 'School Subscription', icon: <CreditCard className="h-4 w-4" /> },
  { id: 'permissions', label: 'Staff Permissions', icon: <ShieldCheck className="h-4 w-4" /> },
  { id: 'settings', label: 'School Settings', icon: <Settings className="h-4 w-4" /> },
  { id: 'support', label: 'Support', icon: <Headset className="h-4 w-4" /> },
  { id: 'logout', label: 'Logout', icon: <LogOut className="h-4 w-4" /> },
];

const RBAC_PERMS = [
  'view_students',
  'register_students',
  'manage_teachers',
  'manage_courses',
  'create_examinations',
  'approve_results',
  'publish_results',
  'manage_fees',
  'publish_announcements',
  'manage_settings',
];

export function SchoolAdminDashboard({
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
  const [school, setSchool] = useState<Record<string, unknown>>({});
  const [subscription, setSubscription] = useState<Record<string, unknown> | null>(null);
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [structure, setStructure] = useState<{ classes: Array<Record<string, unknown>>; departments: Array<Record<string, unknown>>; sessions: Array<Record<string, unknown>> }>({ classes: [], departments: [], sessions: [] });
  const [courses, setCourses] = useState<Array<Record<string, unknown>>>([]);
  const [timetable, setTimetable] = useState<Array<Record<string, unknown>>>([]);
  const [attendance, setAttendance] = useState<Array<Record<string, unknown>>>([]);
  const [assignments, setAssignments] = useState<Array<Record<string, unknown>>>([]);
  const [assessments, setAssessments] = useState<Array<Record<string, unknown>>>([]);
  const [results, setResults] = useState<Array<Record<string, unknown>>>([]);
  const [fees, setFees] = useState<{ categories: Array<Record<string, unknown>>; invoices: Array<Record<string, unknown>>; payments: Array<Record<string, unknown>> }>({ categories: [], invoices: [], payments: [] });
  const [materials, setMaterials] = useState<Array<Record<string, unknown>>>([]);
  const [announcements, setAnnouncements] = useState<Array<Record<string, unknown>>>([]);
  const [staffPerms, setStaffPerms] = useState<Array<Record<string, unknown>>>([]);
  const [tickets, setTickets] = useState<Array<Record<string, unknown>>>([]);

  // Forms / modals
  const [userModal, setUserModal] = useState<'student' | 'teacher' | 'parent' | null>(null);
  const [userForm, setUserForm] = useState({ fullName: '', email: '', phone: '', departmentName: '', classId: '', designation: '' });
  const [linkModal, setLinkModal] = useState(false);
  const [linkForm, setLinkForm] = useState({ parentId: '', studentId: '', relationship: 'Parent' });
  const [classForm, setClassForm] = useState({ name: '', code: '' });
  const [deptForm, setDeptForm] = useState({ name: '' });
  const [sessionForm, setSessionForm] = useState({ name: '', startDate: '2026-09-01', endDate: '2027-07-15', setActive: true });
  const [courseForm, setCourseForm] = useState({ title: '', code: '', description: '' });
  const [ttForm, setTtForm] = useState({ classId: '', courseId: '', teacherId: '', dayOfWeek: 'Monday', startTime: '09:00', endTime: '10:00', location: 'Room 101' });
  const [policyForm, setPolicyForm] = useState({ name: 'Standard School Policy', assignment: 10, test: 20, midterm: 20, final_exam: 50, passMark: 50 });
  const [editResultModal, setEditResultModal] = useState<Record<string, unknown> | null>(null);
  const [editResultForm, setEditResultForm] = useState({ assignmentScore: 0, testScore: 0, midtermScore: 0, examScore: 0, reason: '' });
  const [catForm, setCatForm] = useState({ name: '', amount: 45000, dueDate: '2027-01-31' });
  const [invForm, setInvForm] = useState({ studentId: '', categoryId: '' });
  const [manualPayModal, setManualPayModal] = useState<Record<string, unknown> | null>(null);
  const [manualPayForm, setManualPayForm] = useState({ amount: 0, paymentMethod: 'bank_transfer', evidenceNote: '' });
  const [annForm, setAnnForm] = useState({ title: '', body: '', audience: 'all' });
  const [settingsForm, setSettingsForm] = useState({ schoolName: '', phone: '', address: '', timezone: 'Africa/Lagos', reportPrimaryColor: '#2563EB', allowAiDuringExams: false });
  const [permForm, setPermForm] = useState<{ userId: string; roleLabel: string; permissions: string[] }>({ userId: '', roleLabel: 'Academic Administrator', permissions: ['view_students', 'approve_results'] });
  const [ticketForm, setTicketForm] = useState({ subject: '', description: '', category: 'Technical', priority: 'medium' });

  const goTo = useCallback((id: string) => { setSection(id); onModuleChange(id); }, [onModuleChange]);

  const loadAll = useCallback(async () => {
    try {
      const [ov, u, st, c, tt, att, asg, asm, res, f, m, ann, sp, tkt, gp] = await Promise.all([
        api<{ stats: Record<string, number>; school: Record<string, unknown>; subscription: Record<string, unknown> | null }>('/school-admin/overview'),
        api<{ users: Array<Record<string, unknown>> }>('/school-admin/users'),
        api<{ classes: Array<Record<string, unknown>>; departments: Array<Record<string, unknown>>; sessions: Array<Record<string, unknown>> }>('/school-admin/structure'),
        api<{ courses: Array<Record<string, unknown>> }>('/courses'),
        api<{ entries: Array<Record<string, unknown>> }>('/timetable'),
        api<{ records: Array<Record<string, unknown>> }>('/attendance'),
        api<{ assignments: Array<Record<string, unknown>> }>('/assignments'),
        api<{ assessments: Array<Record<string, unknown>> }>('/assessments'),
        api<{ results: Array<Record<string, unknown>> }>('/results'),
        api<{ categories: Array<Record<string, unknown>>; invoices: Array<Record<string, unknown>>; payments: Array<Record<string, unknown>> }>('/fees'),
        api<{ materials: Array<Record<string, unknown>> }>('/materials'),
        api<{ announcements: Array<Record<string, unknown>> }>('/announcements'),
        api<{ permissions: Array<Record<string, unknown>> }>('/school-admin/staff-permissions'),
        api<{ tickets: Array<Record<string, unknown>> }>('/tickets'),
        api<{ policies: Array<{ name: string; pass_mark: number; assessment_weightings: { assignment: number; test: number; midterm: number; final_exam: number } }> }>('/grading-policies'),
      ]);
      setStats(ov.stats || {});
      setSchool(ov.school || {});
      setSubscription(ov.subscription || null);
      setSettingsForm({
        schoolName: String(ov.school?.school_name || ''),
        phone: String(ov.school?.phone || ''),
        address: String(ov.school?.address || ''),
        timezone: String(ov.school?.timezone || 'Africa/Lagos'),
        reportPrimaryColor: String(ov.school?.report_primary_color || '#2563EB'),
        allowAiDuringExams: Boolean(ov.school?.allow_ai_during_exams),
      });
      setUsers(u.users || []);
      setStructure({ classes: st.classes || [], departments: st.departments || [], sessions: st.sessions || [] });
      setCourses(c.courses || []);
      setTimetable(tt.entries || []);
      setAttendance(att.records || []);
      setAssignments(asg.assignments || []);
      setAssessments(asm.assessments || []);
      setResults(res.results || []);
      setFees({ categories: f.categories || [], invoices: f.invoices || [], payments: f.payments || [] });
      setMaterials(m.materials || []);
      setAnnouncements(ann.announcements || []);
      setStaffPerms(sp.permissions || []);
      setTickets(tkt.tickets || []);
      if (gp.policies?.[0]) {
        const w = gp.policies[0].assessment_weightings;
        setPolicyForm({
          name: gp.policies[0].name,
          assignment: Number(w.assignment || 10),
          test: Number(w.test || 20),
          midterm: Number(w.midterm || 20),
          final_exam: Number(w.final_exam || 50),
          passMark: Number(gp.policies[0].pass_mark || 50),
        });
      }
      const firstStudent = u.users.find((x) => x.role === 'student');
      const firstTeacher = u.users.find((x) => x.role === 'teacher');
      if (firstStudent) setInvForm((prev) => ({ ...prev, studentId: prev.studentId || String(firstStudent.id) }));
      if (f.categories?.[0]) setInvForm((prev) => ({ ...prev, categoryId: prev.categoryId || String(f.categories[0].id) }));
      if (firstTeacher) setPermForm((prev) => ({ ...prev, userId: prev.userId || String(firstTeacher.id) }));
      if (st.classes?.[0]) setTtForm((prev) => ({ ...prev, classId: prev.classId || String(st.classes[0].id) }));
      if (c.courses?.[0]) setTtForm((prev) => ({ ...prev, courseId: prev.courseId || String(c.courses[0].id) }));
      if (firstTeacher) setTtForm((prev) => ({ ...prev, teacherId: prev.teacherId || String(firstTeacher.id) }));
    } catch {
      onToast('error', 'Some school administration records could not be loaded.');
    }
  }, [onToast]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const students = users.filter((u) => u.role === 'student');
  const teachers = users.filter((u) => u.role === 'teacher');
  const parents = users.filter((u) => u.role === 'parent');
  const weightSum = Number(policyForm.assignment) + Number(policyForm.test) + Number(policyForm.midterm) + Number(policyForm.final_exam);

  return (
    <DashboardShell user={user} navItems={ADMIN_NAV} activeId={section} onSelect={goTo} onLogout={onLogout} showMessagesShortcut>
      {section === 'overview' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Welcome to EduNexa, {String(school.school_name || user.school_name)}. Here's your school overview.
            </h1>
            <p className="text-sm text-slate-500 mt-1">Isolated institutional workspace · Full control over academics, staff, fees, and approvals.</p>
          </div>

          {/* 8 Clickable Cards */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total Students" value={stats.total_students || 0} meta={`${stats.active_students || 0} active`} icon={<Users className="h-5 w-5" />} onClick={() => goTo('students')} />
            <StatCard label="Teachers and Staff" value={stats.total_teachers || 0} meta="Assigned educators" icon={<UserRoundCheck className="h-5 w-5" />} onClick={() => goTo('teachers')} />
            <StatCard label="Total Classes" value={stats.total_classes || 0} meta="Active cohorts" icon={<School className="h-5 w-5" />} onClick={() => goTo('classes')} />
            <StatCard label="School Revenue" value={formatCurrency(stats.fees_collected || 0)} meta={`${formatCurrency(stats.fees_outstanding || 0)} outstanding`} icon={<Wallet className="h-5 w-5" />} onClick={() => goTo('fees')} />
            <StatCard label="Academic Performance" value={`${Math.round(stats.avg_score || 0)}%`} meta={`${stats.published_results || 0} published`} icon={<GraduationCap className="h-5 w-5" />} onClick={() => goTo('results')} />
            <StatCard label="Attendance Overview" value={`${Math.round(stats.attendance_rate || 0)}%`} meta="Institutional rate" icon={<ClipboardCheck className="h-5 w-5" />} onClick={() => goTo('attendance')} />
            <StatCard label="Pending Activities" value={stats.results_awaiting_approval || 0} meta="Results awaiting approval" icon={<ClipboardList className="h-5 w-5" />} onClick={() => goTo('results')} />
            <StatCard label="Subscription Status" value={String(subscription?.plan_name || 'Trial')} meta={`Expires ${String(subscription?.expiry_date || '—')}`} icon={<CreditCard className="h-5 w-5" />} onClick={() => goTo('subscription')} />
          </div>

          {/* 8 Quick Actions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-slate-900 mb-3">Quick Actions</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { label: 'Add Student', action: () => setUserModal('student') },
                { label: 'Add Teacher', action: () => setUserModal('teacher') },
                { label: 'Create Class', action: () => goTo('classes') },
                { label: 'Create Course', action: () => goTo('courses') },
                { label: 'Create Academic Session', action: () => goTo('sessions') },
                { label: 'Generate Invoice', action: () => goTo('fees') },
                { label: 'Publish Announcement', action: () => goTo('announcements') },
                { label: 'View Reports', action: () => goTo('reports') },
              ].map((qa) => (
                <button key={qa.label} type="button" onClick={qa.action} className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 px-3 py-2.5 text-xs font-semibold text-slate-700">
                  {qa.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {(section === 'students' || section === 'teachers' || section === 'parents') && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold text-slate-900 capitalize">{section}</h1>
            <div className="flex gap-2">
              {section === 'parents' && (
                <button type="button" onClick={() => setLinkModal(true)} className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold">Link Student</button>
              )}
              <button type="button" onClick={() => setUserModal(section === 'students' ? 'student' : section === 'teachers' ? 'teacher' : 'parent')} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
                <Plus className="h-4 w-4" /> Add {section === 'students' ? 'Student' : section === 'teachers' ? 'Teacher' : 'Parent'}
              </button>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Name</th>
                  <th className="px-4 py-3 font-semibold">ID</th>
                  <th className="px-4 py-3 font-semibold">Email</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(section === 'students' ? students : section === 'teachers' ? teachers : parents).map((u) => (
                  <tr key={String(u.id)}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{String(u.full_name)}</td>
                    <td className="px-4 py-3 font-mono text-[11px]">{String(u.identifier_code || '—')}</td>
                    <td className="px-4 py-3 text-slate-600">{String(u.email)}</td>
                    <td className="px-4 py-3"><StatusText status={String(u.account_status)} /></td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          const next = u.account_status === 'active' ? 'suspended' : 'active';
                          await api(`/school-admin/users/${u.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
                          onToast('success', `Account set to ${next}.`);
                          loadAll();
                        }}
                        className="text-blue-600 font-semibold hover:underline"
                      >
                        {u.account_status === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'classes' && (
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Classes</h1>
          <form onSubmit={async (e) => { e.preventDefault(); await api('/school-admin/classes', { method: 'POST', body: JSON.stringify(classForm) }); setClassForm({ name: '', code: '' }); onToast('success', 'Class created.'); loadAll(); }} className="flex flex-wrap gap-2 bg-white p-4 rounded-2xl border border-slate-200">
            <input required placeholder="Class name (e.g. SS3 Science)" value={classForm.name} onChange={(e) => setClassForm({ ...classForm, name: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input required placeholder="Code (e.g. SS3S)" value={classForm.code} onChange={(e) => setClassForm({ ...classForm, code: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Create Class</button>
          </form>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {structure.classes.map((c) => (
              <div key={String(c.id)} className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-semibold text-blue-600">{String(c.code)}</p>
                <p className="text-base font-bold text-slate-900 mt-1">{String(c.name)}</p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">{String(c.student_count || 0)} students · Teacher: {String(c.teacher_name || 'Unassigned')}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'departments' && (
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Departments</h1>
          <form onSubmit={async (e) => { e.preventDefault(); await api('/school-admin/departments', { method: 'POST', body: JSON.stringify(deptForm) }); setDeptForm({ name: '' }); onToast('success', 'Department added.'); loadAll(); }} className="flex gap-2 bg-white p-4 rounded-2xl border border-slate-200">
            <input required placeholder="Department name" value={deptForm.name} onChange={(e) => setDeptForm({ name: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Add Department</button>
          </form>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {structure.departments.map((d) => (
              <div key={String(d.id)} className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-sm font-bold text-slate-900">{String(d.name)}</p>
                <p className="text-xs text-slate-500 mt-1">Head: {String(d.hod_name || 'Not assigned')}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'courses' && (
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Courses and Subjects</h1>
          <form onSubmit={async (e) => { e.preventDefault(); await api('/courses', { method: 'POST', body: JSON.stringify(courseForm) }); setCourseForm({ title: '', code: '', description: '' }); onToast('success', 'Course created.'); loadAll(); }} className="flex flex-wrap gap-2 bg-white p-4 rounded-2xl border border-slate-200">
            <input required placeholder="Course title" value={courseForm.title} onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input required placeholder="Code" value={courseForm.code} onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input placeholder="Description" value={courseForm.description} onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Create Course</button>
          </form>
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500"><tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Title</th><th className="px-4 py-3">Teacher</th><th className="px-4 py-3">Students</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {courses.map((c) => <tr key={String(c.id)}><td className="px-4 py-3 font-mono">{String(c.code)}</td><td className="px-4 py-3 font-semibold">{String(c.title)}</td><td className="px-4 py-3">{String(c.teacher_name || '—')}</td><td className="px-4 py-3 tabular-nums">{String(c.student_count || 0)}</td></tr>)}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'sessions' && (
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Academic Sessions</h1>
          <form onSubmit={async (e) => { e.preventDefault(); await api('/school-admin/sessions', { method: 'POST', body: JSON.stringify(sessionForm) }); onToast('success', 'Academic session saved.'); loadAll(); }} className="flex flex-wrap gap-2 bg-white p-4 rounded-2xl border border-slate-200">
            <input required placeholder="2027/2028" value={sessionForm.name} onChange={(e) => setSessionForm({ ...sessionForm, name: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input type="date" value={sessionForm.startDate} onChange={(e) => setSessionForm({ ...sessionForm, startDate: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input type="date" value={sessionForm.endDate} onChange={(e) => setSessionForm({ ...sessionForm, endDate: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Create Session</button>
          </form>
          <div className="space-y-2">
            {structure.sessions.map((s) => (
              <div key={String(s.id)} className="rounded-xl border border-slate-200 bg-white p-4 flex justify-between items-center text-xs">
                <div><p className="font-bold text-slate-900">{String(s.name)}</p><p className="text-slate-500 tabular-nums">{String(s.start_date)} to {String(s.end_date)}</p></div>
                <StatusText status={s.is_active ? 'active' : 'inactive'} />
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'timetable' && (
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Timetable (with Conflict Check)</h1>
          <form onSubmit={async (e) => { e.preventDefault(); try { await api('/timetable', { method: 'POST', body: JSON.stringify(ttForm) }); onToast('success', 'Timetable slot added.'); loadAll(); } catch (err) { onToast('error', err instanceof Error ? err.message : 'Conflict detected.'); } }} className="grid sm:grid-cols-3 lg:grid-cols-4 gap-2 bg-white p-4 rounded-2xl border border-slate-200">
            <select value={ttForm.classId} onChange={(e) => setTtForm({ ...ttForm, classId: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">{structure.classes.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>)}</select>
            <select value={ttForm.courseId} onChange={(e) => setTtForm({ ...ttForm, courseId: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">{courses.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.title)}</option>)}</select>
            <select value={ttForm.teacherId} onChange={(e) => setTtForm({ ...ttForm, teacherId: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">{teachers.map((t) => <option key={String(t.id)} value={String(t.id)}>{String(t.full_name)}</option>)}</select>
            <select value={ttForm.dayOfWeek} onChange={(e) => setTtForm({ ...ttForm, dayOfWeek: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((d) => <option key={d} value={d}>{d}</option>)}</select>
            <input type="time" value={ttForm.startTime} onChange={(e) => setTtForm({ ...ttForm, startTime: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
            <input type="time" value={ttForm.endTime} onChange={(e) => setTtForm({ ...ttForm, endTime: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
            <input value={ttForm.location} onChange={(e) => setTtForm({ ...ttForm, location: e.target.value })} placeholder="Room / Live Link" className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs" />
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Add Slot</button>
          </form>
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <tbody className="divide-y divide-slate-100">
                {timetable.map((t) => <tr key={String(t.id)}><td className="px-4 py-3 font-semibold">{String(t.day_of_week)}</td><td className="px-4 py-3 tabular-nums">{String(t.start_time)}–{String(t.end_time)}</td><td className="px-4 py-3">{String(t.class_name)}</td><td className="px-4 py-3">{String(t.course_title)}</td><td className="px-4 py-3 text-slate-600">{String(t.location)}</td></tr>)}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'attendance' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Student</th><th className="px-4 py-3">Course</th><th className="px-4 py-3">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {attendance.map((a) => <tr key={String(a.id)}><td className="px-4 py-3 tabular-nums">{String(a.attendance_date)}</td><td className="px-4 py-3 font-semibold">{String(a.student_name)}</td><td className="px-4 py-3">{String(a.course_title || 'General')}</td><td className="px-4 py-3"><StatusText status={String(a.status)} /></td></tr>)}
            </tbody>
          </table>
        </div>
      )}

      {section === 'assignments' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500"><tr><th className="px-4 py-3">Title</th><th className="px-4 py-3">Course</th><th className="px-4 py-3">Teacher</th><th className="px-4 py-3">Submissions</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {assignments.map((a) => <tr key={String(a.id)}><td className="px-4 py-3 font-semibold">{String(a.title)}</td><td className="px-4 py-3">{String(a.course_title)}</td><td className="px-4 py-3">{String(a.teacher_name)}</td><td className="px-4 py-3 tabular-nums">{String(a.submission_count || 0)}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}

      {section === 'examinations' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500"><tr><th className="px-4 py-3">Title</th><th className="px-4 py-3">Course</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {assessments.map((a) => <tr key={String(a.id)}><td className="px-4 py-3 font-semibold">{String(a.title)}</td><td className="px-4 py-3">{String(a.course_title)}</td><td className="px-4 py-3 capitalize">{String(a.assessment_type).replace(/_/g, ' ')}</td><td className="px-4 py-3"><StatusText status={String(a.status)} /></td></tr>)}
            </tbody>
          </table>
        </div>
      )}

      {section === 'results' && (
        <div className="space-y-6">
          <h1 className="text-xl font-bold text-slate-900">Results Approval Queue & Grading Policy</h1>
          {/* Grading Policy Form */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/grading-policies', { method: 'POST', body: JSON.stringify(policyForm) });
                onToast('success', 'Grading policy validated at 100% and saved.');
              } catch (err) {
                onToast('error', err instanceof Error ? err.message : 'Policy validation failed.');
              }
            }}
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Configurable CA Weightings</h2>
              <span className={`text-xs font-bold tabular-nums ${weightSum === 100 ? 'text-emerald-700' : 'text-rose-700'}`}>Total: {weightSum}%</span>
            </div>
            <div className="grid sm:grid-cols-5 gap-3 text-xs">
              <label>Assignment %<input type="number" value={policyForm.assignment} onChange={(e) => setPolicyForm({ ...policyForm, assignment: Number(e.target.value) })} className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5" /></label>
              <label>Test %<input type="number" value={policyForm.test} onChange={(e) => setPolicyForm({ ...policyForm, test: Number(e.target.value) })} className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5" /></label>
              <label>Mid-Term %<input type="number" value={policyForm.midterm} onChange={(e) => setPolicyForm({ ...policyForm, midterm: Number(e.target.value) })} className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5" /></label>
              <label>Final Exam %<input type="number" value={policyForm.final_exam} onChange={(e) => setPolicyForm({ ...policyForm, final_exam: Number(e.target.value) })} className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5" /></label>
              <div className="flex items-end"><button type="submit" className="w-full rounded-lg bg-blue-600 py-2 font-semibold text-white">Save Policy</button></div>
            </div>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Grade</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Workflow Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((r) => (
                  <tr key={String(r.id)}>
                    <td className="px-4 py-3 font-semibold">{String(r.student_name)}</td>
                    <td className="px-4 py-3">{String(r.subject_name)}</td>
                    <td className="px-4 py-3 tabular-nums font-bold">{String(r.total_score)}</td>
                    <td className="px-4 py-3 font-bold text-blue-700">{String(r.grade)}</td>
                    <td className="px-4 py-3"><StatusText status={String(r.status)} /></td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {r.status !== 'locked' && (
                        <>
                          <button type="button" onClick={async () => { await api(`/results/${r.id}/transition`, { method: 'POST', body: JSON.stringify({ status: 'approved' }) }); loadAll(); }} className="text-emerald-700 font-semibold hover:underline">Approve</button>
                          <button type="button" onClick={async () => { await api(`/results/${r.id}/transition`, { method: 'POST', body: JSON.stringify({ status: 'returned_for_correction', reason: 'Please verify scores' }) }); loadAll(); }} className="text-amber-700 font-semibold hover:underline">Return</button>
                          <button type="button" onClick={async () => { try { await api(`/results/${r.id}/transition`, { method: 'POST', body: JSON.stringify({ status: 'published' }) }); onToast('success', 'Result published.'); loadAll(); } catch (err) { onToast('error', err instanceof Error ? err.message : 'Cannot publish'); } }} className="text-blue-600 font-semibold hover:underline">Publish</button>
                          <button type="button" onClick={async () => { await api(`/results/${r.id}/transition`, { method: 'POST', body: JSON.stringify({ status: 'locked' }) }); loadAll(); }} className="text-slate-600 font-semibold hover:underline">Lock</button>
                          {r.status === 'published' && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditResultModal(r);
                                setEditResultForm({
                                  assignmentScore: Number(r.assignment_score || 0),
                                  testScore: Number(r.test_score || 0),
                                  midtermScore: Number(r.midterm_score || 0),
                                  examScore: Number(r.exam_score || 0),
                                  reason: '',
                                });
                              }}
                              className="text-rose-600 font-semibold hover:underline"
                            >
                              Audited Edit
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api('/report-cards/generate', { method: 'POST', body: JSON.stringify({ studentId: r.student_id }) });
                            onToast('success', 'Report card generated & published.');
                          } catch (err) {
                            onToast('error', err instanceof Error ? err.message : 'Unable to generate report card.');
                          }
                        }}
                        className="text-slate-700 font-semibold hover:underline"
                      >
                        Report Card
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'fees' && (
        <div className="space-y-5">
          <h1 className="text-xl font-bold text-slate-900">Fees and Payments Management</h1>
          <div className="grid md:grid-cols-2 gap-4">
            <form onSubmit={async (e) => { e.preventDefault(); await api('/fees/categories', { method: 'POST', body: JSON.stringify(catForm) }); onToast('success', 'Fee category created.'); loadAll(); }} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <p className="text-xs font-bold text-slate-900">Create Fee Category</p>
              <input required placeholder="Category Name" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs" />
              <input type="number" value={catForm.amount} onChange={(e) => setCatForm({ ...catForm, amount: Number(e.target.value) })} className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs" />
              <button type="submit" className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white">Add Category</button>
            </form>
            <form onSubmit={async (e) => { e.preventDefault(); await api('/fees/invoices', { method: 'POST', body: JSON.stringify(invForm) }); onToast('success', 'Invoice generated.'); loadAll(); }} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <p className="text-xs font-bold text-slate-900">Generate Student Invoice</p>
              <select value={invForm.studentId} onChange={(e) => setInvForm({ ...invForm, studentId: e.target.value })} className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs">{students.map((s) => <option key={String(s.id)} value={String(s.id)}>{String(s.full_name)}</option>)}</select>
              <select value={invForm.categoryId} onChange={(e) => setInvForm({ ...invForm, categoryId: e.target.value })} className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs">{fees.categories.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)} ({formatCurrency(Number(c.amount))})</option>)}</select>
              <button type="submit" className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white">Generate Invoice</button>
            </form>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500"><tr><th className="px-4 py-3">Invoice</th><th className="px-4 py-3">Student</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Due / Paid</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {fees.invoices.map((i) => (
                  <tr key={String(i.id)}>
                    <td className="px-4 py-3 font-mono text-[11px]">{String(i.invoice_number)}</td>
                    <td className="px-4 py-3 font-semibold">{String(i.student_name)}</td>
                    <td className="px-4 py-3">{String(i.category_name)}</td>
                    <td className="px-4 py-3 tabular-nums">{formatCurrency(Number(i.amount_due))} / {formatCurrency(Number(i.amount_paid))}</td>
                    <td className="px-4 py-3"><StatusText status={String(i.status)} /></td>
                    <td className="px-4 py-3 text-right">
                      {i.status !== 'paid' && (
                        <button type="button" onClick={() => { setManualPayModal(i); setManualPayForm({ amount: Math.max(0, Number(i.amount_due) - Number(i.amount_paid)), paymentMethod: 'bank_transfer', evidenceNote: '' }); }} className="text-blue-600 font-semibold hover:underline">
                          Record Offline Payment
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'materials' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500"><tr><th className="px-4 py-3">Title</th><th className="px-4 py-3">Course</th><th className="px-4 py-3">Moderation</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {materials.map((m) => (
                <tr key={String(m.id)}>
                  <td className="px-4 py-3 font-semibold">{String(m.title)}</td>
                  <td className="px-4 py-3">{String(m.course_title)}</td>
                  <td className="px-4 py-3"><StatusText status={String(m.moderation_status)} /></td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button type="button" onClick={async () => { await api(`/materials/${m.id}/moderate`, { method: 'PATCH', body: JSON.stringify({ status: 'approved' }) }); loadAll(); }} className="text-emerald-700 font-semibold">Approve</button>
                    <button type="button" onClick={async () => { await api(`/materials/${m.id}/moderate`, { method: 'PATCH', body: JSON.stringify({ status: 'archived' }) }); loadAll(); }} className="text-slate-600 font-semibold">Archive</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {section === 'announcements' && (
        <div className="space-y-4">
          <form onSubmit={async (e) => { e.preventDefault(); await api('/announcements', { method: 'POST', body: JSON.stringify(annForm) }); setAnnForm({ title: '', body: '', audience: 'all' }); onToast('success', 'Announcement published.'); loadAll(); }} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <input required placeholder="Title" value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <textarea required rows={3} placeholder="Announcement details..." value={annForm.body} onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Publish Announcement</button>
          </form>
          {announcements.map((a) => <div key={String(a.id)} className="rounded-xl border border-slate-200 bg-white p-4 text-xs"><p className="font-bold">{String(a.title)}</p><p className="text-slate-600 mt-1">{String(a.body)}</p></div>)}
        </div>
      )}

      {section === 'messages' && <ChatRoomsPanel user={user} onToast={onToast} />}

      {section === 'reports' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Institutional Analytics</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={[
                { name: 'Students', value: stats.total_students || 0 },
                { name: 'Teachers', value: stats.total_teachers || 0 },
                { name: 'Classes', value: stats.total_classes || 0 },
                { name: 'Published Results', value: stats.published_results || 0 },
              ]}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="value" fill="#2563EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {section === 'subscription' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 max-w-2xl space-y-4">
          <h2 className="text-lg font-bold text-slate-900">School Subscription</h2>
          <p className="text-sm text-slate-700">Current Plan: <strong>{String(subscription?.plan_name || 'Trial')}</strong> · Status: <StatusText status={String(subscription?.subscription_status || 'trial')} /></p>
          <p className="text-xs text-slate-500 tabular-nums">Expiry Date: {String(subscription?.expiry_date || '—')} · Student limit: {String(subscription?.student_limit || 0)} · Teacher limit: {String(subscription?.teacher_limit || 0)}</p>
          <div className="rounded-xl bg-blue-50 border border-blue-200 p-4 text-xs text-blue-900">
            Grace-period protection: Expired subscriptions never automatically delete historical academic records or published results. Renewal and billing access remain available.
          </div>
        </div>
      )}

      {section === 'permissions' && (
        <div className="space-y-5">
          <h1 className="text-xl font-bold text-slate-900">Staff Permissions (RBAC)</h1>
          <form onSubmit={async (e) => { e.preventDefault(); await api('/school-admin/staff-permissions', { method: 'POST', body: JSON.stringify(permForm) }); onToast('success', 'Staff RBAC permissions updated.'); loadAll(); }} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <select value={permForm.userId} onChange={(e) => setPermForm({ ...permForm, userId: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">{teachers.map((t) => <option key={String(t.id)} value={String(t.id)}>{String(t.full_name)}</option>)}</select>
              <input value={permForm.roleLabel} onChange={(e) => setPermForm({ ...permForm, roleLabel: e.target.value })} placeholder="Role label (e.g. Vice Principal)" className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {RBAC_PERMS.map((p) => (
                <label key={p} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={permForm.permissions.includes(p)}
                    onChange={(e) => setPermForm((prev) => ({
                      ...prev,
                      permissions: e.target.checked ? [...prev.permissions, p] : prev.permissions.filter((x) => x !== p),
                    }))}
                  />
                  <span className="capitalize">{p.replace(/_/g, ' ')}</span>
                </label>
              ))}
            </div>
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Save Permissions</button>
          </form>
          {staffPerms.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 text-xs">
              {staffPerms.map((sp) => (
                <div key={String(sp.id)} className="px-4 py-3 flex justify-between">
                  <span className="font-semibold">{String(sp.full_name)} · {String(sp.role_label)}</span>
                  <span className="text-slate-500">{String(sp.permissions_json)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'settings' && (
        <form onSubmit={async (e) => { e.preventDefault(); await api('/school-admin/settings', { method: 'PUT', body: JSON.stringify(settingsForm) }); onToast('success', 'School settings saved.'); loadAll(); }} className="rounded-2xl border border-slate-200 bg-white p-6 max-w-xl space-y-4 text-xs">
          <h2 className="text-base font-bold text-slate-900">School Settings</h2>
          <label className="block font-semibold">School Name<input value={settingsForm.schoolName} onChange={(e) => setSettingsForm({ ...settingsForm, schoolName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          <label className="block font-semibold">Phone<input value={settingsForm.phone} onChange={(e) => setSettingsForm({ ...settingsForm, phone: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          <label className="block font-semibold">Address<input value={settingsForm.address} onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          <label className="block font-semibold">Timezone<input value={settingsForm.timezone} onChange={(e) => setSettingsForm({ ...settingsForm, timezone: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          <label className="block font-semibold">Report Card Primary Color<input type="color" value={settingsForm.reportPrimaryColor} onChange={(e) => setSettingsForm({ ...settingsForm, reportPrimaryColor: e.target.value })} className="mt-1 h-9 w-24 rounded border border-slate-300" /></label>
          <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={settingsForm.allowAiDuringExams} onChange={(e) => setSettingsForm({ ...settingsForm, allowAiDuringExams: e.target.checked })} /> Allow student AI assistant during active examinations</label>
          <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white">Save Changes</button>
        </form>
      )}

      {section === 'support' && (
        <div className="space-y-5">
          <form onSubmit={async (e) => { e.preventDefault(); await api('/tickets', { method: 'POST', body: JSON.stringify(ticketForm) }); setTicketForm({ subject: '', description: '', category: 'Technical', priority: 'medium' }); onToast('success', 'Support ticket submitted.'); loadAll(); }} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Create Support Ticket</h2>
            <input required placeholder="Subject" value={ticketForm.subject} onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <textarea required rows={3} placeholder="Describe the issue..." value={ticketForm.description} onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Submit Ticket</button>
          </form>
          <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 text-xs">
            {tickets.map((t) => (
              <div key={String(t.id)} className="px-4 py-3 flex justify-between items-center">
                <div><p className="font-semibold text-slate-900">{String(t.subject)} <span className="font-mono text-slate-400">({String(t.ticket_ref)})</span></p><p className="text-slate-500">{String(t.description)}</p></div>
                <StatusText status={String(t.status)} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modals */}
      <Modal open={Boolean(userModal)} title={`Add ${userModal || 'User'}`} onClose={() => setUserModal(null)}>
        <form onSubmit={async (e) => { e.preventDefault(); try { await api('/school-admin/users', { method: 'POST', body: JSON.stringify({ ...userForm, role: userModal }) }); setUserModal(null); setUserForm({ fullName: '', email: '', phone: '', departmentName: '', classId: '', designation: '' }); onToast('success', 'User account created.'); loadAll(); } catch (err) { onToast('error', err instanceof Error ? err.message : 'Failed to create user.'); } }} className="space-y-3">
          <input required placeholder="Full Name" value={userForm.fullName} onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <input required type="email" placeholder="Email Address" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <input placeholder="Phone" value={userForm.phone} onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          {userModal === 'student' && (
            <select value={userForm.classId} onChange={(e) => setUserForm({ ...userForm, classId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
              <option value="">Assign Class...</option>
              {structure.classes.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>)}
            </select>
          )}
          <button type="submit" className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white">Create Account</button>
        </form>
      </Modal>

      <Modal open={linkModal} title="Link Parent to Student" onClose={() => setLinkModal(false)}>
        <form onSubmit={async (e) => { e.preventDefault(); await api('/school-admin/link-parent', { method: 'POST', body: JSON.stringify(linkForm) }); setLinkModal(false); onToast('success', 'Parent linked to student.'); }} className="space-y-3">
          <select value={linkForm.parentId} onChange={(e) => setLinkForm({ ...linkForm, parentId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"><option value="">Select parent...</option>{parents.map((p) => <option key={String(p.id)} value={String(p.id)}>{String(p.full_name)}</option>)}</select>
          <select value={linkForm.studentId} onChange={(e) => setLinkForm({ ...linkForm, studentId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"><option value="">Select student...</option>{students.map((s) => <option key={String(s.id)} value={String(s.id)}>{String(s.full_name)}</option>)}</select>
          <button type="submit" className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white">Link Account</button>
        </form>
      </Modal>

      <Modal open={Boolean(manualPayModal)} title="Record Authorized Manual Payment" onClose={() => setManualPayModal(null)}>
        <form onSubmit={async (e) => { e.preventDefault(); try { await api(`/fees/invoices/${manualPayModal?.id}/manual-payment`, { method: 'POST', body: JSON.stringify(manualPayForm) }); setManualPayModal(null); onToast('success', 'Manual payment recorded with audit trail.'); loadAll(); } catch (err) { onToast('error', err instanceof Error ? err.message : 'Failed to record payment.'); } }} className="space-y-3">
          <input type="number" required min={1} value={manualPayForm.amount} onChange={(e) => setManualPayForm({ ...manualPayForm, amount: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <select value={manualPayForm.paymentMethod} onChange={(e) => setManualPayForm({ ...manualPayForm, paymentMethod: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"><option value="bank_transfer">Bank Transfer</option><option value="cash">Cash</option><option value="pos">POS</option></select>
          <input required minLength={4} placeholder="Supporting evidence / receipt reference" value={manualPayForm.evidenceNote} onChange={(e) => setManualPayForm({ ...manualPayForm, evidenceNote: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <button type="submit" className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white">Record Verified Payment</button>
        </form>
      </Modal>

      <Modal open={Boolean(editResultModal)} title="Audited Edit (Published Result)" onClose={() => setEditResultModal(null)}>
        <form onSubmit={async (e) => { e.preventDefault(); try { await api('/results/save', { method: 'POST', body: JSON.stringify({ id: editResultModal?.id, studentId: editResultModal?.student_id, subjectId: editResultModal?.subject_id, ...editResultForm }) }); setEditResultModal(null); onToast('success', 'Published result updated with immutable audit log.'); loadAll(); } catch (err) { onToast('error', err instanceof Error ? err.message : 'Reason required.'); } }} className="space-y-3 text-xs">
          <p className="text-amber-800 bg-amber-50 border border-amber-200 p-2.5 rounded-lg">All edits to published results require a clear justification and are permanently recorded in the audit log.</p>
          <div className="grid grid-cols-2 gap-2">
            <label>Assign<input type="number" value={editResultForm.assignmentScore} onChange={(e) => setEditResultForm({ ...editResultForm, assignmentScore: Number(e.target.value) })} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" /></label>
            <label>Test<input type="number" value={editResultForm.testScore} onChange={(e) => setEditResultForm({ ...editResultForm, testScore: Number(e.target.value) })} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" /></label>
            <label>Mid-Term<input type="number" value={editResultForm.midtermScore} onChange={(e) => setEditResultForm({ ...editResultForm, midtermScore: Number(e.target.value) })} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" /></label>
            <label>Exam<input type="number" value={editResultForm.examScore} onChange={(e) => setEditResultForm({ ...editResultForm, examScore: Number(e.target.value) })} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" /></label>
          </div>
          <label className="block font-semibold">Mandatory Reason<textarea required minLength={5} value={editResultForm.reason} onChange={(e) => setEditResultForm({ ...editResultForm, reason: e.target.value })} className="mt-1 w-full rounded border border-slate-300 p-2" /></label>
          <button type="submit" className="w-full rounded-lg bg-rose-600 py-2 font-semibold text-white">Save Audited Correction</button>
        </form>
      </Modal>
    </DashboardShell>
  );
}
