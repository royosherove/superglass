import type { DashStyle } from '../../model/types'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { bodyLine, boxesOf, nameAt, noStatement, OPENS, pastLine, WORDS } from './boxLines'
import { blanks, isBlank, lineEndFrom, pastBlanks } from './signs'
import type { Place } from './signs'
import { eachStatement, firstWord, pastUndrawn, runAsked, RUNS } from './walk'
import type { Walked } from './walk'

/** The two signs that say how many at the left end of a relationship, and at its right end. The app has no such head: the end is plain. */
const HOW_MANY_LEFT: ReadonlySet<string> = new Set(['|o', '||', '}o', '}|'])
const HOW_MANY_RIGHT: ReadonlySet<string> = new Set(['o|', '||', 'o{', '|{'])
const SIGNS = 2
/** How many, said in words at either end of a relationship: they are no more carried than the signs. */
const HOW_MANY_WORDS = ['one or zero', 'zero or one', 'one or more', 'one or many', 'many(1)', '1+', 'zero or more', 'zero or many', 'many(0)', '0+', 'only one', '1'] as const
/** The line of a relationship said in words, and its dash. */
const LINE_IN_WORDS: ReadonlyMap<string, DashStyle> = new Map([
  ['to', 'solid'],
  ['optionally to', 'dashed'],
])
const LINE_WORDS = [...LINE_IN_WORDS.keys()]
/** The word that opens a group of entities, and the one that closes it. A group is not drawn: its entities are boxes like the others. */
const GROUP = { opens: 'subgraph', closes: 'end' } as const
/** The quotes of a comment after an attribute, and of the words of a relationship. */
const QUOTE = '"'

/** Why a text under the header of an entity relationship diagram is not opened where no line of it is a statement of one. */
export const NO_ENTITY_STATEMENT = noStatement('entityNoStatement')

/** The first of the words that stands at the place with a blank after it, read past with the blanks; undefined where none does. */
function pastOneOf(place: Place, words: readonly string[]): string | undefined {
  const found = words.find((one) => place.text.startsWith(one, place.at) && isBlank(place.text[place.at + one.length]))
  if (found !== undefined) place.at = pastBlanks(place.text, place.at + found.length)
  return found
}

/**
 * Reads the text of a Mermaid entity relationship diagram, from where its statements begin, into what it draws: one
 * walk from the left, a line at a time, that never starts again. An entity is one box, with its attributes as lines
 * under its name, and a relationship a connector with its words. How many of each side a relationship joins is not
 * carried, and a group of entities is not drawn. A statement that is not read is counted and nothing of it is kept.
 */
export function walkEntities(text: string, body: number): Walked {
  const tally: Tally = new Map()
  const boxes = boxesOf(tally)
  /** The box whose attributes are read, while its braces are open. */
  let open: number | undefined
  /** Whether a line was a statement of this grammar: a relationship or an entity with its braces. A line of one word is in any text. */
  let told = false
  /** How many groups are open: an `end` alone on its line closes one, and is no name. */
  let groups = 0
  let run = RUNS['']
  const place: Place = { text, at: body, stop: body }

  /** The line of a relationship in signs (`||--o{`), read past with the blanks after it: its dash; undefined where none stands at the place. */
  function inSigns(): DashStyle | undefined {
    const left = text.slice(place.at, place.at + SIGNS)
    place.at += SIGNS
    const dash = pastLine(place)
    if (dash === undefined || !HOW_MANY_LEFT.has(left) || !HOW_MANY_RIGHT.has(text.slice(place.at, place.at + SIGNS))) return undefined
    place.at = pastBlanks(text, place.at + SIGNS)
    return dash
  }

  /** The line of a relationship in words (`only one to zero or more`), read past with the blanks after it: its dash; undefined where none stands at the place, which then stays. */
  function inWords(): DashStyle | undefined {
    const from = place.at
    const dash = pastOneOf(place, HOW_MANY_WORDS) === undefined ? undefined : LINE_IN_WORDS.get(pastOneOf(place, LINE_WORDS) ?? '')
    if (dash !== undefined && pastOneOf(place, HOW_MANY_WORDS) !== undefined) return dash
    place.at = from
    return undefined
  }

  /** A line between the braces of an entity: an attribute, the quotes of its comment gone, or the brace that closes them. */
  function attribute(at: number): void {
    if (bodyLine(place, (written) => boxes.line(at, written.split(QUOTE).join('')))) open = undefined
  }

  /** `A`, `A {`, `A { type name }`, `A ||--o{ B : words` and `A only one to zero or more B : words`. Nothing of it is drawn before the whole line is read. */
  function drawing(): boolean {
    const from = nameAt(place)
    if (!from) return false
    blanks(place)
    if (place.at >= place.stop) {
      boxes.box(from)
      return true
    }
    if (text[place.at] === OPENS) {
      place.at = pastBlanks(text, place.at + OPENS.length)
      told = true
      open = boxes.box(from)
      if (place.at < place.stop) attribute(open)
      return true
    }
    const dash = inWords() ?? inSigns()
    const to = dash === undefined ? null : nameAt(place)
    blanks(place)
    if (dash === undefined || !to || (place.at < place.stop && text[place.at] !== WORDS)) return false
    const words = text.slice(place.at + WORDS.length, place.stop).trim()
    told = true
    // What says how many became plain ends: the relationship is counted once, as a style.
    leaveOut(tally, 'styles')
    boxes.relate(from, to, words.length > 1 && words.startsWith(QUOTE) && words.endsWith(QUOTE) ? words.slice(1, -1) : words, { arrowStart: 'none', arrowEnd: 'none', dash })
    return true
  }

  /** Reads the line at the place; false where it is not read. */
  function statement(): boolean {
    if (open !== undefined) {
      attribute(open)
      return true
    }
    const from = place.at
    const word = firstWord(place)
    place.at += word.length
    if (word === 'direction') {
      const asked = runAsked(place)
      if (asked) run = asked
      return asked !== undefined
    }
    // The line that opens a group is counted once as not read, and the `end` alone that closes one is read past.
    if (word === GROUP.opens) {
      groups++
      return false
    }
    // An `end` alone that closes no group is counted as not read: it names no box.
    if (word === GROUP.closes && pastBlanks(text, place.at) === place.stop) {
      if (groups === 0) return false
      groups--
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
  return boxes.drawn(run.direction, told, NO_ENTITY_STATEMENT)
}
