import { create } from 'zustand';
import type { SocketStatus } from '@/types/messages';

interface SocketState {
  status: SocketStatus;
  setStatus: (status: SocketStatus) => void;
}

/** Whether the live connection is up. While it is not, the unread count falls back to polling. */
export const useSocketStore = create<SocketState>((set) => ({ status: 'closed', setStatus: (status) => set({ status }) }));
