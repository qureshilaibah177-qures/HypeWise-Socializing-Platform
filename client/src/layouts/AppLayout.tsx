import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { MobileDrawer } from '@/components/app/MobileDrawer';
import { MobileNav } from '@/components/app/MobileNav';
import { RightSidebar } from '@/components/app/RightSidebar';
import { Sidebar } from '@/components/app/Sidebar';
import { Topbar } from '@/components/app/Topbar';
import { useMessageSocket } from '@/hooks/useMessageSocket';
import { useMessageUnreadSync } from '@/hooks/useMessages';
import { useUnreadPolling } from '@/hooks/useNotifications';

/**
 * Authenticated shell: top bar, left navigation, main content and right rail.
 * Responsive: bottom tabs and a drawer below `lg`; the right rail appears from `xl`.

 * Mounted under <ProtectedRoute>, so it only renders for a signed-in user.
 */
export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  // One poller for the whole shell: refreshes the unread count every 30 s while the tab is visible, and on focus.
  useUnreadPolling();
  // One WebSocket for messaging, plus the message badge (polled only while the socket is down).
  useMessageSocket();
  useMessageUnreadSync();

  return (
    <div className="min-h-screen">
      <a
        href="#app-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold focus:text-ink focus:shadow-pop"
      >
        Skip to content
      </a>
      <Topbar onOpenMenu={() => setMenuOpen(true)} />
      <MobileDrawer open={menuOpen} onClose={() => setMenuOpen(false)} />

      <div className="mx-auto grid max-w-[90rem] gap-6 px-4 pb-28 pt-6 sm:px-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:pb-10 xl:grid-cols-[15rem_minmax(0,1fr)_20rem]">
        <div className="hidden lg:block">
          <div className="sticky top-[5.5rem]">
            <Sidebar />
          </div>
        </div>

        <main id="app-main" className="min-w-0 space-y-5 focus:outline-none" tabIndex={-1}>
          <Outlet />
        </main>

        <div className="hidden xl:block">
          <div className="sticky top-[5.5rem]">
            <RightSidebar />
          </div>
        </div>
      </div>

      <MobileNav />
    </div>
  );
}
