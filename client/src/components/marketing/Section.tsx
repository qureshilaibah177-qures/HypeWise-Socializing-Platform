import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

interface SectionProps {
  id?: string;
  eyebrow?: string;
  title: ReactNode;
  description?: string;
  children: ReactNode;
  className?: string;
  align?: 'left' | 'center';
}

/** Standard landing-page section: eyebrow, heading, intro, then content. */
export function Section({ id, eyebrow, title, description, children, className, align = 'center' }: SectionProps) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-title` : undefined} className={cn('py-20 sm:py-24', className)}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className={cn('max-w-2xl', align === 'center' && 'mx-auto text-center')}>
          {eyebrow && <p className="text-sm font-bold uppercase tracking-[0.14em] text-accent">{eyebrow}</p>}
          <h2 id={id ? `${id}-title` : undefined} className="mt-3 text-3xl font-extrabold text-ink sm:text-4xl">
            {title}
          </h2>
          {description && <p className="mt-4 text-lg leading-relaxed text-ink-muted">{description}</p>}
        </div>
        <div className="mt-14">{children}</div>
      </div>
    </section>
  );
}
