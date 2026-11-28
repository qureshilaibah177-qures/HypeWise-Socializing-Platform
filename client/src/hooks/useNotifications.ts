import { useEffect, useRef } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type MutationOptions, type QueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@/services/api';
import { notificationApi } from '@/services/notificationApi';
import type { MarkedAllRead, NotificationData } from '@/types/notifications';
import { toast } from '@/store/toastStore';
import { describeError } from '@/utils/apiErrors';
import {
  applyMarkAllRead,
  applyMarkRead,
  applyMarkUnread,
  removeNotification,
  replaceNotification,
  restoreUnread,
  shouldRefreshList,
  unreadIds,
  type NotificationCacheState,
  type NotificationPages,
} from '@/utils/notificationCache';

/** Query keys. Everything lives under "notifications", so one prefix reaches the list and the count. */
export const notificationKeys = {
  all: ['notifications'] as const,
  list: () => ['notifications', 'list'] as const,
  unread: () => ['notifications', 'unread-count'] as const,
  mutate: ['notifications', 'mutate'] as const,
};

/** How often the unread count is refreshed while the tab is visible. */
export const UNREAD_POLL_MS = 30_000;

/** A failed poll is not worth hammering: auth problems, a missing route and rate limiting are not retried. */
export function shouldRetryNotificationQuery(failures: number, error: unknown): boolean {
  if (error instanceof ApiClientError && [401, 403, 404, 429].includes(error.status)) return false;
  return failures < 1;
}

const fetchUnread = async ({ signal }: { signal: AbortSignal }) => (await notificationApi.unreadCount(signal)).count;

/**
 * The unread count, for anything that only shows it (the bell, the sidebar, the mobile bar). It never fetches by itself
 * after the first load: useUnreadPolling (mounted once in the app shell) owns the polling, so four badges do not mean four requests.
 */
export function useUnreadCount() {
  return useQuery({
    queryKey: notificationKeys.unread(),
    queryFn: fetchUnread,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: shouldRetryNotificationQuery,
  });
}

/**
 * Mount once, in the signed-in app shell. Refreshes the count every 30 s (React Query pauses the timer while the
 * tab is hidden) and again whenever the tab regains focus. When the count goes UP, something new arrived, so the
 * notification list is refetched too and the page shows it without a reload.
 */
export function useUnreadPolling(): void {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: notificationKeys.unread(),
    queryFn: fetchUnread,
    staleTime: 0,
    refetchInterval: UNREAD_POLL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    retry: shouldRetryNotificationQuery,
  });
  const previous = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (query.data === undefined) return;
    if (shouldRefreshList(previous.current, query.data)) void queryClient.invalidateQueries({ queryKey: notificationKeys.list() });
    previous.current = query.data;
  }, [query.data, queryClient]);
}

export function useNotificationPages() {
  return useInfiniteQuery({
    queryKey: notificationKeys.list(),
    queryFn: ({ pageParam, signal }) => notificationApi.list(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: shouldRetryNotificationQuery,
  });
}

/* ---- cache plumbing ---- */

type Pages = Exclude<NotificationPages, undefined>;

function readState(queryClient: QueryClient): NotificationCacheState {
  return {
    pages: queryClient.getQueryData<Pages>(notificationKeys.list()),
    unread: queryClient.getQueryData<number>(notificationKeys.unread()),
  };
}

function writeState(queryClient: QueryClient, state: NotificationCacheState): void {
  if (state.pages) queryClient.setQueryData<Pages>(notificationKeys.list(), state.pages);
  if (state.unread !== undefined) queryClient.setQueryData<number>(notificationKeys.unread(), state.unread);
}

const isNotFound = (error: unknown): boolean => error instanceof ApiClientError && error.status === 404;

/** The last mutation to finish re-reads the true count (one request, however many were marked in a row). */
function settle(queryClient: QueryClient, refetchList: boolean): void {
  if (queryClient.isMutating({ mutationKey: notificationKeys.mutate }) > 1) return;
  void queryClient.invalidateQueries({ queryKey: notificationKeys.unread() });
  if (refetchList) void queryClient.invalidateQueries({ queryKey: notificationKeys.list() });
}

/* ---- mutations ---- */

/**
 * Mark one notification read. The row and the badge change at once. The count goes down only when this call turned the
 * row from unread to read, so clicking twice, or clicking while the first request is still in flight, lowers it once.
 */
export function markReadOptions(queryClient: QueryClient) {
  return {
    mutationKey: notificationKeys.mutate,
    mutationFn: (id: string) => notificationApi.markRead(id),
    onMutate: async (id) => {
      const listWasFetching = queryClient.isFetching({ queryKey: notificationKeys.list() }) > 0;
      // A response to a request sent before this click must not overwrite the change below.
      await queryClient.cancelQueries({ queryKey: notificationKeys.all });
      const { state, changed } = applyMarkRead(readState(queryClient), id, new Date().toISOString());
      if (changed) writeState(queryClient, state);
      return { changed, listWasFetching };
    },
    // The server's copy is the truth (it keeps the first read time).
    onSuccess: (notification) => {
      queryClient.setQueryData<Pages>(notificationKeys.list(), (data) => replaceNotification(data, notification) as Pages);
    },
    onError: (error, id, context) => {
      if (isNotFound(error)) {
        // It no longer exists (its post was deleted): drop the row. The count it held is gone with it.
        queryClient.setQueryData<Pages>(notificationKeys.list(), (data) => removeNotification(data, id) as Pages);
        return;
      }
      if (context?.changed) writeState(queryClient, applyMarkUnread(readState(queryClient), id));
      toast.error('Could not mark as read', { description: describeError(error) });
    },
    onSettled: (_data, _error, _id, context) => settle(queryClient, context?.listWasFetching ?? false),
  } satisfies MutationOptions<NotificationData, Error, string, { changed: boolean; listWasFetching: boolean }>;
}

export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation(markReadOptions(queryClient));
}

/** Mark everything read: every loaded row and the badge change at once; a failure puts them back. */
export function markAllReadOptions(queryClient: QueryClient) {
  return {
    mutationKey: notificationKeys.mutate,
    mutationFn: () => notificationApi.markAllRead(),
    onMutate: async () => {
      const listWasFetching = queryClient.isFetching({ queryKey: notificationKeys.list() }) > 0;
      await queryClient.cancelQueries({ queryKey: notificationKeys.all });
      const before = readState(queryClient);
      writeState(queryClient, applyMarkAllRead(before, new Date().toISOString()));
      return { ids: unreadIds(before.pages), previousCount: before.unread, listWasFetching };
    },
    onError: (error, _vars, context) => {
      if (context) writeState(queryClient, restoreUnread(readState(queryClient), context.ids, context.previousCount));
      toast.error('Could not mark all as read', { description: describeError(error) });
    },
    onSettled: (_data, _error, _vars, context) => settle(queryClient, context?.listWasFetching ?? false),
  } satisfies MutationOptions<MarkedAllRead, Error, void, { ids: string[]; previousCount: number | undefined; listWasFetching: boolean }>;
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();
  return useMutation(markAllReadOptions(queryClient));
}
