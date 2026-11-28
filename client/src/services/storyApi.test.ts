import { describe, expect, it } from 'vitest';
import { storyFeedPath, storyViewersPath } from './storyApi';

describe('story paths', () => {
  it('pages the bar with an explicit limit and optional cursor', () => {
    expect(storyFeedPath(undefined)).toBe('/stories?limit=20');
    expect(storyFeedPath('abc')).toBe('/stories?limit=20&cursor=abc');
  });
  it('encodes ids for viewers', () => {
    expect(storyViewersPath('a/b', 'c')).toBe('/stories/a%2Fb/viewers?limit=30&cursor=c');
  });
});
