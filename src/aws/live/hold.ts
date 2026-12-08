import type { Seen } from '../seen'
import { inOrder, isFirst, openCallOf } from './order'

/**
 * WHEN A REQUEST IS PLAYED (docs/live-aws.md, "Routing"): live is inside out, so the spans of one trace are held
 * until the request is whole. Pure: every moment is handed in, in milliseconds.
 *
 * The three ends of a hold: the first span of the request has come (it is whole: at once); no new span of it came
 * for five seconds; twenty seconds at the most. A trace that was played stays known: spans of it that come later
 * are a FURTHER batch by the same rule, never the whole again.
 */

/** With no new span of a request for this long, what there is of it is played. */
export const QUIET_MS = 5_000
/** A request is never held longer than this. */
export const LONGEST_MS = 20_000
/** How many requests stay known. */
const TRACES_MOST = 50

interface Trace {
  waiting: Seen[]
  /** When the first of the waiting spans came. */
  since: number
  /** When the latest came. */
  latest: number
  /** The call was played as still open: its first span had not come. */
  saidOpen: boolean
  /** Its first span has come and was played: the call has ended. */
  ended: boolean
}

export interface Hold {
  traces: Map<string, Trace>
}

/** What of one request is played together. */
export interface Batch {
  /** Its spans, in the order they began. */
  spans: Seen[]
  /** The call that is still open: to play before the spans, once for a request whose first span has not come. */
  open: Seen | null
  /** The first span is among them and the call was played as still open before: that hop is lit already. */
  late: boolean
  /** For how long the batch was held, in milliseconds. */
  held: number
}

export const newHold = (): Hold => ({ traces: new Map() })

/** Takes one span of a trace into the hold. */
export function holdSpan(hold: Hold, seen: Seen, now: number): void {
  const trace = hold.traces.get(seen.trace) ?? { waiting: [], since: now, latest: now, saidOpen: false, ended: false }
  if (trace.waiting.length === 0) trace.since = now
  trace.waiting.push(seen)
  trace.latest = now
  hold.traces.set(seen.trace, trace)
  for (const [id, known] of hold.traces) {
    if (hold.traces.size <= TRACES_MOST) break
    if (known.waiting.length === 0) hold.traces.delete(id)
  }
}

/** When what waits of a trace is played: null where nothing waits. */
function due(trace: Trace): number | null {
  if (trace.waiting.length === 0) return null
  return trace.waiting.some(isFirst) ? trace.since : Math.min(trace.latest + QUIET_MS, trace.since + LONGEST_MS)
}

/** The earliest moment at which something of the hold is played: null while nothing waits. */
export function dueAt(hold: Hold): number | null {
  const moments = [...hold.traces.values()].map(due).filter((moment) => moment !== null)
  return moments.length === 0 ? null : Math.min(...moments)
}

/** Takes out of the hold what is played at this moment: one batch a trace, the request that began first first. */
export function takeDue(hold: Hold, now: number): Batch[] {
  const batches: Batch[] = []
  for (const trace of hold.traces.values()) {
    const moment = due(trace)
    if (moment === null || moment > now) continue
    const spans = inOrder(trace.waiting)
    const whole = spans.some(isFirst)
    const open = whole || trace.saidOpen || trace.ended ? null : openCallOf(spans)
    batches.push({ spans, open, late: whole && trace.saidOpen, held: now - trace.since })
    trace.saidOpen ||= open !== null
    trace.ended ||= whole
    trace.waiting = []
  }
  const firsts = inOrder(batches.map((batch) => batch.spans[0]))
  return batches.sort((a, b) => firsts.indexOf(a.spans[0]) - firsts.indexOf(b.spans[0]))
}
