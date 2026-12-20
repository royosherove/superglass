import type { ArrowHead } from '../../model/types'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { bodyLine, boxesOf, BOXES_SAY, CLOSES, inQuotes, lineAt, nameAt, noStatement, OPENS, pastLine, WORDS } from './boxLines'
import type { Named } from './boxLines'
import { blanks, isBlank, lineEndFrom, pastBlanks, seek } from './signs'
import type { Place } from './signs'
import { eachStatement, firstWord, pastUndrawn, runAsked, RUNS } from './walk'
import type { Walked } from './walk'

/** What the signs of an end of a relation become. `plain`: the app has no such head, so the end is plain and the relation is counted as a style. */
interface Head {
  head: ArrowHead
  plain?: true
}
const ARROW: Head = { head: 'arrow' }
const DOT: Head = { head: 'dot' }
const NO_END: Head = { head: 'none' }
const LOLLIPOP: Head = { head: 'none', plain: true }
/** The circle of aggregation: a letter of a name too, so it is an end only where the line or a blank stands beside it. */
const CIRCLE = 'o'

/**
 * The signs at the left end of a relation and at its right end, the longest first: the triangle of inheritance and
 * an angle are an arrow, the star of composition and the circle of aggregation a dot, a lollipop a plain end.
 */
const LEFT_ENDS: ReadonlyArray<readonly [string, Head]> = [['<|', ARROW], ['()', LOLLIPOP], ['<', ARROW], ['*', DOT], [CIRCLE, DOT]] // prettier-ignore
const RIGHT_ENDS: ReadonlyArray<readonly [string, Head]> = [['|>', ARROW], ['()', LOLLIPOP], ['>', ARROW], ['*', DOT], [CIRCLE, DOT]] // prettier-ignore

/** What opens an annotation, and what closes it. */
const ANNOTATION = ['<<', '>>'] as const
const QUOTE = '"'
/** What the figures beside the ends of a relation are counted as: the app writes no figure at an end. */
const FIGURES = 'endFigures' satisfies keyof typeof BOXES_SAY.leftOut

/** The statements of a class diagram that begin with a word of their own, draw nothing and stand in no table of the other walks: the kind that each is counted as. */
const NOT_DRAWN_HERE: ReadonlyMap<string, string> = new Map([
  ['cssClass', 'styles'],
  ['link', 'links'],
  ['callback', 'links'],
])

/** Why a text under the header of a class diagram is not opened where no line of it is a statement of one. */
export const NO_CLASS_STATEMENT = noStatement('classNoStatement')

/**
 * Reads the text of a Mermaid class diagram, from where its statements begin, into what it draws: one walk from the
 * left, a line at a time, that never starts again. A class is one box, with its fields and methods as lines under
 * its name, and a relation a connector with its words. The classes of a namespace are boxes like the others, and a
 * note is left out. A statement that is not read is counted and nothing of it is kept.
 */
export function walkClasses(text: string, body: number): Walked {
  const tally: Tally = new Map()
  const boxes = boxesOf(tally)
  /** The box whose members are read, while its braces are open. */
  let open: number | undefined
  /** Whether a line was a statement of this grammar: a class that is declared, a relation or a member after a colon. A line of one word is in any text. */
  let told = false
  let run = RUNS['']
  const place: Place = { text, at: body, stop: body }

  /** A line between the braces of a class: a member or an annotation as it is written, or the brace that closes them. */
  function member(at: number): void {
    if (bodyLine(place, (written) => boxes.line(at, written))) open = undefined
  }

  /** The annotation that begins at the place, read past with the blanks after it, as it is written; undefined where it never closes in its line. */
  function annotationAt(): string | undefined {
    const close = seek(place, [ANNOTATION[1]])
    if (!close) return undefined
    const written = text.slice(place.at, close.at + ANNOTATION[1].length)
    place.at = pastBlanks(text, close.at + ANNOTATION[1].length)
    return written
  }

  /** `class Name` and `class Name <<annotation>>`, with the brace that opens its members or without. The annotation is a line of the box. */
  function declared(): boolean {
    blanks(place)
    const named = nameAt(place)
    blanks(place)
    const noted = text.startsWith(ANNOTATION[0], place.at) ? annotationAt() : ''
    const braces = text[place.at] === OPENS
    if (!named || noted === undefined || (!braces && place.at < place.stop)) return false
    told = true
    const at = boxes.box(named)
    if (noted !== '') boxes.line(at, noted)
    if (!braces) return true
    place.at = pastBlanks(text, place.at + OPENS.length)
    open = at
    if (place.at < place.stop) member(at)
    return true
  }

  /** An annotation before the name of a class, on a line of its own: a line of the box of that class. */
  function annotation(): boolean {
    const written = annotationAt()
    const named = written === undefined ? null : nameAt(place)
    blanks(place)
    if (written === undefined || !named || place.at < place.stop) return false
    boxes.line(boxes.box(named), written)
    return true
  }

  /** A note, for a class or alone: left out, none of its words read. Words in quotes that end in a later line end the note there. */
  function note(): boolean {
    leaveOut(tally, 'notes')
    const quote = seek(place, [QUOTE])
    if (quote) {
      place.at = quote.at
      inQuotes(place)
    }
    return true
  }

  /** The end of a relation at the place, read past, where `stands` says that its signs are an end there; else no end. */
  function endAt(ends: ReadonlyArray<readonly [string, Head]>, stands: (signs: string, after: number) => boolean): Head {
    const found = ends.find(([signs]) => text.startsWith(signs, place.at) && stands(signs, place.at + signs.length))
    if (!found) return NO_END
    place.at += found[0].length
    return found[1]
  }

  /** A figure in double quotes beside an end of a relation: read past and not carried. Whether one stood at the place. */
  function figure(): boolean {
    const stood = text[place.at] === QUOTE
    if (stood) inQuotes(place)
    blanks(place)
    return stood
  }

  /** The rest of `A <|-- B : words` after its first name: an end or none, the line, an end or none, the other name, then nothing or the words. */
  function relation(from: Named): boolean {
    const figured = figure()
    const left = endAt(LEFT_ENDS, (_, after) => lineAt(text, after) !== undefined)
    const dash = pastLine(place)
    if (dash === undefined) return false
    const right = endAt(RIGHT_ENDS, (signs, after) => signs !== CIRCLE || isBlank(text[after]))
    blanks(place)
    const figuredToo = figure()
    const to = nameAt(place)
    blanks(place)
    if (!to || (place.at < place.stop && text[place.at] !== WORDS)) return false
    told = true
    // An end that the app has no head for became plain: the relation is counted once, as a style.
    if (left.plain || right.plain) leaveOut(tally, 'styles')
    if (figured || figuredToo) leaveOut(tally, FIGURES)
    boxes.relate(from, to, text.slice(place.at + WORDS.length, place.stop).trim(), { arrowStart: left.head, arrowEnd: right.head, dash })
    return true
  }

  /** `Name : member` and a relation of two classes. Nothing of it is drawn before the whole line is read. */
  function drawing(): boolean {
    const from = nameAt(place)
    if (!from) return false
    blanks(place)
    if (text[place.at] !== WORDS) return relation(from)
    const written = text.slice(place.at + WORDS.length, place.stop).trim()
    if (written === '') return false
    told = true
    boxes.line(boxes.box(from), written)
    return true
  }

  /** Reads the line at the place; false where it is not read. */
  function statement(): boolean {
    if (open !== undefined) {
      member(open)
      return true
    }
    // A closing brace alone closes a namespace: nothing is kept open for one.
    if (text.startsWith(CLOSES, place.at) && pastBlanks(text, place.at + CLOSES.length) === place.stop) return true
    if (text.startsWith(ANNOTATION[0], place.at)) return annotation()
    const from = place.at
    const word = firstWord(place)
    place.at += word.length
    // The word declares a class here, though the table of the statements that draw nothing counts it as a style.
    if (word === 'class') return declared()
    if (word === 'note') return note()
    if (word === 'direction') {
      const asked = runAsked(place)
      if (asked) run = asked
      return asked !== undefined
    }
    const kind = NOT_DRAWN_HERE.get(word)
    if (kind !== undefined) {
      leaveOut(tally, kind)
      return true
    }
    if (pastUndrawn(place, word, tally)) return true
    place.at = from
    return drawing()
  }

  eachStatement(place, tally, lineEndFrom, () => {
    const read = statement()
    // The names are bounded before more are kept: past the bound the file is refused, so the walk ends here.
    if (boxes.full()) place.stop = text.length
    return read
  })
  if (run.turned) leaveOut(tally, 'layoutHints')
  return boxes.drawn(run.direction, told, NO_CLASS_STATEMENT)
}
