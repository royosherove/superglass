import type { ShapeKind } from '../../model/types'
import type { Drawn, End, Side } from '../laid'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { Importer, Refused } from '../result'
import { MERMAID_LIMITS } from './limits'
import { blanks, isBlank, lineEndFrom, pastBlanks, seek, wordsUpTo } from './signs'
import type { Place } from './signs'
import { eachStatement, firstWord, pastUndrawn, tooMany } from './walk'
import type { Walked } from './walk'
import { labelOfWords } from './words'

/**
 * What the Mermaid reader says of an architecture diagram: the kinds of what is left out of its groups, and the
 * middle of the sentence that says what a file with no statement of its kind needs.
 */
export const SERVICES_SAY = {
  leftOut: {
    groupIcons: { one: 'the icon of 1 group', several: (n: string) => `the icons of ${n} groups` },
    groupsMerged: { one: '1 group, merged into the one around it', several: (n: string) => `${n} groups, merged into the one around them` },
  },
  refusals: {
    architectureNoStatement: { why: 'is a Mermaid architecture diagram that holds no service, no group and no junction' },
  },
} as const satisfies Pick<Importer, 'leftOut' | 'refusals'>

/** Why a text under the header of an architecture diagram is not opened where no line of it declares a thing. */
const NO_STATEMENT: Refused = { kind: 'own', key: 'architectureNoStatement' satisfies keyof typeof SERVICES_SAY.refusals }

/** The shape of each icon word of a service. The table is closed: a word that is not here is a plain box, and no word of a file is kept. */
const ICON_SHAPES: ReadonlyMap<string, ShapeKind> = new Map([
  ['cloud', 'cloud'],
  ['database', 'cylinder'],
  ['disk', 'cylinder'],
  ['internet', 'cloud'],
  ['server', 'box'],
])

/** The side of a shape that each letter of an edge names: top, bottom, left and right. */
const SIDES: ReadonlyMap<string, Side> = new Map([
  ['T', 'n'],
  ['B', 's'],
  ['L', 'w'],
  ['R', 'e'],
])

/**
 * The two sides that set one thing before another: the layout sets the end where a connector begins first, so an
 * edge of such a pair begins at the end that names `first`, and the drawing runs the way of the pair that most
 * edges write.
 */
const PAIRS: ReadonlyArray<{ first: Side; second: Side; direction: Drawn['direction'] }> = [
  { first: 'e', second: 'w', direction: 'right' },
  { first: 's', second: 'n', direction: 'down' },
]

/** The signs that end an id: a blank, a bracket, a brace, a colon and an angle sign. */
const ENDS_ID: ReadonlySet<string> = new Set([' ', '\t', '(', ')', '[', ']', '{', '}', ':', '<', '>'])

/** The word before the id of the group that a thing stands in, the word between the braces of an end, and the line of an edge. */
const IN = 'in'
const OF_GROUP = 'group'
const LINE = '--'

/** What an id names: a service or a junction by its place among the shapes, or a group by the zone of its things and how deep that zone stands. */
type Named = { shape: number } | { zone: number; deep: number }

/**
 * Reads the text of a Mermaid architecture diagram from the place where its statements begin into what it draws:
 * one walk from the left, a line at a time, that never starts again. A group is a zone, a service a shape by its
 * icon word, a junction a small dot and an edge a connector that names the sides of its ends. A thing is named only
 * after it is declared. A line that is not read is counted and nothing of it is kept.
 */
export function walkServices(text: string, body: number): Walked {
  const most = IMPORT_LIMITS.laidOfEach
  const tally: Tally = new Map()
  const shapes: Array<Drawn['shapes'][number]> = []
  const zones: Array<Drawn['zones'][number]> = []
  const connectors: Array<Drawn['connectors'][number]> = []
  /** Ids are a stranger's words: keys of a `Map`, never of an object. */
  const named = new Map<string, Named>()
  const runs: Record<Drawn['direction'], number> = { right: 0, down: 0 }
  let counted = 0
  const place: Place = { text, at: body, stop: body }

  /** The id at the place, read past; '' where none stands there or it is longer than an id may be. */
  function idAt(): string {
    const bound = Math.min(place.stop, place.at + MERMAID_LIMITS.id + 1)
    let at = place.at
    while (at < bound && !ENDS_ID.has(text[at])) at++
    if (at === place.at || at - place.at > MERMAID_LIMITS.id) return ''
    const id = text.slice(place.at, at)
    place.at = at
    return id
  }

  /** Whether the sign stands at the place: then it is read past with the blanks after it. */
  function took(sign: string): boolean {
    if (!text.startsWith(sign, place.at)) return false
    place.at = pastBlanks(text, place.at + sign.length)
    return true
  }

  /** The words from the place to the end of the line, read past: what a bracket that never closes holds. */
  function rest(from: number): string {
    const words = text.slice(from, place.stop).trim()
    place.at = place.stop
    return words
  }

  /** The icon word after a round bracket, to the bracket that closes it or to the end of the line. */
  function iconWord(): string {
    const closes = seek(place, [')'])
    if (!closes) return rest(place.at)
    const word = text.slice(place.at, closes.at).trim()
    place.at = closes.at + 1
    return word
  }

  /** The shape of a service by its icon word: a word outside the table is a plain box, counted; a service with no icon is a box. */
  function shapeOf(icon: string | undefined): ShapeKind {
    const kind = icon === undefined ? 'box' : ICON_SHAPES.get(icon)
    if (kind === undefined) leaveOut(tally, 'icons')
    return kind ?? 'box'
  }

  /**
   * `group id(icon)[Title] in group`, `service` the same and `junction id in group`: read whole before anything is
   * declared. An id that stands already is not declared again. Where `in` names no group above, the thing stands
   * outside every group. A group deeper than a diagram keeps is no zone: its id names the zone around it.
   */
  function declared(word: string): boolean {
    blanks(place)
    const id = idAt()
    blanks(place)
    const icon = took('(') ? iconWord() : undefined
    blanks(place)
    const from = place.at + 1
    const title = took('[') ? (wordsUpTo(place, [']'])?.words ?? rest(from)) : undefined
    blanks(place)
    let around: string | undefined
    if (place.at < place.stop) {
      if (!text.startsWith(IN, place.at) || !isBlank(text[place.at + IN.length])) return false
      place.at = pastBlanks(text, place.at + IN.length)
      around = idAt()
      blanks(place)
      if (!around || place.at < place.stop) return false
    }
    const dot = word === 'junction'
    if (!id || named.has(id) || (dot && (icon !== undefined || title !== undefined))) return false

    const group = around === undefined ? undefined : named.get(around)
    const holds = group !== undefined && 'deep' in group ? group : undefined
    if (around !== undefined && !holds) leaveOut(tally, 'notRead')
    const inZone = holds && { zone: holds.zone }
    const label = (): string => (title ? labelOfWords(title, tally) : id)
    if (word !== 'group') {
      named.set(id, { shape: shapes.push(dot ? { kind: 'ellipse', label: '', sign: 'dot', ...inZone } : { kind: shapeOf(icon), label: label(), ...inZone }) - 1 })
      return true
    }
    if (icon !== undefined) leaveOut(tally, 'groupIcons')
    if (holds && holds.deep >= IMPORT_LIMITS.zonesDeep) {
      leaveOut(tally, 'groupsMerged')
      named.set(id, holds)
    } else named.set(id, { zone: zones.push({ label: label(), ...inZone }) - 1, deep: (holds?.deep ?? 0) + 1 })
    return true
  }

  /** One end of an edge as it is written: an id, then nothing or the word group between braces; null where none stands at the place. */
  function endAt(): { id: string; ofGroup: boolean } | null {
    const id = idAt()
    if (!id) return null
    blanks(place)
    if (!took('{')) return { id, ofGroup: false }
    return took(OF_GROUP) && took('}') ? { id, ofGroup: true } : null
  }

  /** The side at the place, read past with the blanks after it. */
  function sideAt(): Side | undefined {
    const side = SIDES.get(text[place.at])
    if (side) place.at = pastBlanks(text, place.at + 1)
    return side
  }

  /** What an end of an edge ends on: its service or junction, or the zone of that one's group where the end says group and it stands in one; undefined where the id names neither. */
  function endOf({ id, ofGroup }: { id: string; ofGroup: boolean }): End | undefined {
    const thing = named.get(id)
    if (!thing || !('shape' in thing)) return undefined
    const zone = ofGroup ? shapes[thing.shape].zone : undefined
    return zone === undefined ? { shape: thing.shape } : { zone }
  }

  /**
   * `id{group}:side <--> side:id{group}`: a connector, with an arrow at an end where an angle sign stands. Its
   * number is counted before one is kept, and past the bound none is. False where the line has not the form of an edge.
   */
  function edge(): boolean {
    const left = endAt()
    const leftSide = left && took(':') ? sideAt() : undefined
    if (!left || !leftSide) return false
    const leftHead = took('<')
    if (!took(LINE)) return false
    const rightHead = took('>')
    const rightSide = sideAt()
    const right = rightSide && took(':') ? endAt() : null
    if (!rightSide || !right || place.at < place.stop) return false

    const [from, to] = [endOf(left), endOf(right)]
    if (!from || !to || ('zone' in from && 'zone' in to && from.zone === to.zone)) {
      leaveOut(tally, 'looseConnectors')
      return true
    }
    counted++
    if (counted > most) return true
    const pair = PAIRS.find(({ first, second }) => (leftSide === first && rightSide === second) || (leftSide === second && rightSide === first))
    if (pair) runs[pair.direction]++
    const head = (stands: boolean): 'arrow' | 'none' => (stands ? 'arrow' : 'none')
    connectors.push(
      pair && leftSide === pair.second
        ? { from: to, to: from, fromSide: rightSide, toSide: leftSide, style: { arrowStart: head(rightHead), arrowEnd: head(leftHead) } }
        : { from, to, fromSide: leftSide, toSide: rightSide, style: { arrowStart: head(leftHead), arrowEnd: head(rightHead) } },
    )
    return true
  }

  /** Reads the line at the place; false where it is not read. A line that has the whole form of an edge is an edge, whatever its first id. */
  function statement(): boolean {
    const from = place.at
    if (edge()) return true
    place.at = from
    const word = firstWord(place)
    place.at += word.length
    if (word === 'group' || word === 'service' || word === 'junction') return declared(word)
    // A line that sets things in a row or a column is a hint for the layout: none of its ids is read.
    if (word === 'align') {
      leaveOut(tally, 'layoutHints')
      return true
    }
    return pastUndrawn(place, word, tally)
  }

  eachStatement(place, tally, lineEndFrom, () => {
    const read = statement()
    // The things and the edges are bounded before more are kept: past a bound the file is refused, so the walk ends here.
    if (shapes.length + zones.length > most || counted > most) place.stop = text.length
    return read
  })

  const all = shapes.length + zones.length
  const past = tooMany(all, counted)
  if (past) return past
  if (all === 0) return { refused: NO_STATEMENT }
  return { drawn: { shapes, zones, connectors, direction: runs.down > runs.right ? 'down' : 'right' }, tally }
}
