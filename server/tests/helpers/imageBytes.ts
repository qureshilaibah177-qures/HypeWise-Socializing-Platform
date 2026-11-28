/** Minimal byte strings that start like real JPEG, PNG and WebP files. Enough for the server's signature check; not decodable pictures. */
export const JPEG = (size = 64): Uint8Array => Uint8Array.from({ length: size }, (_, i) => (i === 0 ? 0xff : i === 1 ? 0xd8 : i === 2 ? 0xff : i % 251));
export const PNG = (size = 64): Uint8Array =>
  Uint8Array.from({ length: size }, (_, i) => ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a][i] ?? i % 251));
export const WEBP = (size = 64): Uint8Array =>
  Uint8Array.from({ length: size }, (_, i) => ([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50][i] ?? i % 251));
export const GIF = (): Uint8Array => Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0]);
export const SVG = (): Uint8Array => new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
export const HTML = (): Uint8Array => new TextEncoder().encode('<html><script>alert(1)</script></html>');

export const toBuffer = (bytes: Uint8Array): Buffer => Buffer.from(bytes);
