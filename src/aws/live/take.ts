import { dueAt, holdSpan, newHold, takeDue } from './hold'
import { forgetWaiting, playBatch } from './play'
import { readAws } from './said'
import { emptyAwsLive, useAwsLive } from './store'

/**
 * THE DOOR OF AN EVENT FROM AWS (docs/live-aws.md, "Routing"): the live feed hands every event that has the key
 * `aws` or `awsSource` here and counts nothing of it. A span is held until its request is whole (./hold.ts) and
 * then played (./play.ts); a frame of the connection's state is kept for the chip. Taking an event moves none of
 * the live feed's counters: a hop is counted when it is played.
 */

let hold = newHold()
let timer: ReturnType<typeof setTimeout> | null = null

/** Takes one event. Null, or the one sentence for an event that is not in the form: the feed counts it ignored. */
export function takeAws(event: unknown): string | null {
  const said = readAws(event)
  if ('problem' in said) return said.problem
  if ('source' in said) {
    useAwsLive.setState({ source: { frame: said.source, at: Date.now() } })
    return null
  }
  // A log line, a metric, and a span that names no request, wait for nothing.
  if (said.seen.source !== 'span' || said.seen.trace === '') playBatch({ spans: [said.seen], open: null, late: false, held: 0 })
  else holdSpan(hold, said.seen, Date.now())
  playWhenDue()
  return null
}

/** Sets the one timer of the hold. Never at once: every event of a message is taken before any of it is played. */
function playWhenDue(): void {
  if (timer !== null) clearTimeout(timer)
  const due = dueAt(hold)
  timer = due === null ? null : setTimeout(playDue, Math.max(0, due - Date.now()))
}

function playDue(): void {
  timer = null
  for (const batch of takeDue(hold, Date.now())) playBatch(batch)
  playWhenDue()
}

/** For tests: as if the page had just been loaded. */
export function resetAwsLive(): void {
  if (timer !== null) clearTimeout(timer)
  timer = null
  hold = newHold()
  forgetWaiting()
  emptyAwsLive()
}
