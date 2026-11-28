import { Link } from 'react-router-dom';
import { Avatar } from '@/components/ui';
import type { UserCardData } from '@/types/profile';
import { resolveImageUrl } from '@/utils/imageUrl';
import { FollowButton } from './FollowButton';

/** One person in a list: avatar, name, username, short bio and a follow button. The whole row opens their profile. */
export function ProfileCard({ user }: { user: UserCardData }) {
  const name = `${user.firstName} ${user.lastName}`.trim();

  return (
    <li className="flex items-center gap-4 px-4 py-4 sm:px-6">
      <Link to={`/in/${user.username}`} className="flex min-w-0 flex-1 items-center gap-4 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-electric">
        <Avatar name={name} src={resolveImageUrl(user.avatarUrl)} size="lg" />
        <span className="min-w-0">
          <span className="block truncate font-bold text-ink">{name}</span>
          <span className="block truncate text-sm text-ink-muted">@{user.username}</span>
          {user.bio && <span className="mt-1 line-clamp-2 block text-sm text-ink-muted">{user.bio}</span>}
        </span>
      </Link>
      {!user.isSelf && <FollowButton username={user.username} name={name} isFollowing={user.isFollowing} />}
    </li>
  );
}
