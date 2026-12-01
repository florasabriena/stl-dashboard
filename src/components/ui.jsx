import React from 'react';
import Icon from './Icons.jsx';

const TONES = {
  green: 'bg-success-bg text-success',
  amber: 'bg-warning-bg text-warning',
  red: 'bg-error-bg text-error',
  blue: 'bg-info-bg text-info',
  neutral: 'bg-surface-2 text-text-main/80',
};

/** Chip status berbentuk pil (setara StatusChip pada aplikasi Android). */
export function Chip({ tone = 'neutral', icon, children, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 h-7 px-3 rounded-full text-xs font-bold whitespace-nowrap ${TONES[tone]} ${className}`}
    >
      {icon && <Icon name={icon} size={13} />}
      {children}
    </span>
  );
}

/** Baris label dan nilai (setara InfoRow). */
export function InfoRow({ label, children, emphasize = false }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-[13px] font-medium text-text-muted">{label}</span>
      <span
        className={`text-sm font-bold tabular-nums text-right ${
          emphasize ? 'text-accent-hover' : 'text-text-main'
        }`}
      >
        {children}
      </span>
    </div>
  );
}

export function CardHeader({ title, subtitle, right }) {
  return (
    <div className="flex items-start justify-between gap-3 mb-4 border-b border-border-line pb-3">
      <div>
        <h3 className="text-[15px] font-bold text-text-main">{title}</h3>
        {subtitle && <p className="text-[11px] text-text-muted mt-0.5">{subtitle}</p>}
      </div>
      {right && <div className="flex items-center gap-2 flex-wrap justify-end">{right}</div>}
    </div>
  );
}

export function EmptyNote({ icon = 'info', children }) {
  return (
    <div className="rounded-2xl border border-dashed border-border-line py-6 px-4 text-center text-xs text-text-muted flex flex-col items-center gap-2">
      <Icon name={icon} size={20} className="text-text-disabled" />
      <div className="max-w-sm leading-relaxed">{children}</div>
    </div>
  );
}

export function Notice({ tone = 'blue', icon = 'info', children }) {
  return (
    <div
      role={tone === 'red' ? 'alert' : undefined}
      className={`rounded-2xl p-3 flex items-start gap-2.5 text-xs leading-relaxed ${TONES[tone]}`}
    >
      <Icon name={icon} size={16} className="mt-0.5" />
      <div className="font-medium">{children}</div>
    </div>
  );
}
