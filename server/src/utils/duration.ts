const UNIT_SECONDS = { s: 1, m: 60, h: 3600, d: 86_400 } as const;

/** Parses "30s", "15m", "12h" or "7d" into whole seconds. Returns null for anything else, including zero. */
export function parseDuration(value: string): number | null {
  const match = /^(\d+)\s*([smhd])$/i.exec(value.trim());
  if (!match) return null;

  const unit = match[2]!.toLowerCase() as keyof typeof UNIT_SECONDS;
  const seconds = Number(match[1]) * UNIT_SECONDS[unit];
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
}
