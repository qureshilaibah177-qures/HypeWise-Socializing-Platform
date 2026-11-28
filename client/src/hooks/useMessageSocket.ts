import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { MessageSocket } from '@/services/messageSocket';
import { refreshSession } from '@/services/api';
import { getAccessToken } from '@/services/session';
import { useSocketStore } from '@/store/socketStore';
import { SOCKET_URL } from '@/utils/env';
import { stored, upsertMessage, type ThreadPages } from '@/utils/messageCache';
import { socketUrl } from '@/utils/messageSocketRules';
import { messageKeys, refreshMessaging } from './useMessages';

/**
 * Mount once, in the signed-in app shell: the app's single WebSocket. Frames only ever refresh what the screens show:
 *  - message:new   -> the message is put into that thread if it is loaded (matched by id/clientId, so a duplicate is ignored),
 *                     and the list and the badge are refetched from the server.
 *  - conversation:read -> read in another tab: refetch.
 *  - ready         -> (also after every reconnect) refetch everything, which fills any gap from while the socket was down.
 */
export function useMessageSocket(): void {
  const queryClient = useQueryClient();
  const setStatus = useSocketStore((state) => state.setStatus);

  useEffect(() => {
    const socket = new MessageSocket({
      url: socketUrl(SOCKET_URL),
      createSocket: (url) => new WebSocket(url),
      getToken: getAccessToken,
      refreshToken: async () => (await refreshSession()).accessToken,
      onStatus: setStatus,
      onReady: () => refreshMessaging(queryClient),
      onFrame: (frame) => {
        if (frame.type === 'message:new') {
          queryClient.setQueryData<ThreadPages>(messageKeys.thread(frame.conversationId), (data) => upsertMessage(data, stored(frame.message)));
          refreshMessaging(queryClient, frame.conversationId);
        } else if (frame.type === 'conversation:read') {
          refreshMessaging(queryClient, frame.conversationId);
        }
      },
    });
    socket.start();
    const wake = () => socket.reconnectNow();
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      socket.stop();
    };
  }, [queryClient, setStatus]);
}
