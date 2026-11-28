import type { CommentData, PostData } from '@/types/content';

const author = { id: 'u1', username: 'ada-lovelace', firstName: 'Ada', lastName: 'Lovelace', avatarUrl: null };

export function makePost(overrides: Partial<PostData> = {}): PostData {
  return {
    id: 'p1',
    content: 'Hello campus',
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
    isEdited: false,
    author,
    likeCount: 0,
    commentCount: 0,
    likedByViewer: false,
    isMine: false,
    images: [],
    ...overrides,
  };
}

export function makeComment(overrides: Partial<CommentData> = {}): CommentData {
  return {
    id: 'c1',
    postId: 'p1',
    content: 'Nice post',
    createdAt: '2026-11-01T10:05:00.000Z',
    updatedAt: '2026-11-01T10:05:00.000Z',
    isEdited: false,
    author: { ...author, id: 'u2', username: 'grace-hopper', firstName: 'Grace', lastName: 'Hopper' },
    isMine: false,
    ...overrides,
  };
}

/** The shape of a loaded infinite query: pages of items, newest first for posts. */
export function pagesOf<T>(...pages: { items: T[]; nextCursor?: string | null; total?: number }[]) {
  return {
    pages: pages.map((page) => ({ items: page.items, nextCursor: page.nextCursor ?? null, ...(page.total !== undefined ? { total: page.total } : {}) })),
    pageParams: pages.map((_, index) => (index === 0 ? undefined : `cursor-${index}`)),
  };
}
