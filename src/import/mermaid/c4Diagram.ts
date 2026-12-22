import type { Drawn, End } from '../laid'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { c4Macro, c4Said, c4Words } from '../plantuml/c4Macros'
import type { C4Drawing, C4Place, C4Said } from '../plantuml/c4Macros'
import { firstSigns } from '../plantuml/label'
import { PLANTUML_LIMITS } from '../plantuml/limits'
import { callAt, macroCalled } from '../plantuml/macroCall'
import type { Called } from '../plantuml/macroCall'
import type { Importer, Refused } from '../result'
import { MERMAID_LIMITS } from './limits'
import { lineEndFrom } from './signs'
import { eachStatement, firstWord, pastUndrawn, tooMany } from './walk'
import type { Walked } from './walk'
import { labelOfWords } from './words'

/**
 * What the Mermaid reader says of a C4 diagram: the kind of what is left out of its boundaries in one another, and
 * the middle of the sentence that says what a file that draws nothing needs.
 */
export const C4_SAYS = {
  leftOut: {
    boundariesMerged: { one: '1 boundary, merged into the one around it', several: (n: string) => `${n} boundaries, merged into the one around them` },
  },
  refusals: {
    c4NoShape: { why: 'is a Mermaid C4 diagram that holds no person, system, container, component, boundary or relation' },
  },
} as const satisfies Pick<Importer, 'leftOut' | 'refusals'>

/** Why a text under a header word of a C4 diagram is not opened where no line of it draws. */
const NO_SHAPE: Refused = { kind: 'own', key: 'c4NoShape' satisfies keyof typeof C4_SAYS.refusals }

/** The word that begins the line of a title: the diagram is named after its file, and no word of the line is kept. */
const TITLE = 'title'

/** The call that says how many shapes and boundaries stand in a row: the app lays the drawing out, so it is a hint. No table of another format holds it. */
const LAYOUT_CONFIG = 'UpdateLayoutConfig'

/** The places of a line that name a shape, an end or a step: their words are no words of the drawing. */
const NAMES: readonly C4Place[] = ['alias', 'from', 'to', 'step']

type Relation = Extract<C4Drawing, { makes: 'relation' }>
/** A name of the table that makes a shape or a zone of the C4 model. */
type OfTheModel = Exclude<C4Drawing, Relation>
type Connector = Drawn['connectors'][number]

/** The heads of a relation, by the end that its arrow points at. */
const HEADS: Readonly<Record<Relation['head'], NonNullable<Connector['style']>>> = {
  second: { arrowStart: 'none', arrowEnd: 'arrow', dash: 'solid' },
  first: { arrowStart: 'arrow', arrowEnd: 'none', dash: 'solid' },
  both: { arrowStart: 'arrow', arrowEnd: 'arrow', dash: 'solid' },
}

type Shape = { -readonly [Key in keyof Drawn['shapes'][number]]: Drawn['shapes'][number][Key] }

/**
 * Reads the text of a Mermaid C4 diagram from the place where its statements begin into what it draws: one walk
 * from the left, a line at a time, that never starts again. A line is one call of a name of the table of C4 names
 * with its arguments, a closing brace alone, or a line that draws nothing. The table says what a name makes: a
 * shape or a zone of the C4 model, a relation, a look. A line that is not read is counted and nothing of it is kept.
 */
export function walkC4(text: string, body: number): Walked {
  const most = IMPORT_LIMITS.laidOfEach
  const tally: Tally = new Map()
  const shapes: Shape[] = []
  const zones: Array<Drawn['zones'][number]> = []
  const connectors: Connector[] = []
  /** Aliases are a stranger's words: keys of a `Map`, never of an object. */
  const named = new Map<string, End>()
  /** How deep each zone stands in zones: 1 for one that stands in none. */
  const depthOf: number[] = []
  /** The groups that are open, the outermost first: each by the zone that its lines draw in, which is none for a group that draws nothing and stands in no zone. */
  const open: Array<number | undefined> = []
  let counted = 0
  const place = { text, at: body, stop: body }

  const inZone = (): { zone?: number } => (open.at(-1) === undefined ? {} : { zone: open.at(-1) })
  const names = (name: string | undefined): name is string => name !== undefined && name !== '' && name.length <= MERMAID_LIMITS.id

  /**
   * The words of a line: each place cut to the most of a label and then cleaned by itself, so that a mark that
   * opens in one place closes in no other. The alias is the name where the line says none. What the cleaning
   * leaves out is counted, a look once for the line.
   */
  function wordsOf(macro: C4Drawing, said: C4Said): string {
    const leftOut: Tally = new Map()
    const clean = (written = ''): string => labelOfWords(firstSigns(written, IMPORT_LIMITS.labelCharacters), leftOut)
    const words: C4Said = {}
    for (const one of macro.places) if (!NAMES.includes(one)) words[one] = clean(said[one])
    if (!words.label) words.alias = clean(said.alias)
    for (const [kind, lost] of leftOut) leaveOut(tally, kind, kind === 'styles' ? 1 : lost)
    return c4Words(macro, words)
  }

  /** A shape under its alias: a new one in the group that is open, or the one that an earlier line made of the alias, with the concept and the words of this line. */
  function declare(macro: OfTheModel, alias: string, said: C4Said): void {
    const known = named.get(alias)
    const worn = { kind: 'box', label: wordsOf(macro, said), concept: macro.concept } as const
    if (known !== undefined && 'shape' in known) Object.assign(shapes[known.shape], worn)
    else {
      const end = { shape: shapes.push({ ...worn, ...inZone() }) - 1 }
      if (known === undefined) named.set(alias, end)
    }
  }

  /**
   * A zone under its alias: the one that an earlier line made of the alias, which keeps its words; past the depth
   * the zone around, counted; else a new one in the group that is open. With a brace after its call its lines
   * draw in it up to the closing brace.
   */
  function bound(macro: OfTheModel, alias: string, said: C4Said, opens: boolean): void {
    const known = named.get(alias)
    const around = open.at(-1)
    const depth = around === undefined ? 0 : depthOf[around]
    let zone = around
    if (known !== undefined && 'zone' in known) zone = known.zone
    else if (depth >= IMPORT_LIMITS.zonesDeep) leaveOut(tally, 'boundariesMerged' satisfies keyof typeof C4_SAYS.leftOut)
    else {
      zone = zones.push({ label: wordsOf(macro, said), concept: macro.concept, ...inZone() }) - 1
      depthOf.push(depth + 1)
    }
    if (known === undefined && zone !== undefined) named.set(alias, { zone })
    if (opens) open.push(zone)
  }

  /** The end of a relation: the shape or the zone of that name, or a plain box under the name in the group where the line stands. */
  function endOf(name: string): End {
    const known = named.get(name)
    if (known !== undefined) return known
    const end = { shape: shapes.push({ kind: 'box', label: labelOfWords(name, tally), ...inZone() }) - 1 }
    named.set(name, end)
    return end
  }

  /** A relation: one solid connector between its two ends, counted before it is made, and past the bound none is. False where an end names nothing. */
  function relate(macro: Relation, said: C4Said): boolean {
    if (!names(said.from) || !names(said.to)) return false
    const [from, to] = [endOf(said.from), endOf(said.to)]
    counted++
    if (counted > most) return true
    const label = wordsOf(macro, said)
    connectors.push({ from, to, ...(label && { label }), style: HEADS[macro.head] })
    return true
  }

  /**
   * Makes of a line what the table says of its name. What the line gives beyond its places (a sprite, tags, a
   * link, a colour after its call) is counted once. False where the name makes nothing here or the line is
   * written otherwise: it draws nothing.
   */
  function drawn(name: string, call: Called): boolean {
    const macro = c4Macro(name)
    const hint = name === LAYOUT_CONFIG ? 'layoutHints' : macro?.makes === 'look' ? 'styles' : undefined
    if (hint) leaveOut(tally, hint)
    if (hint || macro?.makes === 'nothing') return true
    if (macro === undefined || !('places' in macro)) return false
    if (call.opens && macro.makes !== 'zone') return false
    const { said, lost = call.coloured ? 'styles' : undefined } = c4Said(macro, call.placed, call.named)
    if (macro.makes === 'relation') {
      if (!relate(macro, said)) return false
    } else if (!names(said.alias)) return false
    else if (macro.makes === 'zone') bound(macro, said.alias, said, call.opens)
    else declare(macro, said.alias, said)
    if (lost) leaveOut(tally, lost)
    return true
  }

  /** A closing brace alone: closes the group that is open; with none open it is not read. */
  function close(): boolean {
    if (open.length === 0) return false
    open.pop()
    return true
  }

  /**
   * Reads the line at the place; false where it is not read. A line longer than a line is read to is not read,
   * before a sign of it is copied: the signs of any other line are taken out of the text once. A line that ends
   * with an opening brace and opens no zone with it opens a group that draws nothing, so that its closing brace
   * closes that group and no other.
   */
  function statement(): boolean {
    if (place.stop - place.at > PLANTUML_LIMITS.lineCharacters) return false
    const word = firstWord(place)
    if (word === TITLE) return true
    place.at += word.length
    if (pastUndrawn(place, word, tally)) return true
    place.at -= word.length
    const line = text.slice(place.at, place.stop).trimEnd()
    if (line === '}') return close()
    const name = macroCalled(line)
    const call = name === undefined ? null : callAt(line, name.length)
    const groups = open.length
    const read = name !== undefined && call !== null && !call.commentRunsOn && drawn(name, call)
    if ((call === null ? line.endsWith('{') : call.opens) && open.length === groups) open.push(open.at(-1))
    return read
  }

  eachStatement(place, tally, lineEndFrom, () => {
    const read = statement()
    // The shapes, the zones and the relations are bounded before more are kept: past a bound the file is refused, so the walk ends here.
    if (shapes.length + zones.length > most || counted > most) place.stop = text.length
    return read
  })

  const past = tooMany(shapes.length + zones.length, counted)
  if (past) return past
  if (shapes.length + zones.length === 0) return { refused: NO_SHAPE }
  return { drawn: { shapes, zones, connectors, direction: 'down' }, tally }
}
