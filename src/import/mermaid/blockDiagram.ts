import type { Drawn, End } from '../laid'
import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { Importer, Refused } from '../result'
import { MERMAID_LIMITS } from './limits'
import { linkAt } from './links'
import type { Link } from './links'
import { formAt, idLength } from './nodes'
import type { Mention } from './nodes'
import { blanks, isBlank, lineEndFrom, pastBlanks, wordsUpTo } from './signs'
import { eachStatement, firstWord, pastUndrawn, tooMany } from './walk'
import type { Walked } from './walk'
import { labelOfWords } from './words'

/**
 * What the Mermaid reader says of a block diagram: the kind of what is left out of its blocks of blocks, and the
 * middle of the sentence that says what a file with no block needs.
 */
export const BLOCKS_SAY = {
  leftOut: {
    blocksMerged: { one: '1 block that holds blocks, merged into the one around it', several: (n: string) => `${n} blocks that hold blocks, merged into the one around them` },
  },
  refusals: {
    blockNoBlock: { why: 'is a Mermaid block diagram that holds no block' },
  },
} as const satisfies Pick<Importer, 'leftOut' | 'refusals'>

/** Why a text under the header of a block diagram is not opened where no line of it is a block. */
const NO_BLOCK: Refused = { kind: 'own', key: 'blockNoBlock' satisfies keyof typeof BLOCKS_SAY.refusals }

/** The word that opens a block of blocks, the word that closes it, the word that leaves a cell empty, and the word that sets the columns with what may follow it in place of a number. */
const HOLDS = 'block'
const END = 'end'
const SPACE = 'space'
const COLUMNS = 'columns'
const AUTO = 'auto'

/** What opens and closes the words of a block arrow. */
const ARROW = { open: '<[', close: ']>' } as const

/** What parts a width off a block, and how many ways a block arrow may point. */
const WIDTH = ':'
const WAYS = 2

const isDigit = (sign: string | undefined): boolean => sign !== undefined && sign >= '0' && sign <= '9'
const isLetter = (sign: string | undefined): boolean => sign !== undefined && ((sign >= 'a' && sign <= 'z') || (sign >= 'A' && sign <= 'Z'))

/** The words of an edge without the quotes that a link writes them in. */
const unquoted = (words: string): string => (words.length > 1 && words.startsWith('"') && words.endsWith('"') ? words.slice(1, -1).trim() : words)

type Shape = { -readonly [Key in keyof Drawn['shapes'][number]]: Drawn['shapes'][number][Key] }

/** A block as a line writes it. `wide`: it says how many columns wide it is. */
type Block = Mention & { wide: boolean }

/** Whether a block is written as its id alone: with no form, it may name a block of blocks or leave a cell empty. */
const isBare = ({ kind, label }: Mention): boolean => kind === undefined && label === undefined

/**
 * Reads the text of a Mermaid block diagram from the place where its statements begin into what it draws: one walk
 * from the left, a line at a time, that never starts again. A line is a row of blocks, one edge, the opening or the
 * end of a block of blocks, or a statement that draws nothing. A block is a shape by its bracket form, a block of
 * blocks a zone with no words, an edge a connector. Where the file puts a block (columns, widths, spaces) is a hint
 * for the layout: the drawing is laid out by the app. A line that is not read is counted and nothing of it is kept.
 */
export function walkBlocks(text: string, body: number): Walked {
  const most = IMPORT_LIMITS.laidOfEach
  const tally: Tally = new Map()
  const shapes: Shape[] = []
  const zones: Array<{ label: string; zone?: number }> = []
  const connectors: Array<Drawn['connectors'][number]> = []
  /** Ids are a stranger's words: keys of a `Map`, never of an object. */
  const shapeOf = new Map<string, number>()
  const zoneOf = new Map<string, number>()
  /** The zones that are open, the outermost first; and how many blocks of blocks past the depth are open in the last of them. */
  const open: number[] = []
  let merged = 0
  let counted = 0
  /** The last quote of the text, sought once: words in quotes that begin there are closed by no quote. */
  const lastQuote = text.lastIndexOf('"')
  const place = { text, at: body, stop: body }
  /** Where the statement that is read ends, and where its line does. */
  let ends = body
  let lineEnds = -1
  /** Where the end of that line was sought from, and where the line ends before the blanks and one semicolon at the end of it. */
  let lineFrom = body
  let lineStops = -1

  /**
   * Ends the statement with the line of the place, before the blanks and one semicolon at the end of it: a semicolon
   * parts no statements here. A line may hold many statements (a description in braces ends inside its line): its
   * end is sought once, for every place from where it was sought up to it. The one line that holds the last quote
   * of the text is read from a text that ends with it, so that words in quotes that no quote closes end with their line.
   */
  function endWithLine(): void {
    if (place.at < lineFrom || place.at > lineEnds) {
      lineFrom = place.at
      lineEnds = lineEndFrom(text, lineFrom)
      lineStops = lineEnds
      const blanksBack = (): void => {
        while (lineStops > lineFrom && isBlank(text[lineStops - 1])) lineStops--
      }
      blanksBack()
      if (lineStops > lineFrom && text[lineStops - 1] === ';') lineStops--
      blanksBack()
    }
    ends = Math.max(place.at, lineStops)
    place.stop = ends
    place.text = lastQuote >= place.at && lastQuote < ends ? text.slice(0, ends) : text
  }

  /** After words in quotes that ran over lines the statement ends with the line where they closed. */
  function endAnew(): void {
    if (place.stop !== ends) endWithLine()
  }

  /** The link at a place of the statement, read past where one stands there; null where none does, and the walk stands where it stood. */
  function linkFrom(at: number, said: Tally): Link | null {
    if (at >= place.stop) return null
    const probe = { text: place.text, at, stop: place.stop }
    const link = linkAt(probe, said)
    if (!link) return null
    place.at = probe.at
    place.stop = probe.stop
    endAnew()
    return link
  }

  /** Where the colon stands that parts a width off a bare id: digits alone follow it to the end of the id, and an id stands before it; -1 where none does. No number is made of the digits. */
  function widthColon(from: number, end: number): number {
    let at = end
    while (at > from && isDigit(text[at - 1])) at--
    return at < end && at - 1 > from && text[at - 1] === WIDTH ? at - 1 : -1
  }

  /** Reads past a width right after a form: a colon and digits before a blank or the end of the statement; whether one stood there. */
  function widthAfterForm(): boolean {
    let at = place.at + 1
    while (at < place.stop && isDigit(text[at])) at++
    if (text[place.at] !== WIDTH || at === place.at + 1 || (at < place.stop && !isBlank(text[at]))) return false
    place.at = at
    return true
  }

  /** The label of a block arrow whose words open at the place (`<["words"]>(right)`, `<["words"]>(x, down)`): a plain box, counted. Null where it is not read whole. */
  function arrowAt(said: Tally): string | null {
    place.at += ARROW.open.length
    const read = wordsUpTo(place, [ARROW.close])
    endAnew()
    if (!read || text[place.at] !== '(') return null
    let at = place.at + 1
    for (let ways = 1; ; ways++) {
      const begins = pastBlanks(text, at)
      at = begins
      while (at < place.stop && isLetter(text[at])) at++
      if (at === begins) return null
      at = pastBlanks(text, at)
      if (at < place.stop && text[at] === ')') break
      if (text[at] !== ',' || ways === WAYS) return null
      at++
    }
    place.at = at + 1
    const label = labelOfWords(read.words, said)
    leaveOut(said, 'otherShapes')
    return label
  }

  /** The block at the place: an id, then nothing, a block arrow or one bracket form with its words, then a width or none. Null where none is read. */
  function blockAt(said: Tally): Block | null {
    const from = place.at
    const length = idLength(place)
    if (length === 0 || length > MERMAID_LIMITS.id) return null
    const end = from + length
    place.at = end
    if (text.startsWith(ARROW.open, end)) {
      const label = arrowAt(said)
      return label === null ? null : { id: text.slice(from, end), kind: 'box', label, wide: widthAfterForm() }
    }
    const form = formAt(place, said)
    endAnew()
    if (form === null) return null
    if (form) return { id: text.slice(from, end), ...form, wide: widthAfterForm() }
    const colon = end >= place.stop || isBlank(text[end]) ? widthColon(from, end) : -1
    return { id: text.slice(from, colon < 0 ? end : colon), wide: colon >= 0 }
  }

  /** The end of a connector that a block is: its shape, made in the zone that is open where the id is new; or the zone of a block of blocks that is written already and that no shape is named as. */
  function endOf(block: Mention): End {
    const { id, kind, label } = block
    const zone = isBare(block) && !shapeOf.has(id) ? zoneOf.get(id) : undefined
    if (zone !== undefined) return { zone }
    const at = shapeOf.get(id) ?? shapes.push({ kind: 'box', label: id }) - 1
    shapeOf.set(id, at)
    const shape = shapes[at]
    if (kind) shape.kind = kind
    if (label) shape.label = label
    if (shape.zone === undefined && open.length > 0) shape.zone = open.at(-1)
    return { shape: at }
  }

  /** Makes the connector of an edge. It is counted before it is made, and past the bound none is; an edge from a zone to the same zone is left out. */
  function connect(from: End, to: End, link: Link): void {
    if (!link.drawn) return
    if ('zone' in from && 'zone' in to && from.zone === to.zone) return leaveOut(tally, 'looseConnectors')
    counted++
    if (counted > most) return
    const label = link.label === undefined ? '' : unquoted(link.label)
    connectors.push({ from, to, ...(label && { label }), style: link.style })
  }

  /** Whether a block leaves a cell empty: the word alone, with a width or none. */
  const isSpace = (block: Block): boolean => block.id === SPACE && isBare(block)

  /** Counts what the readers of a statement said that was read whole, and its hints for the layout once. */
  function keep(said: Tally, hinted: boolean): void {
    for (const [kind, count] of said) leaveOut(tally, kind, count)
    if (hinted && !said.has('layoutHints')) leaveOut(tally, 'layoutHints')
  }

  /**
   * One edge (`quay --> ledger`), or a line of blocks and spaces parted by blanks. Nothing of it is drawn before
   * the whole statement is read, and the blocks of a line are kept by their ids, so that no more of them are held
   * than a diagram keeps and one: there the line ends, and the file is refused.
   */
  function drawing(): boolean {
    const said: Tally = new Map()
    const first = blockAt(said)
    if (!first) return false
    const link = linkFrom(pastBlanks(text, place.at), said)
    if (link) {
      blanks(place)
      const other = blockAt(said)
      if (!other || place.at < place.stop || isSpace(first) || isSpace(other)) return false
      keep(said, first.wide || other.wide)
      connect(endOf(first), endOf(other), link)
      return true
    }
    const line = new Map<string, Mention>()
    let fresh = 0
    let hinted = false
    for (let block = first; ; ) {
      hinted ||= block.wide || isSpace(block)
      const known = line.get(block.id)
      if (known) {
        if (block.kind) known.kind = block.kind
        if (block.label) known.label = block.label
      } else if (!isSpace(block)) {
        line.set(block.id, block)
        if (!shapeOf.has(block.id) && !(isBare(block) && zoneOf.has(block.id))) fresh++
        if (shapes.length + zones.length + fresh > most) break
      }
      if (place.at >= place.stop) break
      if (!isBlank(text[place.at])) return false
      blanks(place)
      const next = blockAt(said)
      if (!next) return false
      block = next
    }
    keep(said, hinted)
    for (const block of line.values()) endOf(block)
    return true
  }

  /**
   * The opening of a block of blocks as a whole line: the word alone, with a colon and an id, or with an id and a
   * width. A zone with no words, in the zone that is open; past the depth it joins the last zone, and its id names
   * that one. Undefined where the line is no such opening; false where its id is longer than an id may be.
   */
  function holding(): boolean | undefined {
    const from = place.at + HOLDS.length
    if (!text.startsWith(HOLDS, place.at) || (from < place.stop && text[from] !== WIDTH)) return undefined
    const length = from < place.stop ? idLength(place, from + 1) : 0
    const end = from + 1 + length
    if (from < place.stop && (length === 0 || end < place.stop)) return undefined
    if (length > MERMAID_LIMITS.id) return false
    const colon = length > 0 ? widthColon(from + 1, end) : -1
    if (colon >= 0) leaveOut(tally, 'layoutHints')
    if (open.length >= IMPORT_LIMITS.zonesDeep) {
      merged++
      leaveOut(tally, 'blocksMerged' satisfies keyof typeof BLOCKS_SAY.leftOut)
    } else {
      const around = open.at(-1)
      open.push(zones.push({ label: '', ...(around !== undefined && { zone: around }) }) - 1)
    }
    const id = text.slice(from + 1, colon < 0 ? end : colon)
    if (length > 0 && !zoneOf.has(id)) zoneOf.set(id, open[open.length - 1])
    place.at = place.stop
    return true
  }

  /** The word `end`, alone: closes the block of blocks that is open; with none open it is not read. */
  function end(): boolean {
    if (open.length === 0) return false
    if (merged > 0) merged--
    else open.pop()
    return true
  }

  /** Whether a number or the word for no number, and nothing else, follows the word that sets the columns. */
  function columnsFrom(at: number): boolean {
    let to = at
    if (text.startsWith(AUTO, at)) to += AUTO.length
    else while (to < place.stop && isDigit(text[to])) to++
    return to > at && to === place.stop
  }

  /** Whether a word begins a statement that draws nothing: asked of the walk of a flowchart, which holds the table, at a place of its own, and nothing is counted. */
  const beginsUndrawn = (word: string, at: number): boolean => pastUndrawn({ text, at, stop: place.stop }, word, new Map())

  /** Reads the line at the place; false where it is not read. A word that begins a statement of its own does so only where more than the word stands on the line and no link follows it: else it is the id of a block. */
  function statement(): boolean {
    endWithLine()
    if (place.at >= place.stop) return true
    const from = place.at
    const word = firstWord(place)
    const after = pastBlanks(text, from + word.length)
    const alone = after >= place.stop
    if (word === END && alone) return end()
    const holds = holding()
    if (holds !== undefined) return holds
    if (word === COLUMNS && columnsFrom(after)) {
      leaveOut(tally, 'layoutHints')
      return true
    }
    if (word !== '' && !alone && beginsUndrawn(word, from + word.length) && !linkAt({ text: place.text, at: after, stop: place.stop }, new Map())) {
      place.at = from + word.length
      // A description in braces ends at its brace, on whatever line that stands: it is read on in the whole text.
      place.text = text
      return pastUndrawn(place, word, tally)
    }
    return drawing()
  }

  eachStatement(place, tally, lineEndFrom, () => {
    const read = statement()
    place.text = text
    if (place.stop === ends) place.stop = lineEnds
    // The blocks and the edges are bounded before more are kept: past a bound the file is refused, so the walk ends here.
    if (shapes.length + zones.length > most || counted > most) place.stop = text.length
    return read
  })

  const past = tooMany(shapes.length + zones.length, counted)
  if (past) return past
  if (shapes.length === 0) return { refused: NO_BLOCK }
  return { drawn: { shapes, zones, connectors, direction: 'right' }, tally }
}
