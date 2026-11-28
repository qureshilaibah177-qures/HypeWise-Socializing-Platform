import { useEffect, useState, useSyncExternalStore } from 'react';
import { contentApi } from '@/services/contentApi';
import type { PostImageData } from '@/types/content';
import { AttachmentController, type AttachmentDeps, type AttachmentSnapshot } from '@/utils/imageAttachments';
import { uploadErrorMessage } from '@/utils/imageErrors';
import { preparePostImage } from '@/utils/postImageProcess';

const browserDeps: AttachmentDeps = {
  process: preparePostImage,
  upload: (blob, signal) => contentApi.uploadImage(blob, signal),
  discard: (id) => contentApi.discardImage(id),
  createPreview: (file) => URL.createObjectURL(file),
  revokePreview: (url) => URL.revokeObjectURL(url),
  errorMessage: uploadErrorMessage,
};

/** The images of one post draft (composer or editor). `deps` is for tests; the app uses the real browser and API. */
export function useImageAttachments(initial: readonly PostImageData[] = [], deps: AttachmentDeps = browserDeps): { controller: AttachmentController; snapshot: AttachmentSnapshot } {
  const [controller] = useState(() => new AttachmentController(deps, initial));
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => () => controller.dispose(), [controller]);
  return { controller, snapshot };
}
