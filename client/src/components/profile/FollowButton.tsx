import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button, Icon } from '@/components/ui';
import { userKeys } from '@/hooks/useProfile';
import { profileApi } from '@/services/profileApi';
import { toast } from '@/store/toastStore';
import { describeError } from '@/utils/apiErrors';

interface FollowButtonProps {
  username: string;
  /** Display name, used for the accessible label. */
  name: string;
  isFollowing: boolean;
  size?: 'sm' | 'md';
}

/** Follow / Following toggle. The server decides the outcome; the button shows its answer. */
export function FollowButton({ username, name, isFollowing, size = 'sm' }: FollowButtonProps) {
  const queryClient = useQueryClient();
  // Shows the server's answer immediately, until the refetched lists catch up with it.
  const [confirmed, setConfirmed] = useState<boolean | null>(null);
  useEffect(() => setConfirmed(null), [isFollowing]);
  const following = confirmed ?? isFollowing;

  const mutation = useMutation({
    mutationFn: (follow: boolean) => (follow ? profileApi.follow(username) : profileApi.unfollow(username)),
    onSuccess: async (profile) => {
      setConfirmed(profile.isFollowing);
      queryClient.setQueryData(userKeys.profile(username), profile);
      // Counts and "following" flags appear on many screens: refetch the ones currently displayed.
      await Promise.all(
        ['followers', 'following', 'search', 'profile', 'me'].map((scope) => queryClient.invalidateQueries({ queryKey: ['users', scope] })),
      );
    },
    onError: (error) => toast.error(following ? 'Could not unfollow' : 'Could not follow', { description: describeError(error) }),
  });

  return (
    <Button
      size={size}
      variant={following ? 'outline' : 'primary'}
      loading={mutation.isPending}
      aria-pressed={following}
      aria-label={following ? `Unfollow ${name}` : `Follow ${name}`}
      leftIcon={<Icon name={following ? 'userCheck' : 'userPlus'} size={17} />}
      onClick={() => mutation.mutate(!following)}
    >
      {following ? 'Following' : 'Follow'}
    </Button>
  );
}
