/** A page's row is dropped when its last stretch is older than this: the table holds the last minute's pages alone. */
const MINUTE_MS = 60_000

/**
 * How many stretches each page handed over in the last minute. `over(page, now)` counts this one in and answers
 * false, or answers true where the page is at `aMinute` already. A page names itself, and a name may be new at
 * every load: so every call first drops the pages that handed nothing over for a minute.
 */
export function pageRate(aMinute: number): { over(page: string, now: number): boolean; pages(): number } {
  const handed = new Map<string, number[]>()
  return {
    pages: () => handed.size,
    over(page, now) {
      for (const [name, times] of handed) if (now - times[times.length - 1] >= MINUTE_MS) handed.delete(name)
      const recent = (handed.get(page) ?? []).filter((at) => now - at < MINUTE_MS)
      if (recent.length >= aMinute) return true
      handed.set(page, [...recent, now])
      return false
    },
  }
}
