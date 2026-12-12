import React from 'react';

interface KpiCardProps {
  label: string;
  value: string;
  subtext?: string;
  accent?: 'orange' | 'emerald' | 'amber' | 'purple' | 'cyan' | 'neutral';
  icon?: React.ReactNode;
}

const ACCENT_ICON_MAP: Record<NonNullable<KpiCardProps['accent']>, string> = {
  orange: 'bg-[#FFF0E5] text-[#FF6B00] dark:bg-[#FF6B00]/15 dark:text-[#FF8C42]',
  emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400',
  purple: 'bg-purple-50 text-purple-600 dark:bg-purple-500/15 dark:text-purple-400',
  cyan: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-400',
  neutral: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
};

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  subtext,
  accent = 'neutral',
  icon,
}) => {
  return (
    <div className="bg-white dark:bg-[#14171C] border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3 transition-colors duration-150">
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 leading-snug">
          {label}
        </span>
        {icon && (
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${ACCENT_ICON_MAP[accent]}`}>
            {icon}
          </div>
        )}
      </div>
      <div>
        <div className="font-display font-bold text-2xl tracking-tight text-[#171717] dark:text-white tabular-nums">
          {value}
        </div>
        {subtext && (
          <div className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            {subtext}
          </div>
        )}
      </div>
    </div>
  );
};
