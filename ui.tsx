import React from 'react';
import { X, AlertCircle, CheckCircle2, Info } from 'lucide-react';

export const EDUNEXA_LOGO = '/assets/aistudio/EDU_NEXA_Liner_1_006d3978.png';

export function BrandLogo({ className = 'h-9', onClick }: { className?: string; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
      aria-label="EduNexa Home"
    >
      <img
        src={EDUNEXA_LOGO}
        alt="EduNexa — Learn, Grow, Succeed"
        className={`${className} w-auto object-contain`}
        referrerPolicy="no-referrer"
      />
    </button>
  );
}

export function StatusText({ status }: { status: string }) {
  const s = (status || '').toLowerCase();
  let color = 'text-slate-600 dark:text-slate-300';
  if (['active', 'published', 'approved', 'paid', 'successful', 'graded', 'live', 'operational', 'ready', 'present'].includes(s)) {
    color = 'text-emerald-700 dark:text-emerald-400';
  } else if (['trial', 'pending', 'scheduled', 'submitted', 'submitted_for_approval', 'in_progress', 'late', 'partial', 'marking_in_progress', 'maintenance'].includes(s)) {
    color = 'text-amber-700 dark:text-amber-400';
  } else if (['suspended', 'overdue', 'failed', 'absent', 'unpaid', 'returned_for_correction', 'cancelled', 'expired', 'unavailable', 'critical'].includes(s)) {
    color = 'text-rose-700 dark:text-rose-400';
  }
  const label = (status || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return <span className={`text-xs font-semibold whitespace-nowrap ${color}`}>{label}</span>;
}

export function StatCard({
  label,
  value,
  meta,
  icon,
  onClick,
}: {
  label: string;
  value: string | number;
  meta: string;
  icon: React.ReactNode;
  onClick?: () => void;
}) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 transition-colors ${
        onClick ? 'hover:border-blue-300 dark:hover:border-blue-700 hover:bg-blue-50/30 dark:hover:bg-slate-800/70 cursor-pointer' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">{value}</p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">{meta}</p>
        </div>
        <div className="shrink-0 rounded-lg bg-blue-50 dark:bg-blue-950/60 p-2.5 text-blue-600 dark:text-blue-400">
          {icon}
        </div>
      </div>
    </Comp>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4">
      <div className={`w-full ${maxWidth} max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl`}>
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5 text-sm">{children}</div>
      </div>
    </div>
  );
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: { type: 'success' | 'error' | 'info'; text: string } | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;
  const styles =
    toast.type === 'success'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
      : toast.type === 'error'
      ? 'border-rose-200 bg-rose-50 text-rose-900'
      : 'border-blue-200 bg-blue-50 text-blue-900';
  const Icon = toast.type === 'success' ? CheckCircle2 : toast.type === 'error' ? AlertCircle : Info;
  return (
    <div className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${styles}`}>
      <Icon className="h-4 w-4 shrink-0" />
      <span>{toast.text}</span>
      <button type="button" onClick={onDismiss} className="ml-2 opacity-70 hover:opacity-100" aria-label="Dismiss">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 px-6 py-12 text-center">
      <p className="text-sm font-semibold text-slate-900 dark:text-white">{title}</p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
