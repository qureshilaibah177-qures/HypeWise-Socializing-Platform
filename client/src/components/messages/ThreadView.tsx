import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Button, Icon, Skeleton } from '@/components/ui';
import type { ConversationData, ThreadMessage } from '@/types/messages';
import { cn } from '@/utils/cn';
import { resolveImageUrl } from '@/utils/imageUrl';
import { dayLabel, displayName, messageTime, sameDay } from '@/utils/messageText';

export interface ThreadViewProps {
  conversation: ConversationData | undefined;
  /** The conversation itself could not be loaded (not yours, gone, or a network error). */
  conversationError: string | null;
  isPending: boolean;
  loadError: string | null;
  /** Oldest first. */
  messages: ThreadMessage[];
  viewerId: string;
  hasEarlier: boolean;
  isFetchingEarlier: boolean;
  /** The live connection is down: new messages may not appear until it returns. */
  offline: boolean;
  now?: number;
  onRetry: () => void;
  onLoadEarlier: () => void;
  onRetrySend: (message: ThreadMessage) => void;
  composer: ReactNode;
  backTo?: string;
}

export function ThreadView(props: ThreadViewProps) {
  const { conversation, conversationError, isPending, loadError, messages, viewerId, hasEarlier, isFetchingEarlier, offline, now, onRetry, onLoadEarlier, onRetrySend, composer, backTo } = props;

  if (conversationError) {
    return (
      <div role="alert" className="grid h-full place-items-center px-6 text-center">
        <div>
          <p className="text-sm font-semibold text-ink">This conversation is not available</p>
          <p className="mt-1 text-sm text-ink-muted">{conversationError}</p>
          <Button className="mt-4" variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  const name = conversation ? displayName(conversation.other) : '';
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b border-line px-3 py-3 sm:px-4">
        {backTo && (
          <Link to={backTo} aria-label="Back to conversations" className="grid size-9 place-items-center rounded-lg text-ink-muted hover:bg-surface-muted md:hidden">
            <Icon name="arrowRight" size={18} className="rotate-180" />
          </Link>
        )}
        {conversation ? (
          <Link to={`/in/${encodeURIComponent(conversation.other.username)}`} className="flex min-w-0 items-center gap-3 rounded-lg">
            <Avatar name={name} src={resolveImageUrl(conversation.other.avatarUrl)} size="sm" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-ink">{name}</span>
              <span className="block truncate text-xs text-ink-subtle">@{conversation.other.username}</span>
            </span>
          </Link>
        ) : (
          <Skeleton className="h-9 w-40" />
        )}
      </header>

      {offline && (
        <p role="status" className="bg-surface-muted px-4 py-1.5 text-center text-xs text-ink-muted">
          Reconnecting&hellip; new messages may be delayed.
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5" aria-live="polite">
        {isPending ? (
          <div role="status" aria-label="Loading messages" aria-busy="true" className="space-y-3">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="ml-auto h-10 w-1/2" />
            <Skeleton className="h-10 w-1/2" />
          </div>
        ) : loadError && messages.length === 0 ? (
          <div role="alert" className="py-10 text-center">
            <p className="text-sm font-semibold text-ink">Could not load messages</p>
            <p className="mt-1 text-sm text-ink-muted">{loadError}</p>
            <Button className="mt-4" variant="outline" size="sm" onClick={onRetry}>
              Try again
            </Button>
          </div>
        ) : (
          <>
            {hasEarlier && (
              <div className="pb-3 text-center">
                <Button variant="ghost" size="sm" loading={isFetchingEarlier} onClick={onLoadEarlier}>
                  Load earlier messages
                </Button>
              </div>
            )}
            {messages.length === 0 && <p className="py-10 text-center text-sm text-ink-muted">No messages yet. Say hello.</p>}
            <ul className="space-y-1.5">
              {messages.map((message, index) => {
                const mine = message.senderId.toLowerCase() === viewerId.toLowerCase();
                const previous = messages[index - 1];
                return (
                  <Fragment key={message.clientId || message.id}>
                    {(!previous || !sameDay(previous.createdAt, message.createdAt)) && (
                      <li className="py-2 text-center text-xs font-semibold text-ink-subtle">{dayLabel(message.createdAt, now)}</li>
                    )}
                    <li className={cn('flex', mine ? 'justify-end' : 'justify-start')} data-status={message.status ?? 'sent'}>
                      <div className={cn('max-w-[80%]', mine && 'text-right')}>
                        <p
                          className={cn(
                            'inline-block whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-left text-sm leading-relaxed',
                            mine ? 'bg-accent-strong text-on-accent' : 'bg-surface-muted text-ink',
                            message.status === 'sending' && 'opacity-70',
                            message.status === 'failed' && 'ring-2 ring-danger',
                          )}
                        >
                          {message.body}
                        </p>
                        <p className="mt-0.5 text-[0.6875rem] text-ink-subtle">
                          {message.status === 'sending' ? (
                            'Sending\u2026'
                          ) : message.status === 'failed' ? (
                            <>
                              <span className="font-semibold text-danger">Not sent.</span>{' '}
                              <button type="button" onClick={() => onRetrySend(message)} className="font-semibold text-accent hover:underline">
                                Retry
                              </button>
                            </>
                          ) : (
                            <time dateTime={message.createdAt}>{messageTime(message.createdAt)}</time>
                          )}
                        </p>
                      </div>
                    </li>
                  </Fragment>
                );
              })}
            </ul>
            <div data-thread-end />
          </>
        )}
      </div>

      {composer}
    </div>
  );
}
