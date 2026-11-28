import { Avatar, Dropdown, Icon, type DropdownItem } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useMyProfile } from '@/hooks/useProfile';
import { resolveImageUrl } from '@/utils/imageUrl';

/** Account menu for the app shell: the signed-in user's name and email, settings, and sign out. */
export function ProfileMenu() {
  const { user, logout } = useAuth();
  // The profile query is the fresher source for name, username and avatar after edits; the auth user is the fallback.
  const { data: profile } = useMyProfile();
  if (!user) return null;

  const fullName = `${profile?.firstName ?? user.firstName} ${profile?.lastName ?? user.lastName}`.trim();
  const avatar = resolveImageUrl(profile?.avatarUrl);
  const items: DropdownItem[] = [
    { key: 'profile', label: 'View profile', to: `/in/${profile?.username ?? user.username}`, icon: <Icon name="user" size={18} /> },
    { key: 'settings', label: 'Settings', to: '/settings/profile', icon: <Icon name="sliders" size={18} /> },
    { key: 'website', label: 'Back to website', to: '/', icon: <Icon name="globe" size={18} /> },
    { key: 'signout', label: 'Sign out', icon: <Icon name="logOut" size={18} />, danger: true, separatorBefore: true, onSelect: () => void logout() },
  ];

  return (
    <Dropdown
      label="Account menu"
      items={items}
      header={
        <div className="flex items-center gap-3">
          <Avatar name={fullName} src={avatar} size="md" />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-ink">{fullName}</p>
            <p className="truncate text-xs text-ink-muted">{user.email}</p>
          </div>
        </div>
      }
      triggerClassName="flex items-center gap-1.5 rounded-full p-0.5 pr-1.5 transition-colors hover:bg-surface-muted"
      trigger={
        <>
          <Avatar name={fullName} src={avatar} size="sm" />
          <Icon name="chevronDown" size={16} className="hidden text-ink-subtle sm:block" />
        </>
      }
    />
  );
}
