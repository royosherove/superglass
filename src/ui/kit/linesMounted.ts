/** The most lines that a long sheet mounts at once. */
export const MOUNTED_MOST = 40

/** The lines that stand above the first line in sight and are still mounted, so a small scroll shows no gap. */
const MOUNTED_ABOVE = 10

/**
 * Which lines of a sheet are mounted while line `top` is the first in sight: all of a short sheet; else
 * `MOUNTED_MOST` of them, a few above the first in sight and the rest from it on. `from` is the first, `to` the
 * one after the last.
 */
export function linesMounted(count: number, top: number): { from: number; to: number } {
  if (count <= MOUNTED_MOST) return { from: 0, to: count }
  const from = Math.max(0, Math.min(Math.floor(top) - MOUNTED_ABOVE, count - MOUNTED_MOST))
  return { from, to: from + MOUNTED_MOST }
}
