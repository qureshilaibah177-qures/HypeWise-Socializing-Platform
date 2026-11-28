import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ButtonLink, Icon, Logo, ThemeToggle } from '@/components/ui';
import { landingSections } from '@/utils/navigation';
import { cn } from '@/utils/cn';

/** Public site header: wordmark, section links, theme switch and auth actions, with a mobile menu. */
export function MarketingNavbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <header
      className={cn(
        'sticky top-0 z-40 border-b transition-colors duration-200',
        scrolled || open ? 'border-line bg-app/85 backdrop-blur-xl' : 'border-transparent bg-transparent',
      )}
    >
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        <Link to="/" aria-label="HypeWise home" className="rounded-lg">
          <Logo />
        </Link>

        <ul className="hidden items-center gap-1 md:flex">
          {landingSections.map((section) => (
            <li key={section.hash}>
              <a
                href={`/${section.hash}`}
                className="rounded-lg px-3.5 py-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
              >
                {section.label}
              </a>
            </li>
          ))}
        </ul>

        <div className="hidden items-center gap-2.5 md:flex">
          <ThemeToggle />
          <ButtonLink to="/login" variant="ghost">
            Sign in
          </ButtonLink>
          <ButtonLink to="/register">Join HypeWise</ButtonLink>
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            type="button"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((value) => !value)}
            className="grid size-10 place-items-center rounded-xl border border-line bg-surface text-ink"
          >
            <Icon name={open ? 'x' : 'menu'} size={20} />
          </button>
        </div>
      </nav>

      {open && (
        <div id="mobile-menu" className="animate-fade-in border-t border-line bg-app px-4 pb-6 pt-3 md:hidden">
          <ul className="space-y-1">
            {landingSections.map((section) => (
              <li key={section.hash}>
                <a
                  href={`/${section.hash}`}
                  onClick={() => setOpen(false)}
                  className="block rounded-lg px-3 py-3 text-base font-semibold text-ink hover:bg-surface-muted"
                >
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <ButtonLink to="/login" variant="outline" onClick={() => setOpen(false)}>
              Sign in
            </ButtonLink>
            <ButtonLink to="/register" onClick={() => setOpen(false)}>
              Join
            </ButtonLink>
          </div>
        </div>
      )}
    </header>
  );
}
