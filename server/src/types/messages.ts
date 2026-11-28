export interface ConversationUserView {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  /** Server path of the avatar, or null. */
  avatarUrl: string | null;
}

export interface MessageView {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
  /** The id the sender's browser made for this send; lets it match the stored message to the one it showed while sending. */
  clientId: string;
}

export interface LastMessageView {
  id: string;
  senderId: string;
  /** Start of the text on one line, shortened with an ellipsis. */
  preview: string;
  createdAt: string;
}

export interface ConversationView {
  id: string;
  other: ConversationUserView;
  lastMessage: LastMessageView | null;
  /** Messages from the other person that the viewer has not marked read. */
  unreadCount: number;
  /** Time of the latest message (creation time while empty). */
  activityAt: string;
  /** False when neither person follows the other any more (or the other account is gone): history stays readable, sending is refused. */
  canMessage: boolean;
}
