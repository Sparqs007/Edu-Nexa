import { Router } from 'express';
import { z } from 'zod';
import { db, newId } from '../db.ts';
import { recordAudit, requireAuth, requireRole } from '../auth.ts';
import { pushUserNotification } from '../ws.ts';

export const assessmentsRouter = Router();

// Helper: compute grade from school's active grading policy
function computeGrade(schoolId: string, totalScore: number): { grade: string; remark: string } {
  const policy = db.prepare('SELECT grading_scale FROM grading_policies WHERE school_id = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1').get(schoolId) as { grading_scale: string } | undefined;
  const scale = policy
    ? (JSON.parse(policy.grading_scale) as Array<{ grade: string; min: number; max: number; remark: string }>)
    : [
        { grade: 'A', min: 75, max: 100, remark: 'Excellent' },
        { grade: 'B', min: 65, max: 74, remark: 'Very Good' },
        { grade: 'C', min: 55, max: 64, remark: 'Credit' },
        { grade: 'D', min: 50, max: 54, remark: 'Pass' },
        { grade: 'F', min: 0, max: 49, remark: 'Needs Support' },
      ];
  for (const b of scale) {
    if (totalScore >= b.min && totalScore <= b.max) return { grade: b.grade, remark: b.remark };
  }
  return { grade: totalScore >= 50 ? 'D' : 'F', remark: totalScore >= 50 ? 'Pass' : 'Needs Support' };
}

// Helper: deterministic objective grading
function autoGradeAnswer(question: Record<string, unknown>, rawAnswer: string): number | null {
  const qType = String(question.question_type);
  const maxMarks = Number(question.marks || 0);
  const correct = String(question.correct_answer || '').trim();
  const ans = String(rawAnswer || '').trim();

  if (qType === 'mcq' || qType === 'true_false') {
    if (!correct) return null;
    return ans.toLowerCase() === correct.toLowerCase() ? maxMarks : 0;
  }
  if (qType === 'fill_blank') {
    if (!correct) return null;
    return ans.toLowerCase() === correct.toLowerCase() ? maxMarks : 0;
  }
  if (qType === 'multiple_select') {
    if (!correct) return null;
    try {
      const expectedArr = (JSON.parse(correct) as string[]).map((s) => s.trim().toLowerCase()).sort();
      const gotArr = (JSON.parse(ans || '[]') as string[]).map((s) => s.trim().toLowerCase()).sort();
      if (expectedArr.length === 0) return 0;
      const matches = gotArr.filter((g) => expectedArr.includes(g)).length;
      const wrong = gotArr.filter((g) => !expectedArr.includes(g)).length;
      if (wrong === 0 && matches === expectedArr.length) return maxMarks;
      // Partial marks
      return Math.max(0, Math.round(((matches - wrong * 0.5) / expectedArr.length) * maxMarks * 10) / 10);
    } catch {
      return 0;
    }
  }
  if (qType === 'matching') {
    if (!correct) return null;
    try {
      const expectedMap = JSON.parse(correct) as Record<string, string>;
      const gotMap = JSON.parse(ans || '{}') as Record<string, string>;
      const keys = Object.keys(expectedMap);
      if (keys.length === 0) return 0;
      let hit = 0;
      for (const k of keys) {
        if ((gotMap[k] || '').trim().toLowerCase() === (expectedMap[k] || '').trim().toLowerCase()) hit++;
      }
      return Math.round((hit / keys.length) * maxMarks * 10) / 10;
    } catch {
      return 0;
    }
  }
  return null; // Manual grading required for short_answer/essay/file_upload
}

function finalizeAttempt(attemptId: string, status: 'submitted' | 'auto_submitted'): number {
  const attempt = db.prepare('SELECT * FROM assessment_attempts WHERE id = ?').get(attemptId) as Record<string, unknown>;
  const questions = db.prepare('SELECT * FROM questions WHERE assessment_id = ?').all(String(attempt.assessment_id)) as Array<Record<string, unknown>>;
  const answers = db.prepare('SELECT * FROM student_answers WHERE attempt_id = ?').all(attemptId) as Array<Record<string, unknown>>;
  const ansMap = new Map(answers.map((a) => [String(a.question_id), a]));

  let totalScore = 0;
  let allAuto = true;
  for (const q of questions) {
    const a = ansMap.get(String(q.id));
    const got = a ? String(a.answer || '') : '';
    const auto = autoGradeAnswer(q, got);
    if (auto !== null) {
      totalScore += auto;
      if (a) {
        db.prepare(`UPDATE student_answers SET awarded_marks = ?, graded_at = datetime('now') WHERE id = ?`).run(auto, String(a.id));
      } else {
        db.prepare(`INSERT INTO student_answers (id, attempt_id, question_id, answer, awarded_marks, graded_at) VALUES (?, ?, ?, '', ?, datetime('now'))`).run(newId('sa'), attemptId, String(q.id), auto);
      }
    } else {
      allAuto = false;
      if (a && a.awarded_marks !== null) totalScore += Number(a.awarded_marks);
    }
  }

  const finalStatus = allAuto ? 'graded' : status;
  db.prepare(`UPDATE assessment_attempts SET status = ?, submitted_at = datetime('now'), score = ? WHERE id = ?`).run(finalStatus, totalScore, attemptId);
  return totalScore;
}

// ===== ASSESSMENTS LIST & CRUD =====
assessmentsRouter.get('/assessments', requireAuth, (req, res) => {
  const u = req.user!;
  if (u.role === 'global_admin') {
    const rows = db.prepare(`
      SELECT a.*, s.school_name, c.title as course_title, u.full_name as teacher_name,
             (SELECT COUNT(*) FROM questions q WHERE q.assessment_id = a.id) as question_count,
             (SELECT COUNT(*) FROM assessment_attempts att WHERE att.assessment_id = a.id) as attempt_count
      FROM assessments a
      JOIN schools s ON s.id = a.school_id
      JOIN courses c ON c.id = a.course_id
      JOIN users u ON u.id = a.teacher_id
      ORDER BY a.created_at DESC
    `).all();
    res.json({ assessments: rows });
    return;
  }
  const rows = db.prepare(`
    SELECT a.*, c.title as course_title, c.code as course_code, u.full_name as teacher_name,
           (SELECT COUNT(*) FROM questions q WHERE q.assessment_id = a.id) as question_count,
           (SELECT COUNT(*) FROM assessment_attempts att WHERE att.assessment_id = a.id) as attempt_count,
           (SELECT status FROM assessment_attempts att WHERE att.assessment_id = a.id AND att.student_id = ? ORDER BY att.attempt_number DESC LIMIT 1) as my_attempt_status,
           (SELECT score FROM assessment_attempts att WHERE att.assessment_id = a.id AND att.student_id = ? ORDER BY att.attempt_number DESC LIMIT 1) as my_score,
           (SELECT id FROM assessment_attempts att WHERE att.assessment_id = a.id AND att.student_id = ? AND att.status = 'in_progress' ORDER BY att.attempt_number DESC LIMIT 1) as active_attempt_id
    FROM assessments a
    JOIN courses c ON c.id = a.course_id
    JOIN users u ON u.id = a.teacher_id
    WHERE a.school_id = ? ${u.role === 'student' ? `AND a.status IN ('published','active','closed')` : ''}
    ORDER BY a.start_time DESC
  `).all(u.id, u.id, u.id, u.school_id);
  res.json({ assessments: rows });
});

assessmentsRouter.post('/assessments', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const schema = z.object({
    courseId: z.string().min(1),
    title: z.string().trim().min(3).max(160),
    assessmentType: z.enum(['assignment', 'class_test', 'ca', 'midterm', 'final_exam', 'practical']),
    description: z.string().trim().max(1000).optional().default(''),
    instructions: z.string().trim().max(2000).optional().default(''),
    totalMarks: z.number().min(1).max(1000),
    passMark: z.number().min(0).max(1000),
    startTime: z.string().min(10),
    endTime: z.string().min(10),
    durationMinutes: z.number().int().min(5).max(360),
    randomizeQuestions: z.boolean().optional().default(false),
    allowMultipleAttempts: z.boolean().optional().default(false),
    showResultsImmediately: z.boolean().optional().default(false),
    allowReviewAfterSubmit: z.boolean().optional().default(false),
    status: z.enum(['draft', 'scheduled', 'published', 'active']).optional().default('draft'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required assessment fields.' });
    return;
  }
  const d = parsed.data;
  const id = newId('asm');
  db.prepare(`
    INSERT INTO assessments (id, school_id, course_id, teacher_id, title, assessment_type, description, instructions, total_marks, pass_mark, start_time, end_time, duration_minutes, randomize_questions, allow_multiple_attempts, show_results_immediately, allow_review_after_submit, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.user!.school_id, d.courseId, req.user!.id, d.title, d.assessmentType, d.description, d.instructions, d.totalMarks, d.passMark, d.startTime, d.endTime, d.durationMinutes, d.randomizeQuestions ? 1 : 0, d.allowMultipleAttempts ? 1 : 0, d.showResultsImmediately ? 1 : 0, d.allowReviewAfterSubmit ? 1 : 0, d.status);
  recordAudit(req.user!, 'assessment.created', 'assessment', id, '', d.title, 'Assessment created');
  res.status(201).json({ ok: true, id });
});

assessmentsRouter.patch('/assessments/:id/status', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const status = String(req.body?.status || '');
  if (!['draft', 'scheduled', 'published', 'active', 'closed', 'archived'].includes(status)) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  db.prepare('UPDATE assessments SET status = ? WHERE id = ? AND school_id = ?').run(status, req.params.id, req.user!.school_id);
  res.json({ ok: true });
});

// ===== QUESTION BANK & BULK IMPORT =====
assessmentsRouter.get('/questions/bank', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const questions = db.prepare(`SELECT * FROM questions WHERE school_id = ? ORDER BY created_at DESC`).all(req.user!.school_id) as Array<Record<string, unknown>>;
  res.json({
    questions: questions.map((q) => ({
      ...q,
      options: q.options ? JSON.parse(String(q.options)) : [],
    })),
  });
});

assessmentsRouter.post('/questions', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const schema = z.object({
    assessmentId: z.string().optional().nullable(),
    subject: z.string().trim().max(100).optional().default('General'),
    topic: z.string().trim().max(100).optional().default('Core'),
    classLevel: z.string().trim().max(50).optional().default('SS2'),
    questionText: z.string().trim().min(3).max(2000),
    questionType: z.enum(['mcq', 'true_false', 'fill_blank', 'short_answer', 'essay', 'matching', 'multiple_select', 'file_upload']),
    marks: z.number().min(0.5).max(200),
    options: z.unknown().optional().default([]),
    correctAnswer: z.unknown().optional().default(''),
    explanation: z.string().trim().max(1000).optional().default(''),
    difficulty: z.enum(['easy', 'medium', 'hard']).optional().default('medium'),
    isBankItem: z.boolean().optional().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete the required question fields.' });
    return;
  }
  const d = parsed.data;
  const id = newId('q');
  const correctStr = typeof d.correctAnswer === 'string' ? d.correctAnswer : JSON.stringify(d.correctAnswer);
  db.prepare(`
    INSERT INTO questions (id, school_id, assessment_id, subject, topic, class_level, question_text, question_type, marks, options, correct_answer, explanation, difficulty, is_bank_item)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.user!.school_id, d.assessmentId || null, d.subject, d.topic, d.classLevel, d.questionText, d.questionType, d.marks, JSON.stringify(d.options), correctStr, d.explanation, d.difficulty, d.isBankItem ? 1 : 0);
  res.status(201).json({ ok: true, id });
});

assessmentsRouter.post('/questions/bulk-import', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const schema = z.object({
    assessmentId: z.string().optional().nullable(),
    rows: z.array(z.object({
      subject: z.string().min(1),
      topic: z.string().optional().default('General'),
      question_type: z.enum(['mcq', 'true_false', 'fill_blank', 'short_answer', 'essay']),
      question_text: z.string().min(3),
      options: z.array(z.string()).optional().default([]),
      correct_answer: z.string().optional().default(''),
      marks: z.number().min(0.5).max(100).default(2),
      difficulty: z.enum(['easy', 'medium', 'hard']).optional().default('medium'),
    })).min(1).max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Bulk import validation failed. Check required columns (subject, question_type, question_text, marks).' });
    return;
  }
  const insert = db.prepare(`
    INSERT INTO questions (id, school_id, assessment_id, subject, topic, class_level, question_text, question_type, marks, options, correct_answer, difficulty, is_bank_item)
    VALUES (?, ?, ?, ?, ?, 'All', ?, ?, ?, ?, ?, ?, 1)
  `);
  for (const r of parsed.data.rows) {
    insert.run(newId('q'), req.user!.school_id, parsed.data.assessmentId || null, r.subject, r.topic, r.question_text, r.question_type, r.marks, JSON.stringify(r.options), r.correct_answer, r.difficulty);
  }
  res.status(201).json({ ok: true, imported: parsed.data.rows.length });
});

assessmentsRouter.delete('/questions/:id', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  db.prepare('DELETE FROM questions WHERE id = ? AND school_id = ?').run(req.params.id, req.user!.school_id);
  res.json({ ok: true });
});

// ===== SERVER-ENFORCED EXAM ATTEMPT RUNNER =====
assessmentsRouter.post('/assessments/:id/start', requireAuth, requireRole('student'), (req, res) => {
  const assessment = db.prepare('SELECT * FROM assessments WHERE id = ? AND school_id = ?').get(req.params.id, req.user!.school_id) as Record<string, unknown> | undefined;
  if (!assessment) {
    res.status(404).json({ error: 'Assessment not found.' });
    return;
  }
  if (!['published', 'active'].includes(String(assessment.status))) {
    res.status(403).json({ error: 'This assessment is not currently open.' });
    return;
  }
  const nowMs = Date.now();
  if (nowMs < new Date(String(assessment.start_time)).getTime()) {
    res.status(403).json({ error: 'This examination window has not opened yet.' });
    return;
  }
  if (nowMs > new Date(String(assessment.end_time)).getTime()) {
    res.status(403).json({ error: 'This examination window has closed.' });
    return;
  }

  // Resume active in-progress attempt if exists
  let attempt = db.prepare(`SELECT * FROM assessment_attempts WHERE assessment_id = ? AND student_id = ? AND status = 'in_progress' ORDER BY attempt_number DESC LIMIT 1`).get(req.params.id, req.user!.id) as Record<string, unknown> | undefined;

  if (attempt && new Date(String(attempt.expires_at)).getTime() <= nowMs) {
    finalizeAttempt(String(attempt.id), 'auto_submitted');
    attempt = undefined;
  }

  if (!attempt) {
    const prevCount = (db.prepare('SELECT COUNT(*) as c FROM assessment_attempts WHERE assessment_id = ? AND student_id = ?').get(req.params.id, req.user!.id) as { c: number }).c;
    if (prevCount > 0 && Number(assessment.allow_multiple_attempts) !== 1) {
      res.status(409).json({ error: 'You have already submitted this examination. Multiple attempts are not permitted.' });
      return;
    }
    const id = newId('attm');
    const startedIso = new Date(nowMs).toISOString();
    const durationEnd = nowMs + Number(assessment.duration_minutes) * 60_000;
    const windowEnd = new Date(String(assessment.end_time)).getTime();
    const expiresIso = new Date(Math.min(durationEnd, windowEnd)).toISOString();

    db.prepare(`
      INSERT INTO assessment_attempts (id, assessment_id, student_id, started_at, expires_at, attempt_number, status)
      VALUES (?, ?, ?, ?, ?, ?, 'in_progress')
    `).run(id, req.params.id, req.user!.id, startedIso, expiresIso, prevCount + 1);
    attempt = db.prepare('SELECT * FROM assessment_attempts WHERE id = ?').get(id) as Record<string, unknown>;
  }

  // NEVER expose correct_answer or explanation to students during an attempt!
  const questions = db.prepare(`
    SELECT id, question_text, question_type, marks, options, difficulty
    FROM questions WHERE assessment_id = ?
    ORDER BY created_at ASC
  `).all(req.params.id) as Array<Record<string, unknown>>;

  const savedAnswers = db.prepare('SELECT question_id, answer FROM student_answers WHERE attempt_id = ?').all(String(attempt.id)) as Array<{ question_id: string; answer: string }>;

  res.json({
    attempt,
    serverNow: new Date().toISOString(),
    assessment: {
      id: assessment.id,
      title: assessment.title,
      instructions: assessment.instructions,
      total_marks: assessment.total_marks,
      duration_minutes: assessment.duration_minutes,
      allow_back_navigation: Boolean(assessment.allow_back_navigation),
      show_results_immediately: Boolean(assessment.show_results_immediately),
      allow_review_after_submit: Boolean(assessment.allow_review_after_submit),
    },
    questions: questions.map((q) => ({ ...q, options: q.options ? JSON.parse(String(q.options)) : [] })),
    savedAnswers: Object.fromEntries(savedAnswers.map((a) => [a.question_id, a.answer])),
  });
});

assessmentsRouter.post('/attempts/:attemptId/save', requireAuth, requireRole('student'), (req, res) => {
  const attempt = db.prepare('SELECT * FROM assessment_attempts WHERE id = ? AND student_id = ?').get(req.params.attemptId, req.user!.id) as Record<string, unknown> | undefined;
  if (!attempt || attempt.status !== 'in_progress') {
    res.status(409).json({ error: 'This attempt is no longer active.' });
    return;
  }
  if (Date.now() > new Date(String(attempt.expires_at)).getTime()) {
    const score = finalizeAttempt(req.params.attemptId, 'auto_submitted');
    res.status(409).json({ error: 'Time expired. Your saved answers were automatically submitted.', autoSubmitted: true, score });
    return;
  }
  const questionId = String(req.body?.questionId || '');
  const answer = typeof req.body?.answer === 'string' ? req.body.answer : JSON.stringify(req.body?.answer ?? '');

  const existing = db.prepare('SELECT id FROM student_answers WHERE attempt_id = ? AND question_id = ?').get(req.params.attemptId, questionId) as { id: string } | undefined;
  if (existing) {
    db.prepare('UPDATE student_answers SET answer = ? WHERE id = ?').run(answer, existing.id);
  } else {
    db.prepare('INSERT INTO student_answers (id, attempt_id, question_id, answer) VALUES (?, ?, ?, ?)').run(newId('sa'), req.params.attemptId, questionId, answer);
  }
  res.json({ ok: true, savedAt: new Date().toISOString() });
});

assessmentsRouter.post('/attempts/:attemptId/submit', requireAuth, requireRole('student'), (req, res) => {
  const attempt = db.prepare('SELECT * FROM assessment_attempts WHERE id = ? AND student_id = ?').get(req.params.attemptId, req.user!.id) as Record<string, unknown> | undefined;
  if (!attempt) {
    res.status(404).json({ error: 'Attempt not found.' });
    return;
  }
  if (attempt.status !== 'in_progress') {
    res.json({ ok: true, alreadySubmitted: true, status: attempt.status, score: attempt.score });
    return;
  }
  const expired = Date.now() > new Date(String(attempt.expires_at)).getTime();
  const score = finalizeAttempt(req.params.attemptId, expired ? 'auto_submitted' : 'submitted');
  const assessment = db.prepare('SELECT show_results_immediately, allow_review_after_submit, total_marks FROM assessments WHERE id = ?').get(String(attempt.assessment_id)) as {
    show_results_immediately: number;
    allow_review_after_submit: number;
    total_marks: number;
  };
  res.json({
    ok: true,
    status: expired ? 'auto_submitted' : 'submitted',
    score: assessment.show_results_immediately ? score : null,
    totalMarks: assessment.total_marks,
    showResultsImmediately: Boolean(assessment.show_results_immediately),
  });
});

// Teacher view attempts & manual grade subjective questions
assessmentsRouter.get('/assessments/:id/attempts', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const assessment = db.prepare('SELECT school_id FROM assessments WHERE id = ?').get(req.params.id) as { school_id: string } | undefined;
  if (!assessment || assessment.school_id !== req.user!.school_id) {
    res.status(404).json({ error: 'Assessment not found.' });
    return;
  }
  const attempts = db.prepare(`
    SELECT att.*, u.full_name as student_name, u.identifier_code
    FROM assessment_attempts att
    JOIN users u ON u.id = att.student_id
    WHERE att.assessment_id = ?
    ORDER BY att.started_at DESC
  `).all(req.params.id);
  res.json({ attempts });
});

assessmentsRouter.get('/attempts/:attemptId/details', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const attempt = db.prepare(`
    SELECT att.*, u.full_name as student_name, u.identifier_code, a.title as assessment_title, a.school_id
    FROM assessment_attempts att
    JOIN users u ON u.id = att.student_id
    JOIN assessments a ON a.id = att.assessment_id
    WHERE att.id = ?
  `).get(req.params.attemptId) as Record<string, unknown> | undefined;
  if (!attempt || attempt.school_id !== req.user!.school_id) {
    res.status(404).json({ error: 'Attempt not found.' });
    return;
  }
  const items = db.prepare(`
    SELECT q.id as question_id, q.question_text, q.question_type, q.marks as max_marks, q.correct_answer, q.explanation,
           sa.id as answer_id, sa.answer, sa.awarded_marks, sa.feedback, sa.ai_suggested_marks, sa.ai_suggested_feedback
    FROM questions q
    LEFT JOIN student_answers sa ON sa.question_id = q.id AND sa.attempt_id = ?
    WHERE q.assessment_id = ?
  `).all(req.params.attemptId, String(attempt.assessment_id));
  res.json({ attempt, items });
});

assessmentsRouter.post('/attempts/:attemptId/grade-item', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const schema = z.object({
    questionId: z.string(),
    awardedMarks: z.number().min(0),
    feedback: z.string().max(1500).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid mark payload.' });
    return;
  }
  const q = db.prepare('SELECT marks FROM questions WHERE id = ?').get(parsed.data.questionId) as { marks: number } | undefined;
  if (!q || parsed.data.awardedMarks > q.marks) {
    res.status(400).json({ error: `Marks must be between 0 and ${q?.marks ?? 0}.` });
    return;
  }
  const existing = db.prepare('SELECT id FROM student_answers WHERE attempt_id = ? AND question_id = ?').get(req.params.attemptId, parsed.data.questionId) as { id: string } | undefined;
  if (existing) {
    db.prepare(`UPDATE student_answers SET awarded_marks = ?, feedback = ?, graded_by = ?, graded_at = datetime('now') WHERE id = ?`).run(parsed.data.awardedMarks, parsed.data.feedback, req.user!.id, existing.id);
  } else {
    db.prepare(`INSERT INTO student_answers (id, attempt_id, question_id, answer, awarded_marks, feedback, graded_by, graded_at) VALUES (?, ?, ?, '', ?, ?, ?, datetime('now'))`).run(newId('sa'), req.params.attemptId, parsed.data.questionId, parsed.data.awardedMarks, parsed.data.feedback, req.user!.id);
  }
  const sumRow = db.prepare('SELECT COALESCE(SUM(awarded_marks), 0) as total FROM student_answers WHERE attempt_id = ?').get(req.params.attemptId) as { total: number };
  db.prepare(`UPDATE assessment_attempts SET score = ?, status = 'graded' WHERE id = ?`).run(sumRow.total, req.params.attemptId);
  res.json({ ok: true, totalScore: sumRow.total });
});

// ===== ASSIGNMENTS & SUBMISSIONS =====
assessmentsRouter.get('/assignments', requireAuth, (req, res) => {
  const u = req.user!;
  if (u.role === 'student') {
    const rows = db.prepare(`
      SELECT a.*, c.title as course_title, c.code as course_code, u.full_name as teacher_name,
             s.id as submission_id, s.status as submission_status, s.marks_awarded, s.feedback, s.submitted_at, s.submission_text, s.attachment_name
      FROM assignments a
      JOIN courses c ON c.id = a.course_id
      JOIN users u ON u.id = a.teacher_id
      LEFT JOIN assignment_submissions s ON s.assignment_id = a.id AND s.student_id = ?
      WHERE a.school_id = ? AND a.status IN ('published','closed')
      ORDER BY a.deadline ASC
    `).all(u.id, u.school_id);
    res.json({ assignments: rows });
    return;
  }
  const rows = db.prepare(`
    SELECT a.*, c.title as course_title, u.full_name as teacher_name,
           (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) as submission_count,
           (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status IN ('submitted','submitted_late','under_review')) as pending_grading_count
    FROM assignments a
    JOIN courses c ON c.id = a.course_id
    JOIN users u ON u.id = a.teacher_id
    WHERE a.school_id = ?
    ORDER BY a.created_at DESC
  `).all(u.school_id);
  res.json({ assignments: rows });
});

assessmentsRouter.post('/assignments', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const schema = z.object({
    courseId: z.string().min(1),
    title: z.string().trim().min(3).max(160),
    instructions: z.string().trim().min(4).max(3000),
    deadline: z.string().min(10),
    totalMarks: z.number().min(1).max(500),
    acceptedFormats: z.string().optional().default('PDF,DOCX,TXT'),
    allowLateSubmission: z.boolean().optional().default(true),
    allowResubmission: z.boolean().optional().default(true),
    status: z.enum(['draft', 'published']).optional().default('published'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required assignment fields.' });
    return;
  }
  const d = parsed.data;
  const id = newId('asg');
  db.prepare(`
    INSERT INTO assignments (id, school_id, course_id, teacher_id, title, instructions, accepted_formats, opening_date, deadline, total_marks, allow_late_submission, allow_resubmission, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?, ?, ?, ?)
  `).run(id, req.user!.school_id, d.courseId, req.user!.id, d.title, d.instructions, d.acceptedFormats, d.deadline, d.totalMarks, d.allowLateSubmission ? 1 : 0, d.allowResubmission ? 1 : 0, d.status);
  if (d.status === 'published') {
    const enrolled = db.prepare('SELECT student_id FROM course_enrollments WHERE course_id = ?').all(d.courseId) as Array<{ student_id: string }>;
    for (const e of enrolled) {
      const nid = newId('ntf');
      db.prepare(`INSERT INTO notifications (id, school_id, user_id, category, title, message, link_section) VALUES (?, ?, ?, 'assignment', 'New Assignment Published', ?, 'assignments')`).run(nid, req.user!.school_id, e.student_id, `${d.title} is due ${d.deadline.slice(0, 10)}.`);
      pushUserNotification(e.student_id, { id: nid, title: 'New Assignment Published', message: d.title, category: 'assignment', link_section: 'assignments' });
    }
  }
  res.status(201).json({ ok: true, id });
});

assessmentsRouter.post('/assignments/:id/submit', requireAuth, requireRole('student'), (req, res) => {
  const assignment = db.prepare('SELECT * FROM assignments WHERE id = ? AND school_id = ?').get(req.params.id, req.user!.school_id) as Record<string, unknown> | undefined;
  if (!assignment) {
    res.status(404).json({ error: 'Assignment not found.' });
    return;
  }
  const isLate = Date.now() > new Date(String(assignment.deadline)).getTime();
  if (isLate && Number(assignment.allow_late_submission) !== 1) {
    res.status(403).json({ error: 'The deadline has passed and late submissions are not permitted.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?').get(req.params.id, req.user!.id) as { id: string } | undefined;
  if (existing && Number(assignment.allow_resubmission) !== 1) {
    res.status(409).json({ error: 'You have already submitted and resubmission is disabled.' });
    return;
  }
  const schema = z.object({
    submissionText: z.string().trim().min(2).max(10000),
    attachmentName: z.string().trim().max(200).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter your response or attach your work before submitting.' });
    return;
  }
  const status = isLate ? 'submitted_late' : 'submitted';
  if (existing) {
    db.prepare(`UPDATE assignment_submissions SET submission_text = ?, attachment_name = ?, submitted_at = datetime('now'), is_late = ?, status = ? WHERE id = ?`).run(
      parsed.data.submissionText, parsed.data.attachmentName, isLate ? 1 : 0, status, existing.id
    );
  } else {
    db.prepare(`
      INSERT INTO assignment_submissions (id, assignment_id, student_id, submission_text, attachment_name, is_late, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(newId('subm'), req.params.id, req.user!.id, parsed.data.submissionText, parsed.data.attachmentName, isLate ? 1 : 0, status);
  }
  // Notify teacher
  const nid = newId('ntf');
  db.prepare(`INSERT INTO notifications (id, school_id, user_id, category, title, message, link_section) VALUES (?, ?, ?, 'submission', 'Assignment Submitted', ?, 'assignments')`).run(
    nid, req.user!.school_id, String(assignment.teacher_id), `${req.user!.full_name} submitted ${assignment.title}.`
  );
  res.json({ ok: true, status, message: isLate ? 'Assignment submitted (marked as late).' : 'Assignment submitted successfully.' });
});

assessmentsRouter.get('/assignments/:id/submissions', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const rows = db.prepare(`
    SELECT s.*, u.full_name as student_name, u.identifier_code, a.total_marks, a.title as assignment_title
    FROM assignment_submissions s
    JOIN assignments a ON a.id = s.assignment_id
    JOIN users u ON u.id = s.student_id
    WHERE s.assignment_id = ? AND a.school_id = ?
    ORDER BY s.submitted_at DESC
  `).all(req.params.id, req.user!.school_id);
  res.json({ submissions: rows });
});

assessmentsRouter.post('/submissions/:id/grade', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const sub = db.prepare(`
    SELECT s.*, a.school_id, a.total_marks, a.title FROM assignment_submissions s
    JOIN assignments a ON a.id = s.assignment_id
    WHERE s.id = ?
  `).get(req.params.id) as Record<string, unknown> | undefined;
  if (!sub || sub.school_id !== req.user!.school_id) {
    res.status(404).json({ error: 'Submission not found.' });
    return;
  }
  const schema = z.object({
    marksAwarded: z.number().min(0),
    feedback: z.string().trim().max(2000).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || parsed.data.marksAwarded > Number(sub.total_marks)) {
    res.status(400).json({ error: `Marks must be between 0 and ${sub.total_marks}.` });
    return;
  }
  db.prepare(`
    UPDATE assignment_submissions
    SET marks_awarded = ?, feedback = ?, status = 'graded', graded_by = ?, graded_at = datetime('now')
    WHERE id = ?
  `).run(parsed.data.marksAwarded, parsed.data.feedback, req.user!.id, req.params.id);
  const nid = newId('ntf');
  db.prepare(`INSERT INTO notifications (id, school_id, user_id, category, title, message, link_section) VALUES (?, ?, ?, 'result', 'Assignment Graded', ?, 'assignments')`).run(
    nid, req.user!.school_id, String(sub.student_id), `Your work on "${sub.title}" received ${parsed.data.marksAwarded}/${sub.total_marks}.`
  );
  res.json({ ok: true });
});

// ===== GRADING POLICIES =====
assessmentsRouter.get('/grading-policies', requireAuth, (req, res) => {
  const policies = db.prepare('SELECT * FROM grading_policies WHERE school_id = ? ORDER BY is_active DESC').all(req.user!.school_id) as Array<Record<string, unknown>>;
  res.json({
    policies: policies.map((p) => ({
      ...p,
      grading_scale: JSON.parse(String(p.grading_scale || '[]')),
      assessment_weightings: JSON.parse(String(p.assessment_weightings || '{}')),
    })),
  });
});

assessmentsRouter.post('/grading-policies', requireAuth, requireRole('school_admin'), (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(120),
    assignment: z.number().min(0).max(100),
    test: z.number().min(0).max(100),
    midterm: z.number().min(0).max(100),
    final_exam: z.number().min(0).max(100),
    passMark: z.number().min(0).max(100).default(50),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid grading policy values.' });
    return;
  }
  const sum = parsed.data.assignment + parsed.data.test + parsed.data.midterm + parsed.data.final_exam;
  if (Math.abs(sum - 100) > 0.01) {
    res.status(400).json({ error: `Assessment weightings must sum to exactly 100% (currently ${sum}%).` });
    return;
  }
  db.prepare('UPDATE grading_policies SET is_active = 0 WHERE school_id = ?').run(req.user!.school_id);
  const id = newId('gp');
  db.prepare(`
    INSERT INTO grading_policies (id, school_id, name, grading_scale, assessment_weightings, pass_mark, is_active)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `).run(
    id,
    req.user!.school_id,
    parsed.data.name,
    JSON.stringify([
      { grade: 'A', min: 75, max: 100, remark: 'Excellent' },
      { grade: 'B', min: 65, max: 74, remark: 'Very Good' },
      { grade: 'C', min: 55, max: 64, remark: 'Credit' },
      { grade: 'D', min: 50, max: 54, remark: 'Pass' },
      { grade: 'F', min: 0, max: 49, remark: 'Needs Support' },
    ]),
    JSON.stringify({ assignment: parsed.data.assignment, test: parsed.data.test, midterm: parsed.data.midterm, final_exam: parsed.data.final_exam }),
    parsed.data.passMark
  );
  recordAudit(req.user!, 'grading_policy.updated', 'grading_policy', id, '', parsed.data.name, 'Weightings validated at 100%');
  res.status(201).json({ ok: true, id });
});

// ===== RESULTS APPROVAL WORKFLOW & AUDIT LOGS =====
assessmentsRouter.get('/results', requireAuth, (req, res) => {
  const u = req.user!;
  if (u.role === 'student') {
    const results = db.prepare(`
      SELECT r.*, c.title as subject_name, c.code as subject_code, u.full_name as student_name, u.identifier_code,
             cl.name as class_name
      FROM student_results r
      JOIN courses c ON c.id = r.subject_id
      JOIN users u ON u.id = r.student_id
      LEFT JOIN classes cl ON cl.id = r.class_id
      WHERE r.school_id = ? AND r.student_id = ? AND r.status IN ('published','locked')
      ORDER BY c.title ASC
    `).all(u.school_id, u.id);
    res.json({ results });
    return;
  }
  if (u.role === 'parent') {
    const linked = db.prepare('SELECT student_id FROM parent_student_links WHERE parent_id = ? AND school_id = ?').all(u.id, u.school_id) as Array<{ student_id: string }>;
    const allowedIds = linked.map((l) => l.student_id);
    const reqStudent = req.query.studentId ? String(req.query.studentId) : null;
    const targetId = reqStudent && allowedIds.includes(reqStudent) ? reqStudent : allowedIds[0];
    if (!targetId) {
      res.json({ results: [] });
      return;
    }
    const results = db.prepare(`
      SELECT r.*, c.title as subject_name, c.code as subject_code, u.full_name as student_name, u.identifier_code, cl.name as class_name
      FROM student_results r
      JOIN courses c ON c.id = r.subject_id
      JOIN users u ON u.id = r.student_id
      LEFT JOIN classes cl ON cl.id = r.class_id
      WHERE r.school_id = ? AND r.student_id = ? AND r.status IN ('published','locked')
      ORDER BY c.title ASC
    `).all(u.school_id, targetId);
    res.json({ results });
    return;
  }
  const results = db.prepare(`
    SELECT r.*, c.title as subject_name, c.code as subject_code, u.full_name as student_name, u.identifier_code, cl.name as class_name
    FROM student_results r
    JOIN courses c ON c.id = r.subject_id
    JOIN users u ON u.id = r.student_id
    LEFT JOIN classes cl ON cl.id = r.class_id
    WHERE r.school_id = ?
    ORDER BY r.updated_at DESC
  `).all(u.school_id);
  res.json({ results });
});

assessmentsRouter.post('/results/save', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const schema = z.object({
    id: z.string().optional(),
    studentId: z.string().min(1),
    subjectId: z.string().min(1),
    assignmentScore: z.number().min(0).max(100),
    testScore: z.number().min(0).max(100),
    midtermScore: z.number().min(0).max(100),
    examScore: z.number().min(0).max(100),
    teacherComment: z.string().max(1000).optional().default(''),
    reason: z.string().max(500).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid result score payload.' });
    return;
  }
  const d = parsed.data;
  const total = Math.round((d.assignmentScore + d.testScore + d.midtermScore + d.examScore) * 10) / 10;
  const { grade, remark } = computeGrade(req.user!.school_id!, total);

  if (d.id) {
    const existing = db.prepare('SELECT * FROM student_results WHERE id = ? AND school_id = ?').get(d.id, req.user!.school_id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Result record not found.' });
      return;
    }
    if (existing.status === 'locked') {
      res.status(403).json({ error: 'Locked results cannot be modified.' });
      return;
    }
    if (existing.status === 'published') {
      if (req.user!.role !== 'school_admin') {
        res.status(403).json({ error: 'Only an authorized School Administrator can edit published results.' });
        return;
      }
      if (!d.reason || d.reason.trim().length < 5) {
        res.status(400).json({ error: 'A clear reason (at least 5 characters) is mandatory when modifying published results.' });
        return;
      }
      db.prepare(`
        INSERT INTO result_audit_logs (id, school_id, result_id, changed_by, previous_value, new_value, reason)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        newId('ral'),
        req.user!.school_id,
        d.id,
        req.user!.id,
        JSON.stringify({ total_score: existing.total_score, grade: existing.grade }),
        JSON.stringify({ total_score: total, grade }),
        d.reason
      );
    }
    db.prepare(`
      UPDATE student_results
      SET assignment_score = ?, test_score = ?, midterm_score = ?, exam_score = ?, total_score = ?, grade = ?, remarks = ?, teacher_comment = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(d.assignmentScore, d.testScore, d.midtermScore, d.examScore, total, grade, remark, d.teacherComment, d.id);
    res.json({ ok: true, id: d.id, total, grade, remark });
    return;
  }

  const id = newId('res');
  const student = db.prepare('SELECT class_id FROM users WHERE id = ? AND school_id = ?').get(d.studentId, req.user!.school_id) as { class_id: string | null } | undefined;
  db.prepare(`
    INSERT INTO student_results (id, school_id, student_id, class_id, subject_id, assignment_score, test_score, midterm_score, exam_score, total_score, grade, remarks, teacher_comment, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'marking_in_progress')
  `).run(id, req.user!.school_id, d.studentId, student?.class_id || null, d.subjectId, d.assignmentScore, d.testScore, d.midtermScore, d.examScore, total, grade, remark, d.teacherComment);
  res.status(201).json({ ok: true, id, total, grade, remark });
});

assessmentsRouter.post('/results/:id/transition', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const result = db.prepare('SELECT * FROM student_results WHERE id = ? AND school_id = ?').get(req.params.id, req.user!.school_id) as Record<string, unknown> | undefined;
  if (!result) {
    res.status(404).json({ error: 'Result record not found.' });
    return;
  }
  const target = String(req.body?.status || '');
  const reason = String(req.body?.reason || '').trim();
  const allowedByRole: Record<string, string[]> = {
    teacher: ['marking_in_progress', 'submitted_for_approval'],
    school_admin: ['returned_for_correction', 'approved', 'published', 'locked'],
  };
  if (!allowedByRole[req.user!.role]?.includes(target)) {
    res.status(403).json({ error: 'You are not authorized to set that approval status.' });
    return;
  }

  if (target === 'published') {
    const policy = db.prepare('SELECT assessment_weightings FROM grading_policies WHERE school_id = ? AND is_active = 1 LIMIT 1').get(req.user!.school_id) as { assessment_weightings: string } | undefined;
    if (policy) {
      const w = JSON.parse(policy.assessment_weightings) as Record<string, number>;
      const sum = Object.values(w).reduce((a, b) => a + Number(b || 0), 0);
      if (Math.abs(sum - 100) > 0.01) {
        res.status(400).json({ error: `Cannot publish: active grading policy weightings sum to ${sum}% instead of 100%.` });
        return;
      }
    }
  }

  const prev = String(result.status);
  db.prepare(`
    UPDATE student_results
    SET status = ?,
        approved_by = CASE WHEN ? IN ('approved','published') THEN ? ELSE approved_by END,
        published_at = CASE WHEN ? = 'published' THEN datetime('now') ELSE published_at END,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(target, target, req.user!.id, target, req.params.id);

  db.prepare(`
    INSERT INTO result_audit_logs (id, school_id, result_id, changed_by, previous_value, new_value, reason)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(newId('ral'), req.user!.school_id, req.params.id, req.user!.id, prev, target, reason || `Transitioned to ${target}`);

  if (target === 'published') {
    const nid = newId('ntf');
    db.prepare(`INSERT INTO notifications (id, school_id, user_id, category, title, message, link_section) VALUES (?, ?, ?, 'result', 'Result Published', 'An approved academic result has been published to your portal.', 'results')`).run(nid, req.user!.school_id, String(result.student_id));
  }
  res.json({ ok: true, status: target });
});

assessmentsRouter.get('/results/:id/audit-logs', requireAuth, requireRole('teacher', 'school_admin'), (req, res) => {
  const logs = db.prepare(`
    SELECT l.*, u.full_name as changed_by_name
    FROM result_audit_logs l
    JOIN users u ON u.id = l.changed_by
    WHERE l.result_id = ? AND l.school_id = ?
    ORDER BY l.changed_at DESC
  `).all(req.params.id, req.user!.school_id);
  res.json({ logs });
});

// ===== REPORT CARDS =====
assessmentsRouter.get('/report-cards', requireAuth, (req, res) => {
  const u = req.user!;
  let studentId = u.id;
  if (u.role === 'parent') {
    const linked = db.prepare('SELECT student_id FROM parent_student_links WHERE parent_id = ? AND school_id = ?').all(u.id, u.school_id) as Array<{ student_id: string }>;
    const reqId = req.query.studentId ? String(req.query.studentId) : '';
    studentId = reqId && linked.some((l) => l.student_id === reqId) ? reqId : linked[0]?.student_id || '';
  }
  if (u.role === 'student' || u.role === 'parent') {
    const cards = db.prepare(`
      SELECT rc.*, u.full_name as student_name, u.identifier_code, cl.name as class_name,
             sc.school_name, sc.address as school_address, sc.report_primary_color
      FROM report_cards rc
      JOIN users u ON u.id = rc.student_id
      LEFT JOIN classes cl ON cl.id = u.class_id
      JOIN schools sc ON sc.id = rc.school_id
      WHERE rc.school_id = ? AND rc.student_id = ? AND rc.status = 'published'
      ORDER BY rc.generated_at DESC
    `).all(u.school_id, studentId);
    res.json({ reportCards: cards });
    return;
  }
  const cards = db.prepare(`
    SELECT rc.*, u.full_name as student_name, u.identifier_code, cl.name as class_name,
           sc.school_name, sc.address as school_address, sc.report_primary_color
    FROM report_cards rc
    JOIN users u ON u.id = rc.student_id
    LEFT JOIN classes cl ON cl.id = u.class_id
    JOIN schools sc ON sc.id = rc.school_id
    WHERE rc.school_id = ?
    ORDER BY rc.generated_at DESC
  `).all(u.school_id);
  res.json({ reportCards: cards });
});

assessmentsRouter.post('/report-cards/generate', requireAuth, requireRole('school_admin'), (req, res) => {
  const studentId = String(req.body?.studentId || '');
  const teacherComment = String(req.body?.teacherComment || 'Good academic effort this term.');
  const principalComment = String(req.body?.principalComment || 'Satisfactory conduct and steady progress.');
  const results = db.prepare(`
    SELECT total_score FROM student_results
    WHERE school_id = ? AND student_id = ? AND status IN ('approved','published','locked')
  `).all(req.user!.school_id, studentId) as Array<{ total_score: number }>;
  if (results.length === 0) {
    res.status(400).json({ error: 'No approved or published results found for this student.' });
    return;
  }
  const avg = Math.round((results.reduce((a, b) => a + b.total_score, 0) / results.length) * 10) / 10;
  const { grade } = computeGrade(req.user!.school_id!, avg);
  const att = db.prepare(`
    SELECT COUNT(*) as total, SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) as present,
           SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) as late, SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) as absent
    FROM attendance_records WHERE school_id = ? AND student_id = ?
  `).get(req.user!.school_id, studentId) as { total: number; present: number; late: number; absent: number };
  const attSummary = `${att.present || 0}/${att.total || 0} Present · ${att.late || 0} Late · ${att.absent || 0} Absent`;
  const id = newId('rc');
  db.prepare(`
    INSERT INTO report_cards (id, school_id, student_id, average_score, overall_grade, attendance_summary, teacher_comment, principal_comment, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published')
  `).run(id, req.user!.school_id, studentId, avg, grade, attSummary, teacherComment, principalComment);
  res.status(201).json({ ok: true, id, averageScore: avg, overallGrade: grade });
});
