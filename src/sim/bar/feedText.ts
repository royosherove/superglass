import { addressWord, commandLine, whoSpoke } from '../../api/connect'
import type { ConnectFacts } from '../../api/connect'
import { idAsWord } from '../../api/connectPrompt'
import { LIVE_STOPPED } from '../../api/liveMessage'
import { resolveEdgeFlow } from '../../model/defaults'
import { visibleEdges } from '../../model/layers'
import type { ArchDocument, NodeItem } from '../../model/types'
import { HANDLE } from '../handle'
import type { FlowEvent, LiveFeedStatus } from '../liveFeed'

/**
 * What the screen says of live events, and the examples of their panel. Pure, so they can be tested without a
 * browser. ONE function says where live events stand, `liveNow`: the panel's line, the flow bar's button, the
 * status bar's fact and the command's hint all read it, so that none says "off" while events arrive.
 */

/** For how long after a message live events are said to be arriving. */
export const LIVE_ARRIVING_MS = 5000

export type FeedTone = 'idle' | 'busy' | 'ok' | 'problem'

/**
 * - stopped:   a person stopped them in this tab
 * - arriving:  a message came within the last five seconds
 * - listening: a WebSocket is open and quiet
 * - off:       nothing arrives and no WebSocket is open
 */
export type LiveState = 'stopped' | 'arriving' | 'listening' | 'off'

export interface LiveNow {
  state: LiveState
  tone: FeedTone
  /** In a few words, for a button's name: "Live events: the command line". */
  label: string
  /** As a sentence, for the panel's line: "Live events arrive through this app, from the command line." */
  sentence: string
}

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

function count(n: number, one: string, many: string): string {
  return `${whole.format(n)} ${n === 1 ? one : many}`
}

/** A sender that is a WebSocket's address. Anything else is the name the app's server gives a sender: it holds no slash. */
function isSocketAddress(from: string): boolean {
  return /^wss?:\/\//i.test(from)
}

/** Where live events stand at the moment `now`, whichever way they come. */
export function liveNow(feed: LiveFeedStatus, now: number): LiveNow {
  if (feed.stopped) return { state: 'stopped', tone: 'idle', label: 'Live events: stopped', sentence: LIVE_STOPPED }
  if (feed.from !== null && feed.at !== null && now - feed.at < LIVE_ARRIVING_MS) {
    const who = whoSpoke({ label: feed.from }).who
    const sentence = isSocketAddress(feed.from) ? `Live events arrive from ${who}.` : `Live events arrive through this app, from ${who}.`
    return { state: 'arriving', tone: 'ok', label: `Live events: ${who}`, sentence }
  }
  if (feed.state === 'open') return { state: 'listening', tone: 'ok', label: 'Live events: connected', sentence: `Connected to ${feed.url}` }
  const connecting = feed.state !== 'off'
  return { state: 'off', tone: 'idle', label: connecting ? 'Live events: connecting' : 'Live events', sentence: 'No live events are arriving.' }
}

export interface LiveMark {
  state: 'arriving' | 'stopped'
  /** "Live events: the command line", or "Live events: stopped". */
  label: string
  /** The label with the counts, for the status bar: a count that moves tells a room that events arrive. */
  fact: string
}

/** What is worth a mark on the chrome: live events arrive, or a person stopped them. Null at other times. */
export function liveMark(feed: LiveFeedStatus, now: number): LiveMark | null {
  const { state, label } = liveNow(feed, now)
  if (state === 'stopped') return { state, label, fact: label }
  if (state !== 'arriving') return null
  const ignored = feed.ignored > 0 ? `, ${whole.format(feed.ignored)} ignored` : ''
  return { state, label, fact: `${label}, ${whole.format(feed.shown)} shown${ignored}` }
}

export interface FeedSummary {
  tone: FeedTone
  /** Where live events stand. */
  headline: string
  /** What has arrived so far, when anything has, WebSocket or not. */
  detail: string | null
}

/** The panel's line of state: where live events stand, and the counts of everything that came. */
export function feedSummary(feed: LiveFeedStatus, now: number): FeedSummary {
  const { tone, sentence } = liveNow(feed, now)
  const parts: string[] = []
  if (feed.messages > 0) parts.push(`${count(feed.messages, 'message', 'messages')} received`)
  if (feed.shown > 0) parts.push(`${count(feed.shown, 'event', 'events')} shown`)
  if (feed.ignored > 0) {
    parts.push(`${whole.format(feed.ignored)} ignored${feed.lastIgnored ? ` (latest: ${feed.lastIgnored})` : ''}`)
  }
  return { tone, headline: sentence, detail: parts.length > 0 ? parts.join(', ') : null }
}

/**
 * What the WebSocket of a person's own says of itself, under its address: what is wrong with it, that it is
 * being reached, or that it was on before the page was loaded again. Null when it has nothing to say.
 */
export function socketNote(feed: LiveFeedStatus): { tone: FeedTone; text: string } | null {
  if (feed.problem) return { tone: 'problem', text: feed.problem }
  if (feed.state === 'connecting') return { tone: 'busy', text: `Connecting to ${feed.url}` }
  if (feed.wasOn && feed.state === 'off') return { tone: 'idle', text: `The feed at ${feed.url} was on before this page was loaded again.` }
  return null
}

export interface FeedExample {
  event: FlowEvent
  /** True when the event names two shapes of this diagram, so sending it shows something. */
  real: boolean
  /** The event as a JSON message for the socket. */
  json: string
  /** The same event as a line of script. */
  script: string
}

/** A shape's name the way a feed would write it: its label on one line, or its id when it has no label. */
function nameOf(node: NodeItem): string {
  const label = node.label.trim().replace(/\s+/g, ' ')
  return label || node.id
}

/**
 * An example event that works on this very diagram: it names the two ends of the first connector that
 * carries data (preferring one whose shapes both have labels). With no such connector it falls back to A and B.
 */
export function feedExample(doc: ArchDocument): FeedExample {
  const edges = visibleEdges(doc).filter((edge) => resolveEdgeFlow(edge).enabled)
  const labelled = edges.find((e) => doc.nodes[e.source.nodeId].label.trim() && doc.nodes[e.target.nodeId].label.trim())
  const edge = labelled ?? edges[0]
  const from = edge ? nameOf(doc.nodes[edge.source.nodeId]) : 'A'
  const to = edge ? nameOf(doc.nodes[edge.target.nodeId]) : 'B'
  return {
    event: { from, to },
    real: edge !== undefined,
    json: `{ "from": ${JSON.stringify(from)}, "to": ${JSON.stringify(to)} }`,
    script: `window.${HANDLE}.flow.emit({ from: ${JSON.stringify(from)}, to: ${JSON.stringify(to)} })`,
  }
}

/** Text between single quotes for a shell, whatever it holds. */
function shellQuoted(text: string): string {
  return `'${text.replaceAll("'", `'\\''`)}'`
}

/**
 * The example as a command for a terminal: the event piped into this installation's own command, for the
 * diagram this tab has open, to the server behind this page. The address stands in the line as one word for
 * a shell, by the rule of every other line that a person copies.
 */
export function feedCommand(example: FeedExample, facts: Pick<ConnectFacts, 'address' | 'command'>, id: string): string {
  return `echo ${shellQuoted(example.json)} | ${commandLine(facts.command.script)} live ${idAsWord(id, facts.command.script)} --server ${addressWord(facts)}`
}
