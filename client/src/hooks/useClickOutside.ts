import { useEffect, type RefObject } from 'react';

/** Calls `handler` when a pointer press lands outside the referenced element. */
export function useClickOutside<T extends HTMLElement>(ref: RefObject<T | null>, handler: () => void, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const onPointerDown = (event: PointerEvent) => {
      const element = ref.current;
      if (element && event.target instanceof Node && !element.contains(event.target)) handler();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [ref, handler, enabled]);
}
