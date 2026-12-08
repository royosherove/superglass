import type { Seen } from '../seen'

/**
 * In which order the spans of a request are played (docs/live-aws.md, "Routing"). AWS writes a span down when it
 * ENDS, so they arrive inside out: the tool's call first, the call to the agent last. Pure.
 */

/** The spans in the order they BEGAN; one that says no start keeps its place of arrival, after those that do. */
export function inOrder(spans: readonly Seen[]): Seen[] {
  const began = (seen: Seen): number => seen.start ?? Number.POSITIVE_INFINITY
  return spans
    .map((seen, came) => ({ seen, came }))
    .sort((a, b) => (began(a.seen) === began(b.seen) ? a.came - b.came : began(a.seen) < began(b.seen) ? -1 : 1))
    .map(({ seen }) => seen)
}

/** The first span of a request: the one with no span over it. */
export const isFirst = (seen: Seen): boolean => seen.parent === ''

/**
 * The call that is still open, for spans that came before the first span of their request: what THE ONE RULE is
 * asked in place of that first span. It happened where the topmost span that came happened, it has no span over
 * it, and it says no time: the call has not ended. Null where nothing came.
 */
export function openCallOf(spans: readonly Seen[]): Seen | null {
  const came = new Set(spans.map((seen) => seen.span))
  const top = inOrder(spans).find((seen) => !came.has(seen.parent))
  return top === undefined ? null : { ...top, calls: [], tool: '', type: '', name: '', span: top.parent, parent: '', seconds: null, failed: false, why: '' }
}
