import { describe, expect, it } from 'vitest';
import { makeNotification } from '@/test/notificationFactories';
import { actionText, actorName, badgeLabel, labelWithCount, notificationLink, previewText } from './notificationText';

describe('actionText and actorName', () => {
  it('describes each known kind', () => {
    expect(actionText(makeNotification({ type: 'POST_LIKE' }))).toBe('liked your post');
    expect(actionText(makeNotification({ type: 'POST_COMMENT' }))).toBe('commented on your post');
    expect(actionText(makeNotification({ type: 'FOLLOW', post: null }))).toBe('started following you');
  });
  it('uses a neutral line for a kind it does not know', () => {
    expect(actionText(makeNotification({ type: 'POST_SHARE' }))).toBe('has new activity for you');
  });
  it('names the actor, falling back to the username', () => {
    expect(actorName(makeNotification())).toBe('Grace Hopper');
    const bare = makeNotification();
    expect(actorName({ ...bare, actor: { ...bare.actor, firstName: '', lastName: '' } })).toBe('grace-hopper');
  });
});

describe('notificationLink', () => {
  it('follow -> the actor\'s profile', () => {
    expect(notificationLink(makeNotification({ type: 'FOLLOW', post: null }))).toBe('/in/grace-hopper');
  });
  it('like -> the post', () => {
    expect(notificationLink(makeNotification({ type: 'POST_LIKE', post: { id: 'p9', preview: '' } }))).toBe('/posts/p9');
  });
  it('comment -> the post with its comments open', () => {
    expect(notificationLink(makeNotification({ type: 'POST_COMMENT', post: { id: 'p9', preview: '' }, commentId: 'c1' }))).toBe('/posts/p9?comments=1');
  });
  it('encodes ids and usernames', () => {
    const n = makeNotification({ type: 'FOLLOW', post: null });
    expect(notificationLink({ ...n, actor: { ...n.actor, username: 'a b/c' } })).toBe('/in/a%20b%2Fc');
  });
  it('a like or comment without a post has nowhere to go; an unknown kind goes to its post if it has one', () => {
    expect(notificationLink(makeNotification({ type: 'POST_LIKE', post: null }))).toBeNull();
    expect(notificationLink(makeNotification({ type: 'POST_COMMENT', post: null }))).toBeNull();
    expect(notificationLink(makeNotification({ type: 'POST_SHARE', post: { id: 'p2', preview: '' } }))).toBe('/posts/p2');
    expect(notificationLink(makeNotification({ type: 'POST_SHARE', post: null }))).toBeNull();
  });
});

describe('previewText', () => {
  it('returns the preview, or null when there is none', () => {
    expect(previewText(makeNotification({ post: { id: 'p', preview: 'Hi there' } }))).toBe('Hi there');
    expect(previewText(makeNotification({ post: { id: 'p', preview: '   ' } }))).toBeNull();
    expect(previewText(makeNotification({ type: 'FOLLOW', post: null }))).toBeNull();
  });
});

describe('badgeLabel and labelWithCount', () => {
  it('hides zero, negative and unknown counts', () => {
    for (const count of [0, -3, undefined, Number.NaN]) expect(badgeLabel(count)).toBeNull();
  });
  it('shows the number up to 99 and "99+" beyond', () => {
    expect(badgeLabel(1)).toBe('1');
    expect(badgeLabel(99)).toBe('99');
    expect(badgeLabel(100)).toBe('99+');
    expect(badgeLabel(5000)).toBe('99+');
  });
  it('builds an accessible link name', () => {
    expect(labelWithCount('Notifications', 0)).toBe('Notifications');
    expect(labelWithCount('Notifications', 3)).toBe('Notifications, 3 unread');
    expect(labelWithCount('Notifications', 250)).toBe('Notifications, 99+ unread');
  });
});
