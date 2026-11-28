/** Phase 7 WebSocket settings. */
export const SOCKET_PATH = '/ws';
/** A new connection must send its access token within this time, or it is closed. */
export const SOCKET_AUTH_TIMEOUT_MS = 5_000;
/** Pings every 30 s; a connection that did not answer the previous ping is dropped. */
export const SOCKET_HEARTBEAT_MS = 30_000;
/** Nothing the browser sends is larger than a token. */
export const SOCKET_MAX_PAYLOAD_BYTES = 4_096;
export const SOCKET_MAX_TOKEN_LENGTH = 2_048;
/** Tabs a user can have connected at once; the oldest is closed when another opens. */
export const SOCKET_MAX_CONNECTIONS_PER_USER = 5;
/** Incoming frames allowed per window, per connection (pings and the handshake). */
export const SOCKET_MAX_FRAMES_PER_WINDOW = 20;
export const SOCKET_FRAME_WINDOW_MS = 10_000;

/** Application close codes (4000-4999 are free for applications). The browser reads these to decide whether to reconnect. */
export const CLOSE_BAD_HANDSHAKE = 4400;
/** Not signed in, bad token, or the token expired. The client refreshes its token and reconnects. */
export const CLOSE_UNAUTHENTICATED = 4401;
export const CLOSE_TOO_MANY_CONNECTIONS = 4429;
