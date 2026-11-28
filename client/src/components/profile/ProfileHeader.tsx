import { Link } from 'react-router-dom';
import { Avatar, ButtonLink, Card, Icon } from '@/components/ui';
import type { ProfileData } from '@/types/profile';
import { resolveImageUrl } from '@/utils/imageUrl';
import { isHttpUrl } from '@/utils/profileValidation';
import { MessageButton } from './MessageButton';
import { FollowButton } from './FollowButton';

const joinedFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });

function displayUrl(value: string): string {
  try {
    const url = new URL(value);
    return `${url.hostname}${url.pathname === '/' ? '' : url.pathname}`;
  } catch {
    return value;
  }
}

/** Cover, avatar, name, username, counts and the primary action (Edit profile or Follow). */
export function ProfileHeader({ profile }: { profile: ProfileData }) {
  const name = `${profile.firstName} ${profile.lastName}`.trim();
  const cover = resolveImageUrl(profile.coverUrl);

  return (
    <Card padded={false} className="overflow-hidden">
      <div className="h-36 bg-gradient-to-br from-[#101f3c] via-[#174b87] to-[#2878e8] sm:h-52">
        {cover && <img src={cover} alt="" className="size-full object-cover" />}
      </div>

      <div className="px-5 pb-6 sm:px-8">
        <div className="-mt-12 flex flex-wrap items-end justify-between gap-4 sm:-mt-14">
          <Avatar name={name} src={resolveImageUrl(profile.avatarUrl)} size="xl" className="size-24 ring-4 sm:size-28" />
          <div className="pb-1">
            {profile.isSelf ? (
              <ButtonLink to="/settings/profile" variant="outline" leftIcon={<Icon name="sliders" size={17} />}>
                Edit profile
              </ButtonLink>
            ) : (
              <div className="flex items-center gap-2">
                <MessageButton username={profile.username} />
                <FollowButton username={profile.username} name={name} isFollowing={profile.isFollowing} size="md" />
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">{name}</h1>
          {profile.followsViewer && (
            <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">Follows you</span>
          )}
        </div>
        <p className="text-ink-muted">@{profile.username}</p>

        <dl className="mt-4 flex gap-6 text-sm">
          <Link to={`/in/${profile.username}/followers`} className="rounded-md hover:text-accent">
            <dt className="sr-only">Followers</dt>
            <dd>
              <span className="font-bold text-ink">{profile.followersCount}</span> <span className="text-ink-muted">Followers</span>
            </dd>
          </Link>
          <Link to={`/in/${profile.username}/following`} className="rounded-md hover:text-accent">
            <dt className="sr-only">Following</dt>
            <dd>
              <span className="font-bold text-ink">{profile.followingCount}</span> <span className="text-ink-muted">Following</span>
            </dd>
          </Link>
        </dl>
      </div>
    </Card>
  );
}

/** Bio, location, website and join date, with a quiet placeholder where the person has written nothing. */
export function ProfileAbout({ profile }: { profile: ProfileData }) {
  const hasWebsite = profile.website !== null && isHttpUrl(profile.website);
  const joined = joinedFormat.format(new Date(profile.createdAt));

  return (
    <Card>
      <h2 className="mb-3 text-base font-bold text-ink">About</h2>
      {profile.bio ? (
        <p className="whitespace-pre-line break-words leading-relaxed text-ink">{profile.bio}</p>
      ) : (
        <p className="text-ink-muted">{profile.isSelf ? 'You have not written a bio yet.' : `${profile.firstName} has not written a bio yet.`}</p>
      )}
      <ul className="mt-5 space-y-2.5 text-sm text-ink-muted">
        {profile.location && (
          <li className="flex items-center gap-2.5">
            <Icon name="compass" size={18} className="shrink-0 text-accent" />
            {profile.location}
          </li>
        )}
        {hasWebsite && profile.website && (
          <li className="flex items-center gap-2.5">
            <Icon name="link" size={18} className="shrink-0 text-accent" />
            <a href={profile.website} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 truncate font-semibold text-accent hover:underline">
              {displayUrl(profile.website)}
            </a>
          </li>
        )}
        <li className="flex items-center gap-2.5">
          <Icon name="user" size={18} className="shrink-0 text-accent" />
          Joined {joined}
        </li>
      </ul>
    </Card>
  );
}
