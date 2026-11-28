import { validateImageFile } from './image';
import { CANNOT_PROCESS_MESSAGE, encodeUnderLimit, fitWithin } from './postImages';

/**
 * Decodes a chosen photo, shrinks it and re-encodes it as JPEG under the 2 MB limit.
 * Re-encoding through a canvas drops all metadata (EXIF: GPS position, camera, time). The photo's orientation is
 * applied while decoding, so it still looks right without the EXIF tag. Transparency is flattened onto white.
 * Throws an Error with a user-facing message on failure. Needs a browser (createImageBitmap and canvas).
 */
export async function preparePostImage(file: File): Promise<Blob> {
  const problem = validateImageFile(file);
  if (problem) throw new Error(problem);

  const options: ImageBitmapOptions = {};
  Object.assign(options, { imageOrientation: 'from-image' });

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, options);
  } catch {
    throw new Error('That image could not be read. Try a different file.');
  }

  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error(CANNOT_PROCESS_MESSAGE);
    return await encodeUnderLimit(
      (scale, quality) => {
        const { width, height } = fitWithin(bitmap.width, bitmap.height, undefined, scale);
        canvas.width = width;
        canvas.height = height;
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, width, height);
        context.drawImage(bitmap, 0, 0, width, height);
        return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      },
    );
  } finally {
    bitmap.close();
  }
}
