import { useQuery } from '@tanstack/react-query';
import { ApiClientError } from '@/services/api';
import { profileApi } from '@/services/profileApi';

/** Query keys. Everything lives under "users", so one prefix can invalidate or clear it all. */
export const userKeys = {
  all: ['users'] as const,
  me: () => ['users', 'me'] as const,
  profile: (username: string) => ['users', 'profile', username] as const,
  followers: (username: string) => ['users', 'followers', username] as const,
  following: (username: string) => ['users', 'following', username] as const,
  search: (query: string) => ['users', 'search', query] as const,
};

/** The signed-in user's own profile (avatar, username, counts). */
export function useMyProfile() {
  return useQuery({ queryKey: userKeys.me(), queryFn: ({ signal }) => profileApi.me(signal), staleTime: 60_000 });
}

export function useProfile(username: string) {
  return useQuery({
    queryKey: userKeys.profile(username),
    queryFn: ({ signal }) => profileApi.get(username, signal),
    // A missing profile will not appear on retry.
    retry: (failures, error) => !(error instanceof ApiClientError && error.status === 404) && failures < 2,
  });
}
