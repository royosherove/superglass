import { addressWord, commandWith, LINE_PLACE, placesLaid, placesSaid, scriptWord, whoSpoke } from '../../api/connect'
import type { ConnectFacts, LinePlace } from '../../api/connect'
import { idAsWord } from '../../api/connectPrompt'
import { isClean, lineFits, onWindows, quoted, typedAtMost } from '../../api/lineWord'
import { LIVE_STOPPED } from '../../api/liveMessage'
import { resolveEdgeFlow } from '../../model/defaults'
import { visibleEdges } from '../../model/layers'
import type { ArchDocument, NodeItem } from '../../model/types'
import { HANDLE } from '../handle'
import type { LiveFeedStatus } from '../liveFeed'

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

/** The two shapes that an event names. */
interface Ends {
  from: string
  to: string
}

export interface FeedExample {
  /** The event: its two shapes by their names. */
  event: Ends
  /** True when the event names two shapes of this diagram, so sending it shows something. */
  real: boolean
  /** The event as a JSON message for the socket. */
  json: string
  /** The same two by their ids, which an event may name them by: 80 marks at the most each. The names where the event names no shape of this diagram. */
  byId: Ends
  /** The same event as a line of script. */
  script: string
}

/** A shape's name the way a feed would write it: its label on one line, or its id when it has no label. */
function nameOf(node: NodeItem): string {
  const label = node.label.trim().replace(/\s+/g, ' ')
  return label || node.id
}

/** An event of two shapes as JSON, each of the two written by `written`. */
const eventJson = ({ from, to }: Ends, written: (text: string) => string = JSON.stringify): string => `{ "from": ${written(from)}, "to": ${written(to)} }`

/**
 * An example event that works on this very diagram: it names the two ends of the first connector that
 * carries data (preferring one whose shapes both have labels). With no such connector it falls back to A and B.
 */
export function feedExample(doc: ArchDocument): FeedExample {
  const edges = visibleEdges(doc).filter((edge) => resolveEdgeFlow(edge).enabled)
  const labelled = edges.find((e) => doc.nodes[e.source.nodeId].label.trim() && doc.nodes[e.target.nodeId].label.trim())
  const edge = labelled ?? edges[0]
  const named = edge ? { from: nameOf(doc.nodes[edge.source.nodeId]), to: nameOf(doc.nodes[edge.target.nodeId]) } : { from: 'A', to: 'B' }
  return {
    event: named,
    real: edge !== undefined,
    json: eventJson(named),
    byId: edge ? { from: edge.source.nodeId, to: edge.target.nodeId } : named,
    script: `window.${HANDLE}.flow.emit({ from: ${JSON.stringify(named.from)}, to: ${JSON.stringify(named.to)} })`,
  }
}

/**
 * A text as a text of JSON in plain ASCII: both quotes, the backslash and every mark beyond the printable
 * marks of ASCII are written as their escape of JSON, half of a pair too. A reader of JSON gives back the text
 * to the letter, and the line that carries it holds no quote of the text, no mark of direction and no mark
 * that nobody sees.
 */
const inAscii = (text: string): string => `"${text.replace(/[^ -~]|["'\\]/g, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`)}"`

/** The file that the command reads its event from where its line carries none, by its name alone: it is read in the folder that the command is run in. */
export const EVENT_FILE = 'live-event.json'

/** Said under a line that reads its event from `EVENT_FILE`. */
export const EVENT_FILE_SAYS = `This command reads its event from a file. Save the message below as ${EVENT_FILE}, then run the command in the folder where the file is.`

/** The name of the button that saves the message as `EVENT_FILE`. */
export const SAVE_EVENT = 'Save the message as a file'

/**
 * Said in the room of the line where even the line that reads `EVENT_FILE` is longer than `LONGEST_LINE`: the
 * command by the path of its script from the folder of the installation, which Node takes there.
 */
export const NO_LINE_SAYS = `The path of this installation is too long for one line of a terminal: save the message below as ${EVENT_FILE} in the folder of this installation, open a terminal in that folder and run ${commandWith('cli/bin.js')} live with --events there, as the command line page says (docs/cli.md).`

export interface FeedCommand {
  /** The line to copy: never longer than a terminal takes (`lineFits`). None where no line fits: `NO_LINE_SAYS` stands in its room. */
  line?: string
  /** The places that the line was laid with, where a word of the server cannot be said. */
  places: LinePlace[]
  /** What belongs in those places and why each stands, as sentences; undefined for a line with no place. */
  said?: string
  /** The event is read from the file `EVENT_FILE`, which a person saves first. */
  fromFile: boolean
}

/** The words of the server and the id of the diagram, each as the line has it. */
interface Words {
  script: string
  address: string
  id: string
}

/** The command for the diagram, to the server. */
const reaches = ({ script, address, id }: Words): string => `${commandWith(script)} live ${id} --server ${address}`

/**
 * The bytes that a line grows by where a person types the true word into each place that it was laid with,
 * written the longest way (`typedAtMost`). Never fewer than none: the line is copied as it was laid.
 */
function typedBeyond(places: readonly LinePlace[], { address, command }: Pick<ConnectFacts, 'address' | 'command'>): number {
  const truly: Partial<Record<LinePlace, string>> = { script: command.script, address }
  return places.reduce((bytes, place) => bytes + Math.max(0, typedAtMost(truly[place] ?? '') - LINE_PLACE[place].word.length), 0)
}

/**
 * The example as a command for a terminal: this installation's own command, for the diagram this tab has open,
 * to the server behind this page. Each word of the server stands in the line as one word for the shell of the
 * system that the installation stands on, by the rule of every other line that a person copies.
 *
 * No line asks a person to type a text of the drawing, and none is longer than a terminal takes (`lineFits`):
 * one that is laid with a place for a word of the server is measured with that word typed into the place.
 * On Unix the line carries its event as JSON in plain ASCII, in single quotes by that rule, handed on by
 * `printf`, which reads no backslash of the word as the `echo` of some shells does: the event with the names
 * of its two shapes, or with their ids (80 plain marks at the most each) where the names make the line too
 * long. Where that line is too long as well, and on Windows, whose terminals take no double quote as it is
 * written, the line holds no word of the drawing: the command reads the event from `EVENT_FILE`. Where that
 * line is too long too, none is laid: no word gives way to a place that a person would type the long word into.
 */
export function feedCommand(example: FeedExample, facts: Pick<ConnectFacts, 'address' | 'command'>, id: string): FeedCommand {
  const { script } = facts.command
  const words: Words = { script: scriptWord(script), address: addressWord(facts), id: idAsWord(id, script) }
  const places = placesLaid(words)
  const fits = (line: string): boolean => lineFits(line, typedBeyond(places, facts))
  const laid = (line: string, fromFile: boolean): FeedCommand => {
    const said = placesSaid(places, facts)
    return { line, places, ...(said === undefined ? {} : { said }), fromFile }
  }
  if (!onWindows(script)) {
    // An event that is a clean word is laid by the rule as it stands: the place of the rule is never met.
    const carried = [example.event, example.byId]
      .map((ends) => eventJson(ends, inAscii))
      .filter(isClean)
      .map((event) => `printf '%s\\n' ${quoted(event, false, "''")} | ${reaches(words)}`)
      .find(fits)
    if (carried !== undefined) return laid(carried, false)
  }
  const readsFile = `${reaches(words)} --events ${EVENT_FILE}`
  return fits(readsFile) ? laid(readsFile, true) : { places: [], fromFile: true }
}
