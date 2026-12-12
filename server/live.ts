import type { IncomingMessage, ServerResponse } from 'node:http'
import { LIVE_MOST_LENGTH, LIVE_NOT_JSON, LIVE_POSTS_A_SECOND, LIVE_TOO_LARGE, parseFeedMessage } from '../src/api/liveMessage'
import type { LiveFrame, LivePassed } from '../src/api/liveMessage'
import { NAME } from '../src/name.mjs'
import { fromOwnPage } from './ownPage'

/**
 * The way in for live events (docs/live-feed.md): `POST /api/diagrams/<id>/live`. An agent or a script on this
 * computer sends the same events a WebSocket feed sends, one or a list, and every tab that has the diagram open
 * gets them over the stream it already follows, as the event `live`.
 *
 * THE SERVER READS NOTHING OF AN EVENT. It has no topology, no "show only" and no open inner diagram: only a
 * tab can say what an event names, so the page's one reader reads it (`resolveFlowEvent`). What the server
 * holds is the message: who may send one, how large it may be and how often one may come. Nothing else
 * happens: no revision, no `change`, no file written, nothing to undo.
 */

/** As much of a follower of a diagram's stream as a live message needs. */
export interface LiveFollower {
  send: (event: string, data: unknown) => void
  /** Bytes written to the follower that it has not taken yet. */
  waiting: () => number
}

export interface LiveRequest {
  req: IncomingMessage
  res: ServerResponse
  id: string
  /** Who sends: the caller's own word (`X-Superglass-Client`), as the server reads it for every request. */
  by: string
  /** Refuses a method that is not one of these, as every route of the API does. */
  allow: (...methods: string[]) => void
  send: (res: ServerResponse, status: number, body: unknown) => void
  fail: (status: number, message: string) => never
  /** The workspace: a diagram it does not hold is refused as its neighbours refuse it. */
  workspace: { dir: string; get: (id: string) => Promise<unknown> }
  followers: ReadonlyMap<string, ReadonlySet<LiveFollower>>
  tabsOn: (id: string) => number
}

export const LIVE_NOT_FROM_HERE = `Live events are taken from programs on this computer and from the ${NAME.display} app this server serves, not from other web pages.`
export const LIVE_TOO_MANY = `Too many live messages for one diagram: ${LIVE_POSTS_A_SECOND} a second at the most. Put several events in one message.`

/** A follower with this much unread is not reading: a live event is a moment, so nothing is kept for it. */
const MOST_UNREAD = 2 * LIVE_MOST_LENGTH

/** How many messages each diagram was sent in the second that is running; a diagram is a file of a workspace. */
const sent = new Map<string, number>()
let second = 0

/** Counts one more message for a diagram and says whether that is more than a second may hold. */
function overTheRate(diagram: string, now: number): boolean {
  const running = Math.floor(now / 1000)
  if (running !== second) {
    second = running
    sent.clear()
  }
  const count = (sent.get(diagram) ?? 0) + 1
  sent.set(diagram, count)
  return count > LIVE_POSTS_A_SECOND
}

/** The text of a message's body, or null when it is larger than a message may be. What is over is not kept. */
async function readMessage(req: IncomingMessage): Promise<string | null> {
  if (Number(req.headers['content-length'] ?? 0) > LIVE_MOST_LENGTH) return null
  const chunks: Buffer[] = []
  let size = 0
  // Left alive when the loop is left early: the sender is still writing, and must be able to read the answer.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += (chunk as Buffer).length
    if (size > LIVE_MOST_LENGTH) return null
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * Answers one live message, in this order: who sends it, the diagram, the rate, the body; then passes its
 * events on to everyone who follows the diagram and is reading.
 */
export async function passLiveMessage({ req, res, id, by, allow, send, fail, workspace, followers, tabsOn }: LiveRequest): Promise<void> {
  allow('POST')
  // Narrower than its neighbours: an event changes what a room sees, and no page but the app's own needs the
  // route (a tab shows an event of its own by `window.superglass.flow.emit`).
  if (!fromOwnPage(req)) return fail(403, LIVE_NOT_FROM_HERE)
  await workspace.get(id)
  if (overTheRate(`${workspace.dir}\n${id}`, Date.now())) {
    // The body is not read: a flood costs no parse.
    req.resume()
    return fail(429, LIVE_TOO_MANY)
  }
  const text = await readMessage(req)
  if (text === null) {
    req.resume()
    return fail(413, LIVE_TOO_LARGE)
  }
  const events = parseFeedMessage(text)
  if (events === null) return fail(400, LIVE_NOT_JSON)

  const frame: LiveFrame = { id, events, by }
  let skipped = 0
  for (const follower of followers.get(id) ?? []) {
    if (follower.waiting() > MOST_UNREAD) skipped++
    else follower.send('live', frame)
  }
  send(res, 200, { id, tabs: tabsOn(id), events: events.length, skipped } satisfies LivePassed)
}
