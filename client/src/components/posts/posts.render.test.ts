import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { makeComment, makePost } from '@/test/factories';
import { CommentItemView } from './CommentItemView';
import { CommentThreadView } from './CommentThreadView';
import { PostCardView, type PostCardViewProps } from './PostCardView';
import { PostListView, type PostListViewProps } from './PostListView';
import { PostTextArea } from './PostTextArea';

const html = (element: ReactElement) => renderToStaticMarkup(createElement(MemoryRouter, null, element));
const noop = () => undefined;
const NOW = Date.parse('2026-11-01T10:30:00.000Z');

function card(overrides: Partial<PostCardViewProps> = {}) {
  return html(
    createElement(PostCardView, {
      post: makePost(),
      now: NOW,
      onToggleLike: noop,
      onSave: async () => undefined,
      onDelete: async () => undefined,
      commentsOpen: false,
      onToggleComments: noop,
      ...overrides,
    }),
  );
}

describe('PostCardView', () => {
  it('shows the author, handle, relative time and the text', () => {
    const out = card();
    expect(out).toContain('Ada Lovelace');
    expect(out).toContain('@ada-lovelace');
    expect(out).toContain('30m');
    expect(out).toContain('Hello campus');
    expect(out).toContain('href="/in/ada-lovelace"');
  });
  it('escapes markup in the text instead of executing it', () => {
    const out = card({ post: makePost({ content: '<script>alert(1)</script>' }) });
    expect(out).not.toContain('<script>');
    expect(out).toContain('&lt;script&gt;');
  });
  it('shows "Edited" only when the post was edited', () => {
    expect(card()).not.toContain('Edited');
    expect(card({ post: makePost({ isEdited: true, updatedAt: '2026-11-01T10:20:00.000Z' }) })).toContain('Edited');
  });
  it('offers edit and delete only on the viewer\'s own posts', () => {
    const others = card({ post: makePost({ isMine: false }) });
    expect(others).not.toContain('aria-label="Edit post"');
    expect(others).not.toContain('aria-label="Delete post"');
    const mine = card({ post: makePost({ isMine: true }) });
    expect(mine).toContain('aria-label="Edit post"');
    expect(mine).toContain('aria-label="Delete post"');
  });
  it('shows an unliked heart with its count and an accessible label', () => {
    const out = card({ post: makePost({ likeCount: 3 }) });
    expect(out).toContain('aria-pressed="false"');
    expect(out).toContain('Like this post, 3 likes');
  });
  it('shows a liked heart as pressed, with the unlike label', () => {
    const out = card({ post: makePost({ likeCount: 1, likedByViewer: true }) });
    expect(out).toContain('aria-pressed="true"');
    expect(out).toContain('Unlike this post, 1 like');
  });
  it('disables the like button while a like is being saved', () => {
    expect(card({ likePending: true })).toMatch(/<button[^>]*disabled[^>]*aria-pressed/);
  });
  it('shows the comment count and keeps the thread hidden until opened', () => {
    const closed = card({ post: makePost({ commentCount: 2 }), commentsSlot: createElement('p', null, 'THREAD') });
    expect(closed).toContain('Show comments, 2 comments');
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).not.toContain('THREAD');
    const open = card({ post: makePost({ commentCount: 2 }), commentsOpen: true, commentsSlot: createElement('p', null, 'THREAD') });
    expect(open).toContain('Hide comments, 2 comments');
    expect(open).toContain('THREAD');
  });
  it('opens in edit mode with the current text, a counter, and Save disabled until something changes', () => {
    const out = card({ post: makePost({ isMine: true }), initialEditing: true });
    expect(out).toContain('<textarea');
    expect(out).toContain('Hello campus');
    expect(out).toContain('12 / 2000');
    expect(out).toMatch(/<button[^>]*disabled[^>]*>[^<]*(<[^>]+>)*Save/);
  });
  it('flags an over-long text in the editor', () => {
    const out = card({ post: makePost({ isMine: true, content: 'a'.repeat(2001) }), initialEditing: true });
    expect(out).toContain('2001 / 2000');
    expect(out).toContain('Post must be 2000 characters or fewer');
  });
});

describe('CommentItemView', () => {
  const view = (overrides = {}) =>
    html(createElement(CommentItemView, { comment: makeComment(), now: NOW, onSave: async () => undefined, onDelete: async () => undefined, ...overrides }));

  it('shows author, text and time, with no controls on someone else\'s comment', () => {
    const out = view();
    expect(out).toContain('Grace Hopper');
    expect(out).toContain('Nice post');
    expect(out).not.toContain('aria-label="Edit comment"');
    expect(out).not.toContain('aria-label="Delete comment"');
  });
  it('shows controls and the Edited marker where they apply', () => {
    const out = view({ comment: makeComment({ isMine: true, isEdited: true }) });
    expect(out).toContain('aria-label="Edit comment"');
    expect(out).toContain('aria-label="Delete comment"');
    expect(out).toContain('Edited');
  });
  it('opens an editor with a 1,000 character counter', () => {
    const out = view({ comment: makeComment({ isMine: true }), initialEditing: true });
    expect(out).toContain('<textarea');
    expect(out).toContain('9 / 1000');
  });
});

describe('PostTextArea', () => {
  const area = (props: Partial<Parameters<typeof PostTextArea>[0]> = {}) =>
    html(createElement(PostTextArea, { label: 'Share an update', value: 'hi', onChange: noop, max: 10, ...props }));

  it('has an accessible name and a live counter', () => {
    const out = area();
    expect(out).toContain('Share an update');
    expect(out).toContain('2 / 10');
  });
  it('marks the field invalid and shows the message when there is an error', () => {
    const out = area({ error: 'Post cannot be empty' });
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain('role="alert"');
    expect(out).toContain('Post cannot be empty');
  });
  it('marks the field invalid when over the limit', () => {
    expect(area({ value: 'a'.repeat(11) })).toContain('aria-invalid="true"');
  });
});

describe('PostListView states', () => {
  const base: PostListViewProps = {
    isPending: false,
    loadError: null,
    refreshFailed: false,
    loadMoreFailed: false,
    posts: [],
    hasNextPage: false,
    isFetchingNextPage: false,
    onRetry: noop,
    onLoadMore: noop,
    renderPost: (post) => createElement('p', { id: `post-${post.id}` }, post.content),
    emptyIcon: 'layers',
    emptyTitle: 'Your feed is empty',
    emptyDescription: 'Share your first update.',
  };
  const list = (overrides: Partial<PostListViewProps> = {}) => html(createElement(PostListView, { ...base, ...overrides }));

  it('shows loading placeholders while the first page loads', () => {
    const out = list({ isPending: true });
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain('Loading content');
    expect(out).not.toContain('Your feed is empty');
  });
  it('shows the error with a retry button when loading fails', () => {
    const out = list({ loadError: 'Unable to reach the server.' });
    expect(out).toContain('Could not load posts');
    expect(out).toContain('Unable to reach the server.');
    expect(out).toContain('Try again');
  });
  it('shows the empty state, with its action, when there are no posts', () => {
    const out = list({ emptyAction: createElement('a', { href: '/search' }, 'Find people to follow') });
    expect(out).toContain('Your feed is empty');
    expect(out).toContain('Find people to follow');
    expect(out).not.toContain('role="feed"');
  });
  it('renders each post in order', () => {
    const out = list({ posts: [makePost({ id: 'a', content: 'first' }), makePost({ id: 'b', content: 'second' })] });
    expect(out).toContain('role="feed"');
    expect(out.indexOf('id="post-a"')).toBeLessThanOrEqual(out.indexOf('id="post-b"'));
    expect(out).toContain('second');
  });
  it('shows a profile heading with the total', () => {
    const out = list({ posts: [makePost()], total: 7, heading: (n) => `${n} posts` });
    expect(out).toContain('7 posts');
  });
  it('offers "Show more" only when another page exists', () => {
    expect(list({ posts: [makePost()] })).not.toContain('Show more');
    expect(list({ posts: [makePost()], hasNextPage: true })).toContain('Show more');
  });
  it('keeps showing posts when a refresh or a next page fails, and says so', () => {
    const refresh = list({ posts: [makePost({ content: 'still here' })], refreshFailed: true });
    expect(refresh).toContain('still here');
    expect(refresh).toContain('Could not refresh');
    const more = list({ posts: [makePost()], hasNextPage: true, loadMoreFailed: true });
    expect(more).toContain('Could not load more posts.');
    expect(more).toContain('Try again');
  });
});

describe('CommentThreadView states', () => {
  const base = {
    box: createElement('div', null, 'BOX'),
    isPending: false,
    loadError: null,
    comments: [],
    hasNextPage: false,
    isFetchingNextPage: false,
    loadMoreFailed: false,
    onRetry: noop,
    onLoadMore: noop,
    renderComment: (comment: { id: string; content: string }) => createElement('li', { key: comment.id }, comment.content),
  };
  const thread = (overrides = {}) => html(createElement(CommentThreadView, { ...base, ...overrides }));

  it('always shows the comment box', () => {
    expect(thread()).toContain('BOX');
  });
  it('shows loading, error and empty states', () => {
    expect(thread({ isPending: true })).toContain('Loading comments');
    expect(thread({ isPending: true })).not.toContain('No comments yet');
    const failed = thread({ loadError: 'Boom' });
    expect(failed).toContain('Boom');
    expect(failed).toContain('Try again');
    expect(failed).not.toContain('No comments yet');
    expect(thread()).toContain('No comments yet. Start the conversation.');
  });
  it('lists comments and offers "Show more comments" when there are more', () => {
    const out = thread({ comments: [makeComment({ id: 'c1', content: 'alpha' }), makeComment({ id: 'c2', content: 'beta' })], hasNextPage: true });
    expect(out).toContain('alpha');
    expect(out).toContain('beta');
    expect(out).toContain('Show more comments');
    expect(out).not.toContain('No comments yet');
  });
});
