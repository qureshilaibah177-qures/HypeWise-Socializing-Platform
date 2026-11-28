import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UnreadMessagesBadge } from '@/components/messages/UnreadMessagesBadge';
import { UnreadBadge } from '@/components/notifications/UnreadBadge';
import { Icon, Input, Logo, ThemeToggle } from '@/components/ui';
import { useUnreadCount } from '@/hooks/useNotifications';
import { labelWithCount } from '@/utils/notificationText';
import { ProfileMenu } from './ProfileMenu';

interface TopbarProps {
  onOpenMenu: () => void;
}

function IconLink({ to, label, icon, badge }: { to: string; label: string; icon: 'bell' | 'message'; badge?: 'notifications' | 'messages' }) {
  return (
    <Link
      to={to}
      aria-label={label}
      className="relative grid size-10 place-items-center rounded-xl border border-line bg-surface text-ink-muted transition-colors hover:border-accent hover:text-accent"
    >
      <Icon name={icon} size={19} />
      {badge === 'notifications' && <UnreadBadge />}
      {badge === 'messages' && <UnreadMessagesBadge />}
    </Link>
  );
}

/** Top navigation: menu button (mobile), logo, search, messages, notifications, theme switch and profile menu. */
export function Topbar({ onOpenMenu }: TopbarProps) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const unread = useUnreadCount().data;

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
  };

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[90rem] items-center gap-3 px-4 sm:gap-4 sm:px-6">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open navigation menu"
          className="grid size-10 shrink-0 place-items-center rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink lg:hidden"
        >
          <Icon name="menu" size={22} />
        </button>

        <Link to="/home" aria-label="HypeWise home" className="shrink-0 rounded-lg">
          {/* Visibility is set on wrappers: Logo's own display class would otherwise conflict with hidden/sm:hidden. */}
          <span className="hidden sm:block">
            <Logo />
          </span>
          <span className="sm:hidden">
            <Logo markOnly />
          </span>
        </Link>

        <form onSubmit={onSearch} role="search" className="mx-auto hidden w-full max-w-md md:block">
          <Input
            hideLabel
            label="Search HypeWise"
            type="search"
            name="q"
            placeholder="Search people, posts and topics"
            leftIcon={<Icon name="search" size={18} />}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            // Trailing "!" (important) so these override Input's base height, radius and background.
            className="h-10! rounded-full! bg-surface-muted!"
          />
        </form>

        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <Link
            to="/search"
            aria-label="Search"
            className="grid size-10 place-items-center rounded-xl border border-line bg-surface text-ink-muted transition-colors hover:border-accent hover:text-accent md:hidden"
          >
            <Icon name="search" size={19} />
          </Link>
          <span className="hidden sm:contents">
            <IconLink to="/messages" label="Messages" icon="message" badge="messages" />
            <IconLink to="/notifications" label={labelWithCount('Notifications', unread)} icon="bell" badge="notifications" />
          </span>
          <ThemeToggle />
          <ProfileMenu />
        </div>
      </div>
    </header>
  );
}
