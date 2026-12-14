/**
 * Parses the `?t=` deep-link parameter used by "copy link at current time".
 * Accepts a non-negative integer number of seconds and rejects anything else so
 * a malformed link simply starts from the beginning.
 */
export function parseStartSeconds(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}
