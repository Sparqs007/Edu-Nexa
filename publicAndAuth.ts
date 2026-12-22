import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db, hashPassword, newId, verifyPassword } from '../db.ts';
import { createSession, extractBearer, getUserByToken, rateLimit, recordAudit, requireAuth } from '../auth.ts';

export const publicAndAuthRouter = Router();

// ===== PUBLIC ROUTES =====
publicAndAuthRouter.get('/public/plans', (_req, res) => {
  const plans = db.prepare(`SELECT * FROM subscription_plans WHERE status = 'active' ORDER BY monthly_price ASC`).all();
  res.json({
    plans: (plans as Array<Record<string, unknown>>).map((p) => ({
      ...p,
      feature_configuration: JSON.parse(String(p.feature_configuration || '{}')),
    })),
  });
});

publicAndAuthRouter.get('/public/stats', (_req, res) => {
  const stats = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM schools WHERE status IN ('active','trial')) as schools_count,
      (SELECT COUNT(*) FROM courses WHERE status = 'active') as courses_count,
      (SELECT COUNT(*) FROM live_classes) as live_classes_count,
      (SELECT COUNT(*) FROM assessments WHERE status != 'archived') as assessments_count
  `).get();
  res.json({ stats });
});

publicAndAuthRouter.post('/public/contact', rateLimit('contact', 10, 60_000), (req, res) => {
  // Honeypot spam protection
  if (req.body && req.body.website) {
    res.json({ ok: true, message: 'Thank you for contacting EduNexa.' });
    return;
  }
  const schema = z.object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(150),
    institutionName: z.string().trim().max(150).optional().default(''),
    category: z.string().trim().min(2).max(60).optional().default('General'),
    message: z.string().trim().min(10).max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required fields with valid information.' });
    return;
  }
  const id = newId('enq');
  db.prepare(`
    INSERT INTO contact_enquiries (id, full_name, email, institution_name, category, message)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, parsed.data.fullName, parsed.data.email, parsed.data.institutionName, parsed.data.category, parsed.data.message);
  res.status(201).json({ ok: true, id, message: 'Your enquiry has been submitted. Our team will respond shortly.' });
});

publicAndAuthRouter.post('/public/newsletter', rateLimit('newsletter', 10, 60_000), (req, res) => {
  const parsed = z.object({ email: z.string().trim().email() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  db.prepare(`INSERT OR IGNORE INTO newsletter_subscribers (id, email) VALUES (?, ?)`).run(newId('nws'), parsed.data.email.toLowerCase());
  res.json({ ok: true, message: 'Subscribed to EduNexa updates.' });
});

publicAndAuthRouter.post('/public/register-school', rateLimit('reg_school', 5, 60_000), (req, res) => {
  const schema = z.object({
    schoolName: z.string().trim().min(3).max(160),
    institutionType: z.string().trim().min(2).max(80),
    schoolEmail: z.string().trim().email(),
    phone: z.string().trim().min(6).max(40),
    address: z.string().trim().min(4).max(250),
    state: z.string().trim().min(2).max(80).optional().default('Lagos'),
    country: z.string().trim().min(2).max(80).optional().default('Nigeria'),
    timezone: z.string().trim().min(2).max(80).optional().default('Africa/Lagos'),
    adminName: z.string().trim().min(2).max(120),
    adminEmail: z.string().trim().email(),
    adminPassword: z.string().min(8).max(100),
    planId: z.string().trim().default('plan_trial'),
    promoCode: z.string().trim().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please check your institution details and ensure password is at least 8 characters.' });
    return;
  }
  const d = parsed.data;
  const dupSchool = db.prepare('SELECT id FROM schools WHERE LOWER(email) = LOWER(?)').get(d.schoolEmail);
  if (dupSchool) {
    res.status(409).json({ error: 'An institution with this email is already registered.' });
    return;
  }
  const dupUser = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(d.adminEmail);
  if (dupUser) {
    res.status(409).json({ error: 'An account with this administrator email already exists.' });
    return;
  }

  const plan = db.prepare('SELECT * FROM subscription_plans WHERE id = ? AND status = ?').get(d.planId, 'active') as
    | { id: string; ai_quota_limit: number; monthly_price: number; trial_duration_days: number }
    | undefined;
  const chosenPlan = plan || (db.prepare('SELECT * FROM subscription_plans WHERE id = ?').get('plan_trial') as { id: string; ai_quota_limit: number; monthly_price: number; trial_duration_days: number });

  let discount = 0;
  if (d.promoCode) {
    const promo = db.prepare(`
      SELECT * FROM promotions WHERE UPPER(code) = UPPER(?) AND status = 'active'
      AND date(start_date) <= date('now') AND date(expiry_date) >= date('now')
      AND usage_count < usage_limit
    `).get(d.promoCode) as { id: string; discount_type: string; discount_value: number } | undefined;
    if (promo) {
      discount = promo.discount_type === 'percentage' ? (chosenPlan.monthly_price * promo.discount_value) / 100 : promo.discount_value;
      db.prepare('UPDATE promotions SET usage_count = usage_count + 1 WHERE id = ?').run(promo.id);
    }
  }

  const schoolId = newId('sch');
  const adminId = newId('usr');
  const subId = newId('sub');
  const nowDate = new Date();
  const isTrial = chosenPlan.id === 'plan_trial';
  const expiry = new Date(nowDate.getTime() + (isTrial ? 14 : 30) * 86400_000).toISOString().slice(0, 10);

  db.prepare(`
    INSERT INTO schools (id, school_name, institution_type, email, phone, address, state, country, timezone, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(schoolId, d.schoolName, d.institutionType, d.schoolEmail.toLowerCase(), d.phone, d.address, d.state, d.country, d.timezone, isTrial ? 'trial' : 'pending_verification');

  db.prepare(`
    INSERT INTO users (id, school_id, full_name, email, password_hash, phone, role, identifier_code, designation, account_status)
    VALUES (?, ?, ?, ?, ?, ?, 'school_admin', ?, 'School Administrator', 'active')
  `).run(adminId, schoolId, d.adminName, d.adminEmail.toLowerCase(), hashPassword(d.adminPassword), d.phone, `ADM-${crypto.randomInt(1000, 9999)}`);

  db.prepare(`
    INSERT INTO subscriptions (id, school_id, plan_id, billing_cycle, start_date, expiry_date, renewal_date, payment_status, subscription_status, price_locked)
    VALUES (?, ?, ?, 'monthly', ?, ?, ?, ?, ?, ?)
  `).run(subId, schoolId, chosenPlan.id, nowDate.toISOString().slice(0, 10), expiry, expiry, isTrial ? 'trial' : 'pending', isTrial ? 'trial' : 'pending', Math.max(0, chosenPlan.monthly_price - discount));

  db.prepare(`
    INSERT INTO ai_usage_limits (id, school_id, subscription_plan_id, usage_limit, usage_consumed, reset_date)
    VALUES (?, ?, ?, ?, 0, ?)
  `).run(newId('ail'), schoolId, chosenPlan.id, chosenPlan.ai_quota_limit, expiry);

  db.prepare(`
    INSERT INTO academic_sessions (id, school_id, name, start_date, end_date, is_active, status)
    VALUES (?, ?, '2026/2027', '2026-09-01', '2027-07-31', 1, 'active')
  `).run(newId('ses'), schoolId);

  db.prepare(`
    INSERT INTO grading_policies (id, school_id, name, grading_scale, assessment_weightings, pass_mark, is_active)
    VALUES (?, ?, 'Default Policy', ?, ?, 50, 1)
  `).run(
    newId('gp'),
    schoolId,
    JSON.stringify([
      { grade: 'A', min: 75, max: 100, remark: 'Excellent' },
      { grade: 'B', min: 65, max: 74, remark: 'Very Good' },
      { grade: 'C', min: 55, max: 64, remark: 'Credit' },
      { grade: 'D', min: 50, max: 54, remark: 'Pass' },
      { grade: 'F', min: 0, max: 49, remark: 'Needs Support' },
    ]),
    JSON.stringify({ assignment: 10, test: 20, midterm: 20, final_exam: 50 })
  );

  recordAudit(null, 'school.registered', 'school', schoolId, '', d.schoolName, isTrial ? '14-day trial activated' : 'Awaiting verification & payment', schoolId);

  res.status(201).json({
    ok: true,
    schoolId,
    status: isTrial ? 'trial' : 'pending_verification',
    message: isTrial
      ? 'Institution registered on a 14-day trial. You can now sign in with your administrator email.'
      : 'Institution registration received. Your account is pending verification and payment confirmation.',
  });
});

// ===== AUTH ROUTES =====
publicAndAuthRouter.post('/auth/login', rateLimit('login', 25, 60_000), (req, res) => {
  const schema = z.object({
    email: z.string().trim().email(),
    password: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Incorrect email or password.' });
    return;
  }

  const user = db.prepare(`
    SELECT u.*, sc.school_name, COALESCE(sc.timezone, 'Africa/Lagos') as timezone
    FROM users u
    LEFT JOIN schools sc ON sc.id = u.school_id
    WHERE LOWER(u.email) = LOWER(?)
  `).get(parsed.data.email) as Record<string, unknown> | undefined;

  if (!user) {
    res.status(401).json({ error: 'Incorrect email or password.' });
    return;
  }

  if (user.account_status !== 'active') {
    res.status(403).json({
      error: `This account is currently ${user.account_status}. Please contact your school administrator or support@edunexa.edu.`,
    });
    return;
  }

  if (user.locked_until && new Date(String(user.locked_until)).getTime() > Date.now()) {
    res.status(423).json({
      error: String(user.lock_reason || 'Account temporarily locked after repeated failed sign-in attempts. Please wait 15 minutes or contact support@edunexa.edu.'),
    });
    return;
  }

  const ok = verifyPassword(parsed.data.password, String(user.password_hash));
  if (!ok) {
    const nextAttempts = Number(user.failed_login_attempts || 0) + 1;
    if (nextAttempts >= 5) {
      const lockUntil = new Date(Date.now() + 15 * 60_000).toISOString();
      const reason = 'Account temporarily locked after 5 failed sign-in attempts. Try again in 15 minutes or contact support@edunexa.edu.';
      db.prepare('UPDATE users SET failed_login_attempts = ?, locked_until = ?, lock_reason = ? WHERE id = ?').run(nextAttempts, lockUntil, reason, String(user.id));
      res.status(423).json({ error: reason });
      return;
    }
    db.prepare('UPDATE users SET failed_login_attempts = ? WHERE id = ?').run(nextAttempts, String(user.id));
    res.status(401).json({ error: 'Incorrect email or password.' });
    return;
  }

  // Successful credentials check
  db.prepare(`UPDATE users SET failed_login_attempts = 0, locked_until = NULL, lock_reason = NULL, last_login = datetime('now') WHERE id = ?`).run(String(user.id));

  const requires2fa = user.role === 'global_admin' && Number(user.two_factor_enabled) === 1;
  const session = createSession(String(user.id), !requires2fa, String(req.ip || ''), String(req.headers['user-agent'] || ''));

  const safeUser = {
    id: String(user.id),
    school_id: user.school_id ? String(user.school_id) : null,
    full_name: String(user.full_name),
    email: String(user.email),
    phone: String(user.phone || ''),
    avatar_url: String(user.avatar_url || ''),
    role: String(user.role),
    identifier_code: user.identifier_code ? String(user.identifier_code) : null,
    department_name: user.department_name ? String(user.department_name) : null,
    class_id: user.class_id ? String(user.class_id) : null,
    designation: user.designation ? String(user.designation) : null,
    school_name: user.school_name ? String(user.school_name) : null,
    timezone: String(user.timezone || 'Africa/Lagos'),
  };

  if (requires2fa) {
    res.json({
      requires2fa: true,
      pendingToken: session.token,
      message: 'Enter your 6-digit authenticator verification code to continue.',
    });
    return;
  }

  recordAudit(safeUser as never, 'auth.login', 'user', safeUser.id, '', 'Signed in', 'Password verified', safeUser.school_id);
  res.json({
    token: session.token,
    expiresAt: session.expiresAt,
    user: safeUser,
  });
});

publicAndAuthRouter.post('/auth/verify-2fa', rateLimit('login_2fa', 15, 60_000), (req, res) => {
  const schema = z.object({
    pendingToken: z.string().min(10),
    code: z.string().trim().length(6),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid 6-digit verification code.' });
    return;
  }
  const found = getUserByToken(parsed.data.pendingToken);
  if (!found) {
    res.status(401).json({ error: 'Verification session expired. Please sign in again.' });
    return;
  }
  const row = db.prepare('SELECT two_factor_secret FROM users WHERE id = ?').get(found.user.id) as { two_factor_secret: string } | undefined;
  const expected = row?.two_factor_secret || '';
  if (!expected || parsed.data.code !== expected) {
    res.status(401).json({ error: 'Invalid two-factor authentication code.' });
    return;
  }
  db.prepare('UPDATE sessions SET two_factor_verified = 1 WHERE id = ?').run(found.sessionId);
  recordAudit(found.user, 'auth.global_admin_2fa_verified', 'user', found.user.id, '', 'Verified', '2FA code matched', null);
  res.json({
    token: parsed.data.pendingToken,
    user: found.user,
  });
});

publicAndAuthRouter.post('/auth/register', rateLimit('register', 10, 60_000), (req, res) => {
  const schema = z.object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email(),
    password: z.string().min(8).max(100),
    phone: z.string().trim().max(40).optional().default(''),
    role: z.enum(['student', 'teacher', 'parent']),
    schoolId: z.string().trim().optional().default('sch_apex'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all fields (password must be at least 8 characters).' });
    return;
  }
  const dup = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(parsed.data.email);
  if (dup) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const school = db.prepare('SELECT id, school_name FROM schools WHERE id = ?').get(parsed.data.schoolId) as { id: string; school_name: string } | undefined;
  if (!school) {
    res.status(400).json({ error: 'Selected institution was not found.' });
    return;
  }
  const id = newId('usr');
  const codePrefix = parsed.data.role === 'student' ? 'STD' : parsed.data.role === 'teacher' ? 'STF' : 'PAR';
  db.prepare(`
    INSERT INTO users (id, school_id, full_name, email, password_hash, phone, role, identifier_code, account_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')
  `).run(id, school.id, parsed.data.fullName, parsed.data.email.toLowerCase(), hashPassword(parsed.data.password), parsed.data.phone, parsed.data.role, `${codePrefix}-2026-${crypto.randomInt(100, 999)}`);

  // If student, enroll in default active courses for that school so portal feels immediately live
  if (parsed.data.role === 'student') {
    const courses = db.prepare(`SELECT id FROM courses WHERE school_id = ? AND status = 'active' LIMIT 3`).all(school.id) as Array<{ id: string }>;
    for (const c of courses) {
      db.prepare(`INSERT OR IGNORE INTO course_enrollments (id, school_id, course_id, student_id, progress_percent) VALUES (?, ?, ?, ?, 0)`).run(newId('enr'), school.id, c.id, id);
    }
  }

  const session = createSession(id, true, String(req.ip || ''), String(req.headers['user-agent'] || ''));
  const userObj = db.prepare(`SELECT id, school_id, full_name, email, phone, role, identifier_code, account_status FROM users WHERE id = ?`).get(id) as Record<string, unknown>;
  res.status(201).json({
    token: session.token,
    user: { ...userObj, school_name: school.school_name, timezone: 'Africa/Lagos' },
  });
});

publicAndAuthRouter.post('/auth/forgot-password', rateLimit('forgot', 10, 60_000), (req, res) => {
  const parsed = z.object({ email: z.string().trim().email() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const user = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(parsed.data.email) as { id: string } | undefined;
  if (user) {
    const token = crypto.randomBytes(20).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expires = new Date(Date.now() + 3600_000).toISOString();
    db.prepare('INSERT INTO password_resets (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)').run(newId('pwr'), user.id, tokenHash, expires);
  }
  res.json({ ok: true, message: 'If an account matches that email, password reset instructions have been sent.' });
});

publicAndAuthRouter.post('/auth/logout', (req, res) => {
  const raw = extractBearer(req);
  if (raw) {
    const tokenHash = crypto.createHash('sha256').update(raw).digest('hex');
    db.prepare(`UPDATE sessions SET revoked_at = datetime('now') WHERE token_hash = ?`).run(tokenHash);
  }
  res.json({ ok: true });
});

publicAndAuthRouter.get('/auth/me', requireAuth, (req, res) => {
  const school = req.user!.school_id
    ? db.prepare(`
        SELECT s.*, sub.expiry_date, sub.subscription_status, p.name as plan_name, p.student_limit, p.teacher_limit, p.storage_limit, p.ai_quota_limit
        FROM schools s
        LEFT JOIN subscriptions sub ON sub.school_id = s.id
        LEFT JOIN subscription_plans p ON p.id = sub.plan_id
        WHERE s.id = ?
        ORDER BY sub.created_at DESC LIMIT 1
      `).get(req.user!.school_id)
    : null;
  const activeSession = req.user!.school_id
    ? db.prepare(`SELECT name FROM academic_sessions WHERE school_id = ? AND is_active = 1 LIMIT 1`).get(req.user!.school_id)
    : null;
  res.json({ user: req.user, school, activeSession });
});

publicAndAuthRouter.put('/auth/profile', requireAuth, (req, res) => {
  const schema = z.object({
    fullName: z.string().trim().min(2).max(120),
    phone: z.string().trim().max(40).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide valid profile details.' });
    return;
  }
  db.prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?').run(parsed.data.fullName, parsed.data.phone, req.user!.id);
  res.json({ ok: true, message: 'Profile updated successfully.' });
});

publicAndAuthRouter.put('/auth/change-password', requireAuth, (req, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string };
  if (!verifyPassword(parsed.data.currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(parsed.data.newPassword), req.user!.id);
  res.json({ ok: true, message: 'Password updated successfully.' });
});

publicAndAuthRouter.get('/public/schools-list', (_req, res) => {
  const schools = db.prepare(`SELECT id, school_name, institution_type FROM schools WHERE status IN ('active','trial') ORDER BY school_name ASC`).all();
  res.json({ schools });
});
