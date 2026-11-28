import { useId } from 'react';
import { cn } from '@/utils/cn';

interface LogoMarkProps {
  size?: number;
  className?: string;
}

/**
 * HypeWise mark: an "H" whose crossbar rises like a growth line, capped with a node.
 * It reads as a monogram, a connection between two pillars, and upward momentum.
 */
export function LogoMark({ size = 36, className }: LogoMarkProps) {
  const gradientId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      className={cn('shrink-0', className)}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={gradientId} x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop stopColor="#174B87" />
          <stop offset="1" stopColor="#2878E8" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#${gradientId})`} />
      <path d="M13 11v18M27 11v18" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M13 24.5 27 15.5" stroke="#EAF2FF" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="27" cy="11" r="3" fill="#EAF2FF" />
    </svg>
  );
}

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  /** Render the mark only (e.g. in a collapsed or tight header). */
  markOnly?: boolean;
  /** Always render the wordmark in white, for use on the deep-navy brand surfaces. */
  inverted?: boolean;
  className?: string;
}

const sizes = {
  sm: { mark: 28, text: 'text-lg' },
  md: { mark: 34, text: 'text-xl' },
  lg: { mark: 44, text: 'text-3xl' },
} as const;

export function Logo({ size = 'md', markOnly = false, inverted = false, className }: LogoProps) {
  const { mark, text } = sizes[size];
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark size={mark} />
      {!markOnly && (
        <span className={cn('font-extrabold leading-none tracking-tight', text, inverted ? 'text-white' : 'text-ink')}>
          Hype<span className={inverted ? 'text-[#7fb2ff]' : 'text-accent'}>Wise</span>
        </span>
      )}
      {markOnly && <span className="sr-only">HypeWise</span>}
    </span>
  );
}
