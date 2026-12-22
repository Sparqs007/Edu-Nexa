import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { BrandLogo } from './ui';
import { api, setAuthToken } from '../lib/api';
import type { UserProfile } from '../types';

const DEMO_ACCOUNTS = [
  { label: 'Student', email: 'student@apexscholars.edu', hint: 'Apex Scholars Academy · SS2 Gold' },
  { label: 'Teacher', email: 'teacher@apexscholars.edu', hint: 'Mrs. Chidinma Eze · Financial Accounting' },
  { label: 'Parent', email: 'parent@apexscholars.edu', hint: 'Engr. Folake Ogunleye · Linked Student' },
  { label: 'School Admin', email: 'admin@apexscholars.edu', hint: 'Dr. Babatunde Adeyemi · Principal' },
  { label: 'Global Admin', email: 'global@edunexa.edu', hint: 'Platform Owner · 2FA Code: 482910' },
];

export function AuthPage({
  initialMode = 'login',
  onBackHome,
  onAuthenticated,
}: {
  initialMode?: 'login' | 'register';
  onBackHome: () => void;
  onAuthenticated: (user: UserProfile, token: string) => void;
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | '2fa'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'student' | 'teacher' | 'parent'>('student');
  const [schoolId, setSchoolId] = useState('sch_apex');
  const [schools, setSchools] = useState<Array<{ id: string; school_name: string }>>([]);
  const [pendingToken, setPendingToken] = useState('');
  const [twoFaCode, setTwoFaCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    api<{ schools: Array<{ id: string; school_name: string }> }>('/public/schools-list')
      .then((res) => setSchools(res.schools || []))
      .catch(() => {});
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await api<{
        requires2fa?: boolean;
        pendingToken?: string;
        token?: string;
        user?: UserProfile;
        message?: string;
      }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (res.requires2fa && res.pendingToken) {
        setPendingToken(res.pendingToken);
        setInfo(res.message || 'Enter your 6-digit two-factor authentication code.');
        setMode('2fa');
        return;
      }
      if (res.token && res.user) {
        setAuthToken(res.token);
        onAuthenticated(res.user, res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect email or password.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api<{ token: string; user: UserProfile }>('/auth/verify-2fa', {
        method: 'POST',
        body: JSON.stringify({ pendingToken, code: twoFaCode }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api<{ token: string; user: UserProfile }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, password, phone, role, schoolId }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setInfo(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initiate reset.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-5xl rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden grid lg:grid-cols-12">
        {/* Left Branding Panel */}
        <div className="lg:col-span-5 relative bg-blue-700 text-white p-8 flex flex-col justify-between min-h-[260px]">
          <img
            src="/src/assets/images/edunexa_login_campus_1797934100958.jpg"
            alt="Students collaborating on EduNexa"
            className="absolute inset-0 h-full w-full object-cover opacity-25"
            referrerPolicy="no-referrer"
          />
          <div className="relative z-10">
            <div className="inline-block rounded-lg bg-white px-3 py-1.5">
              <BrandLogo className="h-8" onClick={onBackHome} />
            </div>
            <h1 className="mt-8 text-2xl font-bold leading-snug">One Platform. Smarter Learning. Better School Management.</h1>
            <p className="mt-3 text-sm text-blue-100 leading-relaxed">
              Sign in securely to access your role-specific dashboard with strict institutional isolation.
            </p>
          </div>
          <div className="relative z-10 mt-8 pt-6 border-t border-white/20 text-xs text-blue-100 space-y-1.5">
            <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 shrink-0" /><span>Server-verified authentication & session protection</span></div>
            <div className="flex items-center gap-2"><Lock className="h-4 w-4 shrink-0" /><span>Two-factor authentication required for Global Admin</span></div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-7 p-8 sm:p-10">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-6"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to EduNexa website
          </button>

          {error && (
            <div className="mb-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-800">
              {info}
            </div>
          )}

          {mode === 'login' && (
            <div>
              <h2 className="text-2xl font-bold text-slate-900">Sign in to EduNexa</h2>
              <p className="mt-1 text-sm text-slate-500">Enter your institutional email and password.</p>
              <form onSubmit={handleLogin} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    placeholder="you@school.edu"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">Password</label>
                    <button type="button" onClick={() => { setError(''); setInfo(''); setMode('forgot'); }} className="text-xs font-medium text-blue-600 hover:underline">
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      required
                      type={showPw ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                    >
                      {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {loading ? 'Signing In...' : 'Sign In'}
                </button>
              </form>

              <p className="mt-5 text-center text-xs text-slate-600">
                New to EduNexa?{' '}
                <button type="button" onClick={() => { setError(''); setInfo(''); setMode('register'); }} className="font-semibold text-blue-600 hover:underline">
                  Create an account
                </button>
              </p>

              {/* Seeded Role Quick-Fill for Preview Evaluation */}
              <div className="mt-7 pt-5 border-t border-slate-200">
                <p className="text-xs font-semibold text-slate-500 mb-2.5">Preview Portals (password: <span className="font-mono text-slate-800">EduNexa2026!</span>)</p>
                <div className="grid sm:grid-cols-2 gap-2">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      onClick={() => { setEmail(acc.email); setPassword('EduNexa2026!'); setError(''); }}
                      className="text-left rounded-lg border border-slate-200 px-3 py-2 hover:border-blue-400 hover:bg-blue-50/40 transition-colors"
                    >
                      <p className="text-xs font-semibold text-slate-900">{acc.label}</p>
                      <p className="text-[11px] text-slate-500 truncate">{acc.hint}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {mode === '2fa' && (
            <div>
              <h2 className="text-2xl font-bold text-slate-900">Two-Factor Verification</h2>
              <p className="mt-1 text-sm text-slate-500">Global Administrator access requires a 6-digit authentication code.</p>
              <form onSubmit={handleVerify2fa} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">6-Digit Code</label>
                  <input
                    required
                    maxLength={6}
                    type="text"
                    value={twoFaCode}
                    onChange={(e) => setTwoFaCode(e.target.value.replace(/\D/g, ''))}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-center font-mono text-xl tracking-[0.4em] focus:border-blue-600 focus:outline-none"
                    placeholder="482910"
                  />
                  <p className="mt-1.5 text-xs text-slate-500">Seeded preview authenticator code: <span className="font-mono font-semibold text-slate-800">482910</span></p>
                </div>
                <button type="submit" disabled={loading || twoFaCode.length !== 6} className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
                  {loading ? 'Verifying...' : 'Verify & Open Global Admin'}
                </button>
                <button type="button" onClick={() => setMode('login')} className="w-full text-xs text-slate-600 hover:underline">
                  Back to Sign In
                </button>
              </form>
            </div>
          )}

          {mode === 'register' && (
            <div>
              <h2 className="text-2xl font-bold text-slate-900">Create an account</h2>
              <p className="mt-1 text-sm text-slate-500">Select your role and institution to join EduNexa.</p>
              <form onSubmit={handleRegister} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Account Role</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['student', 'teacher', 'parent'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRole(r)}
                        className={`rounded-lg border py-2 text-xs font-semibold capitalize ${role === r ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-300 text-slate-700'}`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Institution</label>
                  <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm bg-white">
                    {(schools.length ? schools : [{ id: 'sch_apex', school_name: 'Apex Scholars Academy' }]).map((s) => (
                      <option key={s.id} value={s.id}>{s.school_name}</option>
                    ))}
                  </select>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
                    <input required type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Phone</label>
                    <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                  <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password (min 8 chars)</label>
                  <input required minLength={8} type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <button type="submit" disabled={loading} className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
                  {loading ? 'Creating Account...' : 'Create Account'}
                </button>
              </form>
              <p className="mt-4 text-center text-xs text-slate-600">
                Already have an account?{' '}
                <button type="button" onClick={() => setMode('login')} className="font-semibold text-blue-600 hover:underline">Sign In</button>
              </p>
            </div>
          )}

          {mode === 'forgot' && (
            <div>
              <h2 className="text-2xl font-bold text-slate-900">Reset your password</h2>
              <p className="mt-1 text-sm text-slate-500">Enter your email address and we will send recovery instructions.</p>
              <form onSubmit={handleForgot} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                  <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm" />
                </div>
                <button type="submit" disabled={loading} className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
                  {loading ? 'Sending...' : 'Send Reset Link'}
                </button>
                <button type="button" onClick={() => setMode('login')} className="w-full text-xs text-slate-600 hover:underline">
                  Back to Sign In
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
