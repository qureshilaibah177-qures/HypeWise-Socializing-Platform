import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '@/components/posts/ConfirmDialog';
import { Modal } from '@/components/ui';
import { useDeleteStory, useMarkStoryViewed, useStoryFeed, useStoryViewers, useUserStories } from '@/hooks/useStories';
import { describeError } from '@/utils/apiErrors';
import { allGroups, progressFraction, startIndex, step, STORY_DURATION_MS } from '@/utils/storyLogic';
import { StoryViewerMessage, StoryViewerView } from './StoryViewerView';
import { ViewersListView } from './ViewersListView';

const TICK_MS = 50;

/**
 * Plays one person's stories. Next/previous and the timer move through them; past the end it goes to the next person in the
 * story bar (when the bar is loaded) or closes. The server decides what may be seen: a 404 here means expired or not allowed.
 */
export function StoryViewer({ username }: { username: string }) {
  const navigate = useNavigate();
  const group = useUserStories(username);
  const feed = useStoryFeed();
  const markViewed = useMarkStoryViewed();
  const remove = useDeleteStory();
  const [index, setIndex] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [held, setHeld] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const viewedIds = useRef(new Set<string>());
  const close = useCallback(() => navigate('/home'), [navigate]);

  const data = group.data;
  const groups = allGroups(feed.data);
  const current = data && index !== null ? data.stories[Math.min(index, data.stories.length - 1)] : undefined;

  // A different person starts from their first unwatched story.
  useEffect(() => {
    setIndex(null);
    setElapsed(0);
    setFailed(null);
  }, [username]);
  useEffect(() => {
    if (data && index === null) setIndex(startIndex(data));
  }, [data, index]);

  const go = useCallback(
    (direction: 1 | -1) => {
      if (!data || index === null) return;
      const next = step(groups.length > 0 ? groups : [data], username, index, direction);
      setElapsed(0);
      setFailed(null);
      if (next.kind === 'story') setIndex(next.index);
      else if (next.kind === 'group') navigate(`/stories/${encodeURIComponent(next.username)}`, { replace: true });
      else close();
    },
    [data, index, groups, username, navigate, close],
  );

  // Count a story as watched once it is on screen (never your own, and only once per story).
  useEffect(() => {
    if (current && !current.isMine && !viewedIds.current.has(current.id)) {
      viewedIds.current.add(current.id);
      markViewed.mutate(current.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  const paused = held || viewersOpen || confirmDelete || failed !== null;
  useEffect(() => {
    if (!current || paused) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setElapsed((value) => value + TICK_MS);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [current?.id, paused]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (current && progressFraction(elapsed) >= 1) go(1);
  }, [elapsed, current, go]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (viewersOpen || confirmDelete) return;
      if (event.key === 'ArrowRight') go(1);
      else if (event.key === 'ArrowLeft') go(-1);
      else if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, close, viewersOpen, confirmDelete]);

  const viewers = useStoryViewers(current?.id ?? '', viewersOpen && Boolean(current?.isMine));

  if (group.isPending) return <StoryViewerMessage loading error={null} onClose={close} />;
  if (group.isError) return <StoryViewerMessage loading={false} error={describeError(group.error)} onClose={close} />;
  if (!data || !current || index === null) return <StoryViewerMessage loading={index === null && Boolean(data)} error={null} onClose={close} />;

  return (
    <>
      <StoryViewerView
        group={data}
        story={current}
        index={Math.min(index, data.stories.length - 1)}
        progress={progressFraction(elapsed, STORY_DURATION_MS)}
        imageFailed={failed === current.id}
        paused={paused}
        onNext={() => go(1)}
        onPrevious={() => go(-1)}
        onClose={close}
        onImageError={() => setFailed(current.id)}
        onHold={setHeld}
        onOpenViewers={() => setViewersOpen(true)}
        onDelete={() => setConfirmDelete(true)}
      />
      <Modal open={viewersOpen} onClose={() => setViewersOpen(false)} title="Viewers" description="Only you can see who viewed your story.">
        <ViewersListView
          isPending={viewers.isPending}
          loadError={viewers.isError ? describeError(viewers.error) : null}
          viewers={viewers.data?.pages.flatMap((page) => page.items) ?? []}
          hasNextPage={viewers.hasNextPage}
          isFetchingNextPage={viewers.isFetchingNextPage}
          onRetry={() => void viewers.refetch()}
          onLoadMore={() => void viewers.fetchNextPage()}
        />
      </Modal>
      <ConfirmDialog
        open={confirmDelete}
        title="Delete this story?"
        confirmLabel="Delete"
        busy={remove.isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() =>
          remove.mutate(current.id, {
            onSuccess: () => {
              setConfirmDelete(false);
              setElapsed(0);
              // The story is gone: show the next one, or leave when it was the last.
              if (data.stories.length <= 1) close();
              else {
                void group.refetch();
                setIndex(Math.min(index, data.stories.length - 2));
              }
            },
            onSettled: () => setConfirmDelete(false),
          })
        }
      >
        It will be removed for everyone, including its picture. This cannot be undone.
      </ConfirmDialog>
    </>
  );
}
