import type { ShapeKind } from '../../model/types'
import { leaveOut, type Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { Refused } from '../result'
import type { Drawn, End } from '../laid'
import { c4Macro, c4Said, c4Words, type C4Drawing, type C4Said } from './c4Macros'
import { LETTERS_ACROSS } from '../laid/sizes'
import { GROUP_WORDS, INCLUDES, KIND_WITH_BODY, KIND_WORDS, own, RUNS_TO, SHAPE_WORDS } from './kinds'
import { firstSigns, labelWords } from './label'
import { PLANTUML_LIMITS } from './limits'
import { closesComment, isComment, opensComment } from './lines'
import { afterBlanks, arrowAt, termAt, wordAt, type Form, type Term } from './link'

type Connector = Drawn['connectors'][number]
type Shape = Drawn['shapes'][number]

/** What a shape keeps of its bodies, however often it is declared. */
interface Members {
  /** The name of the shape as its label keeps it: the name of its last declaration. */
  name: string
  /** The lines under the name, each cleaned by itself, in the order of the file. */
  lines: string[]
  /** Whether the shape is counted as cut short: a shape counts once. */
  cut: boolean
}

/** The body of a declared shape while its lines are read: the fields and methods of a class, the columns of an entity. */
interface Body {
  /** The shape that the lines belong to; none where the drawing holds too many to keep it. */
  shape: Shape | undefined
  /** The lines that the label keeps under the name, each cleaned by itself: those of an earlier body of the shape first. */
  lines: string[]
  /** Whether a line, or signs of a line, went past a bound. */
  cut: boolean
  /** What the cleaning of the name and of the lines left out: a box is one label. */
  leftOut: Tally
}

/** Lines that are passed over until one ends them. */
interface Skipping {
  /** Whether this line is the last of them. */
  ends: (line: string) => boolean
  /** The kind that each of the lines is counted as, where they are counted. */
  each?: string
  /** What the last line brings about. */
  then?: () => void
}

/** The kind of shape that a name becomes where nothing declared it, by how it is written. */
const KIND_OF_FORM: Readonly<Record<Form, ShapeKind>> = { bare: 'box', quoted: 'box', component: 'box', usecase: 'ellipse', actor: 'person', interface: 'ellipse' }

const DIRECTION_LINES: ReadonlyMap<string, Drawn['direction']> = new Map([
  ['left to right direction', 'right'],
  ['top to bottom direction', 'down'],
])

/** The letters `a` to `z` and `_` that a line begins with, from `at`: the word of a line. */
function wordFrom(line: string, at: number): string {
  let end = at
  while ((line.charCodeAt(end) >= 97 && line.charCodeAt(end) <= 122) || line[end] === '_') end++
  return line.slice(at, end)
}

/** Where a colour that begins at `at` ends: at a blank, at `{` or at the end of the line. */
function afterColour(line: string, at: number): number {
  let end = at
  while (end < line.length && line[end] !== ' ' && line[end] !== '\t' && line[end] !== '{') end++
  return end
}

/** `<>` at the head of a line is the word `diamond`. */
const withDiamondWord = (line: string): string => (line.startsWith('<> ') ? `diamond${line.slice(2)}` : line)

/** The signs that a separator of a body is written with: two or more of one of them. */
const SEPARATOR_SIGNS = '-.=_'

/**
 * The title of a separator of a body: a line of two or more of one sign, with a title between two such runs or
 * with none, which is the empty title. Undefined where the line is no separator. One walk from each end.
 */
function separatorTitle(line: string): string | undefined {
  const sign = line[0]
  if (!SEPARATOR_SIGNS.includes(sign)) return undefined
  let lead = 1
  while (line[lead] === sign) lead++
  if (lead === line.length) return lead >= 2 ? '' : undefined
  let tail = line.length
  while (line[tail - 1] === sign) tail--
  return lead >= 2 && line.length - tail >= 2 ? line.slice(lead, tail).trim() : undefined
}

/** The marks that a member may begin with: the four of visibility, and the star of a column that must be filled. */
const MEMBER_MARKS = '+-#~*'

/** What a member keeps of a word in braces at its head: the plain word, or nothing of a word that only says whether the member is a field. */
const KEPT_OF_BRACES: ReadonlyMap<string, string> = new Map([
  ['static', 'static '],
  ['abstract', 'abstract '],
  ['classifier', 'classifier '],
  ['field', ''],
  ['method', ''],
])
const LONGEST_WORD_IN_BRACES = 10

/** A member with the word in braces at its head, or straight after its mark, as the label keeps it. Any other word in braces stays as written. */
function withoutBraces(member: string): string {
  const at = afterBlanks(member, MEMBER_MARKS.includes(member[0]) ? 1 : 0)
  if (member[at] !== '{') return member
  const close = member.slice(at, at + LONGEST_WORD_IN_BRACES + 2).indexOf('}')
  const kept = close < 0 ? undefined : KEPT_OF_BRACES.get(member.slice(at + 1, at + close).toLowerCase())
  return kept === undefined ? member : member.slice(0, at) + kept + member.slice(at + close + 1).trimStart()
}

/** What stands for the signs of a word that are cut off. */
const CUT_OFF = '...'
/** A word that one line of the widest box cannot hold: the stage would break it over lines of its own, past the room of the box. */
const LONG_WORD = new RegExp(`[^ \\t]{${LETTERS_ACROSS + 1},}`, 'g')

/** A line of a member with each word that is too long for one line of the widest box cut to that line. `cut` is called for each. */
const inLinesOfTheBox = (line: string, cut: () => void): string =>
  line.replace(LONG_WORD, (word) => {
    cut()
    return firstSigns(word, LETTERS_ACROSS - CUT_OFF.length) + CUT_OFF
  })

/** Whether a sign is one of a name: a letter of `a` to `z` in either case, a digit, `_` or `$`. */
const inAName = (code: number): boolean => (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || (code >= 48 && code <= 57) || code === 95 || code === 36

/** The name that a line begins with where `(` follows it at once: the line calls a macro of an included file or of the preprocessor. */
function macroCalled(line: string): string | undefined {
  let end = 0
  while (inAName(line.charCodeAt(end))) end++
  return end > 0 && line[end] === '(' ? line.slice(0, end) : undefined
}

/** The signs that end a bare argument. A quote ends it too, and the call is then written otherwise. */
const ENDS_BARE = ',)"'

/** What a call says between its parentheses: its arguments by their places, those by keyword, and where the call ends. */
interface Call {
  placed: string[]
  named: Map<string, string>
  next: number
}

/**
 * The arguments of a call, from its `(` at `open` to the `)` that closes it: one walk from the left, sign by
 * sign, parted at each comma outside double quotes. An argument is bare or in double quotes, where a comma parts
 * nothing and a parenthesis closes nothing. `$name=value` is an argument by keyword and takes no place; the first
 * of a name holds. Nothing where the call is written otherwise: no `)`, a quote that never closes, signs between
 * a closing quote and the next comma, or more arguments than a line is read to.
 */
function argumentsOf(line: string, open: number): Call | null {
  const call: Call = { placed: [], named: new Map(), next: open + 1 }
  if (line[afterBlanks(line, open + 1)] === ')') return { ...call, next: afterBlanks(line, open + 1) + 1 }
  for (let count = 1; count <= PLANTUML_LIMITS.macroArguments; count++) {
    let at = afterBlanks(line, call.next)
    let keyword: string | undefined
    if (line[at] === '$') {
      let end = at + 1
      while (inAName(line.charCodeAt(end))) end++
      const equals = afterBlanks(line, end)
      if (end > at + 1 && line[equals] === '=') {
        keyword = line.slice(at + 1, end)
        at = afterBlanks(line, equals + 1)
      }
    }
    const quoted = line[at] === '"'
    let end = quoted ? line.indexOf('"', at + 1) : at
    if (end < 0) return null
    while (!quoted && end < line.length && !ENDS_BARE.includes(line[end])) end++
    const value = quoted ? line.slice(at + 1, end) : line.slice(at, end).trim()
    const after = afterBlanks(line, quoted ? end + 1 : end)
    if (line[after] !== ',' && line[after] !== ')') return null
    if (keyword === undefined) call.placed.push(value)
    else if (!call.named.has(keyword)) call.named.set(keyword, value)
    call.next = after + 1
    if (line[after] === ')') return call
  }
  return null
}

type Relation = Extract<C4Drawing, { makes: 'relation' }>

/** The heads of a relation, by the end that its arrow points at. */
const HEADS: Readonly<Record<Relation['head'], NonNullable<Connector['style']>>> = {
  second: { arrowStart: 'none', arrowEnd: 'arrow', dash: 'solid' },
  first: { arrowStart: 'arrow', arrowEnd: 'none', dash: 'solid' },
  both: { arrowStart: 'arrow', arrowEnd: 'arrow', dash: 'solid' },
}

/** The word of a line of the preprocessor: `!include` is `include`, `!unquoted procedure` is `procedure`. */
function preprocessorWord(line: string): string {
  const word = wordFrom(line, afterBlanks(line, 1))
  return word === 'unquoted' ? wordFrom(line, afterBlanks(line, afterBlanks(line, 1) + word.length)) : word
}

/** Whether a line of the preprocessor begins lines that run to an end word. A function with its `!return` on the line is whole. */
const runsOn = (line: string, word: string): boolean => RUNS_TO.has(word) && !(word === 'function' && line.includes('!return'))

/** The reader of one block of lines: each line once, from the first to the last. */
export interface BlockReader {
  /** Reads one line. It answers a refusal where the line says that the block is a diagram of a kind that is not opened. */
  take(line: string): Refused | undefined
  /** How many shapes and zones together, and how many connectors, the lines so far draw. */
  drawn(): { shapes: number; connectors: number }
  /** What the block draws, once its last line is read. `whole`: the block is a file with no line that begins a block. */
  end(whole: boolean): Drawn | Refused
}

/** Reads the lines of a component, deployment, use case or class diagram. What a diagram does not carry is counted into `tally`. */
export function blockReader(tally: Tally): BlockReader {
  const most = IMPORT_LIMITS.laidOfEach
  const shapes: Shape[] = []
  const zones: Array<Drawn['zones'][number]> = []
  const zoneDepth: number[] = []
  const connectors: Connector[] = []
  /** Every shape, zone and connector that the lines draw: the lists above stop at the bound, the counts go on. */
  const count = { shapes: 0, zones: 0, connectors: 0 }
  const names = new Map<string, End>()
  const notes = new Set<string>()
  /** The groups that are open, the outermost first: the zone of each, or -1 where it stands in none. */
  const open: number[] = []
  let direction: Drawn['direction'] = 'down'
  let skipping: Skipping | null = null
  /** The body that is open: its lines are members of its shape, whatever they say. */
  let body: Body | null = null
  /** The lines of every shape that had a body. */
  const members = new Map<Shape, Members>()
  let labelCharacters = 0
  /** A line that reads another file, or a macro: what a block that draws nothing may have drawn with. */
  let drawsElsewhere = false
  /** Whether anything but a plain arrow between two bare names drew: a block of those alone is a sequence diagram. */
  let onlyMessages = true

  const notRead = (): void => leaveOut(tally, 'notRead')
  const around = (): number => open.at(-1) ?? -1
  const inZone = (): { zone?: number } => (around() < 0 ? {} : { zone: around() })
  const withinBound = (): boolean => count.shapes + count.zones <= most

  /** Whether the labels of the file have room for that many characters more; they are counted where they have. */
  function roomFor(characters: number): boolean {
    if (labelCharacters + characters > IMPORT_LIMITS.labelCharactersInAll) return false
    labelCharacters += characters
    return true
  }

  /**
   * The label that the diagram keeps of what is written: cut to the most of one label, empty past the most of all
   * labels. `leftOut`: where what the cleaning leaves out is counted.
   */
  function kept(written: string, leftOut = tally): string {
    const label = labelWords(firstSigns(written, IMPORT_LIMITS.labelCharacters), leftOut)
    if (roomFor(label.length)) return label
    notRead()
    return ''
  }

  function name(key: string, end: End): void {
    if (key.length <= PLANTUML_LIMITS.name && !names.has(key)) names.set(key, end)
  }

  function newShape(kind: ShapeKind, label: string, leftOut = tally): { shape: number } {
    const end = { shape: count.shapes++ }
    if (withinBound()) shapes.push({ kind, label: kept(label, leftOut), ...inZone() })
    return end
  }

  /**
   * A declared shape: a new one, or the one that a link made of its name before. It answers the shape, or nothing
   * where the drawing holds too many to keep it. `leftOut`: where what the cleaning of the label leaves out is counted.
   */
  function declare(kind: ShapeKind, label: string, keys: readonly string[], leftOut = tally): Shape | undefined {
    const known = keys.map((key) => names.get(key)).find((end) => end !== undefined && 'shape' in end)
    const made = known !== undefined && 'shape' in known ? shapes[known.shape] : undefined
    if (made) again(made, kind, label, leftOut)
    const end = known !== undefined && 'shape' in known ? known : newShape(kind, label, leftOut)
    for (const key of keys) name(key, end)
    return shapes[end.shape]
  }

  /**
   * A shape that is declared again: the kind and the name of this declaration, over the lines that its bodies gave
   * it. The characters of the label that it wore are counted no more, so a shape counts once however often it is declared.
   */
  function again(shape: Shape, kind: ShapeKind, label: string, leftOut: Tally): void {
    labelCharacters -= shape.label.length
    delete shape.concept
    Object.assign(shape, { kind, label: kept(label, leftOut) })
    const held = members.get(shape)
    if (held === undefined) return
    held.name = shape.label
    wear(shape, held)
  }

  /**
   * Lays the name of a shape and the lines of its bodies as one label, cut to the most of one label; the name
   * alone past the most of all labels. A shape whose label lost signs so is cut short.
   */
  function wear(shape: Shape, held: Members): void {
    const whole = held.name === '' ? held.lines.join('\n') : [held.name, ...held.lines].join('\n')
    const label = firstSigns(whole, IMPORT_LIMITS.labelCharacters)
    if (label.length < whole.length) cutShort(held)
    labelCharacters -= shape.label.length - held.name.length
    shape.label = held.name
    if (roomFor(label.length - held.name.length)) shape.label = label
    else notRead()
  }

  /** Counts a shape that lost a line of its bodies, or signs of one: once. */
  function cutShort(held: Members): void {
    if (!held.cut) leaveOut(tally, 'members')
    held.cut = true
  }

  /**
   * Opens the body of a declared shape: the name and the lines of the body are one label, so what their cleaning
   * leaves out is counted where the body closes. The lines go on under those of an earlier body of the shape.
   */
  function openBody(kind: ShapeKind, label: string, keys: readonly string[]): void {
    const leftOut: Tally = new Map()
    const shape = declare(kind, label, keys, leftOut)
    body = { shape, lines: (shape && members.get(shape)?.lines) ?? [], cut: false, leftOut }
  }

  /**
   * A line of a body. The closing brace on a line of its own closes the body; a line that ends with an opening
   * brace begins lines that are passed over; a bare separator is no line. Any other line is a member, whatever it
   * says: its first signs, cleaned by itself as a label is, on as many lines as it breaks into, a word that is too
   * long for a line of the box cut to that line. A member past the most lines of a box is dropped unread. A member
   * that leaves no line, and nothing that is counted as a mark, a link or a picture, is counted as not read.
   */
  function member(open: Body, line: string): void {
    if (line === '}') return closeBody(open)
    if (line.endsWith('{')) {
      notRead()
      return skipBody()
    }
    const written = separatorTitle(line) ?? line
    if (written === '') return
    if (open.lines.length >= PLANTUML_LIMITS.memberLines) return void (open.cut = true)
    if (written.length > PLANTUML_LIMITS.memberCharacters) open.cut = true
    const leftOut: Tally = new Map()
    const cleaned = labelWords(withoutBraces(firstSigns(written, PLANTUML_LIMITS.memberCharacters)), leftOut)
    for (const [kind, lost] of leftOut) leaveOut(open.leftOut, kind, lost)
    let lines = 0
    for (const one of cleaned.split('\n')) {
      const words = one.trim()
      if (words === '') continue
      lines++
      if (open.lines.length < PLANTUML_LIMITS.memberLines) open.lines.push(inLinesOfTheBox(words, () => void (open.cut = true)))
      else open.cut = true
    }
    if (lines === 0 && leftOut.size === 0) notRead()
  }

  /**
   * Closes a body: the name and the lines become one label, cut to the most of one label, and the lines are
   * dropped past the most of all labels. The marks of text that the label lost count once, every link and
   * picture counts, and a class that lost a line or signs of one counts once.
   */
  function closeBody(open: Body): void {
    body = null
    for (const [kind, lost] of open.leftOut) leaveOut(tally, kind, kind === 'styles' ? 1 : lost)
    if (open.shape === undefined) return
    const held = members.get(open.shape) ?? { name: open.shape.label, lines: open.lines, cut: false }
    members.set(open.shape, held)
    if (open.cut) cutShort(held)
    wear(open.shape, held)
  }

  /**
   * Opens a group: a zone, the one of that name where it was opened before, or the zone around it past the most
   * that stand in one another. `concept`: the zone of a pack that a new one is.
   */
  function openGroup(label: string, keys: readonly string[], concept?: string): void {
    const known = keys.map((key) => names.get(key)).find((end) => end !== undefined && 'zone' in end)
    if (known !== undefined && 'zone' in known) open.push(known.zone)
    else if (around() >= 0 && zoneDepth[around()] >= IMPORT_LIMITS.zonesDeep) {
      leaveOut(tally, 'merged')
      open.push(around())
    } else {
      const zone = count.zones++
      zoneDepth.push(around() < 0 ? 1 : zoneDepth[around()] + 1)
      if (withinBound()) zones.push({ label: kept(label), ...(concept !== undefined && { concept }), ...inZone() })
      open.push(zone)
    }
    for (const key of keys) name(key, { zone: open[open.length - 1] })
  }

  /** Passes over a body in braces, braces in it too, to the `}` that closes it. */
  function skipBody(): void {
    let deep = 1
    skipping = {
      ends: (line) => {
        if (line.endsWith('{')) deep++
        else if (line === '}') deep--
        return deep === 0
      },
    }
  }

  const skipTo = (...lines: string[]): void => void (skipping = { ends: (line) => lines.includes(line) })

  function preprocessor(line: string): void {
    leaveOut(tally, 'preprocessor')
    const word = preprocessorWord(line)
    if (INCLUDES.has(word)) drawsElsewhere = true
    if (!runsOn(line, word)) return
    const end = RUNS_TO.get(word)
    let deep = 1
    skipping = {
      each: 'preprocessor',
      ends: (inner) => {
        const said = inner.startsWith('!') ? preprocessorWord(inner) : ''
        if (said === end) deep--
        else if (RUNS_TO.get(said) === end && runsOn(inner, said)) deep++
        return deep === 0
      },
    }
  }

  /** A note: counted, with its lines to `end note` where it says its words on lines of their own. */
  function note(rest: string): void {
    leaveOut(tally, 'notes')
    const alias = ` ${rest}`.lastIndexOf(' as ')
    if (alias >= 0 && !rest.includes(':')) notes.add(rest.slice(alias + 3).trim())
    if (!rest.includes(':') && !rest.includes('"')) skipTo('end note', 'endnote')
  }

  /** A line of the looks of a drawing: passed over, with its further lines where it is written over several. */
  function looks(word: string, rest: string): boolean {
    switch (word) {
      case 'hide':
      case 'show':
      case 'scale':
      case 'caption':
        return true
      case 'title':
      case 'header':
      case 'footer':
      case 'legend':
        if (rest === '' || word === 'legend') skipTo(`end ${word}`, `end${word}`)
        return true
      case 'skinparam':
      case 'sprite':
        if (rest.endsWith('{')) skipBody()
        return true
      default:
        return false
    }
  }

  /** A label that begins on one line and runs on to the line that holds the sign that closes it: the shape is declared there. */
  function labelOverLines(kind: ShapeKind, keys: readonly string[], begun: string, close: string): void {
    const lines = [begun]
    skipping = {
      ends: (inner) => {
        const end = inner.indexOf(close)
        lines.push(end < 0 ? inner : inner.slice(0, end))
        return end >= 0
      },
      then: () => declare(kind, lines.join('\n'), keys),
    }
  }

  /**
   * What stands after the name of a declared shape: `as` with a second name, which may be a label in quotes
   * that runs over several lines, a label in `[` … `]` that may run over several lines too, a stereotype, a
   * colour, and `{`, which opens a group after a group word and a body after any other. `withBody`: the kind of
   * the shape where a body follows.
   */
  function declared(kind: ShapeKind | undefined, group: boolean, first: Term, line: string, withBody = kind): void {
    let at = afterBlanks(line, first.next)
    let second: Term | null = null
    if (wordAt(line, at, 'as')) {
      const from = afterBlanks(line, at + 2)
      const alias = termAt(line, from)
      if (alias === null && kind !== undefined && line[from] === '"') return labelOverLines(kind, [first.name], line.slice(from + 1), '"')
      if (alias === null || 'marker' in alias) return notRead()
      second = alias
      at = afterBlanks(line, alias.next)
    }
    const aliasFirst = second !== null && second.form === 'quoted' && first.form !== 'quoted'
    const keys = second === null ? [first.name] : [first.name, second.name]
    const label = second !== null && aliasFirst ? second.name : first.name
    if (kind !== undefined && line[at] === '[' && !line.includes(']', at)) return labelOverLines(kind, keys, line.slice(at + 1), ']')
    let long: string | undefined
    if (line[at] === '[') {
      const close = line.indexOf(']', at)
      long = line.slice(at + 1, close)
      at = afterBlanks(line, close + 1)
    }
    let styled = false
    for (;;) {
      const close = line.startsWith('<<', at) ? line.indexOf('>>', at + 2) : -1
      if (close >= 0) at = close + 2
      else if (line[at] === '#') at = afterColour(line, at)
      else break
      at = afterBlanks(line, at)
      styled = true
    }
    if (styled) leaveOut(tally, 'styles')
    const opens = line.endsWith('{') && at < line.length
    if (line.slice(at, opens ? -1 : undefined).trim() !== '') notRead()
    if (opens && group) openGroup(long ?? label, keys)
    else if (kind === undefined || withBody === undefined) notRead()
    else if (opens) openBody(withBody, long ?? label, keys)
    else declare(kind, long ?? label, keys)
  }

  /** The end of a link: the shape or the zone of that name, or a new shape in the group where the line stands. */
  function endOf(term: Term): End {
    const known = names.get(term.name)
    if (known) return known
    const end = newShape(KIND_OF_FORM[term.form], term.name)
    name(term.name, end)
    return end
  }

  /** A link: `A <arrow> B [: label]`, with a quoted figure beside either end, which is not carried. */
  function link(left: Term, line: string): Refused | undefined {
    let at = afterBlanks(line, left.next)
    if (line[at] === '"') {
      const figure = termAt(line, at)
      if (figure === null) return void notRead()
      at = afterBlanks(line, figure.next)
    }
    const arrow = arrowAt(line, at)
    if (arrow === null) return void notRead()
    let right = termAt(line, afterBlanks(line, arrow.next))
    if (right !== null && !('marker' in right) && right.form === 'quoted') {
      const after = afterBlanks(line, right.next)
      if (after < line.length && line[after] !== ':') right = termAt(line, after)
    }
    if (right === null) return void notRead()
    if ('marker' in right) return own(right.marker)
    at = afterBlanks(line, right.next)
    if (at < line.length && line[at] !== ':') return void notRead()
    if (left.name.length > PLANTUML_LIMITS.name || right.name.length > PLANTUML_LIMITS.name) return void notRead()
    if ((left.form === 'bare' && notes.has(left.name)) || (right.form === 'bare' && notes.has(right.name))) return undefined
    if (!arrow.plain || left.form !== 'bare' || right.form !== 'bare') onlyMessages = false
    if (arrow.styled) leaveOut(tally, 'styles')
    const from = endOf(left)
    const to = endOf(right)
    if (arrow.hidden) return undefined
    const label = at < line.length ? kept(line.slice(at + 1).trim()) : ''
    if (++count.connectors <= most) {
      const style = { arrowStart: arrow.arrowStart, arrowEnd: arrow.arrowEnd, dash: arrow.dash }
      connectors.push(label === '' ? { from, to, style } : { from, to, label, style })
    }
    return undefined
  }

  /** A relation of the C4 table: a solid connector between its two ends, found as a link finds its ends. False where an end names nothing. */
  function relation(macro: Relation, said: C4Said): boolean {
    const [left, right] = [said.from ?? '', said.to ?? '']
    if (left === '' || right === '' || left.length > PLANTUML_LIMITS.name || right.length > PLANTUML_LIMITS.name) return false
    const from = endOf({ name: left, form: 'bare', next: 0 })
    const to = endOf({ name: right, form: 'bare', next: 0 })
    if (++count.connectors > most) return true
    const label = kept(c4Words(macro, said))
    connectors.push(label === '' ? { from, to, style: HEADS[macro.head] } : { from, to, label, style: HEADS[macro.head] })
    return true
  }

  /**
   * A line that calls a macro of the C4 table. A shape is declared under its alias with its concept, a zone is
   * opened as a group is and closed at once where no `{` ends its line, a relation is a connector. What the line
   * gives beyond that is counted once. False where the line is written otherwise: it draws nothing.
   */
  function drawsByTheTable(macro: C4Drawing, line: string, from: number): boolean {
    const call = argumentsOf(line, from)
    const rest = call === null ? '' : line.slice(call.next).trim()
    if (call === null || (rest !== '' && !(rest === '{' && macro.makes === 'zone'))) return false
    const { said, lost } = c4Said(macro, call.placed, call.named)
    if (macro.makes === 'relation') {
      if (!relation(macro, said)) return false
    } else if (!said.alias) return false
    else if (macro.makes === 'zone') {
      openGroup(c4Words(macro, said), [said.alias], macro.concept)
      if (rest === '') open.pop()
    } else {
      const shape = declare('box', c4Words(macro, said), [said.alias])
      if (shape) shape.concept = macro.concept
    }
    if (lost) leaveOut(tally, lost)
    onlyMessages = false
    return true
  }

  /**
   * A line that calls a macro. One of the C4 table makes what the table says; any other, and one of the table
   * that is written otherwise, is counted as not read: the block draws with what this reader does not read.
   */
  function macroLine(name: string, line: string): void {
    const made = c4Macro(name)
    if (made?.makes === 'direction') direction = made.runs
    else if (made === undefined || (made.makes !== 'nothing' && !drawsByTheTable(made, line, name.length))) {
      drawsElsewhere = true
      notRead()
    }
  }

  /** A line that begins with a word of the format. False where the word begins no such line here: it is then a name. */
  function byWord(word: string, rest: string, line: string): boolean | Refused {
    const kind = KIND_WORDS.get(word)
    if (kind !== undefined) return own(kind)
    if ((word === 'start' || word === 'stop') && rest === '') return own('activity')
    const turned = word === 'left' || word === 'top' ? DIRECTION_LINES.get(line.split(/\s+/).join(' ')) : undefined
    if (turned !== undefined) direction = turned
    else if (word === 'note') note(rest)
    else if (word === 'together' && rest === '{') open.push(around())
    else if (!looks(word, rest)) {
      const shape = SHAPE_WORDS.get(word)
      const group = GROUP_WORDS.has(word)
      if (shape === undefined && !group) return false
      const twoWords = word === 'abstract' && wordAt(rest, 0, 'class')
      const first = termAt(line, afterBlanks(line, twoWords ? line.indexOf('class') + 5 : word.length))
      if (first !== null && !('marker' in first)) declared(shape, group, first, line, KIND_WITH_BODY.get(word) ?? shape)
      else if (group && rest === '{') openGroup('', [])
      else return false
      onlyMessages = false
    }
    return true
  }

  function take(written: string): Refused | undefined {
    const line = body === null ? withDiamondWord(written.trim()) : written.trim()
    if (skipping !== null) {
      if (skipping.each !== undefined) leaveOut(tally, skipping.each)
      if (skipping.ends(line)) {
        const then = skipping.then
        skipping = null
        then?.()
      }
      return undefined
    }
    if (line === '' || isComment(line)) return undefined
    if (line.length > PLANTUML_LIMITS.lineCharacters) return void notRead()
    if (line.startsWith("/'")) {
      if (opensComment(line)) skipping = { ends: closesComment }
      return undefined
    }
    if (line.startsWith('!')) return void preprocessor(line)
    if (body !== null) return void member(body, line)
    if (line === '}') return void (open.length > 0 ? open.pop() : notRead())
    if (line.startsWith('==')) return own('sequence')
    if (line.startsWith(':') && line.endsWith(';')) return own('activity')
    if (line.startsWith('<style>')) {
      if (!line.includes('</style>')) skipTo('</style>')
      return undefined
    }
    const called = macroCalled(line)
    if (called !== undefined) return void macroLine(called, line)
    const word = wordFrom(line, 0)
    if (word !== '' && wordAt(line, 0, word)) {
      const read = byWord(word, line.slice(word.length).trim(), line)
      if (read !== false) return read === true ? undefined : read
    }
    const left = termAt(line, 0)
    if (left === null) return void notRead()
    if ('marker' in left) return own(left.marker)
    const after = afterBlanks(line, left.next)
    const short = left.form !== 'bare' && left.form !== 'quoted'
    if (short) onlyMessages = false
    if (short && (after === line.length || wordAt(line, after, 'as') || line.startsWith('<<', after) || line[after] === '#')) {
      return void declared(KIND_OF_FORM[left.form], false, left, line)
    }
    return link(left, line)
  }

  function end(whole: boolean): Drawn | Refused {
    if (skipping !== null || body !== null) notRead()
    if (body !== null) closeBody(body)
    const made = count.shapes + count.zones
    if (made > most || count.connectors > most) return { kind: 'tooMany', shapes: made, connectors: count.connectors, most }
    if (made === 0) return drawsElsewhere ? own('macros') : { kind: whole ? 'notThis' : 'nothingDrawn' }
    if (onlyMessages && count.connectors > 0) return own('sequence')
    return { shapes, zones, connectors, direction }
  }

  return { take, drawn: () => ({ shapes: count.shapes + count.zones, connectors: count.connectors }), end }
}
