import { Outlet } from 'react-router-dom';
import { Footer } from '@/components/marketing/Footer';
import { MarketingNavbar } from '@/components/marketing/MarketingNavbar';

/** Shell for public marketing pages. */
export function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold focus:text-ink focus:shadow-pop"
      >
        Skip to content
      </a>
      <MarketingNavbar />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
