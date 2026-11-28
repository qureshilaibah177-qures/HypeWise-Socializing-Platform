import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@/services/api';
import { storyApi } from '@/services/storyApi';
import { toast } from '@/store/toastStore';
import { describeError } from '@/utils/apiErrors';
import { markStoryViewed, removeStoryFromFeed, type FeedPages } from '@/utils/storyLogic';

export const storyKeys = {
  all: ['stories'] as const,
  feed: () => ['stories', 'feed'] as const,
  user: (username: string) => ['stories', 'user', username] as const,
  viewers: (id: string) => ['stories', 'viewers', id] as const,
};

export function shouldRetryStoryQuery(failures: number, error: unknown): boolean {
  if (error instanceof ApiClientError && [401, 403, 404, 429].includes(error.status)) return false;
  return failures < 1;
}

/** The story bar. Stories expire, so it is refetched when the window regains focus. */
export function useStoryFeed() {
  return useInfiniteQuery({
    queryKey: storyKeys.feed(),
    queryFn: ({ pageParam, signal }) => storyApi.feed(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 30_000,
    retry: shouldRetryStoryQuery,
  });
}

/** One person's active stories. 404 means none that you may see (expired, private, or no such person). */
export function useUserStories(username: string | undefined) {
  return useQuery({
    queryKey: storyKeys.user(username ?? ''),
    queryFn: ({ signal }) => storyApi.forUser(username!, signal),
    enabled: Boolean(username),
    staleTime: 0,
    gcTime: 0,
    retry: shouldRetryStoryQuery,
  });
}

/** Tells the server a story was watched, and updates the bar's ring at once. Failures are silent: a missed view is not worth a message. */
export function useMarkStoryViewed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => storyApi.markViewed(id),
    onMutate: (id) => {
      queryClient.setQueryData<FeedPages>(storyKeys.feed(), (data) => markStoryViewed(data, id));
    },
  });
}

export function useDeleteStory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => storyApi.remove(id),
    onSuccess: (_d, id) => {
      queryClient.setQueryData<FeedPages>(storyKeys.feed(), (data) => removeStoryFromFeed(data, id));
      void queryClient.invalidateQueries({ queryKey: storyKeys.all });
    },
    onError: (error) => toast.error('Could not delete the story', { description: describeError(error) }),
  });
}

export function useStoryViewers(id: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: storyKeys.viewers(id),
    queryFn: ({ pageParam, signal }) => storyApi.viewers(id, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
    retry: shouldRetryStoryQuery,
  });
}

export function useCreateStory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ imageId, caption }: { imageId: string; caption: string | null }) => storyApi.create(imageId, caption),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: storyKeys.all }),
  });
}
