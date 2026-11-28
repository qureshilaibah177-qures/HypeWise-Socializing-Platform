import type { ImageKind } from '@/types/profile';

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_SOURCE_BYTES = 10 * 1024 * 1024;

/** Output sizes and the server's byte limits (server/src/services/imageValidation.ts), with a little headroom. */
export const IMAGE_OUTPUT: Record<ImageKind, { width: number; height: number; maxBytes: number }> = {
  avatar: { width: 512, height: 512, maxBytes: 2 * 1024 * 1024 - 1024 },
  cover: { width: 1500, height: 500, maxBytes: 4 * 1024 * 1024 - 1024 },
};

/** Returns a message for an unusable file, or null when it can be processed. */
export function validateImageFile(file: { type: string; size: number }): string | null {
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) return 'Choose a JPEG, PNG or WebP image.';
  if (file.size === 0) return 'That file is empty.';
  if (file.size > MAX_SOURCE_BYTES) return 'Choose an image smaller than 10 MB.';
  return null;
}

export interface CropPlan {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  outW: number;
  outH: number;
}

/** Centre-crops the source to the target aspect ratio and scales down (never up) to at most the target size. */
export function computeCrop(srcW: number, srcH: number, targetW: number, targetH: number): CropPlan {
  const aspect = targetW / targetH;
  let sw = srcW;
  let sh = srcH;
  if (srcW / srcH > aspect) sw = Math.round(srcH * aspect);
  else sh = Math.round(srcW / aspect);
  const sx = Math.round((srcW - sw) / 2);
  const sy = Math.round((srcH - sh) / 2);
  const scale = Math.min(1, targetW / sw);
  return { sx, sy, sw, sh, outW: Math.max(1, Math.round(sw * scale)), outH: Math.max(1, Math.round(sh * scale)) };
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

/**
 * Decodes the chosen file, crops and shrinks it, and re-encodes it as JPEG. Re-encoding also drops EXIF
 * metadata such as GPS position. Throws an Error with a user-facing message on failure.
 */
export async function prepareImage(file: File, kind: ImageKind): Promise<Blob> {
  const problem = validateImageFile(file);
  if (problem) throw new Error(problem);

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('That image could not be read. Try a different file.');
  }

  try {
    const target = IMAGE_OUTPUT[kind];
    const plan = computeCrop(bitmap.width, bitmap.height, target.width, target.height);
    const canvas = document.createElement('canvas');
    canvas.width = plan.outW;
    canvas.height = plan.outH;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Your browser cannot process images.');
    // JPEG has no transparency: flatten PNG/WebP transparency onto white.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, plan.outW, plan.outH);
    context.drawImage(bitmap, plan.sx, plan.sy, plan.sw, plan.sh, 0, 0, plan.outW, plan.outH);

    for (const quality of [0.88, 0.7, 0.5]) {
      const blob = await toBlob(canvas, quality);
      if (blob && blob.size <= target.maxBytes) return blob;
    }
    throw new Error('That image is too large even after compression. Try a smaller one.');
  } finally {
    bitmap.close();
  }
}
