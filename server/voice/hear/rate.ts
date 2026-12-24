/** A page's row is dropped when its last stretch is older than this: the table holds the last minute's pages alone. */
const MINUTE_MS = 60_000

/**
 * How many stretches each page handed over in the last minute. `over(page, now)` counts this one in and answers
 * false, or answers true where the page is at `aMinute` already. A page names itself, and a name may be new at
 * every load: so every call first drops the pages that handed nothing over for a minute. `wait(page, now)` is how
 * long until the page is taken again, in milliseconds: until its oldest time is a minute old, and nought where
 * it would be taken now. Asked under one name alone, it counts what a whole server did.
 */
export function pageRate(aMinute: number): { over(page: string, now: number): boolean; wait(page: string, now: number): number; pages(): number; times(): number } {
  const handed = new Map<string, number[]>()
  /** The times of a page that are not a minute old. */
  const recentOf = (page: string, now: number): number[] => (handed.get(page) ?? []).filter((at) => now - at < MINUTE_MS)
  return {
    pages: () => handed.size,
    /** The times that are kept, of every page together. */
    times: () => [...handed.values()].reduce((sum, times) => sum + times.length, 0),
    over(page, now) {
      for (const [name, times] of handed) if (now - times[times.length - 1] >= MINUTE_MS) handed.delete(name)
      const recent = recentOf(page, now)
      if (recent.length >= aMinute) return true
      handed.set(page, [...recent, now])
      return false
    },
    wait(page, now) {
      const recent = recentOf(page, now)
      return recent.length >= aMinute ? MINUTE_MS - (now - recent[0]) : 0
    },
  }
}
