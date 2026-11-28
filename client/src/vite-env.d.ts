/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the REST API, e.g. http://localhost:5000/api/v1 */
  readonly VITE_API_URL?: string;
  /** Origin of the Socket.IO server (used from the real-time phase onwards). */
  readonly VITE_SOCKET_URL?: string;
}
