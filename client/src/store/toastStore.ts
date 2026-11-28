import { create } from 'zustand';

export type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
  /** Milliseconds before auto-dismiss. 0 keeps the toast until it is dismissed. */
  duration: number;
}

export interface ToastOptions {
  description?: string;
  duration?: number;
}

interface ToastState {
  toasts: ToastItem[];
  push: (variant: ToastVariant, title: string, options?: ToastOptions) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

const MAX_VISIBLE = 4;
let counter = 0;

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (variant, title, options = {}) => {
    counter += 1;
    const id = `toast-${Date.now()}-${counter}`;
    const item: ToastItem = {
      id,
      variant,
      title,
      description: options.description,
      duration: options.duration ?? 5000,
    };
    set((state) => ({ toasts: [...state.toasts, item].slice(-MAX_VISIBLE) }));
    return id;
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) })),
  clear: () => set({ toasts: [] }),
}));

/** Imperative API usable from anywhere (event handlers, services): toast.success('Saved'). */
export const toast = {
  success: (title: string, options?: ToastOptions) => useToastStore.getState().push('success', title, options),
  error: (title: string, options?: ToastOptions) => useToastStore.getState().push('error', title, options),
  info: (title: string, options?: ToastOptions) => useToastStore.getState().push('info', title, options),
  warning: (title: string, options?: ToastOptions) => useToastStore.getState().push('warning', title, options),
  dismiss: (id: string) => useToastStore.getState().dismiss(id),
};
