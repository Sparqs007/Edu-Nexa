import { useCallback, useEffect, useState } from 'react';
import { PublicSite } from './components/PublicSite';
import { AuthPage } from './components/AuthPage';
import { AiAssistantWidget } from './components/AiAssistantWidget';
import { ToastBanner } from './components/ui';
import { StudentDashboard } from './components/dashboards/StudentDashboard';
import { TeacherDashboard } from './components/dashboards/TeacherDashboard';
import { ParentDashboard } from './components/dashboards/ParentDashboard';
import { SchoolAdminDashboard } from './components/dashboards/SchoolAdminDashboard';
import { GlobalAdminDashboard } from './components/dashboards/GlobalAdminDashboard';
import { api, setAuthToken } from './lib/api';
import type { UserProfile } from './types';

type View = 'public' | 'auth' | 'dashboard';
type ToastState = { type: 'success' | 'error' | 'info'; text: string } | null;

export default function App() {
  const [view, setView] = useState<View>('public');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeModule, setActiveModule] = useState<string>('overview');
  const [toast, setToast] = useState<ToastState>(null);

  const showToast = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleOpenLogin = useCallback((mode: 'login' | 'register' = 'login') => {
    document.documentElement.classList.remove('dark');
    setAuthMode(mode);
    setView('auth');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleBackHome = useCallback(() => {
    document.documentElement.classList.remove('dark');
    setView('public');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleAuthenticated = useCallback(
    (nextUser: UserProfile, token: string) => {
      document.documentElement.classList.remove('dark');
      setAuthToken(token);
      setUser(nextUser);
      setActiveModule('overview');
      setView('dashboard');
      showToast('success', `Welcome back, ${nextUser.full_name}.`);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [showToast]
  );

  const handleLogout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // Session may already be expired or invalidated on server
    } finally {
      setAuthToken(null);
      setUser(null);
      setActiveModule('overview');
      document.documentElement.classList.remove('dark');
      setAuthMode('login');
      setView('auth');
      showToast('info', 'You have been signed out securely.');
    }
  }, [showToast]);

  const renderDashboard = () => {
    if (!user) return null;
    const props = {
      user,
      onLogout: handleLogout,
      onModuleChange: setActiveModule,
      onToast: showToast,
    };
    switch (user.role) {
      case 'student':
        return <StudentDashboard {...props} />;
      case 'teacher':
        return <TeacherDashboard {...props} />;
      case 'parent':
        return <ParentDashboard {...props} />;
      case 'school_admin':
        return <SchoolAdminDashboard {...props} />;
      case 'global_admin':
        return <GlobalAdminDashboard {...props} />;
      default:
        return null;
    }
  };

  return (
    <>
      {view === 'public' && (
        <PublicSite onOpenLogin={handleOpenLogin} onShowToast={showToast} />
      )}

      {view === 'auth' && (
        <AuthPage
          initialMode={authMode}
          onBackHome={handleBackHome}
          onAuthenticated={handleAuthenticated}
        />
      )}

      {view === 'dashboard' && user && (
        <>
          {renderDashboard()}
          <AiAssistantWidget
            role={user.role}
            activeModule={activeModule}
            onToast={showToast}
          />
        </>
      )}

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
