import { cutTo } from '../../model/line'
import type { DashStyle } from '../../model/types'
import type { Drawn } from '../laid'
import { LETTERS_ACROSS } from '../laid/sizes'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { PLANTUML_LIMITS } from '../plantuml/limits'
import type { Importer, Refused } from '../result'
import { MERMAID_LIMITS } from './limits'
import { isBlank, lineEndFrom, pastBlanks, quoted, seek } from './signs'
import type { Place } from './signs'
import { pastClass, tooMany } from './walk'
import type { Walked } from './walk'
import { labelOfWords, lineOfWords } from './words'

/**
 * What the Mermaid reader says of the diagrams whose things are boxes with lines under their names: the kinds of
 * what is left out of a box and of a relation, and the middle of the sentence that says what a file with no
 * statement of its kind needs.
 */
export const BOXES_SAY = {
  leftOut: {
    boxLines: { one: 'the lines of 1 box, cut short', several: (n: string) => `the lines of ${n} boxes, cut short` },
    endFigures: { one: 'the numbers at the ends of 1 relation', several: (n: string) => `the numbers at the ends of ${n} relations` },
  },
  refusals: {
    entityNoStatement: { why: 'is a Mermaid entity relationship diagram that holds no relationship between two entities and no entity with its attributes' },
    classNoStatement: { why: 'is a Mermaid class diagram that holds no class, no relation between two classes and no member of a class' },
  },
} as const satisfies Pick<Importer, 'leftOut' | 'refusals'>

/** Why a text under the header of such a diagram is not opened where no line of it is a statement of its kind. */
export const noStatement = (key: keyof typeof BOXES_SAY.refusals): Refused => ({ kind: 'own', key })

const CUT: keyof typeof BOXES_SAY.leftOut = 'boxLines'

/** How many lines a box keeps under its name, and how many signs of one line: the first ones, as a class of a PlantUML file keeps them. */
const MOST = { lines: PLANTUML_LIMITS.memberLines, characters: PLANTUML_LIMITS.memberCharacters } as const

/** What stands for the signs of a word that are cut off. */
const CUT_OFF = '...'

/** The brace that opens the lines of a box, and the one that closes them. */
export const OPENS = '{'
export const CLOSES = '}'
/** What stands before the words of a relationship, and before a line of a box that is written after its name. */
export const WORDS = ':'

/** The line of a relationship, and its dash: two hyphens are a solid line and two dots a dashed one. */
const LINES: ReadonlyMap<string, DashStyle> = new Map([
  ['--', 'solid'],
  ['..', 'dashed'],
])
const LINE_SIGNS = 2

/** The signs that end a name that is not in quotes; the line of a relationship ends it too. */
const NEVER_IN_A_NAME: ReadonlySet<string> = new Set([' ', '\t', '\n', '\r', ':', ';', '"', '{', '}', '[', ']', '<', '>', '|', '*', '(', ')'])
/** What begins the words that a name shows in its place, and what ends them. */
const SHOWN = ['[', ']'] as const
/** What begins the type of a generic name: the name before it is what a relationship names. */
const GENERIC = '~'
/** What stands before and after a name that holds blanks or marks. */
const TICK = '`'

/** A box as a statement names it. */
export interface Named {
  /** What statements name it by. */
  key: string
  /** The words that it shows in the place of its key, where the statement writes some. */
  shown?: string
  /** A class stood after the name: counted as a style where the statement is read. */
  styled: boolean
}

type Style = NonNullable<Drawn['connectors'][number]['style']>

/** The dash of the line of a relationship that stands at this place; undefined where none does. */
export const lineAt = (text: string, at: number): DashStyle | undefined => LINES.get(text.slice(at, at + LINE_SIGNS))

/** The line of a relationship at the place, read past: its dash; undefined where none stands there. */
export function pastLine(place: Place): DashStyle | undefined {
  const dash = lineAt(place.text, place.at)
  if (dash !== undefined) place.at += LINE_SIGNS
  return dash
}

/** How many signs of a name that is not in quotes stand at the place. */
function nameLength(place: Place): number {
  const { text } = place
  let at = place.at
  while (at < place.stop && !NEVER_IN_A_NAME.has(text[at]) && lineAt(text, at) === undefined) at++
  return at - place.at
}

/** The words in double quotes at the place, read past. Where they end in a later line, the statement ends with that line. */
export function inQuotes(place: Place): string {
  const words = quoted(place)
  place.stop = lineEndFrom(place.text, place.at)
  return words
}

/**
 * The name of a box at the place, read past with the words in square brackets and the class after it: in double
 * quotes, between backticks of one line, or plain. Null where no name stands there, where it is blank or too long,
 * or where its backticks or its brackets never close.
 */
export function nameAt(place: Place): Named | null {
  const { text } = place
  let written: string
  if (text[place.at] === '"') written = inQuotes(place)
  else if (text[place.at] === TICK) {
    place.at += TICK.length
    const close = seek(place, [TICK])
    if (!close) return null
    written = text.slice(place.at, close.at)
    place.at = close.at + TICK.length
  } else {
    written = text.slice(place.at, place.at + nameLength(place))
    place.at += written.length
  }
  if (written.trim() === '' || written.length > MERMAID_LIMITS.id) return null
  const generic = written.indexOf(GENERIC)
  const named: Named = generic > 0 ? { key: written.slice(0, generic), shown: written, styled: false } : { key: written, styled: false }
  if (text[place.at] === SHOWN[0]) {
    place.at = pastBlanks(text, place.at + 1)
    if (text[place.at] === '"') {
      named.shown = inQuotes(place)
      place.at = pastBlanks(text, place.at)
      if (text[place.at] !== SHOWN[1]) return null
    } else {
      const close = seek(place, [SHOWN[1]])
      if (!close) return null
      named.shown = text.slice(place.at, close.at).trim()
      place.at = close.at
    }
    place.at++
  }
  named.styled = pastClass(place, () => nameLength(place))
  return named
}

/** A line with each word that one line of the widest box cannot hold cut to that line, by one walk. `cut` is called for each. */
function inLineOfTheBox(line: string, cut: () => void): string {
  let kept = ''
  let from = 0
  for (let at = 0; at <= line.length; at++) {
    if (at < line.length && !isBlank(line[at])) continue
    const word = line.slice(from, at)
    if (word.length > LETTERS_ACROSS) {
      cut()
      kept += cutTo(word, LETTERS_ACROSS - CUT_OFF.length) + CUT_OFF
    } else kept += word
    if (at < line.length) kept += line[at]
    from = at + 1
  }
  return kept
}

/** The boxes and the relationships of one diagram, as its walk names them. */
export interface Boxes {
  /**
   * The box of a name, made where the name is new. Words that the statement shows in its place become what the box
   * shows, unless nothing of them is kept. A name is held as a line is: its first signs and its first lines.
   */
  box(named: Named): number
  /**
   * Lays what is written as a line under the name of a box: its first signs, cleaned by itself as text whose angle
   * signs are letters, on as many lines as it breaks into, a word that is too long for a line of the box cut to
   * that line. A line past the most lines of a box is dropped unread. A box that loses a line, or signs of one, is
   * counted once.
   */
  line(at: number, written: string): void
  /** A relationship of two boxes with its words: counted before it is kept, and past the bound none is kept. */
  relate(from: Named, to: Named, words: string, style: Style): void
  /** Whether more boxes are named than a diagram keeps: the file is refused, so its walk ends there. */
  full(): boolean
  /** What the boxes draw. `told`: a line was a statement of the kind; else the text is refused as `none`. */
  drawn(direction: Drawn['direction'], told: boolean, none: Refused): Walked
}

/** Keeps the boxes of a diagram. Names are a stranger's words: keys of a `Map`, never of an object. */
export function boxesOf(tally: Tally): Boxes {
  const most = IMPORT_LIMITS.laidOfEach
  const boxes: Array<{ name: string; lines: string[]; cut: boolean }> = []
  const boxOf = new Map<string, number>()
  const relations: Array<Drawn['connectors'][number]> = []
  let counted = 0

  function cut(at: number): void {
    if (!boxes[at].cut) leaveOut(tally, CUT)
    boxes[at].cut = true
  }

  /**
   * What a box keeps of words that are written for it: their first signs, cleaned by `clean`, on the lines that
   * they break into, the blank ones gone, and no more lines than `room`. A box that loses signs or lines is counted once.
   */
  function held(at: number, written: string, clean: typeof labelOfWords, room: number): string[] {
    if (written.length > MOST.characters) cut(at)
    const lines = clean(cutTo(written, MOST.characters), tally).split('\n').map((one) => one.trim()).filter((one) => one !== '') // prettier-ignore
    if (lines.length > room) cut(at)
    return lines.slice(0, room)
  }

  /** The name that a box shows for what is written as one; '' where nothing of it is kept. */
  const nameOf = (at: number, written: string): string => held(at, written, labelOfWords, MOST.lines).join('\n')

  function box({ key, shown, styled }: Named): number {
    let at = boxOf.get(key)
    if (at === undefined) {
      at = boxes.push({ name: '', lines: [], cut: false }) - 1
      boxOf.set(key, at)
      // A name whose marks all go keeps what is written: a box is never without a name.
      boxes[at].name = nameOf(at, key) || key
    }
    if (shown !== undefined) boxes[at].name = nameOf(at, shown) || boxes[at].name
    if (styled) leaveOut(tally, 'styles')
    return at
  }

  return {
    box,
    line(at, written) {
      const { lines } = boxes[at]
      if (lines.length >= MOST.lines) return cut(at)
      for (const words of held(at, written, lineOfWords, MOST.lines - lines.length)) lines.push(inLineOfTheBox(words, () => cut(at)))
    },
    relate(from, to, words, style) {
      const ends = { from: { shape: box(from) }, to: { shape: box(to) } }
      if (++counted > most) return
      const label = words === '' ? '' : labelOfWords(words, tally)
      relations.push({ ...ends, ...(label !== '' && { label }), style })
    },
    full: () => boxes.length > most,
    drawn(direction, told, none) {
      const past = tooMany(boxes.length, counted)
      if (past) return past
      if (boxes.length === 0 || !told) return { refused: none }
      return { drawn: { shapes: boxes.map(({ name, lines }) => ({ kind: 'box', label: [name, ...lines].join('\n') })), zones: [], connectors: relations, direction }, tally }
    },
  }
}

/**
 * Reads the line at the place as a line between the braces of a box: the brace that closes them, alone or after
 * what is written, or a line of the box, whatever it says. `lay`: lays what is written under the name of the box.
 * Whether the braces close.
 */
export function bodyLine(place: Place, lay: (written: string) => void): boolean {
  const line = place.text.slice(place.at, place.stop).trimEnd()
  const closes = line.endsWith(CLOSES)
  const written = (closes ? line.slice(0, -CLOSES.length) : line).trim()
  if (written !== '') lay(written)
  return closes
}
