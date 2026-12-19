import { create } from 'zustand'
import { LIVE_MOST_EVENTS, LIVE_MOST_LENGTH, LIVE_NOT_JSON, LIVE_ONLY_FIRST, LIVE_STOPPED, LIVE_TOO_LARGE, parseFeedMessage } from '../api/liveMessage'
import { isAwsEvent } from '../aws/live/said'
import { takeAws } from '../aws/live/take'
import { liveStir } from '../factory/stage'
import { browserKey, readItem, readTabItem, writeItem, writeTabItem } from '../store/browserMemory'
import { useDoc } from '../store/docStore'
import { resolveFlowEvent } from './flowEvents'
import type { FlowEvent } from './flowEvents'
import { basicIsAway, flowEngine, syncFlowTopology, wakeScene } from './runtime'

/**
 * The live feed: the diagram driven by real events instead of the simulation's own sources.
 *
 * Events arrive three ways: through the app's own server, from an agent or a script on this computer
 * (`receiveFeedMessage`, called for the stream the tab already follows: src/remote/live.ts); from a WebSocket
 * of the sender's own (`connectLiveFeed`); and straight from this page (`emitFlowEvent`, also reachable as
 * `window.superglass.flow.emit`). The message format is documented in docs/live-feed.md.
 *
 * What an event does depends on the interface (docs/design/ai-factory-spec.md, 2.10):
 * - In Basic it travels the diagram as packets, whether or not the simulation is playing.
 * - In AI factory, where the data flow stands down, it lights the drawing: the shapes it names pulse and the
 *   connector between them glows (`liveStir` of the stage contract). No packet is sent and no work is drawn.
 * An event names the same shapes and the same connector in both, and is refused for the same reasons in the
 * same words, whichever way it came: one reader (`resolveFlowEvent`), one door for what comes from outside
 * (`receiveFeedMessage`), one count.
 */

export type { FlowEvent } from './flowEvents'

export type FeedState = 'off' | 'connecting' | 'open' | 'retrying'

export interface LiveFeedStatus {
  /** Where the WebSocket stands. Events come through the app's server with no socket at all. */
  state: FeedState
  /** The WebSocket address in use, or the last one tried. */
  url: string
  /** Messages received from outside since the page was loaded: over the socket and through the app's server. */
  messages: number
  /**
   * Events that were shown, whichever way they came: as packets on the diagram in Basic, as a pulse of the
   * shape and a glow of the connector in AI factory.
   */
  shown: number
  /** Events that could not be shown. */
  ignored: number
  /** Why the most recent ignored event could not be shown. */
  lastIgnored: string | null
  /** Who sent the latest message from outside: a WebSocket's address, or the name the server gives its sender. */
  from: string | null
  /** When that message came (milliseconds since 1970). */
  at: number | null
  /** A person stopped live events in this tab: what comes from outside is counted and passed over. */
  stopped: boolean
  /** The WebSocket was on when this tab's page was loaded again, and nobody has turned it on or off since. */
  wasOn: boolean
  /** What is wrong with the connection, when something is. */
  problem: string | null
}

/** The part of a WebSocket the feed uses (so tests can stand in for one). */
export interface FeedSocket {
  binaryType: string
  onopen: (() => void) | null
  onmessage: ((event: { data: string | ArrayBuffer }) => void) | null
  onclose: (() => void) | null
  onerror: (() => void) | null
  close: () => void
}

export interface ConnectOptions {
  /** Opens the socket. Defaults to the browser's WebSocket. */
  socket?: (url: string) => FeedSocket
}

export const DEFAULT_FEED_URL = 'ws://localhost:8787'

const URL_KEY = browserKey('liveFeedUrl')
/** Kept for the tab while its WebSocket is wanted, so that the page loaded again can say the feed was on. */
const ON_KEY = browserKey('liveFeedOn')
/** Counters reach the interface at most this often, however fast events pour in. */
const COUNTER_INTERVAL = 200
/** Waits between reconnection attempts, in milliseconds; the last one repeats. */
const RETRY_DELAYS = [1000, 2000, 4000, 8000, 10000]

/* ------------------------------------------------------------------ counters */

interface Counters {
  messages: number
  shown: number
  ignored: number
  lastIgnored: string | null
  from: string | null
  at: number | null
}

const NOTHING_YET: Counters = { messages: 0, shown: 0, ignored: 0, lastIgnored: null, from: null, at: null }

/** One count for every way in. It begins with the page: connecting a WebSocket wipes nothing an agent sent. */
const counters: Counters = { ...NOTHING_YET }

/** Connection state and counters for the interface. */
export const useLiveFeed = create<LiveFeedStatus>()(() => ({
  state: 'off',
  url: readItem(URL_KEY) || DEFAULT_FEED_URL,
  ...counters,
  stopped: false,
  wasOn: readTabItem(ON_KEY) !== null,
  problem: null,
}))

let publishedAt = Number.NEGATIVE_INFINITY
let trailing: ReturnType<typeof setTimeout> | null = null

function publishNow(): void {
  if (trailing !== null) clearTimeout(trailing)
  trailing = null
  publishedAt = Date.now()
  useLiveFeed.setState({ ...counters })
}

/** Brings `useLiveFeed` up to date at once, for a caller that is about to read it (`superglass.flow.status()`). */
export function publishFeedCounters(): void {
  const published = useLiveFeed.getState()
  const stale =
    published.messages !== counters.messages ||
    published.shown !== counters.shown ||
    published.ignored !== counters.ignored ||
    published.lastIgnored !== counters.lastIgnored
  if (stale) publishNow()
}

/**
 * Publishes the counters: at once when the last time was a while ago, otherwise once more when the interval
 * is up. A feed can deliver thousands of events a second; the interface only needs to hear about it a few times.
 */
function publishCounters(): void {
  const elapsed = Date.now() - publishedAt
  // A negative gap means the clock was set back: do not let that hold the counters up.
  if (elapsed < 0 || elapsed >= COUNTER_INTERVAL) publishNow()
  else if (trailing === null) trailing = setTimeout(publishNow, COUNTER_INTERVAL - elapsed)
}

/** What to say when the diagram is as full as its packet limit allows, so nothing more could be sent. */
export function packetLimitReached(maxPackets: number): string {
  return `The diagram is at its packet limit (${maxPackets}). Raise it under Diagram, Packet limit.`
}

function ignore(problem: string): void {
  counters.ignored++
  counters.lastIgnored = problem
}

/** A message came from outside: it is counted, and its sender is the latest. */
function countMessage(from: string): void {
  counters.messages++
  counters.from = from
  counters.at = Date.now()
}

/** For tests: as if the page had just been loaded, with nothing received and nothing stopped. */
export function resetLiveFeed(): void {
  disconnectLiveFeed()
  if (trailing !== null) clearTimeout(trailing)
  trailing = null
  publishedAt = Number.NEGATIVE_INFINITY
  Object.assign(counters, NOTHING_YET)
  useLiveFeed.setState({ ...counters, stopped: false, wasOn: false })
}

/* -------------------------------------------------------------------- events */

function show(event: unknown): boolean {
  // One reading of an event for both interfaces: the same names, the same pair when a label is shared, the
  // connector ridden backwards for a reply, and the same refusals. (The graph follows the document while the
  // flow stands down, as it does at every edit of a run that is kept; nothing else of the engine is touched.)
  const topology = syncFlowTopology()
  const result = resolveFlowEvent(useDoc.getState().doc, topology, event)
  if (!result.ok) {
    ignore(result.problem)
    return false
  }
  const { action } = result
  if (basicIsAway()) {
    // Nothing draws or steps the flow now but the flows that play alone, which report no moment. Put on the diagram all the same, the event would wait there with
    // every other one for Basic to come back, and all of them would set off together as if they had only just
    // happened. An event reports a moment, and the stage shows that moment its own way: the shape pulses, the
    // connector glows. No packet is made, so the event's `count` and `color` have nothing to say here.
    if (action.kind === 'edge') {
      // A hop names two shapes and so the connector between them: the connector glows and both shapes pulse,
      // as both do in Basic when a packet leaves the one and reaches the other. Each of the three once for an
      // event, however many packets it speaks of; a reply lights the connector that was drawn for the request.
      const edge = topology.edges.get(action.edgeId)!
      liveStir({ edge: action.edgeId })
      liveStir({ node: action.reverse ? edge.to : edge.from })
      liveStir({ node: action.reverse ? edge.from : edge.to })
    } else {
      liveStir({ node: action.nodeId })
    }
    counters.shown++
    return true
  }
  let sent: number
  if (action.kind === 'edge') {
    // Terminal: an event reports one real hop, so the packet stops where that hop ends instead of being
    // passed on by the simulation's routing, which would invent traffic that never happened.
    const { count, color, reverse } = action
    sent = flowEngine.injectOnEdge(action.edgeId, { count, color, reverse, terminal: true })
  } else {
    sent = flowEngine.inject(action.nodeId, action.count, { color: action.color })
  }
  if (sent === 0 && flowEngine.inFlight >= topology.maxPackets) {
    // Nothing was put on the diagram, so the event was not shown: say why instead of counting it.
    ignore(packetLimitReached(topology.maxPackets))
    return false
  }
  counters.shown++
  return true
}

/**
 * Shows one event on the diagram. Returns false when it could not be shown (an unknown shape, no connector
 * between the two, a malformed event); such events are counted in `useLiveFeed`, not thrown.
 *
 * - `{ from, to, count?, color? }` sends packets along the connector from one shape to the other.
 * - `{ node, count?, color? }` makes a shape emit along its own connectors.
 * Shapes are named by id or by label (capitalisation does not matter).
 *
 * In AI factory the same event lights what it names and sends nothing: `{ from, to }` the two shapes and the
 * connector between them, `{ node }` the shape. `count` and `color` are not read there.
 *
 * This is the page's own hand ("Send it now", the console): it is no message from outside, so it is never stopped.
 */
export function emitFlowEvent(event: FlowEvent): boolean {
  const shown = show(event)
  publishCounters()
  if (shown) wakeScene()
  return shown
}

/** Shows several events at once. Returns how many could be shown. */
export function emitFlowEvents(events: readonly FlowEvent[]): number {
  return showAll(events)
}

/** Events straight off the wire: nothing is known about them yet, `show` checks each one. */
function showAll(events: readonly unknown[]): number {
  let shown = 0
  for (const event of events.slice(0, LIVE_MOST_EVENTS)) {
    // An event from AWS is taken by its own door and counted here only where it cannot be read: its hops are counted when they are played.
    if (isAwsEvent(event)) {
      const problem = takeAws(event)
      if (problem !== null) ignore(problem)
    } else if (show(event)) shown++
  }
  if (events.length > LIVE_MOST_EVENTS) ignore(LIVE_ONLY_FIRST)
  publishCounters()
  if (shown > 0) wakeScene()
  return shown
}

/** The text of a message, or why it cannot be read. Sizes are checked before anything is decoded. */
function messageText(data: unknown): { text: string } | { problem: string } {
  if (typeof data === 'string') {
    return data.length > LIVE_MOST_LENGTH ? { problem: LIVE_TOO_LARGE } : { text: data }
  }
  if (data instanceof ArrayBuffer) {
    if (data.byteLength > LIVE_MOST_LENGTH) return { problem: LIVE_TOO_LARGE }
    return { text: new TextDecoder().decode(data) }
  }
  return { problem: 'A message was not text.' }
}

/** The events a message holds, or why it holds none that can be read. */
function messageEvents(data: unknown): { events: readonly unknown[] } | { problem: string } {
  // A list was parsed by whoever hands it over (the app's server bounded its size before it was passed on).
  if (Array.isArray(data)) return { events: data }
  const message = messageText(data)
  if ('problem' in message) return message
  const events = parseFeedMessage(message.text)
  return events ? { events } : { problem: LIVE_NOT_JSON }
}

/**
 * The one door for a message that comes from outside the page: a WebSocket's frame (a text or bytes) or the
 * list the app's server passed on, with who sent it. It is counted, read by the one reader and shown; while a
 * person has stopped live events it is counted and passed over.
 */
export function receiveFeedMessage(data: string | ArrayBuffer | readonly unknown[], from: string): void {
  if (useLiveFeed.getState().stopped) {
    passOverFeedMessage(LIVE_STOPPED, from)
    return
  }
  countMessage(from)
  const message = messageEvents(data)
  if ('events' in message) {
    showAll(message.events)
    return
  }
  ignore(message.problem)
  publishCounters()
}

/** A message from outside that is not shown at all: it is counted, and so is one ignore with why. */
export function passOverFeedMessage(why: string, from: string): void {
  countMessage(from)
  ignore(why)
  publishCounters()
}

/** Stops what comes from outside, or lets it show again. The tab's own, kept nowhere: a reload shows events. */
export function stopLiveEvents(stopped: boolean): void {
  useLiveFeed.setState({ stopped })
}

/* ---------------------------------------------------------------- connection */

let socket: FeedSocket | null = null
let wanted: { url: string; open: (url: string) => FeedSocket } | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
let attempts = 0

/**
 * Makes a typed address usable: adds `ws://` when the scheme is missing and turns http(s) into ws(s).
 * Returns null when it still is not a WebSocket address.
 */
export function normalizeFeedUrl(input: string): string | null {
  let text = input.trim()
  if (!text) return null
  if (/^https?:\/\//i.test(text)) text = text.replace(/^http/i, 'ws')
  else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `ws://${text}`
  try {
    const url = new URL(text)
    return url.protocol === 'ws:' || url.protocol === 'wss:' ? url.toString() : null
  } catch {
    return null
  }
}

function browserSocket(url: string): FeedSocket {
  // The DOM type's handlers want full DOM events; the feed only reads `data`.
  return new WebSocket(url) as unknown as FeedSocket
}

function open(): void {
  if (!wanted) return
  const { url } = wanted
  useLiveFeed.setState({ state: attempts === 0 ? 'connecting' : 'retrying' })
  let ws: FeedSocket
  try {
    ws = wanted.open(url)
  } catch {
    // Thrown before any connection is attempted: typically a page served over https asking for ws://.
    wanted = null
    useLiveFeed.setState({
      state: 'off',
      problem: 'The browser refused this address. A page served over https can only connect to wss:// addresses.',
    })
    return
  }
  socket = ws
  ws.binaryType = 'arraybuffer'
  let opened = false
  ws.onopen = () => {
    if (socket !== ws) return
    opened = true
    attempts = 0
    useLiveFeed.setState({ state: 'open', problem: null })
  }
  ws.onmessage = (event) => {
    if (socket === ws) receiveFeedMessage(event.data, url)
  }
  ws.onerror = () => {
    // Nothing to do here: a close always follows, and that is where the retry is scheduled.
  }
  ws.onclose = () => {
    if (socket !== ws) return
    socket = null
    if (!wanted) return
    const delay = RETRY_DELAYS[Math.min(attempts, RETRY_DELAYS.length - 1)]
    attempts++
    useLiveFeed.setState({
      state: 'retrying',
      problem: opened ? `The connection to ${url} closed. Reconnecting.` : `Could not reach ${url}. Trying again.`,
    })
    retryTimer = setTimeout(() => {
      retryTimer = null
      open()
    }, delay)
  }
}

function drop(): void {
  if (retryTimer !== null) clearTimeout(retryTimer)
  retryTimer = null
  const ws = socket
  socket = null
  if (ws) {
    ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null
    try {
      ws.close()
    } catch {
      /* already closed */
    }
  }
  attempts = 0
}

/**
 * Connects to a WebSocket and shows every JSON message it sends (one event object, or an array of them).
 * Replaces any connection already open. If the connection drops it is retried until `disconnectLiveFeed`.
 */
export function connectLiveFeed(url: string, opts: ConnectOptions = {}): void {
  drop()
  const address = normalizeFeedUrl(url)
  if (!address) {
    wanted = null
    useLiveFeed.setState({ state: 'off', problem: 'Enter a WebSocket address, such as ws://localhost:8787.' })
    return
  }
  const opener = opts.socket ?? (typeof WebSocket === 'undefined' ? null : browserSocket)
  if (!opener) {
    wanted = null
    useLiveFeed.setState({ state: 'off', url: address, problem: 'This browser cannot open WebSocket connections.' })
    return
  }
  writeItem(URL_KEY, address)
  writeTabItem(ON_KEY, 'on')
  wanted = { url: address, open: opener }
  useLiveFeed.setState({ url: address, problem: null, wasOn: false })
  open()
}

/** Closes the live feed connection, if any, and stops retrying. */
export function disconnectLiveFeed(): void {
  wanted = null
  drop()
  writeTabItem(ON_KEY, null)
  useLiveFeed.setState({ state: 'off', problem: null, wasOn: false })
}
