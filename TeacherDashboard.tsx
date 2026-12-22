import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  BookOpen,
  Users,
  Video,
  PlayCircle,
  FolderOpen,
  ClipboardList,
  FileText,
  GraduationCap,
  CalendarCheck,
  CalendarDays,
  MessageCircle,
  Bell,
  Megaphone,
  UserRound,
  LogOut,
  Plus,
  Sparkles,
  Upload,
  Check,
  Loader2,
  Trash2,
} from 'lucide-react';
import { api, formatDateTime, formatDuration } from '../../lib/api';
import type { CourseItem, LiveClassItem, NotificationItem, UserProfile } from '../../types';
import { DashboardShell, type NavItem } from './DashboardShell';
import { EmptyState, Modal, StatCard, StatusText } from '../ui';
import { LiveClassroom } from '../LiveClassroom';
import { ChatRoomsPanel } from '../ChatRoomsPanel';

const TEACHER_NAV: NavItem[] = [
  { id: 'overview', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'courses', label: 'My Courses', icon: <BookOpen className="h-4 w-4" /> },
  { id: 'students', label: 'My Students', icon: <Users className="h-4 w-4" /> },
  { id: 'live_classes', label: 'Live Classes', icon: <Video className="h-4 w-4" /> },
  { id: 'recorded_lectures', label: 'Recorded Lectures', icon: <PlayCircle className="h-4 w-4" /> },
  { id: 'materials', label: 'Learning Materials', icon: <FolderOpen className="h-4 w-4" /> },
  { id: 'assignments', label: 'Assignments', icon: <ClipboardList className="h-4 w-4" /> },
  { id: 'examinations', label: 'Examinations', icon: <FileText className="h-4 w-4" /> },
  { id: 'results', label: 'Results and Grading', icon: <GraduationCap className="h-4 w-4" /> },
  { id: 'attendance', label: 'Attendance', icon: <CalendarCheck className="h-4 w-4" /> },
  { id: 'timetable', label: 'Timetable', icon: <CalendarDays className="h-4 w-4" /> },
  { id: 'messages', label: 'Messages', icon: <MessageCircle className="h-4 w-4" /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" /> },
  { id: 'announcements', label: 'Announcements', icon: <Megaphone className="h-4 w-4" /> },
  { id: 'profile', label: 'Profile and Settings', icon: <UserRound className="h-4 w-4" /> },
  { id: 'logout', label: 'Logout', icon: <LogOut className="h-4 w-4" /> },
];

interface DraftQuestion {
  question_text: string;
  question_type: string;
  options?: string[];
  correct_answer: string;
  explanation?: string;
  marks: number;
  difficulty?: string;
}

export function TeacherDashboard({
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
  const [students, setStudents] = useState<Array<Record<string, unknown>>>([]);
  const [liveClasses, setLiveClasses] = useState<LiveClassItem[]>([]);
  const [activeLiveClass, setActiveLiveClass] = useState<LiveClassItem | null>(null);
  const [attendanceModal, setAttendanceModal] = useState<{ title: string; participants: Array<Record<string, unknown>> } | null>(null);
  const [recordings, setRecordings] = useState<Array<Record<string, unknown>>>([]);
  const [materials, setMaterials] = useState<Array<Record<string, unknown>>>([]);
  const [assignments, setAssignments] = useState<Array<Record<string, unknown>>>([]);
  const [submissionsModal, setSubmissionsModal] = useState<{ assignment: Record<string, unknown>; rows: Array<Record<string, unknown>> } | null>(null);
  const [gradeInputs, setGradeInputs] = useState<Record<string, { marks: string; feedback: string }>>({});
  const [aiGradingId, setAiGradingId] = useState<string | null>(null);
  const [assessments, setAssessments] = useState<Array<Record<string, unknown>>>([]);
  const [questionBank, setQuestionBank] = useState<Array<Record<string, unknown>>>([]);
  const [results, setResults] = useState<Array<Record<string, unknown>>>([]);
  const [timetable, setTimetable] = useState<Array<Record<string, unknown>>>([]);
  const [announcements, setAnnouncements] = useState<Array<Record<string, unknown>>>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>> | null>(null);
  const [attemptsModal, setAttemptsModal] = useState<{ title: string; attempts: Array<Record<string, unknown>> } | null>(null);

  // Modals
  const [courseModal, setCourseModal] = useState(false);
  const [courseForm, setCourseForm] = useState({ title: '', code: '', description: '', syllabus: '' });
  const [lessonModal, setLessonModal] = useState<string | null>(null);
  const [lessonForm, setLessonForm] = useState({ topicName: '', title: '', content: '', durationSeconds: 1800 });
  const [liveModal, setLiveModal] = useState(false);
  const [liveForm, setLiveForm] = useState({ courseId: '', title: '', description: '', scheduledStart: new Date(Date.now() + 3600_000).toISOString().slice(0, 16), durationMinutes: 60 });
  const [recModal, setRecModal] = useState(false);
  const [recForm, setRecForm] = useState({ courseId: '', title: '', duration: 1800, allowDownload: false });
  const [matModal, setMatModal] = useState(false);
  const [matForm, setMatForm] = useState({ courseId: '', title: '', description: '', fileType: 'PDF', fileUrl: '#material', allowDownload: true });
  const [asgModal, setAsgModal] = useState(false);
  const [asgForm, setAsgForm] = useState({ courseId: '', title: '', instructions: '', deadline: new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 16), totalMarks: 20 });
  const [examModal, setExamModal] = useState(false);
  const [examForm, setExamForm] = useState({
    courseId: '',
    title: '',
    assessmentType: 'class_test',
    instructions: 'Answer all questions clearly within the allocated time.',
    totalMarks: 20,
    passMark: 10,
    durationMinutes: 30,
    startTime: new Date().toISOString().slice(0, 16),
    endTime: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 16),
    showResultsImmediately: true,
    status: 'published',
  });
  const [aiQModal, setAiQModal] = useState(false);
  const [aiQForm, setAiQForm] = useState({ subject: 'Financial Accounting', topic: 'Trial Balance', count: 3, difficulty: 'medium', questionType: 'mcq', targetAssessmentId: '' });
  const [aiQLoading, setAiQLoading] = useState(false);
  const [draftQuestions, setDraftQuestions] = useState<DraftQuestion[]>([]);
  const [csvModal, setCsvModal] = useState(false);
  const [csvText, setCsvText] = useState('subject,topic,question_type,question_text,marks,correct_answer\nMathematics,Algebra,short_answer,Solve for x if 2x + 4 = 10,2,3');
  const [annForm, setAnnForm] = useState({ title: '', body: '', audience: 'all' });
  const [resultForm, setResultForm] = useState({ studentId: '', subjectId: '', assignmentScore: 8, testScore: 15, midtermScore: 16, examScore: 40, teacherComment: '' });
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attCourseId, setAttCourseId] = useState('');
  const [attMarks, setAttMarks] = useState<Record<string, 'present' | 'absent' | 'late' | 'excused'>>({});
  const [profileForm, setProfileForm] = useState({ fullName: user.full_name, phone: user.phone || '' });

  const goTo = useCallback((id: string) => { setSection(id); onModuleChange(id); }, [onModuleChange]);

  const loadAll = useCallback(async () => {
    try {
      const [c, st, lc, rec, mat, asg, asm, qb, res, tt, ann, ntf] = await Promise.all([
        api<{ courses: CourseItem[] }>('/courses'),
        api<{ students: Array<Record<string, unknown>> }>('/students/my'),
        api<{ liveClasses: LiveClassItem[] }>('/live-classes'),
        api<{ recordings: Array<Record<string, unknown>> }>('/recordings'),
        api<{ materials: Array<Record<string, unknown>> }>('/materials'),
        api<{ assignments: Array<Record<string, unknown>> }>('/assignments'),
        api<{ assessments: Array<Record<string, unknown>> }>('/assessments'),
        api<{ questions: Array<Record<string, unknown>> }>('/questions/bank'),
        api<{ results: Array<Record<string, unknown>> }>('/results'),
        api<{ entries: Array<Record<string, unknown>> }>('/timetable'),
        api<{ announcements: Array<Record<string, unknown>> }>('/announcements'),
        api<{ notifications: NotificationItem[] }>('/notifications'),
      ]);
      setCourses(c.courses || []);
      setStudents(st.students || []);
      setLiveClasses(lc.liveClasses || []);
      setRecordings(rec.recordings || []);
      setMaterials(mat.materials || []);
      setAssignments(asg.assignments || []);
      setAssessments(asm.assessments || []);
      setQuestionBank(qb.questions || []);
      setResults(res.results || []);
      setTimetable(tt.entries || []);
      setAnnouncements(ann.announcements || []);
      setNotifications(ntf.notifications || []);
      const defaultCourse = c.courses?.[0]?.id || '';
      if (defaultCourse) {
        setLiveForm((f) => ({ ...f, courseId: f.courseId || defaultCourse }));
        setRecForm((f) => ({ ...f, courseId: f.courseId || defaultCourse }));
        setMatForm((f) => ({ ...f, courseId: f.courseId || defaultCourse }));
        setAsgForm((f) => ({ ...f, courseId: f.courseId || defaultCourse }));
        setExamForm((f) => ({ ...f, courseId: f.courseId || defaultCourse }));
        setAttCourseId((prev) => prev || defaultCourse);
        setResultForm((f) => ({ ...f, subjectId: f.subjectId || defaultCourse, studentId: f.studentId || String(st.students?.[0]?.id || '') }));
      }
      const nextAtt: Record<string, 'present' | 'absent' | 'late' | 'excused'> = {};
      for (const s of st.students || []) nextAtt[String(s.id)] = 'present';
      setAttMarks(nextAtt);
    } catch {
      onToast('error', 'Failed to load teaching workspace data.');
    }
  }, [onToast]);

  useEffect(() => { loadAll(); }, [loadAll]);

  async function openSubmissions(a: Record<string, unknown>) {
    const res = await api<{ submissions: Array<Record<string, unknown>> }>(`/assignments/${a.id}/submissions`);
    setSubmissionsModal({ assignment: a, rows: res.submissions || [] });
    const inputs: Record<string, { marks: string; feedback: string }> = {};
    for (const s of res.submissions || []) {
      inputs[String(s.id)] = {
        marks: s.marks_awarded !== null && s.marks_awarded !== undefined ? String(s.marks_awarded) : '',
        feedback: String(s.feedback || ''),
      };
    }
    setGradeInputs(inputs);
  }

  async function suggestGradeWithAi(sub: Record<string, unknown>, assignment: Record<string, unknown>) {
    setAiGradingId(String(sub.id));
    try {
      const res = await api<{ suggestion: { suggested_marks: number; feedback: string } }>('/ai/suggest-grade', {
        method: 'POST',
        body: JSON.stringify({
          questionOrTitle: String(assignment.title),
          studentResponse: String(sub.submission_text || ''),
          maxMarks: Number(assignment.total_marks || 20),
          rubricHint: String(assignment.instructions || ''),
        }),
      });
      setGradeInputs((prev) => ({
        ...prev,
        [String(sub.id)]: {
          marks: String(res.suggestion.suggested_marks),
          feedback: res.suggestion.feedback,
        },
      }));
      onToast('info', 'AI suggested mark populated for your review. Click Save Grade to approve.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'AI grading suggestion unavailable.');
    } finally {
      setAiGradingId(null);
    }
  }

  async function generateQuestionsAi() {
    setAiQLoading(true);
    try {
      const res = await api<{ data: { questions: DraftQuestion[] } }>('/ai/generate-questions', {
        method: 'POST',
        body: JSON.stringify({
          subject: aiQForm.subject,
          topic: aiQForm.topic,
          count: Number(aiQForm.count),
          difficulty: aiQForm.difficulty,
          questionType: aiQForm.questionType,
        }),
      });
      setDraftQuestions(res.data?.questions || []);
      onToast('info', 'Draft questions generated. Review carefully before adding to Question Bank.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'AI question generator unavailable.');
    } finally {
      setAiQLoading(false);
    }
  }

  async function saveDraftQuestions() {
    for (const dq of draftQuestions) {
      await api('/questions', {
        method: 'POST',
        body: JSON.stringify({
          assessmentId: aiQForm.targetAssessmentId || null,
          subject: aiQForm.subject,
          topic: aiQForm.topic,
          questionText: dq.question_text,
          questionType: ['mcq', 'true_false', 'short_answer', 'essay'].includes(dq.question_type) ? dq.question_type : 'short_answer',
          marks: dq.marks || 2,
          options: dq.options || [],
          correctAnswer: dq.correct_answer || '',
          explanation: dq.explanation || '',
          difficulty: dq.difficulty || aiQForm.difficulty,
          isBankItem: true,
        }),
      });
    }
    setDraftQuestions([]);
    setAiQModal(false);
    onToast('success', 'Approved questions added to Question Bank.');
    loadAll();
  }

  async function importCsvQuestions() {
    const lines = csvText.trim().split('\n').filter(Boolean);
    if (lines.length < 2) {
      onToast('error', 'Include a header row and at least one question row.');
      return;
    }
    const rows = lines.slice(1).map((line) => {
      const [subject, topic, question_type, question_text, marks, correct_answer] = line.split(',').map((s) => s.trim());
      return {
        subject: subject || 'General',
        topic: topic || 'Core',
        question_type: (['mcq', 'true_false', 'fill_blank', 'short_answer', 'essay'].includes(question_type) ? question_type : 'short_answer') as 'short_answer',
        question_text: question_text || '',
        marks: Number(marks) || 2,
        correct_answer: correct_answer || '',
      };
    });
    try {
      const res = await api<{ imported: number }>('/questions/bulk-import', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      onToast('success', `Imported ${res.imported} validated question(s).`);
      setCsvModal(false);
      loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Bulk import failed.');
    }
  }

  const pendingMarking = assignments.reduce((s, a) => s + Number(a.pending_grading_count || 0), 0);
  const awaitingApproval = results.filter((r) => r.status === 'submitted_for_approval').length;

  return (
    <DashboardShell user={user} navItems={TEACHER_NAV} activeId={section} onSelect={goTo} onLogout={onLogout} showMessagesShortcut>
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

      {section === 'overview' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Welcome back, {user.full_name}. Here's your teaching overview.
            </h1>
            <p className="text-sm text-slate-500 mt-1">Manage your assigned courses, live classes, assessments, and grading workflow.</p>
          </div>

          {/* 7 Clickable Cards */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="My Courses" value={courses.length} meta="Active assigned subjects" icon={<BookOpen className="h-5 w-5" />} onClick={() => goTo('courses')} />
            <StatCard label="Total Students" value={students.length} meta="Across your school roster" icon={<Users className="h-5 w-5" />} onClick={() => goTo('students')} />
            <StatCard label="Pending Assignments" value={pendingMarking} meta="Submissions awaiting marking" icon={<ClipboardList className="h-5 w-5" />} onClick={() => goTo('assignments')} />
            <StatCard label="Upcoming Classes" value={liveClasses.filter((l) => l.status !== 'ended').length} meta="Scheduled & live sessions" icon={<Video className="h-5 w-5" />} onClick={() => goTo('live_classes')} />
            <StatCard label="Upcoming Examinations" value={assessments.length} meta="Configured assessments" icon={<FileText className="h-5 w-5" />} onClick={() => goTo('examinations')} />
            <StatCard label="Attendance Overview" value="Register" meta="Mark & review daily status" icon={<CalendarCheck className="h-5 w-5" />} onClick={() => goTo('attendance')} />
            <StatCard label="Results Awaiting Approval" value={awaitingApproval} meta={`${results.length} total result records`} icon={<GraduationCap className="h-5 w-5" />} onClick={() => goTo('results')} />
          </div>

          {/* 6 Quick Actions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-slate-900 mb-3">Quick Actions</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {[
                { label: 'Create Course', action: () => setCourseModal(true) },
                { label: 'Upload Material', action: () => setMatModal(true) },
                { label: 'Create Assignment', action: () => setAsgModal(true) },
                { label: 'Schedule Live Class', action: () => setLiveModal(true) },
                { label: 'Create Examination', action: () => setExamModal(true) },
                { label: 'Record Attendance', action: () => goTo('attendance') },
              ].map((qa) => (
                <button
                  key={qa.label}
                  type="button"
                  onClick={qa.action}
                  className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 px-3 py-3 text-xs font-semibold text-slate-700 transition-colors"
                >
                  {qa.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === 'courses' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold text-slate-900">My Courses</h1>
            <button type="button" onClick={() => setCourseModal(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">
              <Plus className="h-4 w-4" /> Create Course
            </button>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {courses.map((c) => (
              <div key={c.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
                <p className="text-xs font-semibold text-blue-600">{c.code}</p>
                <h3 className="text-base font-bold text-slate-900">{c.title}</h3>
                <p className="text-xs text-slate-600 line-clamp-2">{c.description}</p>
                <p className="text-[11px] text-slate-500 tabular-nums">{c.student_count || 0} students · {c.lesson_count || 0} lessons</p>
                <div className="pt-2 flex gap-2">
                  <button type="button" onClick={() => setLessonModal(c.id)} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">Add Lesson</button>
                  <button type="button" onClick={() => { setMatForm((f) => ({ ...f, courseId: c.id })); setMatModal(true); }} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700">Upload Material</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'students' && (
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">My Students</h1>
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Student</th>
                  <th className="px-4 py-3 font-semibold">ID</th>
                  <th className="px-4 py-3 font-semibold">Class</th>
                  <th className="px-4 py-3 font-semibold">Avg Score</th>
                  <th className="px-4 py-3 font-semibold">Attendance</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((s) => (
                  <tr key={String(s.id)}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{String(s.full_name)}</td>
                    <td className="px-4 py-3 font-mono text-[11px]">{String(s.identifier_code || '—')}</td>
                    <td className="px-4 py-3">{String(s.class_name || '—')}</td>
                    <td className="px-4 py-3 tabular-nums">{Math.round(Number(s.average_score || 0))}%</td>
                    <td className="px-4 py-3 tabular-nums">{Math.round(Number(s.attendance_rate || 0))}%</td>
                    <td className="px-4 py-3"><StatusText status={String(s.account_status)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'live_classes' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold text-slate-900">Live Classes</h1>
            <button type="button" onClick={() => setLiveModal(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">
              <Plus className="h-4 w-4" /> Schedule Class
            </button>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {liveClasses.map((lc) => (
              <div key={lc.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-blue-600">{lc.course_title}</p>
                    <h3 className="text-base font-bold text-slate-900">{lc.title}</h3>
                  </div>
                  <StatusText status={lc.status} />
                </div>
                <p className="text-xs text-slate-500">{formatDateTime(lc.scheduled_start, lc.timezone)} · {lc.participant_count || 0} joined</p>
                <div className="flex flex-wrap gap-2">
                  {lc.status !== 'ended' && (
                    <button type="button" onClick={() => setActiveLiveClass(lc)} className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700">
                      {lc.status === 'live' ? 'Rejoin Classroom' : 'Start Class'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await api<{ participants: Array<Record<string, unknown>> }>(`/live-classes/${lc.id}/attendance`);
                      setAttendanceModal({ title: lc.title, participants: res.participants || [] });
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Attendance Report
                  </button>
                  {lc.status === 'scheduled' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api(`/live-classes/${lc.id}/status`, { method: 'POST', body: JSON.stringify({ action: 'cancel' }) });
                        loadAll();
                      }}
                      className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'recorded_lectures' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-900">Recorded Lectures</h1>
            <button type="button" onClick={() => setRecModal(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
              <Plus className="h-4 w-4" /> Publish Recording
            </button>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Title</th>
                  <th className="px-4 py-3 font-semibold">Course</th>
                  <th className="px-4 py-3 font-semibold">Duration</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recordings.map((r) => (
                  <tr key={String(r.id)}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{String(r.title)}</td>
                    <td className="px-4 py-3">{String(r.course_title)}</td>
                    <td className="px-4 py-3 tabular-nums">{formatDuration(Number(r.duration))}</td>
                    <td className="px-4 py-3"><StatusText status={r.is_published ? 'published' : 'draft'} /></td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await api(`/recordings/${r.id}`, { method: 'PATCH', body: JSON.stringify({ isPublished: !r.is_published }) });
                          loadAll();
                        }}
                        className="text-blue-600 font-semibold hover:underline"
                      >
                        {r.is_published ? 'Unpublish' : 'Publish'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'materials' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-900">Learning Materials</h1>
            <button type="button" onClick={() => setMatModal(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
              <Plus className="h-4 w-4" /> Upload Material
            </button>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Title</th>
                  <th className="px-4 py-3 font-semibold">Course</th>
                  <th className="px-4 py-3 font-semibold">Format</th>
                  <th className="px-4 py-3 font-semibold">Student Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {materials.map((m) => (
                  <tr key={String(m.id)}>
                    <td className="px-4 py-3 font-semibold">{String(m.title)}</td>
                    <td className="px-4 py-3">{String(m.course_title)}</td>
                    <td className="px-4 py-3">{String(m.file_type)}</td>
                    <td className="px-4 py-3">{m.allow_download ? 'Permitted' : 'View Only'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'assignments' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-900">Assignments</h1>
            <button type="button" onClick={() => setAsgModal(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
              <Plus className="h-4 w-4" /> Create Assignment
            </button>
          </div>
          <div className="space-y-3">
            {assignments.map((a) => (
              <div key={String(a.id)} className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-blue-600">{String(a.course_title)}</p>
                  <h3 className="text-base font-bold text-slate-900">{String(a.title)}</h3>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Due: {formatDateTime(String(a.deadline))} · {String(a.submission_count || 0)} submission(s) · {String(a.pending_grading_count || 0)} awaiting grade
                  </p>
                </div>
                <button type="button" onClick={() => openSubmissions(a)} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800">
                  View Submissions
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'examinations' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold text-slate-900">Examinations & Question Bank</h1>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setAiQModal(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100">
                <Sparkles className="h-3.5 w-3.5" /> AI Question Generator
              </button>
              <button type="button" onClick={() => setCsvModal(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700">
                <Upload className="h-3.5 w-3.5" /> Bulk CSV Import
              </button>
              <button type="button" onClick={() => setExamModal(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
                <Plus className="h-4 w-4" /> Create Examination
              </button>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            {assessments.map((a) => (
              <div key={String(a.id)} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium text-blue-600">{String(a.course_title)} · {String(a.assessment_type).replace(/_/g, ' ')}</p>
                    <h3 className="text-base font-bold text-slate-900">{String(a.title)}</h3>
                  </div>
                  <StatusText status={String(a.status)} />
                </div>
                <p className="text-xs text-slate-500 tabular-nums">
                  {String(a.duration_minutes)} min · {String(a.question_count || 0)} questions · {String(a.attempt_count || 0)} attempts
                </p>
                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await api<{ attempts: Array<Record<string, unknown>> }>(`/assessments/${a.id}/attempts`);
                      setAttemptsModal({ title: String(a.title), attempts: res.attempts || [] });
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    View Attempts
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const next = a.status === 'published' ? 'closed' : 'published';
                      await api(`/assessments/${a.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
                      loadAll();
                    }}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    {a.status === 'published' ? 'Close' : 'Publish'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-100 text-sm font-bold text-slate-900">Reusable Question Bank ({questionBank.length})</div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Question</th>
                  <th className="px-4 py-3 font-semibold">Subject / Topic</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Marks</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {questionBank.map((q) => (
                  <tr key={String(q.id)}>
                    <td className="px-4 py-3 font-medium text-slate-900 max-w-md truncate">{String(q.question_text)}</td>
                    <td className="px-4 py-3 text-slate-600">{String(q.subject)} · {String(q.topic)}</td>
                    <td className="px-4 py-3 capitalize text-slate-600">{String(q.question_type).replace(/_/g, ' ')}</td>
                    <td className="px-4 py-3 tabular-nums">{String(q.marks)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await api(`/questions/${q.id}`, { method: 'DELETE' });
                          loadAll();
                        }}
                        className="text-rose-600 hover:text-rose-800"
                        aria-label="Delete question"
                      >
                        <Trash2 className="h-3.5 w-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'results' && (
        <div className="space-y-6">
          <h1 className="text-xl font-bold text-slate-900">Results and Grading</h1>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/results/save', { method: 'POST', body: JSON.stringify(resultForm) });
                onToast('success', 'Result score saved.');
                loadAll();
              } catch (err) {
                onToast('error', err instanceof Error ? err.message : 'Unable to save result.');
              }
            }}
            className="rounded-2xl border border-slate-200 bg-white p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <select value={resultForm.studentId} onChange={(e) => setResultForm({ ...resultForm, studentId: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
              {students.map((s) => <option key={String(s.id)} value={String(s.id)}>{String(s.full_name)}</option>)}
            </select>
            <select value={resultForm.subjectId} onChange={(e) => setResultForm({ ...resultForm, subjectId: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
              {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
            <input type="number" min={0} max={100} value={resultForm.assignmentScore} onChange={(e) => setResultForm({ ...resultForm, assignmentScore: Number(e.target.value) })} placeholder="Assign" className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input type="number" min={0} max={100} value={resultForm.testScore} onChange={(e) => setResultForm({ ...resultForm, testScore: Number(e.target.value) })} placeholder="Test" className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input type="number" min={0} max={100} value={resultForm.midtermScore} onChange={(e) => setResultForm({ ...resultForm, midtermScore: Number(e.target.value) })} placeholder="Mid-Term" className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input type="number" min={0} max={100} value={resultForm.examScore} onChange={(e) => setResultForm({ ...resultForm, examScore: Number(e.target.value) })} placeholder="Exam" className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input value={resultForm.teacherComment} onChange={(e) => setResultForm({ ...resultForm, teacherComment: e.target.value })} placeholder="Teacher comment..." className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">Save Score</button>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Student</th>
                  <th className="px-4 py-3 font-semibold">Subject</th>
                  <th className="px-4 py-3 font-semibold">Total</th>
                  <th className="px-4 py-3 font-semibold">Grade</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((r) => (
                  <tr key={String(r.id)}>
                    <td className="px-4 py-3 font-semibold">{String(r.student_name)}</td>
                    <td className="px-4 py-3">{String(r.subject_name)}</td>
                    <td className="px-4 py-3 font-bold tabular-nums">{String(r.total_score)}</td>
                    <td className="px-4 py-3 font-bold text-blue-700">{String(r.grade)}</td>
                    <td className="px-4 py-3"><StatusText status={String(r.status)} /></td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {['draft', 'marking_in_progress', 'returned_for_correction'].includes(String(r.status)) && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api(`/results/${r.id}/transition`, { method: 'POST', body: JSON.stringify({ status: 'submitted_for_approval' }) });
                            onToast('success', 'Submitted to School Admin for approval.');
                            loadAll();
                          }}
                          className="text-blue-600 font-semibold hover:underline"
                        >
                          Submit for Approval
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await api<{ logs: Array<Record<string, unknown>> }>(`/results/${r.id}/audit-logs`);
                          setAuditLogs(res.logs || []);
                        }}
                        className="text-slate-600 font-semibold hover:underline"
                      >
                        Audit Log
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'attendance' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold text-slate-900">Attendance Register</h1>
            <div className="flex gap-2">
              <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <select value={attCourseId} onChange={(e) => setAttCourseId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
                {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
            {students.map((s) => {
              const sid = String(s.id);
              return (
                <div key={sid} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">{String(s.full_name)}</p>
                    <p className="text-[11px] text-slate-500">{String(s.identifier_code || '')}</p>
                  </div>
                  <div className="flex gap-1.5">
                    {(['present', 'absent', 'late', 'excused'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setAttMarks((prev) => ({ ...prev, [sid]: st }))}
                        className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold capitalize border ${
                          attMarks[sid] === st ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={async () => {
              await api('/attendance/mark', {
                method: 'POST',
                body: JSON.stringify({
                  courseId: attCourseId || null,
                  attendanceDate: attDate,
                  entries: Object.entries(attMarks).map(([studentId, status]) => ({ studentId, status })),
                }),
              });
              onToast('success', 'Attendance register saved.');
            }}
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Save Attendance
          </button>
        </div>
      )}

      {section === 'timetable' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Day</th>
                <th className="px-4 py-3 font-semibold">Time</th>
                <th className="px-4 py-3 font-semibold">Course</th>
                <th className="px-4 py-3 font-semibold">Class</th>
                <th className="px-4 py-3 font-semibold">Location</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {timetable.map((t) => (
                <tr key={String(t.id)}>
                  <td className="px-4 py-3 font-semibold">{String(t.day_of_week)}</td>
                  <td className="px-4 py-3 tabular-nums">{String(t.start_time)} – {String(t.end_time)}</td>
                  <td className="px-4 py-3">{String(t.course_title)}</td>
                  <td className="px-4 py-3">{String(t.class_name)}</td>
                  <td className="px-4 py-3 text-slate-600">{String(t.location)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {section === 'messages' && <ChatRoomsPanel user={user} onToast={onToast} />}

      {section === 'notifications' && (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
          {notifications.map((n) => (
            <div key={n.id} className="p-4">
              <p className="text-xs font-semibold text-slate-900">{n.title}</p>
              <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
            </div>
          ))}
          {notifications.length === 0 && <EmptyState title="No notifications" description="Submission and live class updates appear here." />}
        </div>
      )}

      {section === 'announcements' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await api('/announcements', { method: 'POST', body: JSON.stringify(annForm) });
              setAnnForm({ title: '', body: '', audience: 'all' });
              onToast('success', 'Announcement published.');
              loadAll();
            }}
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-slate-900">Publish Announcement</h2>
            <input required value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} placeholder="Announcement title" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <textarea required rows={3} value={annForm.body} onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })} placeholder="Message for your students..." className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Publish</button>
          </form>
          <div className="space-y-3">
            {announcements.map((a) => (
              <div key={String(a.id)} className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-sm font-bold text-slate-900">{String(a.title)}</p>
                <p className="text-xs text-slate-600 mt-1">{String(a.body)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'profile' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api('/auth/profile', { method: 'PUT', body: JSON.stringify(profileForm) });
            onToast('success', 'Profile saved.');
          }}
          className="rounded-2xl border border-slate-200 bg-white p-6 max-w-md space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900">Teacher Profile</h2>
          <input value={profileForm.fullName} onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <input value={profileForm.phone} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" placeholder="Phone number" />
          <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Save Changes</button>
        </form>
      )}

      {/* Modals */}
      <Modal open={courseModal} title="Create Course" onClose={() => setCourseModal(false)}>
        <form onSubmit={async (e) => { e.preventDefault(); await api('/courses', { method: 'POST', body: JSON.stringify(courseForm) }); setCourseModal(false); onToast('success', 'Course created.'); loadAll(); }} className="space-y-3">
          <input required placeholder="Course Title" value={courseForm.title} onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <input required placeholder="Course Code (e.g. ACC-201)" value={courseForm.code} onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <textarea placeholder="Description" value={courseForm.description} onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <textarea placeholder="Syllabus" value={courseForm.syllabus} onChange={(e) => setCourseForm({ ...courseForm, syllabus: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <button type="submit" className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white">Save Course</button>
        </form>
      </Modal>

      <Modal open={Boolean(lessonModal)} title="Add Lesson" onClose={() => setLessonModal(null)}>
        <form onSubmit={async (e) => { e.preventDefault(); await api(`/courses/${lessonModal}/lessons`, { method: 'POST', body: JSON.stringify(lessonForm) }); setLessonModal(null); onToast('success', 'Lesson added.'); loadAll(); }} className="space-y-3">
          <input required placeholder="Topic Name" value={lessonForm.topicName} onChange={(e) => setLessonForm({ ...lessonForm, topicName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <input required placeholder="Lesson Title" value={lessonForm.title} onChange={(e) => setLessonForm({ ...lessonForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <textarea placeholder="Lesson summary" value={lessonForm.content} onChange={(e) => setLessonForm({ ...lessonForm, content: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <button type="submit" className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white">Save Lesson</button>
        </form>
      </Modal>

      <Modal open={liveModal} title="Schedule Live Class" onClose={() => setLiveModal(false)}>
        <form onSubmit={async (e) => { e.preventDefault(); await api('/live-classes', { method: 'POST', body: JSON.stringify(liveForm) }); setLiveModal(false); onToast('success', 'Live class scheduled and students notified.'); loadAll(); }} className="space-y-3">
          <select value={liveForm.courseId} onChange={(e) => setLiveForm({ ...liveForm, courseId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <input required placeholder="Session Title" value={liveForm.title} onChange={(e) => setLiveForm({ ...liveForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <textarea placeholder="Description" value={liveForm.description} onChange={(e) => setLiveForm({ ...liveForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <input type="datetime-local" required value={liveForm.scheduledStart} onChange={(e) => setLiveForm({ ...liveForm, scheduledStart: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <input type="number" min={15} max={300} value={liveForm.durationMinutes} onChange={(e) => setLiveForm({ ...liveForm, durationMinutes: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <button type="submit" className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white">Publish Schedule</button>
        </form>
      </Modal>

      <Modal open={recModal} title="Publish Recorded Lecture" onClose={() => setRecModal(false)}>
        <form onSubmit={async (e) => { e.preventDefault(); await api('/recordings', { method: 'POST', body: JSON.stringify(recForm) }); setRecModal(false); onToast('success', 'Recording published.'); loadAll(); }} className="space-y-3">
          <select value={recForm.courseId} onChange={(e) => setRecForm({ ...recForm, courseId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <input required placeholder="Lecture Title" value={recForm.title} onChange={(e) => setRecForm({ ...recForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <input type="number" min={60} value={recForm.duration} onChange={(e) => setRecForm({ ...recForm, duration: Number(e.target.value) })} placeholder="Duration (seconds)" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <button type="submit" className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white">Publish Recording</button>
        </form>
      </Modal>

      <Modal open={matModal} title="Upload Learning Material" onClose={() => setMatModal(false)}>
        <form onSubmit={async (e) => { e.preventDefault(); await api('/materials', { method: 'POST', body: JSON.stringify(matForm) }); setMatModal(false); onToast('success', 'Learning material uploaded.'); loadAll(); }} className="space-y-3">
          <select value={matForm.courseId} onChange={(e) => setMatForm({ ...matForm, courseId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <input required placeholder="Material Title" value={matForm.title} onChange={(e) => setMatForm({ ...matForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <select value={matForm.fileType} onChange={(e) => setMatForm({ ...matForm, fileType: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
            {['PDF', 'DOC', 'DOCX', 'PPT', 'PPTX', 'IMAGE', 'AUDIO', 'VIDEO'].map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={matForm.allowDownload} onChange={(e) => setMatForm({ ...matForm, allowDownload: e.target.checked })} />
            Allow students to download this material
          </label>
          <button type="submit" className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white">Upload Material</button>
        </form>
      </Modal>

      <Modal open={asgModal} title="Create Assignment" onClose={() => setAsgModal(false)}>
        <form onSubmit={async (e) => { e.preventDefault(); await api('/assignments', { method: 'POST', body: JSON.stringify(asgForm) }); setAsgModal(false); onToast('success', 'Assignment published to students.'); loadAll(); }} className="space-y-3">
          <select value={asgForm.courseId} onChange={(e) => setAsgForm({ ...asgForm, courseId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <input required placeholder="Assignment Title" value={asgForm.title} onChange={(e) => setAsgForm({ ...asgForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <textarea required placeholder="Instructions" value={asgForm.instructions} onChange={(e) => setAsgForm({ ...asgForm, instructions: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <input type="datetime-local" required value={asgForm.deadline} onChange={(e) => setAsgForm({ ...asgForm, deadline: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <input type="number" min={1} value={asgForm.totalMarks} onChange={(e) => setAsgForm({ ...asgForm, totalMarks: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <button type="submit" className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white">Publish Assignment</button>
        </form>
      </Modal>

      <Modal open={examModal} title="Create Examination / Test" onClose={() => setExamModal(false)}>
        <form onSubmit={async (e) => { e.preventDefault(); await api('/assessments', { method: 'POST', body: JSON.stringify(examForm) }); setExamModal(false); onToast('success', 'Assessment created.'); loadAll(); }} className="space-y-3">
          <select value={examForm.courseId} onChange={(e) => setExamForm({ ...examForm, courseId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <input required placeholder="Examination Title" value={examForm.title} onChange={(e) => setExamForm({ ...examForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <select value={examForm.assessmentType} onChange={(e) => setExamForm({ ...examForm, assessmentType: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
            <option value="class_test">Class Test</option>
            <option value="ca">Continuous Assessment</option>
            <option value="midterm">Mid-Term Examination</option>
            <option value="final_exam">Final Examination</option>
            <option value="practical">Practical Assessment</option>
          </select>
          <div className="grid grid-cols-3 gap-2">
            <input type="number" value={examForm.totalMarks} onChange={(e) => setExamForm({ ...examForm, totalMarks: Number(e.target.value) })} placeholder="Marks" className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input type="number" value={examForm.passMark} onChange={(e) => setExamForm({ ...examForm, passMark: Number(e.target.value) })} placeholder="Pass" className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input type="number" value={examForm.durationMinutes} onChange={(e) => setExamForm({ ...examForm, durationMinutes: Number(e.target.value) })} placeholder="Mins" className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white">Create Assessment</button>
        </form>
      </Modal>

      <Modal open={aiQModal} title="AI Question Generator (Draft Review)" onClose={() => setAiQModal(false)} maxWidth="max-w-2xl">
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <input value={aiQForm.subject} onChange={(e) => setAiQForm({ ...aiQForm, subject: e.target.value })} placeholder="Subject" className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input value={aiQForm.topic} onChange={(e) => setAiQForm({ ...aiQForm, topic: e.target.value })} placeholder="Topic" className="rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <select value={aiQForm.questionType} onChange={(e) => setAiQForm({ ...aiQForm, questionType: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
              <option value="mcq">Multiple Choice (MCQ)</option>
              <option value="true_false">True / False</option>
              <option value="short_answer">Short Answer</option>
              <option value="essay">Essay</option>
            </select>
            <select value={aiQForm.targetAssessmentId} onChange={(e) => setAiQForm({ ...aiQForm, targetAssessmentId: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
              <option value="">Save to Question Bank only</option>
              {assessments.map((a) => <option key={String(a.id)} value={String(a.id)}>{String(a.title)}</option>)}
            </select>
          </div>
          <button type="button" disabled={aiQLoading} onClick={generateQuestionsAi} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
            {aiQLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Generate Draft Questions
          </button>
          {draftQuestions.length > 0 && (
            <div className="space-y-3 pt-2">
              {draftQuestions.map((dq, i) => (
                <div key={i} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                  <p className="font-semibold text-slate-900">{i + 1}. {dq.question_text}</p>
                  <p className="text-slate-600">Answer: <strong>{dq.correct_answer}</strong> ({dq.marks} marks)</p>
                </div>
              ))}
              <button type="button" onClick={saveDraftQuestions} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">
                <Check className="h-3.5 w-3.5" /> Approve & Add to Question Bank
              </button>
            </div>
          )}
        </div>
      </Modal>

      <Modal open={csvModal} title="Bulk CSV Question Import" onClose={() => setCsvModal(false)} maxWidth="max-w-2xl">
        <div className="space-y-3">
          <p className="text-xs text-slate-600">Columns: <code>subject,topic,question_type,question_text,marks,correct_answer</code></p>
          <textarea rows={6} value={csvText} onChange={(e) => setCsvText(e.target.value)} className="w-full rounded-lg border border-slate-300 p-3 font-mono text-[11px]" />
          <button type="button" onClick={importCsvQuestions} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Validate & Import</button>
        </div>
      </Modal>

      <Modal open={Boolean(submissionsModal)} title={`Submissions · ${submissionsModal?.assignment?.title || ''}`} onClose={() => setSubmissionsModal(null)} maxWidth="max-w-3xl">
        {submissionsModal && (
          <div className="space-y-4">
            {submissionsModal.rows.length === 0 ? (
              <p className="text-xs text-slate-500">No submissions received yet.</p>
            ) : (
              submissionsModal.rows.map((sub) => {
                const sid = String(sub.id);
                const g = gradeInputs[sid] || { marks: '', feedback: '' };
                return (
                  <div key={sid} className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="font-bold text-slate-900">{String(sub.student_name)}</span>
                      <StatusText status={String(sub.status)} />
                    </div>
                    <p className="text-slate-700 bg-slate-50 p-2.5 rounded-lg">{String(sub.submission_text || '')}</p>
                    <div className="grid sm:grid-cols-12 gap-2 pt-1">
                      <input type="number" step="0.5" placeholder="Marks" value={g.marks} onChange={(e) => setGradeInputs((p) => ({ ...p, [sid]: { ...g, marks: e.target.value } }))} className="sm:col-span-3 rounded border border-slate-300 px-2.5 py-1.5" />
                      <input placeholder="Feedback..." value={g.feedback} onChange={(e) => setGradeInputs((p) => ({ ...p, [sid]: { ...g, feedback: e.target.value } }))} className="sm:col-span-9 rounded border border-slate-300 px-2.5 py-1.5" />
                    </div>
                    <div className="flex gap-2">
                      <button type="button" disabled={aiGradingId === sid} onClick={() => suggestGradeWithAi(sub, submissionsModal.assignment)} className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 font-semibold text-blue-700">
                        <Sparkles className="h-3 w-3" /> {aiGradingId === sid ? 'Suggesting...' : 'AI Suggest Grade'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api(`/submissions/${sid}/grade`, { method: 'POST', body: JSON.stringify({ marksAwarded: Number(g.marks || 0), feedback: g.feedback }) });
                          onToast('success', 'Grade saved and student notified.');
                          openSubmissions(submissionsModal.assignment);
                          loadAll();
                        }}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white"
                      >
                        Save Grade
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(attendanceModal)} title={`Live Class Attendance · ${attendanceModal?.title || ''}`} onClose={() => setAttendanceModal(null)}>
        {attendanceModal && (
          <div className="space-y-2 text-xs">
            {attendanceModal.participants.map((p) => (
              <div key={String(p.id)} className="flex justify-between border-b border-slate-100 py-2">
                <span className="font-semibold">{String(p.full_name)}</span>
                <span className="tabular-nums text-slate-600">{formatDuration(Number(p.attendance_duration || 0))} · {String(p.connection_status)}</span>
              </div>
            ))}
            {attendanceModal.participants.length === 0 && <p className="text-slate-500">No connection records yet.</p>}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(attemptsModal)} title={`Attempts · ${attemptsModal?.title || ''}`} onClose={() => setAttemptsModal(null)}>
        <div className="space-y-2 text-xs">
          {attemptsModal?.attempts.map((a) => (
            <div key={String(a.id)} className="flex justify-between border-b border-slate-100 py-2">
              <span className="font-semibold">{String(a.student_name)}</span>
              <span className="tabular-nums">{String(a.score ?? 'Pending')} · <StatusText status={String(a.status)} /></span>
            </div>
          ))}
          {attemptsModal?.attempts.length === 0 && <p className="text-slate-500">No attempts yet.</p>}
        </div>
      </Modal>

      <Modal open={Boolean(auditLogs)} title="Result Audit Trail" onClose={() => setAuditLogs(null)}>
        <div className="space-y-2 text-xs">
          {auditLogs?.map((l) => (
            <div key={String(l.id)} className="border-b border-slate-100 py-2">
              <p className="font-semibold">{String(l.changed_by_name)} · {String(l.previous_value)} → {String(l.new_value)}</p>
              <p className="text-slate-500">{String(l.reason)} · {String(l.changed_at)}</p>
            </div>
          ))}
          {auditLogs?.length === 0 && <p className="text-slate-500">No changes recorded.</p>}
        </div>
      </Modal>
    </DashboardShell>
  );
}
