export type ClassValue = string | false | null | undefined;

/** Joins class names, skipping falsy values. Compose classes so they do not conflict (no tailwind-merge). */
export function cn(...values: ClassValue[]): string {
  return values.filter(Boolean).join(' ');
}
