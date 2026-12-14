/**
 * Deterministic playlist shuffling.
 *
 * A plain `Math.random()` shuffle would give every render a different order, so
 * the "next" video on the watch page would disagree with the order the viewer
 * started with. Seeding from the playlist id keeps one stable shuffle per
 * playlist across navigations, reloads and both server and client.
 */

function hashSeed(seed: string) {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const random = mulberry32(hashSeed(seed));
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

/**
 * Shuffles a playlist into a stable order for the given playlist id, keeping
 * the requested starting video first so the viewer starts where they clicked.
 */
export function shuffleFrom<T extends { id: string }>(
  items: readonly T[],
  playlistId: string,
  startId?: string,
): T[] {
  const shuffled = seededShuffle(items, playlistId);
  if (!startId) return shuffled;
  const startIndex = shuffled.findIndex((item) => item.id === startId);
  if (startIndex <= 0) return shuffled;
  const [start] = shuffled.splice(startIndex, 1);
  shuffled.unshift(start);
  return shuffled;
}
