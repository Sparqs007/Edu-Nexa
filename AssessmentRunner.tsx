import { useEffect, useRef, useState } from 'react';
import { Clock, AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Upload } from 'lucide-react';
import { api, formatDuration } from '../lib/api';

interface QuestionItem {
  id: string;
  question_text: string;
  question_type: 'mcq' | 'true_false' | 'fill_blank' | 'short_answer' | 'essay' | 'matching' | 'multiple_select' | 'file_upload';
  marks: number;
  options: string[] | Record<string, string>;
  difficulty: string;
}

interface StartResponse {
  attempt: { id: string; expires_at: string; status: string };
  serverNow: string;
  assessment: {
    id: string;
    title: string;
    instructions: string;
    total_marks: number;
    duration_minutes: number;
    allow_back_navigation: boolean;
    show_results_immediately: boolean;
    allow_review_after_submit: boolean;
  };
  questions: QuestionItem[];
  savedAnswers: Record<string, string>;
}

export function AssessmentRunner({
  assessmentId,
  onClose,
  onToast,
}: {
  assessmentId: string;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [session, setSession] = useState<StartResponse | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedInfo, setSubmittedInfo] = useState<{
    status: string;
    score: number | null;
    totalMarks: number;
    showResultsImmediately: boolean;
  } | null>(null);

  const offsetRef = useRef(0);
  const submittedRef = useRef(false);

  useEffect(() => {
    let active = true;
    async function boot() {
      try {
        const res = await api<StartResponse>(`/assessments/${assessmentId}/start`, { method: 'POST' });
        if (!active) return;
        setSession(res);
        setAnswers(res.savedAnswers || {});
        // Sync against server clock so changing device clock grants zero extra time
        offsetRef.current = new Date(res.serverNow).getTime() - Date.now();
        const expiresMs = new Date(res.attempt.expires_at).getTime();
        setRemainingSec(Math.max(0, Math.round((expiresMs - (Date.now() + offsetRef.current)) / 1000)));
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to start examination.');
      } finally {
        if (active) setLoading(false);
      }
    }
    boot();
    return () => {
      active = false;
    };
  }, [assessmentId]);

  useEffect(() => {
    if (!session || submittedInfo) return;
    const expiresMs = new Date(session.attempt.expires_at).getTime();
    const id = window.setInterval(() => {
      const serverNowMs = Date.now() + offsetRef.current;
      const left = Math.max(0, Math.round((expiresMs - serverNowMs) / 1000));
      setRemainingSec(left);
      if (left === 0 && !submittedRef.current) {
        handleSubmit(true);
      }
    }, 1000);
    return () => window.clearInterval(id);
  });

  async function saveAnswer(questionId: string, val: string) {
    if (!session || submittedInfo) return;
    setAnswers((prev) => ({ ...prev, [questionId]: val }));
    setSaving(true);
    try {
      await api(`/attempts/${session.attempt.id}/save`, {
        method: 'POST',
        body: JSON.stringify({ questionId, answer: val }),
      });
    } catch (err) {
      if (err instanceof Error && err.message.toLowerCase().includes('expired')) {
        handleSubmit(true);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(auto = false) {
    if (!session || submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    try {
      const res = await api<{
        ok: boolean;
        status: string;
        score: number | null;
        totalMarks: number;
        showResultsImmediately: boolean;
      }>(`/attempts/${session.attempt.id}/submit`, { method: 'POST' });
      setSubmittedInfo(res);
      onToast('success', auto ? 'Time expired. Your saved answers were automatically submitted.' : 'Examination submitted successfully.');
    } catch (err) {
      submittedRef.current = false;
      onToast('error', err instanceof Error ? err.message : 'Submission failed. Please retry.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
        <div className="rounded-2xl bg-white p-8 text-center shadow-xl">
          <p className="text-sm font-semibold text-slate-900">Starting secure examination session...</p>
        </div>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-xl">
          <AlertTriangle className="h-8 w-8 text-amber-600 mx-auto" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">Cannot Start Examination</h3>
          <p className="mt-2 text-xs text-slate-600">{error || 'Session could not be initialized.'}</p>
          <button
            type="button"
            onClick={onClose}
            className="mt-6 rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Back to Examinations
          </button>
        </div>
      </div>
    );
  }

  if (submittedInfo) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-xl">
          <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto" />
          <h3 className="mt-3 text-lg font-bold text-slate-900">Submission Recorded</h3>
          <p className="mt-1 text-xs text-slate-600">{session.assessment.title}</p>
          <div className="mt-5 rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm">
            <p className="text-slate-600">
              Status:{' '}
              <span className="font-semibold text-slate-900 capitalize">
                {submittedInfo.status.replace(/_/g, ' ')}
              </span>
            </p>
            {submittedInfo.showResultsImmediately && submittedInfo.score !== null ? (
              <p className="mt-2 text-2xl font-bold text-blue-600 tabular-nums">
                {submittedInfo.score} / {submittedInfo.totalMarks}
              </p>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                Your responses are saved. Final marks will appear after grading and authorized publication.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="mt-6 w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const questions = session.questions;
  const q = questions[currentIndex];
  const currentAnswer = q ? answers[q.id] || '' : '';
  const fiveMinWarning = remainingSec > 0 && remainingSec <= 300;
  const answeredCount = questions.filter((item) => (answers[item.id] || '').trim().length > 0).length;

  function toggleMultiSelect(option: string) {
    if (!q) return;
    let selected: string[] = [];
    try {
      selected = JSON.parse(currentAnswer || '[]');
      if (!Array.isArray(selected)) selected = [];
    } catch {
      selected = [];
    }
    const next = selected.includes(option) ? selected.filter((o) => o !== option) : [...selected, option];
    saveAnswer(q.id, JSON.stringify(next));
  }

  function updateMatching(term: string, matchVal: string) {
    if (!q) return;
    let obj: Record<string, string> = {};
    try {
      obj = JSON.parse(currentAnswer || '{}');
    } catch {
      obj = {};
    }
    obj[term] = matchVal;
    saveAnswer(q.id, JSON.stringify(obj));
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-50">
      {/* Top Bar */}
      <div className="border-b border-slate-200 bg-white px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-900">{session.assessment.title}</h2>
          <p className="text-xs text-slate-500 tabular-nums">
            Answered {answeredCount}/{questions.length} · Total {session.assessment.total_marks} marks
            {saving ? ' · Saving...' : ' · Auto-saved'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-bold tabular-nums ${
              fiveMinWarning
                ? 'border-rose-300 bg-rose-50 text-rose-700'
                : 'border-slate-200 bg-slate-50 text-slate-900'
            }`}
          >
            <Clock className="h-4 w-4" />
            {formatDuration(remainingSec)}
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSubmit(false)}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? 'Submitting...' : 'Submit Examination'}
          </button>
        </div>
      </div>

      {fiveMinWarning && (
        <div className="bg-rose-50 border-b border-rose-200 px-6 py-2 text-xs font-medium text-rose-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Less than 5 minutes remaining. Your answers will be submitted automatically when the timer reaches zero.
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-5xl mx-auto grid lg:grid-cols-12 gap-6">
          {/* Question Card */}
          <div className="lg:col-span-8">
            {questions.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
                <p className="text-sm font-semibold text-slate-900">No questions are attached to this assessment yet.</p>
                <button
                  type="button"
                  onClick={onClose}
                  className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
                >
                  Close
                </button>
              </div>
            ) : q ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <span className="text-xs font-semibold text-blue-700">
                    Question {currentIndex + 1} of {questions.length}
                  </span>
                  <span className="text-xs text-slate-500 capitalize">
                    {q.question_type.replace(/_/g, ' ')} · {q.marks} {q.marks === 1 ? 'mark' : 'marks'}
                  </span>
                </div>
                <p className="text-base font-medium text-slate-900 leading-relaxed">{q.question_text}</p>

                {q.question_type === 'mcq' && Array.isArray(q.options) && (
                  <div className="space-y-2.5">
                    {q.options.map((opt) => (
                      <label
                        key={opt}
                        className={`flex items-center gap-3 rounded-xl border p-3.5 text-sm cursor-pointer transition-colors ${
                          currentAnswer === opt
                            ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-medium'
                            : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          checked={currentAnswer === opt}
                          onChange={() => saveAnswer(q.id, opt)}
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                )}

                {q.question_type === 'true_false' && (
                  <div className="grid sm:grid-cols-2 gap-3">
                    {['True', 'False'].map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => saveAnswer(q.id, opt)}
                        className={`rounded-xl border py-3.5 text-sm font-semibold transition-colors ${
                          currentAnswer === opt
                            ? 'border-blue-600 bg-blue-50 text-blue-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}

                {q.question_type === 'multiple_select' && Array.isArray(q.options) && (
                  <div className="space-y-2.5">
                    <p className="text-xs text-slate-500">Select all that apply.</p>
                    {q.options.map((opt) => {
                      let selected: string[] = [];
                      try {
                        selected = JSON.parse(currentAnswer || '[]');
                      } catch {
                        selected = [];
                      }
                      const checked = selected.includes(opt);
                      return (
                        <label
                          key={opt}
                          className={`flex items-center gap-3 rounded-xl border p-3.5 text-sm cursor-pointer ${
                            checked ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-medium' : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <input type="checkbox" checked={checked} onChange={() => toggleMultiSelect(opt)} />
                          <span>{opt}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {q.question_type === 'matching' && q.options && !Array.isArray(q.options) && (
                  <div className="space-y-3">
                    {Object.entries(q.options).map(([term]) => {
                      let mapObj: Record<string, string> = {};
                      try {
                        mapObj = JSON.parse(currentAnswer || '{}');
                      } catch {
                        mapObj = {};
                      }
                      const choices = Object.values(q.options as Record<string, string>);
                      return (
                        <div key={term} className="grid sm:grid-cols-2 gap-3 items-center rounded-xl border border-slate-200 p-3">
                          <span className="text-sm font-medium text-slate-800">{term}</span>
                          <select
                            value={mapObj[term] || ''}
                            onChange={(e) => updateMatching(term, e.target.value)}
                            className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                          >
                            <option value="">Select match...</option>
                            {choices.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                )}

                {(q.question_type === 'fill_blank' || q.question_type === 'short_answer') && (
                  <input
                    type="text"
                    value={currentAnswer}
                    onChange={(e) => saveAnswer(q.id, e.target.value)}
                    placeholder="Enter your answer..."
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                )}

                {q.question_type === 'essay' && (
                  <textarea
                    rows={7}
                    value={currentAnswer}
                    onChange={(e) => saveAnswer(q.id, e.target.value)}
                    placeholder="Write your detailed response here..."
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                )}

                {q.question_type === 'file_upload' && (
                  <div className="space-y-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center">
                    <Upload className="h-5 w-5 text-slate-500 mx-auto" />
                    <p className="text-xs text-slate-600">Select a supporting document (PDF, DOCX, or image filename recorded for submission).</p>
                    <input
                      type="file"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) saveAnswer(q.id, f.name);
                      }}
                      className="text-xs text-slate-600 mx-auto"
                    />
                    {currentAnswer && <p className="text-xs font-semibold text-blue-700">Attached: {currentAnswer}</p>}
                  </div>
                )}

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
                  <button
                    type="button"
                    disabled={currentIndex === 0 || !session.assessment.allow_back_navigation}
                    onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" /> Previous
                  </button>
                  <button
                    type="button"
                    disabled={currentIndex >= questions.length - 1}
                    onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                  >
                    Next <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Navigator */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Question Navigator</h3>
              <div className="mt-3 grid grid-cols-5 gap-2">
                {questions.map((item, idx) => {
                  const answered = (answers[item.id] || '').trim().length > 0;
                  const active = idx === currentIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!session.assessment.allow_back_navigation && idx < currentIndex}
                      onClick={() => setCurrentIndex(idx)}
                      className={`h-9 rounded-lg text-xs font-semibold border tabular-nums transition-colors ${
                        active
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : answered
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
                <p>Server-enforced countdown survives refreshes and device clock changes.</p>
                <p className="text-slate-700 font-medium">{session.assessment.instructions}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
