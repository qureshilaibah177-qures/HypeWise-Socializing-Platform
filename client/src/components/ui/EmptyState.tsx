import type { ReactNode } from 'react';
import type { IconName } from '@/types/ui';
import { cn } from '@/utils/cn';
import { Icon } from './Icon';

interface EmptyStateProps {
  icon: IconName;
  title: string;
  description: string;
  action?: ReactNode;
  /** Compact variant for small panels such as the right sidebar. */
  compact?: boolean;
  className?: string;
}

export function EmptyState({ icon, title, description, action, compact = false, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center text-center', compact ? 'px-2 py-5' : 'px-6 py-14', className)}>
      <span className={cn('grid place-items-center rounded-2xl bg-accent-soft text-accent', compact ? 'size-11' : 'size-14')}>
        <Icon name={icon} size={compact ? 22 : 26} />
      </span>
      <h3 className={cn('font-bold text-ink', compact ? 'mt-3 text-sm' : 'mt-5 text-lg')}>{title}</h3>
      <p className={cn('mt-1.5 max-w-sm text-ink-muted', compact ? 'text-xs leading-relaxed' : 'text-sm leading-relaxed')}>{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
