/**
 * A message of live events (docs/live-feed.md): its limits and its sentences, in the one place that both sides
 * of the wire read. The server passes a message on and reads nothing of an event; the page's feed
 * (`src/sim/liveFeed.ts`) is the one reader. So what is said here is about a MESSAGE, never about an event: how
 * large it may be, how many events it may hold, how fast messages may come, and what is said when one is
 * passed over whole.
 *
 * Pure: nothing of the window and nothing of Node, so the server, the command line and the page may import it.
 */

/** Most events one message may hold: the rest of a longer one are not shown. */
export const LIVE_MOST_EVENTS = 500
/** Largest message, in bytes for a request and a binary frame and in characters for a text frame. */
export const LIVE_MOST_LENGTH = 1_000_000
/** Most messages a second the server passes on for one diagram, whoever sends them. */
export const LIVE_POSTS_A_SECOND = 50
/** Most messages that may wait in a tab for a change of the diagram to be on its stage. */
export const LIVE_MOST_WAITING = 20
/** Longest a message waits in a tab, in seconds: an event reports a moment, and a late one would lie. */
export const LIVE_LONGEST_WAIT = 2

export const LIVE_TOO_LARGE = 'A message was too large.'
export const LIVE_NOT_JSON = 'A message was not valid JSON.'
export const LIVE_ONLY_FIRST = `Only the first ${LIVE_MOST_EVENTS} events of a message are shown.`
export const LIVE_BUSY = 'The diagram was busy.'
export const LIVE_STOPPED = 'Live events are stopped.'

/** What the server writes on a diagram's stream for one message: `events` is always a list, `by` who sent it. */
export interface LiveFrame {
  id: string
  events: unknown[]
  by: string
}

/** What the server answers whoever sent a message. Only a tab reads an event, so nothing here says what was shown. */
export interface LivePassed {
  id: string
  /** Tabs of the app that have the diagram open. */
  tabs: number
  /** How many events the message held. */
  events: number
  /** Followers of the stream that were not reading and were left out of this message. */
  skipped: number
}

/**
 * The events in one message: a single value, or a list of them. This is the one place that makes one event a
 * list. Returns null when the text is not JSON at all.
 */
export function parseFeedMessage(text: string): unknown[] | null {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return null
  }
  return Array.isArray(data) ? data : [data]
}

/** What a sender is told of what was passed on: "Passed 1 event on to 1 tab." */
export function passedOn({ events, tabs }: Pick<LivePassed, 'events' | 'tabs'>): string {
  return `Passed ${events} ${events === 1 ? 'event' : 'events'} on to ${tabs} ${tabs === 1 ? 'tab' : 'tabs'}.`
}
