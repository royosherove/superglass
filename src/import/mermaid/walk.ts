import type { Drawn, End } from '../laid'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { Refused } from '../result'
import { DIRECTIONS, headerOf } from './header'
import type { Direction } from './header'
import { linkAt } from './links'
import type { Link } from './links'
import { idLength, nodesAt } from './nodes'
import type { Mention } from './nodes'
import { blanks, isBlank, lineEndFrom, pastBlanks, pastSpace, quoted, stopFrom, wordsUpTo } from './signs'
import type { Place } from './signs'
import { labelOfWords } from './words'

/** What a Mermaid flowchart or state diagram draws, with the count of each kind of thing that a diagram does not carry; or why it is not opened. */
export type Walked = { drawn: Drawn; tally: Tally } | { refused: Refused }

type Shape = { -readonly [Key in keyof Drawn['shapes'][number]]: Drawn['shapes'][number][Key] }

/** How the drawing runs for each direction of the header, and whether the layout cannot run that way and runs the other way round. */
export const RUNS: Readonly<Record<Direction | '', { direction: Drawn['direction']; turned?: true }>> = {
  '': { direction: 'down' },
  TB: { direction: 'down' },
  TD: { direction: 'down' },
  BT: { direction: 'down', turned: true },
  LR: { direction: 'right' },
  RL: { direction: 'right', turned: true },
}

/** The statements that begin with a word of their own and draw nothing: the kind that each is counted as; null: none. */
const NOT_DRAWN: ReadonlyMap<string, string | null> = new Map([
  ['style', 'styles'],
  ['classDef', 'styles'],
  ['class', 'styles'],
  ['linkStyle', 'styles'],
  ['click', 'links'],
  ['direction', 'layoutHints'],
])
/** The statements that describe the chart in words: read past to the end of their line, or to the brace that closes theirs. */
const DESCRIBES: ReadonlySet<string> = new Set(['accTitle', 'accDescr'])

/** What begins a class after an id. */
const CLASS = ':::'

const isLetter = (sign: string | undefined): boolean => sign !== undefined && ((sign >= 'a' && sign <= 'z') || (sign >= 'A' && sign <= 'Z'))

/** The word of letters at the place where a blank or the end of the statement follows it (for a describing word a colon or a brace too); else ''. */
export function firstWord(place: Place): string {
  let at = place.at
  while (at < place.stop && isLetter(place.text[at])) at++
  const word = place.text.slice(place.at, at)
  const next = place.text[at]
  return at >= place.stop || isBlank(next) || (DESCRIBES.has(word) && (next === ':' || next === '{')) ? word : ''
}

/** The place after the lines of a block in braces, whose opening line ends here: after the first line that holds a closing brace alone, or the end of the text. */
function afterBraces(text: string, from: number): number {
  let at = lineEndFrom(text, from)
  while (at < text.length) {
    const begins = pastSpace(text, at)
    at = lineEndFrom(text, begins)
    if (text[begins] === '}' && pastBlanks(text, begins + 1) === at) break
  }
  return at
}

/** The place after a description in braces, whose opening brace stands here: after the first closing brace, where the grammar ends it, or the end of the text. */
function afterDescription(text: string, brace: number): number {
  const close = text.indexOf('}', brace)
  return close < 0 ? text.length : close + 1
}

/** Reads past a statement that begins with a word of its own and draws nothing, and counts it; false where the word begins no such statement. */
export function pastUndrawn(place: Place, word: string, tally: Tally): boolean {
  const { text } = place
  if (DESCRIBES.has(word)) {
    const brace = pastBlanks(text, place.at)
    place.at = place.stop = text[brace] === '{' ? afterDescription(text, brace) : lineEndFrom(text, place.at)
    return true
  }
  const kind = NOT_DRAWN.get(word)
  if (kind === undefined) return false
  if (kind !== null) leaveOut(tally, kind)
  place.at = place.stop
  return true
}

/** Reads past a class after an id, whose signs `idLength` counts at the place; whether one stood there. */
export function pastClass(place: Place, idLength: () => number): boolean {
  if (!place.text.startsWith(CLASS, place.at)) return false
  place.at += CLASS.length
  place.at += idLength()
  return true
}

/** The way that `direction` asks the drawing to run, where one direction and nothing else follows the word at the place; else undefined. */
export function runAsked(place: Place): (typeof RUNS)[Direction] | undefined {
  blanks(place)
  const asked = DIRECTIONS.find((one) => place.text.startsWith(one, place.at) && pastBlanks(place.text, place.at + one.length) === place.stop)
  return asked && RUNS[asked]
}

/** Why a drawing is not opened that has more shapes and zones together, or more connectors, than a diagram keeps; undefined within the bounds. */
export function tooMany(all: number, counted: number): { refused: Refused } | undefined {
  const most = IMPORT_LIMITS.laidOfEach
  return all > most || counted > most ? { refused: { kind: 'tooMany', shapes: all, connectors: counted, most } } : undefined
}

/**
 * Walks a text a statement at a time from the place: blanks, line ends, comments and a directive are stepped over
 * unread, and a statement that `read` does not read is counted. `ended`: where the statement that begins at a
 * place ends; a sign at which one ends at once parts statements. A statement may end before the end that was
 * sought (a description in braces ends inside its line): that end holds for every place up to it, so it is
 * sought once for all the statements of the stretch.
 */
export function eachStatement(place: Place, tally: Tally, ended: (text: string, from: number) => number, read: () => boolean): void {
  const { text } = place
  let sought = -1
  while (place.at < text.length) {
    if (isBlank(text[place.at])) place.at++
    else if (text.startsWith('%%{', place.at)) {
      const close = text.indexOf('}%%', place.at)
      place.at = close < 0 ? text.length : close + 3
    } else if (text.startsWith('%%', place.at)) place.at = lineEndFrom(text, place.at)
    else {
      if (place.at > sought) sought = ended(text, place.at)
      place.stop = sought
      if (place.stop === place.at) place.at++
      else {
        if (!read()) leaveOut(tally, 'notRead')
        place.at = place.stop
      }
    }
  }
}

/**
 * Reads the text of a Mermaid flowchart into what it draws: one walk from the left, a statement at a time, that never
 * starts again. A statement that is not read is counted and nothing of it is kept. Nothing that the text asks to
 * fetch, to follow or to run is kept or done.
 */
export function walk(text: string, header = headerOf(text, true)): Walked {
  if (header?.kind === 'other') return { refused: { kind: 'own', key: header.key } }
  if (header?.kind !== 'flowchart') return { refused: { kind: 'notThis' } }

  const most = IMPORT_LIMITS.laidOfEach
  const tally: Tally = new Map()
  const shapes: Shape[] = []
  const zones: Array<{ label: string; zone?: number }> = []
  const connectors: Array<Drawn['connectors'][number]> = []
  /** Ids are a stranger's words: keys of a `Map`, never of an object. */
  const shapeOf = new Map<string, number>()
  const zoneOf = new Map<string, number>()
  /** The zones that are open, the outermost first; and how many subgraphs past the depth are open in the last of them. */
  const open: number[] = []
  let merged = 0
  let counted = 0
  const place: Place = { text, at: header.body, stop: header.body }

  /** The end of a connector that a node of a statement is: its shape, made where the id is new; or the zone of a subgraph that is written already and that no shape is named as. */
  function endOf({ id, kind, label }: Mention): End {
    const zone = kind === undefined && label === undefined && !shapeOf.has(id) ? zoneOf.get(id) : undefined
    if (zone !== undefined) return { zone }
    const at = shapeOf.get(id) ?? shapes.push({ kind: 'box', label: id }) - 1
    shapeOf.set(id, at)
    const shape = shapes[at]
    if (kind) shape.kind = kind
    if (label) shape.label = label
    if (shape.zone === undefined && open.length > 0) shape.zone = open.at(-1)
    return { shape: at }
  }

  /** Makes the connectors of one link: from every node before it to every node after it. Their number is counted before one is made, and past the bound none is. */
  function connect(from: readonly End[], to: readonly End[], link: Link): void {
    if (!link.drawn) return
    counted += from.length * to.length
    if (counted > most) return
    for (const one of from)
      for (const other of to) {
        if ('zone' in one && 'zone' in other && one.zone === other.zone) {
          counted--
          leaveOut(tally, 'looseConnectors')
        } else connectors.push({ from: one, to: other, ...(link.label !== undefined && { label: link.label }), style: link.style })
      }
  }

  /** Nodes and the links between them: `A --> B & C --> D`. Nothing of it is drawn before the whole statement is read. */
  function drawing(): boolean {
    const said: Tally = new Map()
    const groups: Mention[][] = []
    const links: Link[] = []
    for (;;) {
      const nodes = nodesAt(place, said)
      if (!nodes) return false
      groups.push(nodes)
      if (place.at >= place.stop) break
      const link = linkAt(place, said)
      if (!link) return false
      links.push(link)
      blanks(place)
    }
    for (const [kind, count] of said) leaveOut(tally, kind, count)
    const [[alone]] = groups
    if (links.length === 0 && groups[0].length === 1 && alone.aside && !shapeOf.has(alone.id)) return true
    const ends = groups.map((nodes) => nodes.map(endOf))
    links.forEach((link, at) => connect(ends[at], ends[at + 1], link))
    return true
  }

  /** `subgraph id [Title]`, `subgraph Title` or `subgraph "Title"`: a zone, in the zone that is open. Past the depth it joins the last zone, and its id names that one. */
  function subgraph(): boolean {
    blanks(place)
    let id: string
    let title: string
    if (text[place.at] === '"') id = title = quoted(place)
    else {
      const from = place.at
      while (place.at < place.stop && !isBlank(text[place.at]) && text[place.at] !== '[') place.at++
      id = title = text.slice(from, place.at)
      blanks(place)
      if (text[place.at] === '[') {
        place.at++
        const read = wordsUpTo(place, [']'])
        if (!read) return false
        title = read.words
      } else {
        id = title = text.slice(from, place.stop).trim()
        place.at = place.stop
      }
    }
    blanks(place)
    if (place.at < place.stop) return false
    if (open.length >= IMPORT_LIMITS.zonesDeep) {
      merged++
      leaveOut(tally, 'merged')
    } else {
      const around = open.at(-1)
      open.push(zones.push({ label: labelOfWords(title, tally), ...(around !== undefined && { zone: around }) }) - 1)
    }
    if (!zoneOf.has(id)) zoneOf.set(id, open[open.length - 1])
    return true
  }

  /** `end`, alone: closes the subgraph that is open. */
  function end(): boolean {
    blanks(place)
    if (place.at < place.stop || open.length === 0) return false
    if (merged > 0) merged--
    else open.pop()
    return true
  }

  /** `mermaid id {` to its closing brace: a diagram inside the diagram. One plain box under its id; none of its lines is read. */
  function inside(): boolean {
    blanks(place)
    const length = idLength(place)
    const brace = pastBlanks(text, place.at + length)
    if (length === 0 || text[brace] !== '{' || pastBlanks(text, brace + 1) < place.stop) return false
    endOf({ id: text.slice(place.at, place.at + length), kind: 'box' })
    leaveOut(tally, 'inside')
    place.at = place.stop = afterBraces(text, brace)
    return true
  }

  /** Reads the statement at the place; false where it is not read. */
  function statement(): boolean {
    const from = place.at
    const word = firstWord(place)
    place.at += word.length
    if (word === 'subgraph') return subgraph()
    if (word === 'end') return end()
    if (word === 'mermaid' && inside()) return true
    if (pastUndrawn(place, word, tally)) return true
    place.at = from
    return drawing()
  }

  eachStatement(place, tally, stopFrom, statement)

  const run = RUNS[header.direction]
  if (run.turned) leaveOut(tally, 'layoutHints')
  const all = shapes.length + zones.length
  const past = tooMany(all, counted)
  if (past) return past
  if (all === 0) return { refused: { kind: 'nothingDrawn' } }
  return { drawn: { shapes, zones, connectors, direction: run.direction }, tally }
}
