import { GoogleGenAI } from '@google/genai';
import { db, newId } from './db.ts';
import { isFeatureEnabledForSchool, type AuthUser } from './auth.ts';

function getClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface AiCallOptions {
  user: AuthUser;
  module: string;
  requestType: string;
  prompt: string;
  systemInstruction: string;
  jsonSchema?: Record<string, unknown>;
  conversationId?: string;
}

export interface AiCallResult {
  ok: boolean;
  text?: string;
  json?: unknown;
  conversationId?: string;
  error?: string;
  statusCode?: number;
}

export function checkActiveExamLock(user: AuthUser): boolean {
  if (user.role !== 'student') return false;
  if (user.school_id) {
    const school = db.prepare('SELECT allow_ai_during_exams FROM schools WHERE id = ?').get(user.school_id) as { allow_ai_during_exams: number } | undefined;
    if (school?.allow_ai_during_exams === 1) return false;
  }
  const active = db.prepare(`
    SELECT id FROM assessment_attempts
    WHERE student_id = ? AND status = 'in_progress' AND datetime(expires_at) > datetime('now')
    LIMIT 1
  `).get(user.id) as { id: string } | undefined;
  return Boolean(active);
}

export function getOrCheckQuota(schoolId: string | null): { allowed: boolean; remaining: number; limit: number; consumed: number } {
  if (!schoolId) return { allowed: true, remaining: 99999, limit: 99999, consumed: 0 };
  const row = db.prepare('SELECT usage_limit, usage_consumed FROM ai_usage_limits WHERE school_id = ?').get(schoolId) as
    | { usage_limit: number; usage_consumed: number }
    | undefined;
  if (!row) {
    return { allowed: true, remaining: 100, limit: 100, consumed: 0 };
  }
  return {
    allowed: row.usage_consumed < row.usage_limit,
    remaining: Math.max(0, row.usage_limit - row.usage_consumed),
    limit: row.usage_limit,
    consumed: row.usage_consumed,
  };
}

export async function runCentralAi(opts: AiCallOptions): Promise<AiCallResult> {
  const { user, module, requestType, prompt, systemInstruction, jsonSchema } = opts;
  const started = Date.now();

  if (!isFeatureEnabledForSchool('ai_assistance', user.school_id)) {
    return {
      ok: false,
      statusCode: 403,
      error: 'AI assistance is currently disabled for your institution or subscription plan.',
    };
  }

  // Enforce active examination restriction for students
  if (checkActiveExamLock(user)) {
    db.prepare(`
      INSERT INTO ai_audit_logs (id, school_id, user_id, action, resource_type, resource_id)
      VALUES (?, ?, ?, 'ai.blocked_active_exam', ?, ?)
    `).run(newId('aia'), user.school_id, user.id, module, requestType);
    return {
      ok: false,
      statusCode: 403,
      error: 'AI assistance is restricted while you have an active examination in progress. Submit your assessment to re-enable study help.',
    };
  }

  // Check subscription quota
  const quota = getOrCheckQuota(user.school_id);
  if (!quota.allowed) {
    return {
      ok: false,
      statusCode: 429,
      error: `Your institution has reached its AI usage allowance (${quota.consumed}/${quota.limit}). Ask your administrator to upgrade the plan.`,
    };
  }

  const ai = getClient();
  if (!ai) {
    db.prepare(`
      INSERT INTO ai_requests (id, school_id, user_id, module, request_type, provider, model, usage_amount, estimated_cost, latency_ms, status)
      VALUES (?, ?, ?, ?, ?, 'gemini', 'gemini-helium', 0, 0, ?, 'unavailable')
    `).run(newId('air'), user.school_id, user.id, module, requestType, Date.now() - started);
    return {
      ok: false,
      statusCode: 503,
      error: 'The AI service is temporarily unavailable because GEMINI_API_KEY is not configured. All core EduNexa features remain fully operational.',
    };
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: systemInstruction,
      store: false,
      ...(jsonSchema
        ? {
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: jsonSchema,
            },
          }
        : {}),
    });

    const outputText = (interaction.output_text ?? '').trim();
    const latency = Date.now() - started;
    const reqId = newId('air');

    db.prepare(`
      INSERT INTO ai_requests (id, school_id, user_id, module, request_type, provider, model, usage_amount, estimated_cost, latency_ms, status)
      VALUES (?, ?, ?, ?, ?, 'gemini', 'gemini-helium', 1, 0.002, ?, 'success')
    `).run(reqId, user.school_id, user.id, module, requestType, latency);

    if (user.school_id) {
      db.prepare('UPDATE ai_usage_limits SET usage_consumed = usage_consumed + 1 WHERE school_id = ?').run(user.school_id);
    }

    db.prepare(`
      INSERT INTO ai_audit_logs (id, school_id, user_id, action, resource_type, resource_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(newId('aia'), user.school_id, user.id, `ai.${requestType}`, module, reqId);

    let conversationId = opts.conversationId;
    if (requestType === 'assistant_chat') {
      if (!conversationId) {
        conversationId = newId('aic');
        const title = prompt.slice(0, 60) || 'Conversation';
        db.prepare(`
          INSERT INTO ai_conversations (id, school_id, user_id, module, title)
          VALUES (?, ?, ?, ?, ?)
        `).run(conversationId, user.school_id, user.id, module, title);
      } else {
        // Verify ownership
        const own = db.prepare('SELECT id FROM ai_conversations WHERE id = ? AND user_id = ?').get(conversationId, user.id);
        if (!own) {
          conversationId = newId('aic');
          db.prepare(`
            INSERT INTO ai_conversations (id, school_id, user_id, module, title)
            VALUES (?, ?, ?, ?, ?)
          `).run(conversationId, user.school_id, user.id, module, prompt.slice(0, 60) || 'Conversation');
        } else {
          db.prepare(`UPDATE ai_conversations SET updated_at = datetime('now') WHERE id = ?`).run(conversationId);
        }
      }

      db.prepare(`INSERT INTO ai_messages (id, conversation_id, sender_type, message) VALUES (?, ?, 'user', ?)`).run(newId('aim'), conversationId, prompt);
      db.prepare(`INSERT INTO ai_messages (id, conversation_id, sender_type, message) VALUES (?, ?, 'assistant', ?)`).run(newId('aim'), conversationId, outputText);
    }

    if (jsonSchema) {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(outputText);
      } catch {
        parsed = null;
      }
      if (['generate_questions', 'generate_assignment', 'report_card_comments'].includes(requestType)) {
        db.prepare(`
          INSERT INTO ai_generated_content (id, school_id, created_by, content_type, content, approval_status)
          VALUES (?, ?, ?, ?, ?, 'draft')
        `).run(newId('aig'), user.school_id, user.id, requestType, outputText);
      }
      return { ok: true, text: outputText, json: parsed, conversationId };
    }

    return { ok: true, text: outputText, conversationId };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upstream AI error';
    db.prepare(`
      INSERT INTO ai_requests (id, school_id, user_id, module, request_type, provider, model, usage_amount, estimated_cost, latency_ms, status)
      VALUES (?, ?, ?, ?, ?, 'gemini', 'gemini-helium', 0, 0, ?, 'failed')
    `).run(newId('air'), user.school_id, user.id, module, requestType, Date.now() - started);
    return {
      ok: false,
      statusCode: 502,
      error: `AI request could not be completed (${message}). Core platform features remain available.`,
    };
  }
}

export function buildAuthorizedContext(user: AuthUser, module: string): string {
  const parts: string[] = [
    `User Role: ${user.role}`,
    `User Name: ${user.full_name}`,
    `School: ${user.school_name || 'EduNexa Platform'}`,
    `Active Module: ${module}`,
  ];

  if (user.role === 'student' && user.school_id) {
    const results = db.prepare(`
      SELECT c.title, r.total_score, r.grade, r.status
      FROM student_results r
      JOIN courses c ON c.id = r.subject_id
      WHERE r.student_id = ? AND r.school_id = ? AND r.status IN ('published','locked')
    `).all(user.id, user.school_id) as Array<{ title: string; total_score: number; grade: string }>;
    if (results.length > 0) {
      parts.push(`Published student scores: ${results.map((r) => `${r.title}: ${r.total_score}% (${r.grade})`).join('; ')}`);
    }
    const assignments = db.prepare(`
      SELECT a.title, a.deadline FROM assignments a
      JOIN course_enrollments e ON e.course_id = a.course_id
      WHERE e.student_id = ? AND a.school_id = ? AND a.status = 'published'
    `).all(user.id, user.school_id) as Array<{ title: string; deadline: string }>;
    if (assignments.length > 0) {
      parts.push(`Active assignments: ${assignments.map((a) => `${a.title} (due ${a.deadline.slice(0, 10)})`).join('; ')}`);
    }
    parts.push('STRICT RULE: Never provide answers to active exams, restricted tests, or expose answer keys.');
  }

  if (user.role === 'parent' && user.school_id) {
    const kids = db.prepare(`
      SELECT u.id, u.full_name FROM parent_student_links l
      JOIN users u ON u.id = l.student_id
      WHERE l.parent_id = ? AND l.school_id = ?
    `).all(user.id, user.school_id) as Array<{ id: string; full_name: string }>;
    for (const k of kids) {
      const res = db.prepare(`
        SELECT c.title, r.total_score, r.grade FROM student_results r
        JOIN courses c ON c.id = r.subject_id
        WHERE r.student_id = ? AND r.school_id = ? AND r.status IN ('published','locked')
      `).all(k.id, user.school_id) as Array<{ title: string; total_score: number; grade: string }>;
      const fees = db.prepare(`
        SELECT COALESCE(SUM(amount_due - amount_paid), 0) as balance FROM student_fees
        WHERE student_id = ? AND school_id = ?
      `).get(k.id, user.school_id) as { balance: number };
      parts.push(`Linked child ${k.full_name}: results [${res.map((r) => `${r.title} ${r.total_score}% ${r.grade}`).join(', ')}], outstanding fee balance NGN ${fees.balance}.`);
    }
    parts.push('STRICT RULE: Only discuss the linked child records above.');
  }

  if (user.role === 'teacher' && user.school_id) {
    const courses = db.prepare('SELECT title, code FROM courses WHERE teacher_id = ? AND school_id = ?').all(user.id, user.school_id) as Array<{ title: string; code: string }>;
    parts.push(`Assigned courses: ${courses.map((c) => `${c.title} (${c.code})`).join(', ')}`);
    parts.push('All generated exams, assignments, and grades must remain drafts for teacher review and approval.');
  }

  if (user.role === 'school_admin' && user.school_id) {
    const stats = db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM users WHERE school_id = ? AND role = 'student') as students,
        (SELECT COUNT(*) FROM users WHERE school_id = ? AND role = 'teacher') as teachers,
        (SELECT COALESCE(AVG(total_score), 0) FROM student_results WHERE school_id = ? AND status IN ('published','locked')) as avg_score,
        (SELECT COALESCE(SUM(amount_due - amount_paid), 0) FROM student_fees WHERE school_id = ?) as fee_balance
    `).get(user.school_id, user.school_id, user.school_id, user.school_id) as { students: number; teachers: number; avg_score: number; fee_balance: number };
    parts.push(`Authorized school metrics: ${stats.students} students, ${stats.teachers} teachers, average published score ${stats.avg_score.toFixed(1)}%, outstanding fees NGN ${stats.fee_balance}.`);
    parts.push('Always present suggestions as drafts for administrator approval.');
  }

  if (user.role === 'global_admin') {
    const stats = db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM schools) as total_schools,
        (SELECT COUNT(*) FROM schools WHERE status = 'active') as active_schools,
        (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE payment_status = 'successful') as total_revenue,
        (SELECT COUNT(*) FROM support_tickets WHERE status IN ('open','in_progress')) as open_tickets
    `).get() as { total_schools: number; active_schools: number; total_revenue: number; open_tickets: number };
    parts.push(`Actual platform metrics (verified DB): ${stats.total_schools} total schools (${stats.active_schools} active), verified revenue NGN ${stats.total_revenue}, ${stats.open_tickets} open support tickets.`);
    parts.push('Clearly distinguish actual verified figures from forecasts or projections.');
  }

  return parts.join('\n');
}
