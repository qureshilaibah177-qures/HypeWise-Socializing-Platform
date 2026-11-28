import { useEffect } from 'react';
import { useToastStore, type ToastItem, type ToastVariant } from '@/store/toastStore';
import type { IconName } from '@/types/ui';
import { cn } from '@/utils/cn';
import { Icon } from './Icon';

const variantStyles: Record<ToastVariant, { icon: IconName; bar: string; iconColor: string }> = {
  success: { icon: 'checkCircle', bar: 'bg-success', iconColor: 'text-success' },
  error: { icon: 'xCircle', bar: 'bg-danger', iconColor: 'text-danger' },
  warning: { icon: 'alert', bar: 'bg-warning', iconColor: 'text-warning' },
  info: { icon: 'info', bar: 'bg-accent', iconColor: 'text-accent' },
};

function Toast({ item }: { item: ToastItem }) {
  const dismiss = useToastStore((state) => state.dismiss);
  const style = variantStyles[item.variant];

  useEffect(() => {
    if (item.duration <= 0) return;
    const timer = window.setTimeout(() => dismiss(item.id), item.duration);
    return () => window.clearTimeout(timer);
  }, [item.id, item.duration, dismiss]);

  return (
    <div
      role={item.variant === 'error' ? 'alert' : 'status'}
      className="pointer-events-auto relative flex w-full animate-slide-up items-start gap-3 overflow-hidden rounded-xl border border-line bg-surface py-3.5 pl-5 pr-3 shadow-pop"
    >
      <span aria-hidden="true" className={cn('absolute inset-y-0 left-0 w-1.5', style.bar)} />
      <Icon name={style.icon} size={20} className={cn('mt-0.5 shrink-0', style.iconColor)} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">{item.title}</p>
        {item.description && <p className="mt-0.5 text-sm text-ink-muted">{item.description}</p>}
      </div>
      <button
        type="button"
        onClick={() => dismiss(item.id)}
        aria-label="Dismiss notification"
        className="grid size-7 shrink-0 place-items-center rounded-md text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink"
      >
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}

/** Mount once near the app root. Trigger toasts with `toast.success(...)` from '@/store/toastStore'. */
export function Toaster() {
  const toasts = useToastStore((state) => state.toasts);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-20 z-[110] flex flex-col items-center gap-2.5 px-4 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-96 sm:items-stretch sm:px-0 lg:bottom-6"
    >
      {toasts.map((item) => (
        <Toast key={item.id} item={item} />
      ))}
    </div>
  );
}
