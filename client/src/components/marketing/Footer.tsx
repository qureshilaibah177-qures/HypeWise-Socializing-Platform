import { Link } from 'react-router-dom';
import { Logo } from '@/components/ui';
import { TAGLINE } from '@/utils/brand';

interface FooterColumn {
  title: string;
  links: { label: string; to?: string; href?: string }[];
}

/** Only links to destinations that exist today. Legal and company pages are added when those pages are built. */
const columns: FooterColumn[] = [
  {
    title: 'Platform',
    links: [
      { label: 'Features', href: '/#features' },
      { label: 'Community', href: '/#community' },
      { label: 'Get started', href: '/#get-started' },
    ],
  },
  {
    title: 'Account',
    links: [
      { label: 'Sign in', to: '/login' },
      { label: 'Create an account', to: '/register' },
      { label: 'Reset password', to: '/forgot-password' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="border-t border-white/10 bg-brand-deep text-[#c3d1ea]">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-[1.5fr_1fr_1fr]">
          <div>
            <Link to="/" aria-label="HypeWise home" className="inline-block rounded-lg">
              <Logo inverted />
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed">
              A professional network built for meaningful connections, open collaboration and steady career growth.
            </p>
            <p className="mt-4 text-sm font-semibold text-white">{TAGLINE}</p>
          </div>

          {columns.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <h2 className="text-sm font-bold uppercase tracking-wider text-white">{column.title}</h2>
              <ul className="mt-4 space-y-3 text-sm">
                {column.links.map((link) => (
                  <li key={link.label}>
                    {link.to ? (
                      <Link to={link.to} className="transition-colors hover:text-white">
                        {link.label}
                      </Link>
                    ) : (
                      <a href={link.href} className="transition-colors hover:text-white">
                        {link.label}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-12 border-t border-white/10 pt-6 text-sm text-[#9fb2d3]">
          © {new Date().getFullYear()} HypeWise. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
