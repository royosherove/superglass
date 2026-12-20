import type { ShapeKind } from '../../model/types'
import type { Drawn, End, Sign } from '../laid'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { Importer, Refused } from '../result'
import { DIRECTIONS } from './header'
import { MERMAID_LIMITS } from './limits'
import { blanks, isBlank, lineEndFrom, pastBlanks, pastSpace, quoted, seek } from './signs'
import type { Place } from './signs'
import { eachStatement, firstWord, pastUndrawn, RUNS } from './walk'
import type { Walked } from './walk'
import { labelOfWords } from './words'

/** The sign of the start and of the end, the arrow of a transition, and what begins a class after an id. */
const SIGN = '[*]'
const ARROW = '-->'
const CLASS = ':::'
/** What stands before the words of a state and of a transition. */
const WORDS = ':'
/** The word between the words of a state in quotes and its id. */
const AS = 'as'
const OPENS = '{'
const CLOSES = '}'
/** The divider of the regions of a state. */
const DIVIDER = '--'
/** The words that close a note of several lines. */
const NOTE_ENDS = ['end', 'note'] as const
/** The sides of a state that a note stands on. */
const NOTE_SIDES: ReadonlySet<string> = new Set(['left', 'right'])

/** What a state is by the mark after its id. A fork and a join are a plain box: the app has no bar. */
const MARKS: ReadonlyMap<string, { kind: ShapeKind; other?: true }> = new Map([
  ['<<choice>>', { kind: 'diamond' }],
  ['<<fork>>', { kind: 'box', other: true }],
  ['<<join>>', { kind: 'box', other: true }],
])

/** The signs that end the id of a state; the arrow ends it too. A colon begins words here, so it is no sign of an id. */
const NEVER_IN_AN_ID: ReadonlySet<string> = new Set([' ', '\t', '\n', '\r', ':', ';', '"', '{', '}', '[', ']', '<', '>'])

/** The place of the signs of the top of the diagram, where the places of zones count from 0. */
const TOP = -1

/** What the Mermaid reader says of a state diagram that holds no statement of one: the middle of a sentence, which says what such a file needs. */
export const STATES_SAY = {
  refusals: {
    stateNoStatement: { why: 'is a Mermaid state diagram that holds no transition between two states and no state with a description' },
  },
} as const satisfies Pick<Importer, 'refusals'>

/** Why a text under the header of a state diagram is not opened where no line of it is a statement of one. */
export const NO_STATEMENT: Refused = { kind: 'own', key: 'stateNoStatement' satisfies keyof typeof STATES_SAY.refusals }

/** A state or a sign that the text names. */
interface Named {
  kind: ShapeKind
  /** What it shows where it has no words; a sign has none. */
  id: string
  words?: string
  /** A choice, a fork and a join show no words. */
  bare?: true
  /** A fork and a join: counted as an other shape where it is one. */
  other?: true
  /** The zone in which it was first named. */
  zone?: number
  /** The zone that it is, where it holds states: then it is no shape. */
  holds?: number
  sign?: Sign
}

/** Whether the line that begins here closes a note and says nothing else. */
function endsNote(text: string, begins: number, lineEnd: number): boolean {
  let at = begins
  for (const word of NOTE_ENDS) {
    if (!text.startsWith(word, at)) return false
    at += word.length
    if (word !== NOTE_ENDS[NOTE_ENDS.length - 1] && !isBlank(text[at])) return false
    at = pastBlanks(text, at)
  }
  return at === lineEnd
}

/**
 * Reads the text of a Mermaid state diagram, from where its statements begin, into what it draws: one walk from the
 * left, a line at a time, that never starts again. A state is a rounded box, the sign of a start and of an end a
 * small ellipse, a state that holds states a zone, a choice a diamond and a transition a connector. A statement that
 * is not read is counted and nothing of it is kept. Which states hold states is known only when the text ends, so
 * the shapes and the ends of the connectors are settled in one pass at the end.
 */
export function walkStates(text: string, body: number): Walked {
  const most = IMPORT_LIMITS.laidOfEach
  const tally: Tally = new Map()
  /** Every state and sign, in the order in which each is first named. */
  const named: Named[] = []
  /** Every zone after the one around it: the state that it is, by its place in `named`. */
  const zones: Array<{ state: number; zone?: number }> = []
  const transitions: Array<{ from: number; to: number; label?: string }> = []
  /** Ids are a stranger's words: keys of a `Map`, never of an object. */
  const stateOf = new Map<string, number>()
  /** The sign of the start and of the end of each place: the top of the diagram and every zone has one of each at the most. */
  const starts = new Map<number, number>()
  const ends = new Map<number, number>()
  /** The zones that are open, the outermost first; and how many states past the depth are open in the last of them. */
  const open: number[] = []
  let merged = 0
  /** The states past the depth that joined the zone of another: each is a name and neither a shape nor a zone. */
  let joined = 0
  let counted = 0
  /** Whether a line was a statement of this grammar: a transition, a state with its description or a state that is declared. A line of one word is in any text. */
  let told = false
  let run = RUNS['']
  /** The classes after ids of the statement that is read: counted as styles where the statement is read. */
  let classes = 0
  const place: Place = { text, at: body, stop: body }

  const inOpenZone = (): { zone?: number } => (open.length > 0 ? { zone: open[open.length - 1] } : {})

  /** The state of an id, made in the zone that is open where the id is new. */
  function stateAt(id: string): number {
    const at = stateOf.get(id) ?? named.push({ kind: 'roundedBox', id, ...inOpenZone() }) - 1
    stateOf.set(id, at)
    return at
  }

  /** The sign of the place that is open, among the starts or among the ends, made where that place has none yet: a start is a dot and an end a ringed dot. */
  function signAt(signs: Map<number, number>): number {
    const where = open.at(-1) ?? TOP
    const at = signs.get(where) ?? named.push({ kind: 'ellipse', id: '', sign: signs === starts ? 'dot' : 'ringedDot', ...inOpenZone() }) - 1
    signs.set(where, at)
    return at
  }

  /** How many signs of an id stand at the place. */
  function idLength(): number {
    let at = place.at
    while (at < place.stop && !NEVER_IN_AN_ID.has(text[at]) && !text.startsWith(ARROW, at)) at++
    return at - place.at
  }

  /** The id at the place, read past with the class after it; '' where no id stands there or one that is too long. */
  function idAt(): string {
    const length = idLength()
    if (length === 0 || length > MERMAID_LIMITS.id) return ''
    const id = text.slice(place.at, place.at + length)
    place.at += length
    if (text.startsWith(CLASS, place.at)) {
      place.at += CLASS.length
      place.at += idLength()
      classes++
    }
    return id
  }

  /** An end of a transition at the place, read past: the sign or an id; '' where neither stands there. */
  function endAt(): string {
    if (!text.startsWith(SIGN, place.at)) return idAt()
    place.at += SIGN.length
    return SIGN
  }

  /** `A`, `A : words`, `A --> B` and `A --> B : words`, where an end of a transition may be the sign. Nothing of it is drawn before the whole line is read. */
  function drawing(): boolean {
    const from = endAt()
    blanks(place)
    const arrow = text.startsWith(ARROW, place.at)
    if (arrow) {
      place.at += ARROW.length
      blanks(place)
    }
    const to = arrow ? endAt() : ''
    blanks(place)
    if (from === '' || (arrow ? to === '' : from === SIGN)) return false
    if (place.at < place.stop && text[place.at] !== WORDS) return false
    const words = text.slice(place.at + WORDS.length, place.stop).trim()
    if (!arrow) {
      const state = named[stateAt(from)]
      if (words !== '') {
        state.words = labelOfWords(words, tally)
        told = true
      }
      return true
    }
    told = true
    // The transitions are counted before one is kept, and past the bound none is.
    counted++
    const [one, other] = [from === SIGN ? signAt(starts) : stateAt(from), to === SIGN ? signAt(ends) : stateAt(to)]
    if (counted <= most) transitions.push({ from: one, to: other, ...(words !== '' && { label: labelOfWords(words, tally) }) })
    return true
  }

  /** Opens the states of a state: its zone, made in the zone that is open where it has none yet. Past the depth it joins the last zone, and its id names that one. */
  function hold(at: number): void {
    const state = named[at]
    if (open.length >= IMPORT_LIMITS.zonesDeep) {
      merged++
      leaveOut(tally, 'statesMerged')
      if (state.holds === undefined) joined++
      state.holds ??= open[open.length - 1]
    } else {
      state.holds ??= zones.push({ state: at, ...inOpenZone() }) - 1
      open.push(state.holds)
    }
  }

  /** `state id` and `state "words" as id`, then nothing, the mark of a choice, a fork or a join, or the brace that opens its states. */
  function state(): boolean {
    blanks(place)
    let words: string | undefined
    if (text[place.at] === '"') {
      words = quoted(place)
      place.stop = lineEndFrom(text, place.at)
      blanks(place)
      if (firstWord(place) !== AS) return false
      place.at += AS.length
      blanks(place)
    }
    const id = idAt()
    const rest = text.slice(place.at, place.stop).trim()
    const mark = MARKS.get(rest)
    if (id === '' || (rest !== '' && rest !== OPENS && !mark)) return false
    told = true
    const at = stateAt(id)
    if (words !== undefined) named[at].words = labelOfWords(words, tally)
    if (mark) Object.assign(named[at], { bare: true, ...mark })
    if (rest === OPENS) hold(at)
    return true
  }

  /** The closing brace, alone: closes the state that is open. */
  function close(): boolean {
    if (open.length === 0) return false
    if (merged > 0) merged--
    else open.pop()
    return true
  }

  /** A note on a side of a state, or one in quotes: on one line where its words follow there, else its lines up to the one that closes it or the end of the text. None of its lines is read. */
  function note(): boolean {
    blanks(place)
    const floats = text[place.at] === '"'
    if (!floats && !NOTE_SIDES.has(firstWord(place))) return false
    leaveOut(tally, 'notes')
    if (floats || seek(place, [WORDS])) return true
    let at = place.stop
    while (at < text.length) {
      const begins = pastSpace(text, at)
      at = lineEndFrom(text, begins)
      if (endsNote(text, begins, at)) break
    }
    place.stop = at
    return true
  }

  /** `direction` at the top of the diagram: the way the drawing runs. Inside a state it is a hint for the layout, as the table of such statements counts it. */
  function direction(): boolean {
    blanks(place)
    const asked = DIRECTIONS.find((one) => text.startsWith(one, place.at) && pastBlanks(text, place.at + one.length) === place.stop)
    if (asked) run = RUNS[asked]
    return asked !== undefined
  }

  /** Whether the line at the place is this mark and nothing else. */
  const alone = (mark: string): boolean => text.startsWith(mark, place.at) && pastBlanks(text, place.at + mark.length) === place.stop

  /** Reads the line at the place; false where it is not read. */
  function statement(): boolean {
    if (alone(CLOSES)) return close()
    if (alone(DIVIDER)) {
      leaveOut(tally, 'layoutHints')
      return true
    }
    const from = place.at
    const word = firstWord(place)
    place.at += word.length
    if (word === 'state') return state()
    if (word === 'note') return note()
    if (word === 'direction' && open.length === 0) return direction()
    if (pastUndrawn(place, word, tally)) return true
    place.at = from
    return drawing()
  }

  eachStatement(place, tally, lineEndFrom, () => {
    classes = 0
    const read = statement()
    if (read) leaveOut(tally, 'styles', classes)
    // The names are bounded before more are kept: past the bound the file is refused, so the walk ends here.
    if (named.length - joined > most) place.stop = text.length
    return read
  })
  if (run.turned) leaveOut(tally, 'layoutHints')

  // Settled in one pass: a state that holds states is its zone and no shape, wherever its braces stand in the text.
  const shapes: Array<Drawn['shapes'][number]> = []
  const endOf: End[] = named.map(({ kind, id, words, bare, other, zone, holds, sign }) => {
    if (holds !== undefined) return { zone: holds }
    if (other) leaveOut(tally, 'otherShapes')
    return { shape: shapes.push({ kind, label: bare ? '' : (words ?? id), ...(zone !== undefined && { zone }), ...(sign && { sign }) }) - 1 }
  })
  const all = shapes.length + zones.length
  if (all > most || counted > most) return { refused: { kind: 'tooMany', shapes: all, connectors: counted, most } }
  if (all === 0 || !told) return { refused: NO_STATEMENT }
  const connectors: Array<Drawn['connectors'][number]> = []
  for (const { from, to, label } of transitions) {
    const [one, other] = [endOf[from], endOf[to]]
    if ('zone' in one && 'zone' in other && one.zone === other.zone) leaveOut(tally, 'looseConnectors')
    else connectors.push({ from: one, to: other, ...(label !== undefined && { label }), style: { arrowEnd: 'arrow' } })
  }
  const titled = zones.map(({ state: at, zone }) => ({ label: named[at].words ?? named[at].id, ...(zone !== undefined && { zone }) }))
  return { drawn: { shapes, zones: titled, connectors, direction: run.direction }, tally }
}
