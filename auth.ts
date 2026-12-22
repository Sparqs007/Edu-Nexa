import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db, newId } from './db.ts';

export type UserRole = 'student' | 'teacher' | 'parent' | 'school_admin' | 'global_admin';

export interface AuthUser {
  id: string;
  school_id: string | null;
  full_name: string;
  email: string;
  phone: string;
  avatar_url: string;
  role: UserRole;
  admin_role_id: string | null;
  identifier_code: string | null;
  department_name: string | null;
  class_id: string | null;
  designation: string | null;
  account_status: string;
  two_factor_enabled: number;
  school_name?: string | null;
  timezone?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      sessionId?: string;
    }
  }
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function createSession(userId: string, twoFactorVerified: boolean, ip = '', ua = ''): { token: string; expiresAt: string; sessionId: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const sessionId = newId('ses');
  const expiresAt = new Date(Date.now() + 24 * 3600_000).toISOString();
  db.prepare(`
    INSERT INTO sessions (id, token_hash, user_id, two_factor_verified, ip_address, user_agent, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(sessionId, tokenHash, userId, twoFactorVerified ? 1 : 0, ip, ua.slice(0, 200), expiresAt);
  return { token, expiresAt, sessionId };
}

export function getUserByToken(rawToken: string | undefined): { user: AuthUser; sessionId: string; twoFactorVerified: boolean } | null {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const row = db.prepare(`
    SELECT s.id as session_id, s.two_factor_verified, s.expires_at, s.revoked_at,
           u.id, u.school_id, u.full_name, u.email, u.phone, u.avatar_url, u.role,
           u.admin_role_id, u.identifier_code, u.department_name, u.class_id, u.designation,
           u.account_status, u.two_factor_enabled,
           sc.school_name, COALESCE(sc.timezone, 'Africa/Lagos') as timezone
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    LEFT JOIN schools sc ON sc.id = u.school_id
    WHERE s.token_hash = ?
  `).get(tokenHash) as Record<string, unknown> | undefined;

  if (!row) return null;
  if (row.revoked_at) return null;
  if (new Date(String(row.expires_at)).getTime() < Date.now()) return null;
  if (row.account_status !== 'active') return null;

  return {
    sessionId: String(row.session_id),
    twoFactorVerified: Number(row.two_factor_verified) === 1,
    user: {
      id: String(row.id),
      school_id: row.school_id ? String(row.school_id) : null,
      full_name: String(row.full_name),
      email: String(row.email),
      phone: String(row.phone || ''),
      avatar_url: String(row.avatar_url || ''),
      role: row.role as UserRole,
      admin_role_id: row.admin_role_id ? String(row.admin_role_id) : null,
      identifier_code: row.identifier_code ? String(row.identifier_code) : null,
      department_name: row.department_name ? String(row.department_name) : null,
      class_id: row.class_id ? String(row.class_id) : null,
      designation: row.designation ? String(row.designation) : null,
      account_status: String(row.account_status),
      two_factor_enabled: Number(row.two_factor_enabled || 0),
      school_name: row.school_name ? String(row.school_name) : null,
      timezone: String(row.timezone || 'Africa/Lagos'),
    },
  };
}

export function extractBearer(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) return header.slice(7).trim();
  return undefined;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  const found = getUserByToken(token);
  if (!found || !found.twoFactorVerified) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.user = found.user;
  req.sessionId = found.sessionId;
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

export function resolveSchoolId(user: AuthUser, querySchoolId?: string): string | null {
  if (user.role === 'global_admin') {
    return querySchoolId || user.school_id || null;
  }
  return user.school_id;
}

export function isFeatureEnabledForSchool(featureName: string, schoolId: string | null): boolean {
  const flag = db.prepare('SELECT enabled, scope, plan_ids, school_ids FROM feature_flags WHERE feature_name = ?').get(featureName) as
    | { enabled: number; scope: string; plan_ids: string; school_ids: string }
    | undefined;
  if (!flag) return true;
  if (!flag.enabled) return false;
  if (flag.scope === 'all' || !schoolId) return true;

  if (flag.scope === 'selected_schools') {
    const ids = JSON.parse(flag.school_ids || '[]') as string[];
    return ids.includes(schoolId);
  }
  if (flag.scope === 'selected_plans') {
    const sub = db.prepare(`SELECT plan_id FROM subscriptions WHERE school_id = ? ORDER BY created_at DESC LIMIT 1`).get(schoolId) as { plan_id: string } | undefined;
    if (!sub) return false;
    const planIds = JSON.parse(flag.plan_ids || '[]') as string[];
    return planIds.includes(sub.plan_id);
  }
  return true;
}

export function recordAudit(
  user: AuthUser | null,
  action: string,
  resourceType: string,
  resourceId: string | null,
  previousValue = '',
  newValue = '',
  reason = '',
  schoolId?: string | null
): void {
  db.prepare(`
    INSERT INTO audit_logs (id, school_id, administrator_id, administrator_name, action, resource_type, resource_id, previous_value, new_value, reason)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newId('aud'),
    schoolId !== undefined ? schoolId : user?.school_id ?? null,
    user?.id ?? null,
    user?.full_name ?? 'System',
    action,
    resourceType,
    resourceId,
    typeof previousValue === 'string' ? previousValue : JSON.stringify(previousValue),
    typeof newValue === 'string' ? newValue : JSON.stringify(newValue),
    reason
  );
}

// Simple in-memory sliding-window rate limiter per IP + bucket
const rateBuckets = new Map<string, number[]>();
export function rateLimit(bucket: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local').split(',')[0].trim();
    const key = `${bucket}:${ip}`;
    const now = Date.now();
    const list = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    list.push(now);
    rateBuckets.set(key, list);
    next();
  };
}
