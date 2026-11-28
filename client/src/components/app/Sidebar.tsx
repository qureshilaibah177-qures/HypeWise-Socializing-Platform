import { NavLink } from 'react-router-dom';
import { UnreadMessagesBadge } from '@/components/messages/UnreadMessagesBadge';
import { UnreadBadge } from '@/components/notifications/UnreadBadge';
import { Icon } from '@/components/ui';
import { appNavItems } from '@/utils/navigation';
import { cn } from '@/utils/cn';

interface SidebarProps {
  /** Called after a link is followed, so the mobile drawer can close itself. */
  onNavigate?: () => void;
  className?: string;
}

/** Primary app navigation. Used as the fixed left rail on desktop and inside the drawer on mobile. */
export function Sidebar({ onNavigate, className }: SidebarProps) {
  return (
    <nav aria-label="Primary" className={cn('flex flex-col gap-1', className)}>
      {appNavItems.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'group flex items-center gap-3.5 rounded-xl px-3.5 py-3 text-[0.9375rem] font-semibold transition-colors',
              isActive ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
            )
          }
        >
          {({ isActive }) => (
            <>
              <Icon name={item.icon} size={21} strokeWidth={isActive ? 2.1 : 1.8} />
              <span>{item.label}</span>
              {item.badge === 'notifications' && <UnreadBadge variant="pill" />}
              {item.badge === 'messages' && <UnreadMessagesBadge variant="pill" />}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
