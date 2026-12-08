import { letterSet, lettersStoodFor, setTakes } from './labelLetters'
import type { LetterSet } from './labelLetters'
import { PatternRefused, readPieces } from './labelPatternRead'
import type { Piece, Place } from './labelPatternRead'

/**
 * The matcher of a label against a pattern that somebody wrote: a filter's `labelMatches` and its `label`
 * (src/model/shapeFilter.ts). A caller's pattern is never handed to the language's own pattern engine, which
 * tries one way after another and can take hours over ten letters. Here the pattern is read once into states,
 * a text is walked once from its first unit to its last with the set of states it can be in, and every state
 * looked at is counted: the work is the text's length times the states at the most, and whoever asks says how
 * many steps a walk may take.
 */

export const LABEL_PATTERN_LIMITS = {
  /** Units of a pattern as it is written. */
  written: 200,
  /** States a pattern may make: a count of a repeat multiplies what it repeats. */
  states: 2_000,
  /** Steps of one whole asking of a filter: every label of every diagram that is asked. */
  steps: 20_000_000,
} as const

const UNIT = 0
const ANY = 1
const SET = 2
const FOUND = 3
const EITHER = 4
const GO = 5
const START = 6
const END = 7
const WORD_EDGE = 8
const NO_WORD_EDGE = 9

const PLACES: Record<Place, number> = { start: START, end: END, wordEdge: WORD_EDGE, noWordEdge: NO_WORD_EDGE }

function sum(pieces: Piece[]): number {
  return pieces.reduce((count, piece) => count + statesOf(piece), 0)
}

/** How many states a piece makes, by arithmetic: it is reckoned before one is made. */
function statesOf(piece: Piece): number {
  if (piece.is === 'row') return sum(piece.pieces)
  if (piece.is === 'either') return sum(piece.ways) + 2 * (piece.ways.length - 1)
  if (piece.is !== 'repeat') return 1
  const each = statesOf(piece.piece)
  const { least, most } = piece
  if (most !== Infinity) return least * each + (most - least) * (each + 1)
  return least === 0 ? each + 2 : least * each + 1
}

function isWordUnit(unit: number): boolean {
  return (unit >= 48 && unit <= 57) || (unit >= 65 && unit <= 90) || unit === 95 || (unit >= 97 && unit <= 122)
}

/** Whether a word begins or ends at a place of a text: a letter, a digit or "_" on one side and none on the other. */
function isWordEdge(text: string, at: number): boolean {
  return (at > 0 && isWordUnit(text.charCodeAt(at - 1))) !== (at < text.length && isWordUnit(text.charCodeAt(at)))
}

/** The units that end a line: "." takes none of them, as the language has it. */
function endsLine(unit: number): boolean {
  return unit === 10 || unit === 13 || unit === 0x2028 || unit === 0x2029
}

/** A pattern as states, with what a walk needs to hold: made once, walked for each text. */
export class LabelPattern {
  /** The pattern as it was written. */
  readonly written: string
  /** The steps that the last walk took. */
  took = 0
  private readonly kinds: Uint8Array
  /** Of a state that takes a unit: the unit, or which set. Of one that goes on without taking: where to. */
  private readonly firsts: Int32Array
  /** The second way of a state that goes on by either of two. */
  private readonly seconds: Int32Array
  private readonly sets: LetterSet[] = []
  /** True where the pattern can only begin at a text's first unit: nothing begins later. */
  private readonly fromStartOnly: boolean
  private made = 0
  private here: Int32Array
  private next: Int32Array
  private readonly waiting: Int32Array
  /** The walk's place at which a state was last looked at: a state is in the set once at a place. */
  private readonly lookedAt: Float64Array
  private place = 0

  constructor(written: string, pieces: Piece) {
    const states = statesOf(pieces) + 1
    this.written = written
    this.kinds = new Uint8Array(states)
    this.firsts = new Int32Array(states)
    this.seconds = new Int32Array(states)
    this.here = new Int32Array(states)
    this.next = new Int32Array(states)
    this.waiting = new Int32Array(2 * states + 1)
    this.lookedAt = new Float64Array(states)
    this.lay(pieces)
    this.put(FOUND)
    this.fromStartOnly = this.kinds[0] === START
  }

  /** How many states the pattern is. */
  get states(): number {
    return this.made
  }

  private put(kind: number, first = 0, second = 0): number {
    this.kinds[this.made] = kind
    this.firsts[this.made] = first
    this.seconds[this.made] = second
    return this.made++
  }

  private lay(piece: Piece): void {
    if (piece.is === 'unit') this.put(UNIT, lettersStoodFor()[piece.unit])
    else if (piece.is === 'any') this.put(ANY)
    else if (piece.is === 'set') this.put(SET, this.sets.push(piece.set) - 1)
    else if (piece.is === 'place') this.put(PLACES[piece.place])
    else if (piece.is === 'row') for (const each of piece.pieces) this.lay(each)
    else if (piece.is === 'either') this.layEither(piece.ways)
    else this.layRepeat(piece.piece, piece.least, piece.most)
  }

  private layEither(ways: Piece[]): void {
    const leaving: number[] = []
    ways.forEach((way, at) => {
      const fork = at < ways.length - 1 ? this.put(EITHER, this.made + 1) : -1
      this.lay(way)
      if (fork < 0) return
      leaving.push(this.put(GO))
      this.seconds[fork] = this.made
    })
    for (const leave of leaving) this.firsts[leave] = this.made
  }

  private layRepeat(piece: Piece, least: number, most: number): void {
    let last = this.made
    for (let n = 0; n < least; n++) {
      last = this.made
      this.lay(piece)
    }
    if (most !== Infinity) {
      const forks: number[] = []
      for (let n = least; n < most; n++) {
        forks.push(this.put(EITHER, this.made + 1))
        this.lay(piece)
      }
      for (const fork of forks) this.seconds[fork] = this.made
    } else if (least > 0) {
      this.put(EITHER, last, this.made + 1)
    } else {
      // The fork stands after what it repeats: each round of the repeat then looks at one state less.
      const enter = this.put(GO)
      const again = this.made
      this.lay(piece)
      this.firsts[enter] = this.put(EITHER, again, this.made + 1)
    }
  }

  /**
   * Adds to `set` every state that takes a unit and stands at `at` once `first` is reached, each once at a
   * place. Answers the set's new length, or -1 where the pattern's end is reached: it is found.
   */
  private reach(set: Int32Array, length: number, first: number, text: string, at: number): number {
    const { kinds, firsts, seconds, waiting, lookedAt, place } = this
    let top = 0
    waiting[top++] = first
    while (top > 0) {
      const state = waiting[--top]
      this.took++
      if (lookedAt[state] === place) continue
      lookedAt[state] = place
      const kind = kinds[state]
      if (kind < FOUND) set[length++] = state
      else if (kind === FOUND) return -1
      else if (kind === GO) waiting[top++] = firsts[state]
      else if (kind === EITHER) {
        waiting[top++] = seconds[state]
        waiting[top++] = firsts[state]
      } else if (kind === START ? at === 0 : kind === END ? at === text.length : isWordEdge(text, at) === (kind === WORD_EDGE)) {
        waiting[top++] = state + 1
      }
    }
    return length
  }

  /**
   * Whether the text holds the pattern somewhere, case ignored. The walk takes `allowed` steps at the most (and
   * what one place of the text costs past it): where they do not do, the answer is undefined.
   */
  foundIn(text: string, allowed: number): boolean | undefined {
    const { kinds, firsts, sets, fromStartOnly } = this
    const stands = lettersStoodFor()
    this.took = 0
    this.place++
    let length = this.reach(this.here, 0, 0, text, 0)
    for (let at = 0; ; at++) {
      if (length < 0) return true
      if (this.took > allowed) return undefined
      if (at === text.length || (length === 0 && fromStartOnly)) return false
      const unit = text.charCodeAt(at)
      const stood = stands[unit]
      const { here, next } = this
      this.place++
      // Wherever the pattern is not held to the text's start, it may begin at any place.
      let reached = fromStartOnly ? 0 : this.reach(next, 0, 0, text, at + 1)
      for (let n = 0; n < length && reached >= 0; n++) {
        const state = here[n]
        const kind = kinds[state]
        this.took++
        const takes = kind === UNIT ? firsts[state] === stood : kind === ANY ? !endsLine(unit) : setTakes(sets[firsts[state]], unit)
        if (takes) reached = this.reach(next, reached, state + 1, text, at + 1)
      }
      this.here = next
      this.next = here
      length = reached
    }
  }
}

/**
 * A regular expression as somebody wrote it, as a pattern: what `labelMatches` says.
 *
 * @throws PatternRefused where the text is no pattern, holds what is not taken, or would make too many states
 */
export function readPattern(written: string): LabelPattern {
  if (written.length > LABEL_PATTERN_LIMITS.written) throw new PatternRefused(`more than ${LABEL_PATTERN_LIMITS.written} characters`, false)
  return patternOf(written, readPieces(written), 'repeats that multiply to')
}

/** The pattern that pieces make. `tooMany` says what of them makes more states than a pattern may: reckoned before one is made. */
function patternOf(written: string, pieces: Piece, tooMany: string): LabelPattern {
  if (statesOf(pieces) + 1 > LABEL_PATTERN_LIMITS.states) throw new PatternRefused(`${tooMany} more than ${LABEL_PATTERN_LIMITS.states} states`, false)
  return new LabelPattern(written, pieces)
}

const STAR = 42
const QUESTION = 63

/** One unit, whichever: what a wildcard stands for. */
const WHICHEVER: Piece = { is: 'set', set: letterSet([], true) }

/**
 * A whole text with wildcards as a pattern: `*` is any run of units and `?` is one, every other unit is itself.
 * A `*` at the text's start or end is not walked: the pattern then begins at any place, or is found as soon as
 * what stands before the `*` is. A text makes three states a unit at the most: the 400 units that a filter's
 * `label` may be are far inside what a pattern may make.
 *
 * @throws PatternRefused where a longer text would make too many states
 */
export function readWildcards(written: string): LabelPattern {
  const openStart = written.startsWith('*')
  const rest = openStart ? written.slice(1) : written
  const openEnd = rest.endsWith('*')
  const between = openEnd ? rest.slice(0, -1) : rest
  const pieces: Piece[] = openStart ? [] : [{ is: 'place', place: 'start' }]
  for (let at = 0; at < between.length; at++) {
    const unit = between.charCodeAt(at)
    if (unit === STAR) pieces.push({ is: 'repeat', piece: WHICHEVER, least: 0, most: Infinity })
    else pieces.push(unit === QUESTION ? WHICHEVER : { is: 'unit', unit })
  }
  if (!openEnd) pieces.push({ is: 'place', place: 'end' })
  return patternOf(written, { is: 'row', pieces }, 'wildcards and characters that make')
}

const SAID_OF_A_PATTERN = 60

function thrown(sentence: string): never {
  throw new Error(sentence)
}

/** How a written text is read into a pattern: `readPattern`, `readWildcards`. */
type PatternReader = (written: string) => LabelPattern

/**
 * The work that the patterns of a filter take in ONE asking: every label of every diagram that is asked, the
 * filter's `not` and the filters of a connector's ends with it. A pattern's states are made once, however many
 * diagrams and levels of the filter hold it, and every step of a walk is counted. Past the budget the asking is
 * refused whole, in a sentence handed to `refuse`: nothing is answered by half. `root` is where the filter
 * stands for whoever wrote it: `shapes.`.
 */
export class PatternWork {
  steps = 0
  /** The patterns this asking has made, by how each was read and by its written text. */
  private readonly made = new Map<PatternReader, Map<string, LabelPattern>>()
  private readonly refuse: (sentence: string) => never
  private readonly root: string

  constructor(refuse: (sentence: string) => never = thrown, root = '') {
    this.refuse = refuse
    this.root = root
  }

  /** The pattern of a written text: read by `read` the first time this asking meets it, the same one after. */
  once(read: PatternReader, written: string): LabelPattern {
    const ofReader = this.made.get(read) ?? new Map<string, LabelPattern>()
    this.made.set(read, ofReader)
    const pattern = ofReader.get(written) ?? read(written)
    ofReader.set(written, pattern)
    return pattern
  }

  /** The test "the text holds the pattern", whose steps are counted here. `field` is where the pattern stands in the filter: `not.labelMatches`. */
  test(pattern: LabelPattern, field: string): (text: string) => boolean {
    return (text) => {
      const found = pattern.foundIn(text, LABEL_PATTERN_LIMITS.steps - this.steps)
      this.steps += pattern.took
      // A walk that finds the pattern at a text's first place answers before it asks what it may take: its steps count as any other's.
      if (found === undefined || this.steps > LABEL_PATTERN_LIMITS.steps) {
        return this.refuse(`"${this.root}${field}" ${said(pattern.written)} is too costly for this drawing: write a simpler one.`)
      }
      return found
    }
  }
}

function said(written: string): string {
  return JSON.stringify(written.length > SAID_OF_A_PATTERN ? `${written.slice(0, SAID_OF_A_PATTERN)}…` : written)
}
