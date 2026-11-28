import { useEffect } from 'react';
import { APP_NAME, TAGLINE } from '@/utils/brand';

/** Sets the browser tab title: "Page · HypeWise", or the brand line when no page title is given. */
export function useDocumentTitle(title?: string): void {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : `${APP_NAME} — ${TAGLINE}`;
  }, [title]);
}
