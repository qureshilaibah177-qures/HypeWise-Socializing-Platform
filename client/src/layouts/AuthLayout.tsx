import { Link, Outlet } from 'react-router-dom';
import { Icon, Logo, ThemeToggle } from '@/components/ui';
import type { IconName } from '@/types/ui';
import { TAGLINE } from '@/utils/brand';

const points: { icon: IconName; text: string }[] = [
  { icon: 'user', text: 'A credible profile that represents your work' },
  { icon: 'users', text: 'A network built on real professional relationships' },
  { icon: 'shield', text: 'Secure by design, with privacy controls you own' },
];

/** Split-screen shell for sign-in, registration and password recovery. */
export function AuthLayout() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <aside className="bg-cta relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="bg-dots mask-fade pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
        <Link to="/" aria-label="HypeWise home" className="relative w-fit rounded-lg">
          <Logo inverted size="lg" />
        </Link>
        <div className="relative max-w-md">
          <h2 className="text-4xl font-extrabold leading-tight">{TAGLINE}</h2>
          <p className="mt-4 text-lg leading-relaxed text-[#c3d1ea]">
            Join a professional network designed around meaningful relationships and long-term growth.
          </p>
          <ul className="mt-9 space-y-4">
            {points.map((point) => (
              <li key={point.text} className="flex items-center gap-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/12 text-[#9cc4ff] ring-1 ring-white/15">
                  <Icon name={point.icon} size={19} />
                </span>
                <span className="font-medium text-[#e3ecfb]">{point.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-[#9fb2d3]">© {new Date().getFullYear()} HypeWise</p>
      </aside>

      <div className="flex flex-col">
        <div className="flex items-center justify-between px-4 py-4 sm:px-8">
          <Link to="/" aria-label="HypeWise home" className="rounded-lg lg:invisible">
            <Logo />
          </Link>
          <ThemeToggle />
        </div>
        <main className="flex flex-1 items-center justify-center px-4 pb-12 pt-4 sm:px-8">
          <div className="w-full max-w-md">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
