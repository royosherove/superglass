import { LIVE_BUSY, LIVE_LONGEST_WAIT, LIVE_MOST_WAITING } from '../api/liveMessage'
import { passOverFeedMessage, receiveFeedMessage } from '../sim/liveFeed'

/**
 * What the page does with a `live` event of the stream it follows (server/live.ts): a message of live events
 * that an agent or a script sent through the app's server. It is handed to the feed's one door, which reads it
 * as it reads a WebSocket's.
 *
 * It rides the session's own chain of view actions, so that what was sent before an event has been done when
 * the event is read (an inner diagram opened, then an event for a shape inside it), and it waits for a change of
 * the diagram that is on its way (a shape drawn and named in an event within the same second). Not through the
 * view actions themselves: a live event opens no diagram, moves no view and says nothing.
 *
 * The wait is bounded, in count and in time: an event reports a moment, so events never pile up behind a held
 * drag and strike together afterwards. What is over the bound is counted and passed over.
 */

/** Messages that have arrived and wait for their turn. */
let waiting = 0

/** The frame as the server writes it, or null: what arrives came over the network, so anything else is dropped. */
function readFrame(data: string): { events: readonly unknown[]; by: string } | null {
  let frame: unknown
  try {
    frame = JSON.parse(data)
  } catch {
    return null
  }
  if (typeof frame !== 'object' || frame === null) return null
  const { events, by } = frame as { events?: unknown; by?: unknown }
  return Array.isArray(events) && typeof by === 'string' ? { events, by } : null
}

/**
 * Takes one `live` frame. `after` is the end of the session's chain and `reloading` answers the reload that is
 * under way, if one is. Answers the new end of the chain, which never rejects.
 */
export function liveFromServer(data: string, after: Promise<void>, reloading: () => Promise<void> | null): Promise<void> {
  const frame = readFrame(data)
  if (frame === null) return after
  const { events, by } = frame
  if (waiting >= LIVE_MOST_WAITING) {
    passOverFeedMessage(LIVE_BUSY, by)
    return after
  }
  waiting++
  let waits = true
  /** The message's one end: shown in its turn, or passed over because its turn did not come in time. */
  const end = (inTime: boolean): void => {
    if (!waits) return
    waits = false
    waiting--
    clearTimeout(tooLong)
    if (inTime) receiveFeedMessage(events, by)
    else passOverFeedMessage(LIVE_BUSY, by)
  }
  const tooLong = setTimeout(() => end(false), LIVE_LONGEST_WAIT * 1000)
  return after
    .then(async () => {
      // After any change that was announced before it: the event may name a shape that change adds.
      for (let reload = reloading(); waits && reload !== null; reload = reloading()) await reload
      end(true)
    })
    .catch((error: unknown) => {
      console.error('A live event from the server could not be shown', error)
    })
}
