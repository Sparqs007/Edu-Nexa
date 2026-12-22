import { useCallback, useEffect, useState } from 'react';
import {
  Home,
  BookOpen,
  Video,
  PlayCircle,
  FolderOpen,
  ClipboardList,
  FileText,
  GraduationCap,
  Calendar,
  CalendarCheck,
  MessageCircle,
  Bell,
  Wallet,
  UserRound,
  LogOut,
  Download,
  Printer,
  CheckCircle2,
  ArrowLeft,
  Clock,
  Lock,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { api, formatCurrency, formatDateTime, formatDuration } from '../../lib/api';
import { downloadReportCardPdf } from '../../lib/pdf';
import type { CourseItem, LiveClassItem, NotificationItem, UserProfile } from '../../types';
import { DashboardShell, type NavItem } from './DashboardShell';
import { EmptyState, Modal, StatCard, StatusText } from '../ui';
import { LiveClassroom } from '../LiveClassroom';
import { AssessmentRunner } from '../AssessmentRunner';
import { ChatRoomsPanel } from '../ChatRoomsPanel';

interface AssignmentItem {
  id: string;
  title: string;
  course_title: string;
  teacher_name: string;
  instructions: string;
  deadline: string;
  total_marks: number;
  allow_late_submission: number;
  submission_id?: string | null;
  submission_status?: string | null;
  marks_awarded?: number | null;
  feedback?: string | null;
}

interface AssessmentItem {
  id: string;
  title: string;
  course_title: string;
  assessment_type: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  total_marks: number;
  status: string;
  instructions: string;
  my_attempt_status?: string | null;
  my_score?: number | null;
}

interface ResultItem {
  id: string;
  subject_name: string;
  subject_code: string;
  assignment_score: number;
  test_score: number;
  midterm_score: number;
  exam_score: number;
  total_score: number;
  grade: string;
  remarks: string;
  teacher_comment: string;
  status: string;
}

interface ReportCardRow {
  id: string;
  school_name: string;
  school_address: string;
  student_name: string;
  identifier_code: string;
  class_name: string;
  average_score: number;
  overall_grade: string;
  attendance_summary: string;
  teacher_comment: string;
  principal_comment: string;
  generated_at: string;
}

interface MaterialItem {
  id: string;
  title: string;
  description: string;
  course_id: string;
  course_title: string;
  file_type: string;
  file_size_kb: number;
  allow_download: number;
  uploaded_by_name: string;
  created_at: string;
}

interface RecordingItem {
  id: string;
  title: string;
  course_title: string;
  teacher_name: string;
  duration: number;
  last_position_seconds: number;
  completed: number;
  allow_download: number;
  created_at: string;
}

interface TimetableEntry {
  id: string;
  course_title: string;
  teacher_name: string;
  day_of_week: string;
  start_time: string;
  end_time: string;
  location: string;
}

interface AttendanceRow {
  id: string;
  attendance_date: string;
  course_title?: string;
  status: string;
  reason?: string;
}

interface InvoiceRow {
  id: string;
  invoice_number: string;
  category_name: string;
  amount_due: number;
  amount_paid: number;
  due_date: string;
  status: string;
}

interface PaymentRow {
  id: string;
  transaction_reference: string;
  amount: number;
  currency: string;
  payment_method: string;
  payment_status: string;
  created_at: string;
}

const STUDENT_NAV: NavItem[] = [
  { id: 'overview', label: 'Dashboard', icon: <Home className="h-4 w-4" /> },
  { id: 'courses', label: 'My Courses', icon: <BookOpen className="h-4 w-4" /> },
  { id: 'live_classes', label: 'Live Classes', icon: <Video className="h-4 w-4" /> },
  { id: 'recorded_lectures', label: 'Recorded Lectures', icon: <PlayCircle className="h-4 w-4" /> },
  { id: 'materials', label: 'Learning Materials', icon: <FolderOpen className="h-4 w-4" /> },
  { id: 'assignments', label: 'Assignments', icon: <ClipboardList className="h-4 w-4" /> },
  { id: 'examinations', label: 'Examinations', icon: <FileText className="h-4 w-4" /> },
  { id: 'results', label: 'Results', icon: <GraduationCap className="h-4 w-4" /> },
  { id: 'timetable', label: 'Timetable', icon: <Calendar className="h-4 w-4" /> },
  { id: 'attendance', label: 'Attendance', icon: <CalendarCheck className="h-4 w-4" /> },
  { id: 'messages', label: 'Messages', icon: <MessageCircle className="h-4 w-4" /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" /> },
  { id: 'fees', label: 'Fees and Payments', icon: <Wallet className="h-4 w-4" /> },
  { id: 'profile', label: 'Profile and Settings', icon: <UserRound className="h-4 w-4" /> },
  { id: 'logout', label: 'Logout', icon: <LogOut className="h-4 w-4" /> },
];

export function StudentDashboard({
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
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [courseDetail, setCourseDetail] = useState<{
    course: CourseItem;
    lessons: Array<{ id: string; topic_name: string; title: string; content: string; duration_seconds: number; last_position_seconds?: number; completed?: number }>;
    materials: MaterialItem[];
  } | null>(null);
  const [liveClasses, setLiveClasses] = useState<LiveClassItem[]>([]);
  const [activeLiveClass, setActiveLiveClass] = useState<LiveClassItem | null>(null);
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [playingRec, setPlayingRec] = useState<RecordingItem | null>(null);
  const [recPosition, setRecPosition] = useState(0);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [materialFilter, setMaterialFilter] = useState('');
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [submittingAsg, setSubmittingAsg] = useState<AssignmentItem | null>(null);
  const [submissionText, setSubmissionText] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [assessments, setAssessments] = useState<AssessmentItem[]>([]);
  const [runningExamId, setRunningExamId] = useState<string | null>(null);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [reportCards, setReportCards] = useState<ReportCardRow[]>([]);
  const [timetable, setTimetable] = useState<TimetableEntry[]>([]);
  const [timetableView, setTimetableView] = useState<'today' | 'week' | 'month'>('week');
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [profileForm, setProfileForm] = useState({ fullName: user.full_name, phone: user.phone || '' });
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });

  const goTo = useCallback(
    (id: string) => {
      setSection(id);
      onModuleChange(id);
    },
    [onModuleChange]
  );

  const loadAll = useCallback(async () => {
    try {
      const [c, lc, r, m, asg, asm, res, rc, tt, att, ntf, f] = await Promise.all([
        api<{ courses: CourseItem[] }>('/courses'),
        api<{ liveClasses: LiveClassItem[] }>('/live-classes'),
        api<{ recordings: RecordingItem[] }>('/recordings'),
        api<{ materials: MaterialItem[] }>('/materials'),
        api<{ assignments: AssignmentItem[] }>('/assignments'),
        api<{ assessments: AssessmentItem[] }>('/assessments'),
        api<{ results: ResultItem[] }>('/results'),
        api<{ reportCards: ReportCardRow[] }>('/report-cards'),
        api<{ entries: TimetableEntry[] }>('/timetable'),
        api<{ records: AttendanceRow[] }>('/attendance'),
        api<{ notifications: NotificationItem[] }>('/notifications'),
        api<{ invoices: InvoiceRow[]; payments: PaymentRow[] }>('/fees'),
      ]);
      setCourses(c.courses || []);
      setLiveClasses(lc.liveClasses || []);
      setRecordings(r.recordings || []);
      setMaterials(m.materials || []);
      setAssignments(asg.assignments || []);
      setAssessments(asm.assessments || []);
      setResults(res.results || []);
      setReportCards(rc.reportCards || []);
      setTimetable(tt.entries || []);
      setAttendance(att.records || []);
      setNotifications(ntf.notifications || []);
      setInvoices(f.invoices || []);
      setPayments(f.payments || []);
    } catch {
      onToast('error', 'Some dashboard data could not be loaded.');
    }
  }, [onToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function openCourse(id: string) {
    setSelectedCourseId(id);
    try {
      const data = await api<{
        course: CourseItem;
        lessons: Array<{ id: string; topic_name: string; title: string; content: string; duration_seconds: number; last_position_seconds?: number; completed?: number }>;
        materials: MaterialItem[];
      }>(`/courses/${id}`);
      setCourseDetail(data);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to open course.');
    }
  }

  async function saveLessonProgress(lessonId: string, pos: number, dur: number) {
    await api('/progress/save', {
      method: 'POST',
      body: JSON.stringify({ lessonId, lastPositionSeconds: pos, durationSeconds: dur || 1 }),
    });
    onToast('success', 'Lesson progress saved.');
    if (selectedCourseId) openCourse(selectedCourseId);
  }

  async function saveRecordingProgress() {
    if (!playingRec) return;
    await api('/progress/save', {
      method: 'POST',
      body: JSON.stringify({ recordingId: playingRec.id, lastPositionSeconds: recPosition, durationSeconds: playingRec.duration }),
    });
    onToast('success', 'Playback position saved for resume.');
    loadAll();
  }

  async function handleDownloadMaterial(id: string) {
    try {
      const data = await api<{ title: string; content: string }>(`/materials/${id}/download`);
      const blob = new Blob([data.content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${data.title.replace(/[^a-z0-9]/gi, '_')}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Download not permitted.');
    }
  }

  async function submitAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!submittingAsg) return;
    try {
      const res = await api<{ message: string }>(`/assignments/${submittingAsg.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ submissionText, attachmentName }),
      });
      onToast('success', res.message || 'Assignment submitted.');
      setSubmittingAsg(null);
      setSubmissionText('');
      setAttachmentName('');
      loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Submission failed.');
    }
  }

  async function initiateFeePayment(invoiceId: string) {
    try {
      const res = await api<{ transactionReference: string; message: string }>(`/fees/invoices/${invoiceId}/initiate`, {
        method: 'POST',
      });
      onToast('info', `${res.transactionReference}: ${res.message}`);
      loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to initiate payment.');
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/auth/profile', { method: 'PUT', body: JSON.stringify(profileForm) });
      onToast('success', 'Profile updated.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update profile.');
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/auth/change-password', { method: 'POST', body: JSON.stringify(pwForm) });
      setPwForm({ currentPassword: '', newPassword: '' });
      onToast('success', 'Password changed successfully.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Password change failed.');
    }
  }

  const completedCourses = courses.filter((c) => Number(c.progress_percent || 0) >= 100).length;
  const pendingAssignments = assignments.filter((a) => !a.submission_id).length;
  const nextExam = assessments.find((a) => ['published', 'active'].includes(a.status));
  const attendedCount = attendance.filter((a) => ['present', 'late'].includes(a.status)).length;
  const missedCount = attendance.filter((a) => a.status === 'absent').length;
  const attendancePct = attendance.length ? Math.round((attendedCount / attendance.length) * 100) : 0;
  const avgScore = results.length ? Math.round(results.reduce((s, r) => s + Number(r.total_score || 0), 0) / results.length) : 0;
  const totalOutstanding = invoices.reduce((s, i) => s + Math.max(0, i.amount_due - i.amount_paid), 0);
  const totalPaid = invoices.reduce((s, i) => s + i.amount_paid, 0);

  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const visibleTimetable = timetableView === 'today' ? timetable.filter((t) => t.day_of_week === todayName) : timetable;

  return (
    <DashboardShell
      user={user}
      navItems={STUDENT_NAV}
      activeId={section}
      onSelect={goTo}
      onLogout={onLogout}
      showMessagesShortcut
    >
      {activeLiveClass && (
        <LiveClassroom
          liveClass={activeLiveClass}
          user={user}
          onExit={() => {
            setActiveLiveClass(null);
            loadAll();
          }}
          onToast={onToast}
        />
      )}
      {runningExamId && (
        <AssessmentRunner
          assessmentId={runningExamId}
          onClose={() => {
            setRunningExamId(null);
            loadAll();
          }}
          onToast={onToast}
        />
      )}

      {section === 'overview' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Good morning, {user.full_name}. Welcome back to EduNexa!
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              ID: {user.identifier_code || 'Student'} · Track your courses, live sessions, assessments, and published results.
            </p>
          </div>

          {/* 6 Clickable Cards */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <StatCard
              label="Enrolled Courses"
              value={courses.length}
              meta={`${completedCourses} completed · ${courses.length - completedCourses} ongoing`}
              icon={<BookOpen className="h-5 w-5" />}
              onClick={() => goTo('courses')}
            />
            <StatCard
              label="Pending Assignments"
              value={pendingAssignments}
              meta={`${assignments.length} total assigned`}
              icon={<ClipboardList className="h-5 w-5" />}
              onClick={() => goTo('assignments')}
            />
            <StatCard
              label="Upcoming Examinations"
              value={nextExam ? nextExam.title.slice(0, 18) : 'None'}
              meta={nextExam ? `${nextExam.course_title} · ${formatDateTime(nextExam.start_time)}` : 'No active exams right now'}
              icon={<FileText className="h-5 w-5" />}
              onClick={() => goTo('examinations')}
            />
            <StatCard
              label="Attendance"
              value={`${attendancePct}%`}
              meta={`${attendedCount} attended · ${missedCount} missed`}
              icon={<CalendarCheck className="h-5 w-5" />}
              onClick={() => goTo('attendance')}
            />
            <StatCard
              label="Academic Performance"
              value={`${avgScore}%`}
              meta={`${results.length} published subject(s)`}
              icon={<GraduationCap className="h-5 w-5" />}
              onClick={() => goTo('results')}
            />
            <StatCard
              label="Outstanding Fees"
              value={formatCurrency(totalOutstanding)}
              meta={`${formatCurrency(totalPaid)} paid`}
              icon={<Wallet className="h-5 w-5" />}
              onClick={() => goTo('fees')}
            />
          </div>

          {/* Quick Preview Panels */}
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-bold text-slate-900">Academic Progress</h2>
                <button type="button" onClick={() => goTo('results')} className="text-xs font-semibold text-blue-600 hover:underline">
                  View Results
                </button>
              </div>
              {results.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">No published results yet.</p>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={results.map((r) => ({ subject: r.subject_code, score: r.total_score }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="subject" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="score" fill="#2563EB" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-bold text-slate-900">Live Classes</h2>
                <button type="button" onClick={() => goTo('live_classes')} className="text-xs font-semibold text-blue-600 hover:underline">
                  See all
                </button>
              </div>
              <div className="space-y-3">
                {liveClasses.slice(0, 3).map((lc) => (
                  <div key={lc.id} className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{lc.title}</p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {lc.course_title} · {lc.teacher_name}
                      </p>
                      <div className="mt-1"><StatusText status={lc.status} /></div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveLiveClass(lc)}
                      className="shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      Join
                    </button>
                  </div>
                ))}
                {liveClasses.length === 0 && <p className="text-xs text-slate-500 text-center py-6">No scheduled live classes.</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'courses' && (
        <div className="space-y-6">
          {selectedCourseId && courseDetail ? (
            <div className="space-y-5">
              <button
                type="button"
                onClick={() => {
                  setSelectedCourseId(null);
                  setCourseDetail(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to My Courses
              </button>
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <p className="text-xs font-medium text-blue-600">{courseDetail.course.code}</p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">{courseDetail.course.title}</h2>
                <p className="mt-2 text-sm text-slate-600">{courseDetail.course.description}</p>
                <p className="mt-3 text-xs text-slate-500">
                  Instructor: {courseDetail.course.teacher_name} · {courseDetail.course.teacher_email}
                </p>
                {courseDetail.course.syllabus && (
                  <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-4">
                    <p className="text-xs font-semibold text-slate-900">Syllabus Overview</p>
                    <p className="mt-1 text-xs text-slate-600 whitespace-pre-wrap">{courseDetail.course.syllabus}</p>
                  </div>
                )}
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Topics & Lessons</h3>
                {courseDetail.lessons.map((les) => (
                  <div key={les.id} className="rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-medium text-slate-500">{les.topic_name}</p>
                      <p className="text-sm font-semibold text-slate-900">{les.title}</p>
                      <p className="text-xs text-slate-600 mt-1">{les.content}</p>
                      <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                        Duration: {formatDuration(les.duration_seconds)}
                        {les.last_position_seconds ? ` · Resume at ${formatDuration(les.last_position_seconds)}` : ''}
                        {les.completed ? ' · Completed' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => saveLessonProgress(les.id, les.duration_seconds, les.duration_seconds)}
                      className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      {les.completed ? 'Completed' : 'Mark Complete'}
                    </button>
                  </div>
                ))}
                {courseDetail.lessons.length === 0 && <p className="text-xs text-slate-500">No lessons published yet.</p>}
              </div>
            </div>
          ) : (
            <>
              <div>
                <h1 className="text-xl font-bold text-slate-900">My Courses</h1>
                <p className="text-xs text-slate-500 mt-1">Courses assigned to your class and enrollment.</p>
              </div>
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                {courses.map((c) => (
                  <div key={c.id} className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col">
                    <img
                      src={c.thumbnail_url || '/src/assets/images/course_mathematics_stem_1797934101365.jpg'}
                      alt={c.title}
                      className="h-40 w-full object-cover"
                    />
                    <div className="p-5 flex-1 flex flex-col">
                      <p className="text-xs font-semibold text-blue-600">{c.code}</p>
                      <h3 className="mt-1 text-base font-bold text-slate-900">{c.title}</h3>
                      <p className="mt-1 text-xs text-slate-500">{c.teacher_name}</p>
                      <p className="mt-2 text-xs text-slate-600 line-clamp-2 flex-1">{c.description}</p>
                      <div className="mt-4">
                        <div className="flex justify-between text-[11px] text-slate-500 mb-1 tabular-nums">
                          <span>{c.lesson_count || 0} lessons</span>
                          <span>{c.progress_percent || 0}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full bg-blue-600 rounded-full" style={{ width: `${c.progress_percent || 0}%` }} />
                        </div>
                      </div>
                      <div className="mt-4 flex gap-2">
                        <button
                          type="button"
                          onClick={() => openCourse(c.id)}
                          className="flex-1 rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          View Course
                        </button>
                        <button
                          type="button"
                          onClick={() => goTo('materials')}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Materials
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {courses.length === 0 && <EmptyState title="No enrolled courses" description="Your assigned courses will appear here." />}
            </>
          )}
        </div>
      )}

      {section === 'live_classes' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Live Classes</h1>
            <p className="text-xs text-slate-500 mt-1">Join active sessions using school timezone (Africa/Lagos).</p>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {liveClasses.map((lc) => (
              <div key={lc.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-blue-600">{lc.course_title}</p>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">{lc.title}</h3>
                  </div>
                  <StatusText status={lc.status} />
                </div>
                <p className="text-xs text-slate-600">{lc.description}</p>
                <p className="text-xs text-slate-500">
                  Instructor: {lc.teacher_name} · {formatDateTime(lc.scheduled_start, lc.timezone)}
                </p>
                <div className="pt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveLiveClass(lc)}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Join Class
                  </button>
                  <button
                    type="button"
                    onClick={() => onToast('info', `Reminder added for ${lc.title}.`)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Add Reminder
                  </button>
                  <button
                    type="button"
                    onClick={() => goTo('recorded_lectures')}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    View Recordings
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'recorded_lectures' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Recorded Lectures</h1>
            <p className="text-xs text-slate-500 mt-1">Resume lessons right where you left off.</p>
          </div>
          {recordings.length === 0 ? (
            <EmptyState title="No recordings available" description="Published recorded lectures will appear here." />
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {recordings.map((r) => (
                <div key={r.id} className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <div className="relative h-36 bg-slate-900">
                    <img
                      src="/src/assets/images/edunexa_live_lecture_1797934100126.jpg"
                      alt={r.title}
                      className="w-full h-full object-cover opacity-70"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setPlayingRec(r);
                        setRecPosition(r.last_position_seconds || 0);
                      }}
                      className="absolute inset-0 flex items-center justify-center text-white"
                      aria-label={`Play ${r.title}`}
                    >
                      <PlayCircle className="h-12 w-12 drop-shadow" />
                    </button>
                  </div>
                  <div className="p-4 space-y-2">
                    <p className="text-xs font-medium text-blue-600">{r.course_title}</p>
                    <h3 className="text-sm font-bold text-slate-900">{r.title}</h3>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {r.teacher_name} · {formatDuration(r.duration)}
                      {r.last_position_seconds > 0 ? ` · Resume ${formatDuration(r.last_position_seconds)}` : ''}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setPlayingRec(r);
                        setRecPosition(r.last_position_seconds || 0);
                      }}
                      className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      {r.last_position_seconds > 0 ? 'Continue Watching' : 'Play Lecture'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <Modal
            open={Boolean(playingRec)}
            title={playingRec?.title || 'Lecture Player'}
            onClose={() => setPlayingRec(null)}
            maxWidth="max-w-2xl"
          >
            {playingRec && (
              <div className="space-y-4">
                <div className="aspect-video rounded-xl bg-slate-900 overflow-hidden relative flex items-center justify-center">
                  <img src="/src/assets/images/edunexa_live_lecture_1797934100126.jpg" alt="" className="w-full h-full object-cover opacity-60" />
                  <p className="absolute bottom-3 left-3 bg-slate-950/80 text-white px-3 py-1 rounded text-xs tabular-nums">
                    Playback position: {formatDuration(recPosition)} / {formatDuration(playingRec.duration)}
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Scrub position to save progress</label>
                  <input
                    type="range"
                    min={0}
                    max={playingRec.duration}
                    value={recPosition}
                    onChange={(e) => setRecPosition(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={saveRecordingProgress}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Save Position
                  </button>
                </div>
              </div>
            )}
          </Modal>
        </div>
      )}

      {section === 'materials' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Learning Materials</h1>
              <p className="text-xs text-slate-500 mt-1">PDF, DOC/DOCX, PPT/PPTX, Images, Audio, and Video resources.</p>
            </div>
            <input
              value={materialFilter}
              onChange={(e) => setMaterialFilter(e.target.value)}
              placeholder="Search materials..."
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Title</th>
                  <th className="px-4 py-3 font-semibold">Course</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Size</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {materials
                  .filter((m) => m.title.toLowerCase().includes(materialFilter.toLowerCase()))
                  .map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{m.title}</td>
                      <td className="px-4 py-3 text-slate-600">{m.course_title}</td>
                      <td className="px-4 py-3 text-slate-600">{m.file_type}</td>
                      <td className="px-4 py-3 text-slate-500 tabular-nums">{Math.round(m.file_size_kb)} KB</td>
                      <td className="px-4 py-3 text-right">
                        {m.allow_download ? (
                          <button
                            type="button"
                            onClick={() => handleDownloadMaterial(m.id)}
                            className="inline-flex items-center gap-1 text-blue-600 font-semibold hover:underline"
                          >
                            <Download className="h-3.5 w-3.5" /> Download
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Lock className="h-3 w-3" /> View Only
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'assignments' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Assignments</h1>
            <p className="text-xs text-slate-500 mt-1">Submit your completed work and review teacher feedback.</p>
          </div>
          <div className="space-y-3">
            {assignments.map((a) => (
              <div key={a.id} className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-2xl">
                  <p className="text-xs font-medium text-blue-600">{a.course_title} · {a.teacher_name}</p>
                  <h3 className="text-base font-bold text-slate-900">{a.title}</h3>
                  <p className="text-xs text-slate-600">{a.instructions}</p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    Due: {formatDateTime(a.deadline)} · Max Marks: {a.total_marks} · Late submission: {a.allow_late_submission ? 'Allowed' : 'Closed after deadline'}
                  </p>
                  {a.feedback && (
                    <div className="mt-2 rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-900">
                      <span className="font-semibold">Teacher Feedback ({a.marks_awarded}/{a.total_marks}):</span> {a.feedback}
                    </div>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <StatusText status={a.submission_status || 'pending'} />
                  <button
                    type="button"
                    onClick={() => setSubmittingAsg(a)}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    {a.submission_id ? 'Update Submission' : 'Start Assignment'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <Modal
            open={Boolean(submittingAsg)}
            title={submittingAsg?.title || 'Submit Assignment'}
            onClose={() => setSubmittingAsg(null)}
          >
            <form onSubmit={submitAssignment} className="space-y-4">
              <p className="text-xs text-slate-600">{submittingAsg?.instructions}</p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Your Response</label>
                <textarea
                  required
                  rows={5}
                  value={submissionText}
                  onChange={(e) => setSubmissionText(e.target.value)}
                  placeholder="Enter your written answer or summary..."
                  className="w-full rounded-lg border border-slate-300 p-3 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Attach File (optional)</label>
                <input
                  type="file"
                  onChange={(e) => setAttachmentName(e.target.files?.[0]?.name || '')}
                  className="text-xs text-slate-600"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSubmittingAsg(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">
                  Submit Assignment
                </button>
              </div>
            </form>
          </Modal>
        </div>
      )}

      {section === 'examinations' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Examinations & Tests</h1>
            <p className="text-xs text-slate-500 mt-1">Server-enforced timers with automatic saving and submission.</p>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {assessments.map((a) => (
              <div key={a.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-blue-600 uppercase">{a.course_title} · {a.assessment_type.replace(/_/g, ' ')}</p>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">{a.title}</h3>
                  </div>
                  <StatusText status={a.my_attempt_status || a.status} />
                </div>
                <p className="text-xs text-slate-600">{a.instructions}</p>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 tabular-nums">
                  <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {a.duration_minutes} mins</span>
                  <span>Total: {a.total_marks} marks</span>
                  <span>Window: {formatDateTime(a.start_time)}</span>
                </div>
                <div className="pt-2 flex items-center justify-between">
                  {a.my_score !== null && a.my_score !== undefined ? (
                    <span className="text-xs font-bold text-emerald-700 tabular-nums">Score: {a.my_score} / {a.total_marks}</span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() => setRunningExamId(a.id)}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    {a.my_attempt_status === 'in_progress' ? 'Resume Examination' : 'Start Examination'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'results' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Results & Report Cards</h1>
              <p className="text-xs text-slate-500 mt-1">Only published results released by your institution are shown.</p>
            </div>
            <div className="flex gap-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" /> Print
              </button>
              {reportCards[0] && (
                <button
                  type="button"
                  onClick={() =>
                    downloadReportCardPdf({
                      school_name: reportCards[0].school_name,
                      school_address: reportCards[0].school_address,
                      student_name: reportCards[0].student_name,
                      identifier_code: reportCards[0].identifier_code,
                      class_name: reportCards[0].class_name,
                      average_score: reportCards[0].average_score,
                      overall_grade: reportCards[0].overall_grade,
                      attendance_summary: reportCards[0].attendance_summary,
                      teacher_comment: reportCards[0].teacher_comment,
                      principal_comment: reportCards[0].principal_comment,
                      subjects: results.map((r) => ({
                        subject_name: r.subject_name,
                        ca_score: (r.assignment_score || 0) + (r.test_score || 0) + (r.midterm_score || 0),
                        exam_score: r.exam_score || 0,
                        total_score: r.total_score,
                        grade: r.grade,
                        remarks: r.remarks,
                      })),
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Download className="h-3.5 w-3.5" /> Download Report Card PDF
                </button>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Subject</th>
                  <th className="px-4 py-3 font-semibold">CA / Assign</th>
                  <th className="px-4 py-3 font-semibold">Exam</th>
                  <th className="px-4 py-3 font-semibold">Total</th>
                  <th className="px-4 py-3 font-semibold">Grade</th>
                  <th className="px-4 py-3 font-semibold">Remarks</th>
                  <th className="px-4 py-3 font-semibold">Teacher Comment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{r.subject_name}</td>
                    <td className="px-4 py-3 tabular-nums">{(r.assignment_score || 0) + (r.test_score || 0) + (r.midterm_score || 0)}</td>
                    <td className="px-4 py-3 tabular-nums">{r.exam_score}</td>
                    <td className="px-4 py-3 font-bold text-slate-900 tabular-nums">{r.total_score}</td>
                    <td className="px-4 py-3 font-bold text-blue-700">{r.grade}</td>
                    <td className="px-4 py-3 text-slate-600">{r.remarks}</td>
                    <td className="px-4 py-3 text-slate-600">{r.teacher_comment}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {reportCards[0] && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Published Term Report Summary</h3>
              <p className="text-xs text-slate-600">
                Average: <strong className="tabular-nums">{reportCards[0].average_score}%</strong> · Overall Grade: <strong>{reportCards[0].overall_grade}</strong> · Attendance: {reportCards[0].attendance_summary}
              </p>
              <p className="text-xs text-slate-700"><strong>Class Teacher:</strong> {reportCards[0].teacher_comment}</p>
              <p className="text-xs text-slate-700"><strong>Principal:</strong> {reportCards[0].principal_comment}</p>
            </div>
          )}
        </div>
      )}

      {section === 'timetable' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold text-slate-900">Timetable</h1>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
              {(['today', 'week', 'month'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setTimetableView(v)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize ${
                    timetableView === v ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Day</th>
                  <th className="px-4 py-3 font-semibold">Time</th>
                  <th className="px-4 py-3 font-semibold">Course</th>
                  <th className="px-4 py-3 font-semibold">Teacher</th>
                  <th className="px-4 py-3 font-semibold">Location</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleTimetable.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{t.day_of_week}</td>
                    <td className="px-4 py-3 tabular-nums">{t.start_time} – {t.end_time}</td>
                    <td className="px-4 py-3">{t.course_title}</td>
                    <td className="px-4 py-3 text-slate-600">{t.teacher_name}</td>
                    <td className="px-4 py-3 text-slate-600">{t.location}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'attendance' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Attendance History</h1>
            <p className="text-xs text-slate-500 mt-1">Read-only verified records. Report discrepancies to your teacher or school admin.</p>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <StatCard label="Attendance Rate" value={`${attendancePct}%`} meta="Verified register" icon={<CheckCircle2 className="h-5 w-5" />} />
            <StatCard label="Present / Late" value={attendedCount} meta="Classes attended" icon={<CalendarCheck className="h-5 w-5" />} />
            <StatCard label="Absent" value={missedCount} meta="Classes missed" icon={<Calendar className="h-5 w-5" />} />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Course</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attendance.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3 tabular-nums font-medium">{a.attendance_date}</td>
                    <td className="px-4 py-3">{a.course_title || 'General Assembly'}</td>
                    <td className="px-4 py-3"><StatusText status={a.status} /></td>
                    <td className="px-4 py-3 text-slate-500">{a.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'messages' && (
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Messages & Class Rooms</h1>
          <ChatRoomsPanel user={user} onToast={onToast} />
        </div>
      )}

      {section === 'notifications' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-900">Notifications</h1>
            <button
              type="button"
              onClick={async () => {
                await api('/notifications/read-all', { method: 'POST' });
                loadAll();
              }}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Mark all as read
            </button>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">No notifications yet.</p>
            ) : (
              notifications.map((n) => (
                <div key={n.id} className={`p-4 flex items-start justify-between gap-3 ${n.is_read ? '' : 'bg-blue-50/40'}`}>
                  <div>
                    <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                    <p className="text-[11px] text-slate-400 mt-1 tabular-nums">{n.created_at}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api(`/notifications/${n.id}`, { method: 'DELETE' });
                      loadAll();
                    }}
                    className="text-[11px] text-rose-600 hover:underline"
                  >
                    Delete
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {section === 'fees' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Fees and Payments</h1>
            <p className="text-xs text-slate-500 mt-1">Payments are only marked settled after server-side provider webhook verification.</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <StatCard label="Total Paid" value={formatCurrency(totalPaid)} meta="Verified transactions" icon={<CheckCircle2 className="h-5 w-5" />} />
            <StatCard label="Outstanding Balance" value={formatCurrency(totalOutstanding)} meta="Pending settlement" icon={<Wallet className="h-5 w-5" />} />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Invoice</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold">Due</th>
                  <th className="px-4 py-3 font-semibold">Paid</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 font-mono text-[11px]">{inv.invoice_number}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{inv.category_name}</td>
                    <td className="px-4 py-3 tabular-nums">{formatCurrency(inv.amount_due)}</td>
                    <td className="px-4 py-3 tabular-nums">{formatCurrency(inv.amount_paid)}</td>
                    <td className="px-4 py-3"><StatusText status={inv.status} /></td>
                    <td className="px-4 py-3 text-right">
                      {inv.status !== 'paid' && (
                        <button
                          type="button"
                          onClick={() => initiateFeePayment(inv.id)}
                          className="rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                        >
                          Pay Now
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {payments.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
              <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold text-slate-900">Payment History</div>
              <table className="w-full text-left text-xs">
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-[11px]">{p.transaction_reference}</td>
                      <td className="px-4 py-3 tabular-nums">{formatCurrency(p.amount, p.currency)}</td>
                      <td className="px-4 py-3 capitalize text-slate-500">{p.payment_method.replace(/_/g, ' ')}</td>
                      <td className="px-4 py-3"><StatusText status={p.payment_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {section === 'profile' && (
        <div className="grid md:grid-cols-2 gap-6 max-w-4xl">
          <form onSubmit={saveProfile} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Personal Profile</h2>
            <p className="text-xs text-slate-500">Protected ID ({user.identifier_code}) and class placement cannot be changed by students.</p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
              <input value={profileForm.fullName} onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
              <input value={profileForm.phone} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
              <input disabled value={user.email} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500" />
            </div>
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">Save Changes</button>
          </form>

          <form onSubmit={changePassword} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Change Password</h2>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Current Password</label>
              <input type="password" required value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">New Password (min 8 chars)</label>
              <input type="password" required minLength={8} value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800">Update Password</button>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
