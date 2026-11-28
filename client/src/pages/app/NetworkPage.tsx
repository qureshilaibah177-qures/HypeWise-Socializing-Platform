import { useState } from 'react';
import { PageHeader } from '@/components/app/PageHeader';
import { UserList } from '@/components/profile/UserList';
import { Button, ButtonLink, Card, EmptyState, PageSpinner } from '@/components/ui';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useMyProfile, userKeys } from '@/hooks/useProfile';
import { profileApi } from '@/services/profileApi';
import { describeError } from '@/utils/apiErrors';
import { cn } from '@/utils/cn';

type Tab = 'followers' | 'following';

/** The signed-in user's own followers and following. */
export default function NetworkPage() {
  useDocumentTitle('My network');
  const [tab, setTab] = useState<Tab>('followers');
  const me = useMyProfile();

  if (me.isPending) return <PageSpinner label="Loading your network" />;
  if (me.isError) {
    return (
      <Card padded={false}>
        <EmptyState
          icon="alert"
          title="Could not load your network"
          description={describeError(me.error)}
          action={
            <Button variant="outline" onClick={() => void me.refetch()}>
              Try again
            </Button>
          }
        />
      </Card>
    );
  }

  const profile = me.data;
  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'followers', label: 'Followers', count: profile.followersCount },
    { id: 'following', label: 'Following', count: profile.followingCount },
  ];

  return (
    <>
      <PageHeader
        title="My network"
        description="People who follow you and people you follow."
        action={
          <ButtonLink to="/search" variant="secondary">
            Find people
          </ButtonLink>
        }
      />

      <div role="tablist" aria-label="Network" className="flex gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-card">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`network-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls="network-panel"
            onClick={() => setTab(item.id)}
            className={cn(
              'flex-1 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors',
              tab === item.id ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
            )}
          >
            {item.label} ({item.count})
          </button>
        ))}
      </div>

      <div role="tabpanel" id="network-panel" aria-labelledby={`network-tab-${tab}`}>
        {tab === 'followers' ? (
          <UserList
            queryKey={userKeys.followers(profile.username)}
            fetchPage={(page, signal) => profileApi.followers(profile.username, page, signal)}
            emptyIcon="users"
            emptyTitle="No followers yet"
            emptyDescription="When people follow you, they will appear here."
            noun="follower"
          />
        ) : (
          <UserList
            queryKey={userKeys.following(profile.username)}
            fetchPage={(page, signal) => profileApi.following(profile.username, page, signal)}
            emptyIcon="users"
            emptyTitle="Not following anyone yet"
            emptyDescription="Find people on the Search page and follow them."
            noun="person followed"
          />
        )}
      </div>
    </>
  );
}
