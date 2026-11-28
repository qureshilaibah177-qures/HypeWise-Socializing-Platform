import { NavLink } from 'react-router-dom';
import { UnreadMessagesBadge } from '@/components/messages/UnreadMessagesBadge';
import { UnreadBadge } from '@/components/notifications/UnreadBadge';
import { Icon } from '@/components/ui';
import { mobileNavItems } from '@/utils/navigation';
import { cn } from '@/utils/cn';

/** Fixed bottom tab bar for small screens. Hidden from `lg` upwards, where the sidebar takes over. */
export function MobileNav() {
  return (
    <nav
      aria-label="Mobile"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {mobileNavItems.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-1 px-1 py-2.5 text-[0.6875rem] font-semibold transition-colors',
                  isActive ? 'text-accent' : 'text-ink-subtle hover:text-ink',
                )
              }
            >
              <span className="relative">
                <Icon name={item.icon} size={22} />
                {item.badge === 'notifications' && <UnreadBadge />}
                {item.badge === 'messages' && <UnreadMessagesBadge />}
              </span>
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
