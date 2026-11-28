import type { ConversationData } from '@/types/messages';
import { MESSAGE_MAX_LENGTH } from '@/services/messageApi';

export function displayName(user: { firstName: string; lastName: string; username: string }): string {
  return `${user.firstName} ${user.lastName}`.trim() || user.username;
}

/** The text to send, or an error to show. Mirrors the server: trimmed, 1 to 2000 characters, no NUL. */
export function validateMessage(raw: string): { ok: true; body: string } | { ok: false; error: string } {
  const body = raw.trim();
  if (body === '') return { ok: false, error: 'Write a message first.' };
  if (body.length > MESSAGE_MAX_LENGTH) return { ok: false, error: `Messages can be up to ${MESSAGE_MAX_LENGTH} characters.` };
  if (body.includes('\u0000')) return { ok: false, error: 'This message contains characters that are not allowed.' };
  return { ok: true, body };
}

/** Only a number is shown on the badge; 100+ is shortened. Zero and unknown show nothing. */
export function messageBadgeLabel(count: number | undefined): string | null {
  if (!count || count < 1) return null;
  return count > 99 ? '99+' : String(count);
}

export function conversationPath(id: string): string {
  return `/messages/${encodeURIComponent(id)}`;
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const longDayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

const startOfDay = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);

/** "3:05 PM" today, "Yesterday", otherwise "Nov 2". Used in the conversation list. */
export function listTimeLabel(iso: string, now: number = Date.now()): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return '';
  const days = Math.round((startOfDay(now) - startOfDay(at)) / 86_400_000);
  if (days <= 0) return timeFormat.format(at);
  if (days === 1) return 'Yesterday';
  return dayFormat.format(at);
}

/** "Today", "Yesterday" or "Monday, November 2": the divider between days in a thread. */
export function dayLabel(iso: string, now: number = Date.now()): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return '';
  const days = Math.round((startOfDay(now) - startOfDay(at)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return longDayFormat.format(at);
}

export const messageTime = (iso: string): string => (Number.isNaN(Date.parse(iso)) ? '' : timeFormat.format(Date.parse(iso)));

export const sameDay = (a: string, b: string): boolean => startOfDay(Date.parse(a)) === startOfDay(Date.parse(b));

/** The preview line in the list: your own messages are prefixed so you can tell who spoke last. */
export function previewLine(conversation: ConversationData, viewerId: string): string {
  const last = conversation.lastMessage;
  if (!last) return 'No messages yet';
  return last.senderId.toLowerCase() === viewerId.toLowerCase() ? `You: ${last.preview}` : last.preview;
}

/** An id the server accepts as clientId (a UUID). Falls back when crypto.randomUUID is missing (plain http on a LAN address). */
export function newClientId(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
