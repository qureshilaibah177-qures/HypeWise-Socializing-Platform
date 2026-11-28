import { NavLink, useParams } from 'react-router-dom';
import { PostList } from '@/components/posts/PostList';
import { ProfileAbout, ProfileHeader } from '@/components/profile/ProfileHeader';
import { UserList } from '@/components/profile/UserList';
import { Button, ButtonLink, Card, EmptyState, Skeleton, SkeletonText } from '@/components/ui';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { postKeys } from '@/hooks/usePosts';
import { useProfile, userKeys } from '@/hooks/useProfile';
import { ApiClientError } from '@/services/api';
import { contentApi } from '@/services/contentApi';
import { profileApi } from '@/services/profileApi';
import { describeError } from '@/utils/apiErrors';
import { cn } from '@/utils/cn';

export type ProfileSection = 'about' | 'posts' | 'followers' | 'following';

function ProfileSkeleton() {
  return (
    <Card padded={false} aria-busy="true" className="overflow-hidden">
      <Skeleton rounded="lg" className="h-36 w-full rounded-none sm:h-52" />
      <div className="space-y-4 px-5 pb-6 sm:px-8">
        <Skeleton rounded="full" className="-mt-12 size-24 ring-4 ring-surface sm:-mt-14 sm:size-28" />
        <Skeleton className="h-7 w-56" />
        <SkeletonText lines={2} className="max-w-md" />
      </div>
    </Card>
  );
}

export default function ProfilePage({ section = 'about' }: { section?: ProfileSection }) {
  const { username = '' } = useParams();
  const query = useProfile(username);
  const profile = query.data;

  useDocumentTitle(profile ? `${profile.firstName} ${profile.lastName}` : 'Profile');

  if (query.isPending) return <ProfileSkeleton />;

  if (query.isError) {
    const missing = query.error instanceof ApiClientError && query.error.status === 404;

    return (
      <Card padded={false}>
        <EmptyState
          icon={missing ? 'user' : 'alert'}
          title={missing ? 'Profile not found' : 'Could not load this profile'}
          description={
            missing
              ? 'This person does not exist, or the username has changed.'
              : describeError(query.error)
          }
          action={
            missing ? (
              <ButtonLink to="/search" variant="outline">
                Search for people
              </ButtonLink>
            ) : (
              <Button variant="outline" onClick={() => void query.refetch()}>
                Try again
              </Button>
            )
          }
        />
      </Card>
    );
  }

  if (!profile) {
    return (
      <Card padded={false}>
        <EmptyState
          icon="alert"
          title="Profile unavailable"
          description="The profile information is currently unavailable."
        />
      </Card>
    );
  }

  const tabs: { to: string; label: string; end?: boolean }[] = [
    { to: `/in/${profile.username}`, label: 'About', end: true },
    { to: `/in/${profile.username}/posts`, label: 'Posts' },
    {
      to: `/in/${profile.username}/followers`,
      label: `Followers (${profile.followersCount})`,
    },
    {
      to: `/in/${profile.username}/following`,
      label: `Following (${profile.followingCount})`,
    },
  ];

  return (
    <>
      <ProfileHeader profile={profile} />

      <nav
        aria-label="Profile sections"
        className="flex gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-card"
      >
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              cn(
                'flex-1 rounded-xl px-3 py-2.5 text-center text-sm font-semibold transition-colors',
                isActive
                  ? 'bg-accent-soft text-accent'
                  : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
              )
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>

      {section === 'about' && <ProfileAbout profile={profile} />}

      {section === 'posts' && (
        <PostList
          queryKey={postKeys.user(profile.username)}
          fetchPage={(cursor, signal) =>
            contentApi.userPosts(profile.username, cursor, signal)
          }
          emptyIcon="layers"
          emptyTitle={profile.isSelf ? 'You have not posted yet' : 'No posts yet'}
          emptyDescription={
            profile.isSelf
              ? 'Share your first update from the Home page.'
              : `${profile.firstName} has not posted anything yet.`
          }
          emptyAction={
            profile.isSelf ? (
              <ButtonLink to="/home" variant="outline">
                Write a post
              </ButtonLink>
            ) : undefined
          }
          heading={(total) => `${total} ${total === 1 ? 'post' : 'posts'}`}
        />
      )}

      {section === 'followers' && (
        <UserList
          queryKey={userKeys.followers(profile.username)}
          fetchPage={(page, signal) =>
            profileApi.followers(profile.username, page, signal)
          }
          emptyIcon="users"
          emptyTitle="No followers yet"
          emptyDescription={
            profile.isSelf
              ? 'When people follow you, they will appear here.'
              : `${profile.firstName} does not have any followers yet.`
          }
          noun="follower"
        />
      )}

      {section === 'following' && (
        <UserList
          queryKey={userKeys.following(profile.username)}
          fetchPage={(page, signal) =>
            profileApi.following(profile.username, page, signal)
          }
          emptyIcon="users"
          emptyTitle="Not following anyone yet"
          emptyDescription={
            profile.isSelf
              ? 'Find people on the Search page and follow them.'
              : `${profile.firstName} is not following anyone yet.`
          }
          noun="person followed"
        />
      )}
    </>
  );
}
