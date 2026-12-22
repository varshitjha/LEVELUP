import React from 'react';
import type { TaskPriority } from '../../types/domain';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap shrink-0 rounded-md transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed';
  const sizes = {
    sm: 'px-3 py-1.5 text-[13px] min-h-[34px]',
    md: 'px-4 py-2 text-[13.5px] min-h-[38px]',
  };
  const variants = {
    primary: 'bg-[#3B82F6] text-white hover:bg-[#60A5FA] active:bg-[#2563EB]',
    secondary: 'bg-[#171B24] text-[#ECEFF4] border border-[#232836] hover:bg-[#1C212C] hover:border-[#2F3647]',
    ghost: 'text-[#A0A8B8] hover:text-[#ECEFF4] hover:bg-[#171B24]',
    danger: 'bg-[#DC6262]/12 text-[#F08A8A] border border-[#DC6262]/30 hover:bg-[#DC6262]/20',
  };
  return <button type={type} className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...props} />;
}

interface SectionHeaderProps {
  title: string;
  meta?: string;
  action?: React.ReactNode;
}

export function SectionHeader({ title, meta, action }: SectionHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4 pb-4 border-b border-[#232836]">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#ECEFF4] leading-snug">
          {title}
        </h2>
        {meta ? (
          <p className="mt-1 text-[12.5px] text-[#70798C] leading-snug">{meta}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0 self-start sm:self-auto">{action}</div> : null}
    </div>
  );
}

interface ProgressBarProps {
  value: number; // 0..100
  tone?: 'accent' | 'success' | 'muted';
  label: string;
  height?: 'sm' | 'md';
}

export function ProgressBar({ value, tone = 'accent', label, height = 'sm' }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));
  const fillClass =
    tone === 'success'
      ? 'bg-[#34B37E]'
      : tone === 'muted'
      ? 'bg-[#566075]'
      : 'bg-[#3B82F6]';
  const heightClass = height === 'md' ? 'h-2' : 'h-1.5';
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`w-full ${heightClass} rounded-full bg-[#1C212C] overflow-hidden`}
    >
      <div
        className={`h-full ${fillClass} rounded-full transition-[width] duration-300 ease-out`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function PriorityLabel({ priority }: { priority: TaskPriority }) {
  const map: Record<TaskPriority, { text: string; className: string }> = {
    critical: { text: 'Critical priority', className: 'text-[#E57373]' },
    high: { text: 'High priority', className: 'text-[#D99B3D]' },
    medium: { text: 'Medium priority', className: 'text-[#A0A8B8]' },
    low: { text: 'Low priority', className: 'text-[#70798C]' },
  };
  const info = map[priority];
  return <span className={`${info.className} font-medium`}>{info.text}</span>;
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-10 px-4 text-center">
      <p className="text-[14px] font-medium text-[#ECEFF4]">{title}</p>
      <p className="mt-1.5 text-[13px] text-[#70798C] max-w-sm mx-auto leading-relaxed">
        {description}
      </p>
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}
