import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/utils/cn';
import { Icon } from './Icon';

interface ThemeToggleProps {
  className?: string;
}

/** Accessible light/dark switch. The choice is persisted by ThemeProvider. */
export function ThemeToggle({ className }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label="Dark mode"
      title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={toggleTheme}
      className={cn(
        'relative grid size-10 place-items-center overflow-hidden rounded-xl border border-line bg-surface text-ink-muted',
        'transition-colors hover:border-accent/60 hover:text-accent',
        className,
      )}
    >
      <Icon
        name="sun"
        size={19}
        className={cn('absolute transition-all duration-300', isDark ? 'rotate-90 scale-0 opacity-0' : 'rotate-0 scale-100 opacity-100')}
      />
      <Icon
        name="moon"
        size={19}
        className={cn('absolute transition-all duration-300', isDark ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-0 opacity-0')}
      />
    </button>
  );
}
