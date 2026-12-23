import type { ShapeKind } from '../../model/types'
import { leaveOut, type Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { Refused } from '../result'
import type { Drawn, End } from '../laid'
import { c4Macro, c4Said, c4Words, type C4Drawing, type C4Macro, type C4Place, type C4Said } from './c4Macros'
import { LETTERS_ACROSS } from '../laid/sizes'
import { looks, passOver, preprocessor, styleBlock, toClosingBrace, wordFrom, type Passed, type Run } from './everyBlock'
import { GROUP_WORDS, KIND_WITH_BODY, MESSAGE_MARKS, own, PARTICIPANT_WORDS, SEQUENCE_WORDS, SHAPE_WORDS } from './kinds'
import { firstSigns, labelPart, labelWords } from './label'
import { PLANTUML_LIMITS } from './limits'
import { closesComment, isComment, opensComment } from './lines'
import { afterBlanks, afterColour, arrowAt, termAt, wordAt, type Form, type Star, type Term } from './link'
import { callAt, macroCalled, type Called } from './macroCall'
import { endsNote, nameOfNote, noteSays } from './noteLine'
import { STATE_WORD, stateSaid } from './stateLine'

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
  /** The kind that the shape is counted as where it is cut short: the lines of a class, or the description of a state. */
  of: 'members' | 'descriptions'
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

/** Lines that are passed over until one ends them, with what the last of them brings about in this reader. */
interface Skipping extends Run {
  /** What the last line brings about. */
  then?: () => void
}

/** The lines of a comment that an earlier line began with `/'`, to the line that closes it. */
const COMMENT_LINES: Run = { ends: closesComment }

/** A zone that a line of the C4 table wrote with no brace: it holds nothing until a line ends it. */
interface Unbraced {
  /** The zone, by its place among the zones. */
  zone: number
  /** How many groups were open around its line, and the zone of the innermost: -1 where it stands in none. */
  depth: number
  around: number
  /** How many shapes and zones the drawing held after its line: the later ones may come to stand in it. */
  shapes: number
  zones: number
}

/** The kind of shape that a name becomes where nothing declared it, by how it is written. */
const KIND_OF_FORM: Readonly<Record<Form, ShapeKind>> = { bare: 'box', quoted: 'box', component: 'box', usecase: 'ellipse', actor: 'person', interface: 'ellipse' }

/** Whether a name is written as a state is named: a bare word or words in quotes. */
const namesAState = (term: Term): boolean => term.form === 'bare' || term.form === 'quoted'

/** Whether an end of a link is a name, and not the star. */
const isName = (end: Term | Star): end is Term => !('marker' in end)

/** What a line answers to a reader that reads no state diagram, where the line tells that the block is one. */
const STATE_DIAGRAM = 'stateDiagram'

/** What a line answers: nothing where it is read, or why the block is not. */
type Told = Refused | typeof STATE_DIAGRAM | undefined

const DIRECTION_LINES: ReadonlyMap<string, Drawn['direction']> = new Map([
  ['left to right direction', 'right'],
  ['top to bottom direction', 'down'],
])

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

/** The places of a line of the C4 table whose words stand under the name of what the line makes, or are the name. */
const WORDED: readonly C4Place[] = ['label', 'technology', 'type', 'description']

/** Words on one line: a blank for each break of a line. */
const onOneLine = (words: string): string => words.split('\n').map((line) => line.trim()).filter((line) => line !== '').join(' ')

type Relation = Extract<C4Drawing, { makes: 'relation' }>

/** The heads of a relation, by the end that its arrow points at. */
const HEADS: Readonly<Record<Relation['head'], NonNullable<Connector['style']>>> = {
  second: { arrowStart: 'none', arrowEnd: 'arrow', dash: 'solid' },
  first: { arrowStart: 'arrow', arrowEnd: 'none', dash: 'solid' },
  both: { arrowStart: 'arrow', arrowEnd: 'arrow', dash: 'solid' },
}

/** The reader of one block of lines: each line once, from the first to the last. */
export interface BlockReader {
  /** Reads one line. It answers a refusal where the line says that the block is a diagram of a kind that is not opened. */
  take(line: string): Refused | undefined
  /** How many shapes and zones together, and how many connectors, the lines so far draw. */
  drawn(): { shapes: number; connectors: number }
  /** What the block draws, once its last line is read. `whole`: the block is a file with no line that begins a block. */
  end(whole: boolean): Drawn | Refused
}

/**
 * Reads the lines of a component, deployment, use case or class diagram, and those of a state diagram where
 * `states` says that the block is one. What a diagram does not carry is counted into `tally`.
 */
function linesReader(tally: Tally, states: boolean): { take(line: string): Told; drawn: BlockReader['drawn']; end: BlockReader['end'] } {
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
  /** The zones written with no brace that a line may still end, the last one last. */
  const unbraced: Unbraced[] = []
  /** The rows of properties that wait for the next shape, zone or relation of the C4 table: a line each. */
  let rows: string[] = []
  let direction: Drawn['direction'] = 'down'
  let skipping: Skipping | null = null
  /** The body that is open: its lines are members of its shape, whatever they say. */
  let body: Body | null = null
  /** The lines of every shape that had a body. */
  const members = new Map<Shape, Members>()
  let labelCharacters = 0
  /** A line that reads another file, or a macro: what a block that draws nothing may have drawn with. */
  let drawsElsewhere = false
  /** Whether a line told a sequence diagram on sight: a word that only one writes, or a divider. */
  let sight = false
  /** Whether a line drew what a sequence diagram has no word for: a shape by another word, braces, a short form, a macro of the C4 table. A line of a state diagram does. */
  let foreign = states
  /** Whether every arrow so far is written as a message is, between two bare names, and no note has a name. */
  let onlyMessages = true
  /** Whether a line is a message with a mark after its receiver. Only a sequence diagram writes one, and nothing is drawn of it here. */
  let marked = false
  /** The start and the end of the top of a state diagram and of each of its zones, by the zone: -1 for the top. */
  const starts = new Map<number, End>()
  const ends = new Map<number, End>()
  /** The shapes that became the zone of a state with braces, each with that zone: they are taken out where the block ends. */
  const became = new Map<number, number>()
  /** How many shapes became a zone so: such a state counts once. */
  let gone = 0
  /** The zones of states with braces, and those among them that are counted as cut short: their description is not carried. */
  const stateZones = new Set<number>()
  const shortZones = new Set<number>()
  /** The forks and the joins: each is counted as another shape where the block ends. */
  const bars = new Set<Shape>()

  const notRead = (): void => leaveOut(tally, 'notRead')
  const around = (): number => open.at(-1) ?? -1
  const inZone = (): { zone?: number } => (around() < 0 ? {} : { zone: around() })
  const made = (): number => count.shapes + count.zones - gone
  /** The most that `made` ever was. What is made past the bound is not laid, so a file that held more at any point is told by this, whatever the count is at its end. */
  let peak = 0
  const withinBound = (): boolean => (peak = Math.max(peak, made())) <= most

  /** What a name names: the zone that its shape became, where a state was opened with braces after a line had named it. */
  function named(key: string): End | undefined {
    const end = names.get(key)
    const zone = end !== undefined && 'shape' in end ? became.get(end.shape) : undefined
    return zone === undefined ? end : { zone }
  }

  /** Whether the labels of the file have room for that many characters more; they are counted where they have. */
  function roomFor(characters: number): boolean {
    if (labelCharacters + characters > IMPORT_LIMITS.labelCharactersInAll) return false
    labelCharacters += characters
    return true
  }

  /**
   * The label that the diagram keeps of what is written: cut to the most of one label, empty past the most of all
   * labels. `leftOut`: where what the cleaning leaves out is counted; null for words that are cleaned already.
   */
  function kept(written: string, leftOut: Tally | null = tally): string {
    const first = firstSigns(written, IMPORT_LIMITS.labelCharacters)
    const label = leftOut === null ? first.trim() : labelWords(first, leftOut)
    if (roomFor(label.length)) return label
    notRead()
    return ''
  }

  function name(key: string, end: End): void {
    if (key.length <= PLANTUML_LIMITS.name && !names.has(key)) names.set(key, end)
  }

  function newShape(kind: ShapeKind, label: string, leftOut: Tally | null = tally): { shape: number } {
    const end = { shape: count.shapes++ }
    if (withinBound()) shapes.push({ kind, label: kept(label, leftOut), ...inZone() })
    return end
  }

  /**
   * A declared shape: a new one, or the one that a link made of its name before. It answers the shape, or nothing
   * where the drawing holds too many to keep it. `leftOut`: where what the cleaning of the label leaves out is
   * counted; null for a label that is cleaned already.
   */
  function declare(kind: ShapeKind, label: string, keys: readonly string[], leftOut: Tally | null = tally): Shape | undefined {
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
  function again(shape: Shape, kind: ShapeKind, label: string, leftOut: Tally | null): void {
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

  /** Counts a shape that lost a line of its bodies or of its description, or signs of one: once. */
  function cutShort(held: Members): void {
    if (!held.cut) leaveOut(tally, held.of)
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
      return void (skipping = toClosingBrace())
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
    const held: Members = members.get(open.shape) ?? { name: open.shape.label, lines: open.lines, cut: false, of: 'members' }
    members.set(open.shape, held)
    if (open.cut) cutShort(held)
    wear(open.shape, held)
  }

  /**
   * Opens a group: a zone, the one of that name where it was opened before, or the zone around it past the most
   * that stand in one another. `label`: the words of a new zone, asked for where one is made and kept. `concept`:
   * the zone of a pack that a new one is. `leftOut`: as `kept` takes it. Whether a new zone was made.
   */
  function openGroup(label: () => string, keys: readonly string[], concept?: string, leftOut: Tally | null = tally): boolean {
    const known = keys.map(named).find((end) => end !== undefined && 'zone' in end)
    const merges = known === undefined && around() >= 0 && zoneDepth[around()] >= IMPORT_LIMITS.zonesDeep
    if (known !== undefined && 'zone' in known) open.push(known.zone)
    else if (merges) {
      leaveOut(tally, 'merged')
      open.push(around())
    } else {
      const zone = count.zones++
      zoneDepth.push(around() < 0 ? 1 : zoneDepth[around()] + 1)
      if (withinBound()) zones.push({ label: kept(label(), leftOut), ...(concept !== undefined && { concept }), ...inZone() })
      open.push(zone)
    }
    for (const key of keys) name(key, { zone: open[open.length - 1] })
    return known === undefined && !merges
  }

  /** Counts the rows of properties that wait as not read: no shape, zone or relation keeps them. */
  function rowsNotRead(): void {
    leaveOut(tally, 'notRead', rows.length)
    rows = []
  }

  /** Counts a state with braces as cut short, once: the lines of its description are not carried. */
  function withoutDescription(zone: number): void {
    if (!shortZones.has(zone)) leaveOut(tally, 'descriptions')
    shortZones.add(zone)
  }

  /**
   * Opens a state with braces: one zone under its name, opened as a group is, and never a shape too. A shape that
   * an earlier line made of the name becomes that zone: it is taken out where the block ends, and what ends on it
   * ends on the zone.
   */
  function openState(label: string, keys: readonly string[]): void {
    const known = keys.map(named).find((end) => end !== undefined && 'shape' in end)
    if (known !== undefined) gone++
    openGroup(() => label, keys)
    stateZones.add(around())
    if (known === undefined || !('shape' in known)) return
    became.set(known.shape, around())
    const shape: Shape | undefined = shapes[known.shape]
    if (shape === undefined) return
    labelCharacters -= shape.label.length
    bars.delete(shape)
    const held = members.get(shape)
    if (held?.cut) shortZones.add(around())
    else if (held !== undefined && held.lines.length > 0) withoutDescription(around())
  }

  /**
   * A line of the description of a state: a line under its name, in the order of the file, cleaned as a label is,
   * within the bounds of the lines of a class. A state that lost a line or signs of one is counted once.
   */
  function describe(shape: Shape, written: string): void {
    const held: Members = members.get(shape) ?? { name: shape.label, lines: [], cut: false, of: 'descriptions' }
    members.set(shape, held)
    if (held.lines.length >= PLANTUML_LIMITS.memberLines) return cutShort(held)
    if (written.length > PLANTUML_LIMITS.memberCharacters) cutShort(held)
    for (const one of labelWords(firstSigns(written, PLANTUML_LIMITS.memberCharacters), tally).split('\n')) {
      const words = one.trim()
      if (words === '') continue
      if (held.lines.length < PLANTUML_LIMITS.memberLines) held.lines.push(inLinesOfTheBox(words, () => cutShort(held)))
      else cutShort(held)
    }
    wear(shape, held)
  }

  /** A line that says a line of the description of the state that it names: of a new state where no line named it before. */
  function described(term: Term, written: string): void {
    if (term.name.length > PLANTUML_LIMITS.name) return notRead()
    const end = endOf(term)
    if ('zone' in end) return withoutDescription(end.zone)
    const shape: Shape | undefined = shapes[end.shape]
    if (shape !== undefined) describe(shape, written)
  }

  /**
   * A line that declares a state: a rounded box under its name, or what its mark says, with the line of a
   * description that the line holds; a zone where the line opens the state with a brace. A state that is declared
   * again is one state.
   */
  function state(line: string): void {
    const said = stateSaid(line)
    if (said === null) return notRead()
    if (said.styled) leaveOut(tally, 'styles')
    if (said.unread) notRead()
    if (said.opens) return openState(said.name, said.keys)
    const zone = said.keys.map(named).find((end) => end !== undefined && 'zone' in end)
    if (zone !== undefined && 'zone' in zone) {
      if (said.description !== undefined) withoutDescription(zone.zone)
      return
    }
    const shape = declare(said.marked?.kind ?? 'roundedBox', said.marked ? '' : said.name, said.keys)
    if (shape === undefined) return
    if (said.marked?.other) bars.add(shape)
    else bars.delete(shape)
    if (said.description !== undefined) describe(shape, said.description)
  }

  /** The start or the end of the group that is open, or of the top: made where that place has none yet. A sign has no name. */
  function signAt(start: boolean): End {
    const signs = start ? starts : ends
    const known = signs.get(around())
    if (known !== undefined) return known
    const end = newShape('ellipse', '', null)
    const shape: Shape | undefined = shapes[end.shape]
    if (shape !== undefined) shape.sign = start ? 'dot' : 'ringedDot'
    signs.set(around(), end)
    return end
  }

  /** Closes the innermost group at its `}`. A zone that was written with no brace between its braces ends with it, and holds nothing. */
  function closeGroup(): void {
    open.pop()
    while (unbraced.length > 0 && unbraced[unbraced.length - 1].depth > open.length) unbraced.pop()
  }

  /**
   * Ends the zone that was last written with no brace, where the line stands as deep in groups as that zone: every
   * shape and zone that a later line laid beside it stands in it, as between braces. False, and nothing moves,
   * where no such zone waits for its end or where a zone would then stand deeper than zones stand in one another.
   */
  function endUnbraced(): boolean {
    const ended = unbraced[unbraced.length - 1]
    if (ended === undefined || ended.depth !== open.length) return false
    unbraced.pop()
    if (!withinBound()) return true
    const beside = (one: { zone?: number }): boolean => (one.zone ?? -1) === ended.around
    const depths: number[] = []
    for (let at = ended.zones; at < zones.length; at++) {
      const parent = beside(zones[at]) ? ended.zone : (zones[at].zone ?? -1)
      depths.push(parent < 0 ? 1 : (parent < ended.zones ? zoneDepth[parent] : depths[parent - ended.zones]) + 1)
      if (depths[depths.length - 1] > IMPORT_LIMITS.zonesDeep) return false
    }
    for (let at = ended.shapes; at < shapes.length; at++) if (beside(shapes[at])) shapes[at].zone = ended.zone
    for (let at = ended.zones; at < zones.length; at++) {
      if (beside(zones[at])) zones[at].zone = ended.zone
      zoneDepth[at] = depths[at - ended.zones]
    }
    return true
  }

  /** Keeps the lines that a line which every block passes over begins. False where the line is not passed over. */
  function passed(over: Passed | undefined): boolean {
    if (over === undefined) return false
    if (over.runs !== undefined) skipping = over.runs
    return true
  }

  /** A line of a note of several lines: its end word ends the note, and a line of the preprocessor is counted, never run, and begins no lines of its own. */
  function endsTheNote(line: string): boolean {
    if (endsNote(line)) return true
    if (preprocessor(line, tally)?.namesFile) drawsElsewhere = true
    return false
  }

  /** A note: counted, with its lines to its end word where it says its words on lines of their own. */
  function note(rest: string): void {
    leaveOut(tally, 'notes')
    const goesBy = rest.includes(':') ? undefined : nameOfNote(rest)
    if (goesBy !== undefined) {
      notes.add(goesBy)
      onlyMessages = false
    }
    if (!rest.includes(':') && !rest.includes('"')) skipping = { ends: endsTheNote }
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
    if (opens && group) openGroup(() => long ?? label, keys)
    else if (kind === undefined || withBody === undefined) notRead()
    else if (opens) openBody(withBody, long ?? label, keys)
    else declare(kind, long ?? label, keys)
  }

  /** The end of a link: the shape or the zone of that name, or a new shape in the group where the line stands. */
  function endOf(term: Term): End {
    const known = named(term.name)
    if (known) return known
    const end = newShape(states && namesAState(term) ? 'roundedBox' : KIND_OF_FORM[term.form], term.name)
    name(term.name, end)
    return end
  }

  /**
   * A link: `A <arrow> B [: label]`, with a quoted figure beside either end, which is not carried. In a state
   * diagram the star at an end is the start where the arrow leaves it and the end where the arrow arrives, and a
   * name with a colon straight after it says a line of the description of its state.
   */
  function link(left: Term | Star, line: string): Told {
    let at = afterBlanks(line, left.next)
    if (states && line[at] === ':' && isName(left) && namesAState(left)) return void described(left, line.slice(at + 1))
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
    if ('marker' in right) {
      if (right.marker === 'activity') return own('activity')
      if (!states) return STATE_DIAGRAM
    }
    at = afterBlanks(line, right.next)
    if (at < line.length && line[at] !== ':') {
      if (Object.values(MESSAGE_MARKS).some((mark) => line.startsWith(mark, at))) marked = true
      return void notRead()
    }
    const both = [left, right]
    if (both.some((end) => isName(end) && end.name.length > PLANTUML_LIMITS.name)) return void notRead()
    if (both.some((end) => isName(end) && end.form === 'bare' && notes.has(end.name))) return undefined
    if (!arrow.plain || both.some((end) => !isName(end) || end.form !== 'bare')) onlyMessages = false
    if (arrow.styled) leaveOut(tally, 'styles')
    const backwards = arrow.arrowStart !== 'none' && arrow.arrowEnd === 'none'
    const from = isName(left) ? endOf(left) : signAt(!backwards)
    const to = isName(right) ? endOf(right) : signAt(backwards)
    if (arrow.hidden) return undefined
    const label = at < line.length ? kept(line.slice(at + 1).trim()) : ''
    if (++count.connectors <= most) {
      const style = { arrowStart: arrow.arrowStart, arrowEnd: arrow.arrowEnd, dash: arrow.dash }
      connectors.push(label === '' ? { from, to, style } : { from, to, label, style })
    }
    return undefined
  }

  /**
   * The words of a line of the C4 table, each place cleaned by itself as a label is, so that a mark of text that
   * opens in one place closes in no other. The alias is the name where the line says none. What the cleaning
   * leaves out is counted, the marks of text once for the line. The rows of properties that waited for the line
   * stand under its words. No words past the most that a drawing holds: none is kept there.
   */
  function wordsOf(macro: C4Drawing, said: C4Said): string {
    if (!withinBound()) return ''
    const leftOut: Tally = new Map()
    const clean = (written = ''): string => labelPart(firstSigns(written, IMPORT_LIMITS.labelCharacters), leftOut)
    const words: C4Said = {}
    for (const place of WORDED) words[place] = clean(said[place])
    if (!words.label) words.alias = clean(said.alias)
    for (const [kind, lost] of leftOut) leaveOut(tally, kind, kind === 'styles' ? 1 : lost)
    const under = rows
    rows = []
    return [c4Words(macro, words), ...under].filter((line) => line !== '').join('\n')
  }

  /**
   * A row of properties: its columns, each cleaned by itself and on one line, wait as one line for the next shape,
   * zone or relation of the table: the first that says anything, then the others after a colon. A row past the
   * most lines of a box is counted as not read. False where the line is written otherwise or says nothing.
   */
  function property(call: Called | null): boolean {
    if (call === null || call.opens) return false
    if (rows.length >= PLANTUML_LIMITS.memberLines) {
      notRead()
      return true
    }
    const [first, ...others] = call.placed.map((column) => onOneLine(labelWords(firstSigns(column, PLANTUML_LIMITS.memberCharacters), tally))).filter((column) => column !== '')
    if (first === undefined) return false
    rows.push(firstSigns(others.length > 0 ? `${first}: ${others.join(', ')}` : first, PLANTUML_LIMITS.memberCharacters))
    return true
  }

  /** A relation of the C4 table: a solid connector between its two ends, found as a link finds its ends. False where an end names nothing. */
  function relation(macro: Relation, said: C4Said): boolean {
    const [left, right] = [said.from ?? '', said.to ?? '']
    if (left === '' || right === '' || left.length > PLANTUML_LIMITS.name || right.length > PLANTUML_LIMITS.name) return false
    const from = endOf({ name: left, form: 'bare', next: 0 })
    const to = endOf({ name: right, form: 'bare', next: 0 })
    if (++count.connectors > most) return true
    const label = kept(wordsOf(macro, said), null)
    connectors.push(label === '' ? { from, to, style: HEADS[macro.head] } : { from, to, label, style: HEADS[macro.head] })
    return true
  }

  /**
   * A line that calls a macro of the C4 table. A shape is declared under its alias with its concept, a zone is
   * opened as a group is and, where no `{` follows its call, closed at once until a line ends it, a relation is a
   * connector. A zone that is no new one keeps none of the line's words, and the rows that waited count as not
   * read. What the line gives beyond that, a colour after its call too, is counted once. False where the line is
   * written otherwise: it draws nothing.
   */
  function drawsByTheTable(macro: C4Drawing, call: Called | null): boolean {
    if (call === null || (call.opens && macro.makes !== 'zone')) return false
    const { said, lost = call.coloured ? 'styles' : undefined } = c4Said(macro, call.placed, call.named)
    if (macro.makes === 'relation') {
      if (!relation(macro, said)) return false
    } else if (!said.alias) return false
    else if (macro.makes === 'zone') {
      if (!openGroup(() => wordsOf(macro, said), [said.alias], macro.concept, null)) rowsNotRead()
      if (!call.opens) unbraced.push({ zone: open.pop() as number, depth: open.length, around: around(), shapes: shapes.length, zones: zones.length })
    } else {
      const shape = declare('box', wordsOf(macro, said), [said.alias], null)
      if (shape) shape.concept = macro.concept
    }
    if (lost) leaveOut(tally, lost)
    foreign = true
    return true
  }

  /** Whether a line that calls a macro of the C4 table is read: it makes what the table says of its name. `call`: its call, where that reads. */
  function readByTheTable(macro: C4Macro, call: Called | null): boolean {
    switch (macro.makes) {
      case 'direction':
        direction = macro.runs
        return true
      case 'nothing':
        return true
      case 'look':
        leaveOut(tally, 'tagLines')
        return true
      case 'end':
        return endUnbraced()
      case 'property':
        return property(call)
      default:
        return drawsByTheTable(macro, call)
    }
  }

  /**
   * A line that calls a macro. One of the C4 table makes what the table says; any other, and one of the table
   * that is written otherwise or ends nothing, is counted as not read: the block draws with what this reader does not read.
   * Where the call of the line reads and a comment opens after it with `/'`, the lines to the one that closes it are passed over.
   * A line that ends with `{` and opens no zone with it opens a group that draws nothing, as `together {` does: the
   * `}` of the line closes that group and no other. The `{` is told by what follows the call where the call reads,
   * and by the last sign of the line where it does not.
   */
  function macroLine(name: string, line: string): void {
    const macro = c4Macro(name)
    const call = callAt(line, name.length)
    const groups = open.length
    if (macro === undefined || !readByTheTable(macro, call)) {
      drawsElsewhere = true
      notRead()
    }
    if ((call === null ? line.endsWith('{') : call.opens) && open.length === groups) open.push(around())
    if (call?.commentRunsOn) skipping = COMMENT_LINES
  }

  /** A line that begins with a word of the format. False where the word begins no such line here: it is then a name. */
  function byWord(word: string, rest: string, line: string): boolean | Refused | typeof STATE_DIAGRAM {
    if (word === STATE_WORD) {
      if (!states) return STATE_DIAGRAM
      state(line)
      return true
    }
    if (SEQUENCE_WORDS.has(word)) {
      sight = true
      return true
    }
    if ((word === 'start' || word === 'stop') && rest === '') return own('activity')
    const turned = word === 'left' || word === 'top' ? DIRECTION_LINES.get(line.split(/\s+/).join(' ')) : undefined
    if (turned !== undefined) direction = turned
    else if (word === 'together' && rest === '{') open.push(around())
    else if (!passed(looks(word, rest))) {
      const shape = SHAPE_WORDS.get(word)
      const group = GROUP_WORDS.has(word)
      if (shape === undefined && !group) return false
      const twoWords = word === 'abstract' && wordAt(rest, 0, 'class')
      const first = termAt(line, afterBlanks(line, twoWords ? line.indexOf('class') + 5 : word.length))
      if (first !== null && !('marker' in first)) declared(shape, group, first, line, KIND_WITH_BODY.get(word) ?? shape)
      else if (group && rest === '{') openGroup(() => '', [])
      else return false
      if (!PARTICIPANT_WORDS.has(word) || line.endsWith('{')) foreign = true
    }
    return true
  }

  function take(written: string): Told {
    const line = body === null ? withDiamondWord(written.trim()) : written.trim()
    if (skipping !== null) {
      const run = skipping
      if (passOver(run, line, tally)) {
        skipping = null
        run.then?.()
      }
      return undefined
    }
    if (line === '' || isComment(line)) return undefined
    if (line.length > PLANTUML_LIMITS.lineCharacters) return void notRead()
    if (line.startsWith("/'")) {
      if (opensComment(line)) skipping = COMMENT_LINES
      return undefined
    }
    const directive = preprocessor(line, tally)
    if (directive !== undefined) {
      if (directive.namesFile) drawsElsewhere = true
      return void passed(directive)
    }
    if (body !== null) return void member(body, line)
    if (line === '}') return void (open.length > 0 ? closeGroup() : notRead())
    if (line.startsWith('==')) return void (sight = true)
    if (line.startsWith(':') && line.endsWith(';')) return own('activity')
    if (passed(styleBlock(line))) return undefined
    const called = macroCalled(line)
    if (called !== undefined) return void macroLine(called, line)
    const says = noteSays(line)
    if (says !== undefined) return void note(says)
    const word = wordFrom(line, 0)
    if (word !== '' && wordAt(line, 0, word)) {
      const read = byWord(word, line.slice(word.length).trim(), line)
      if (read !== false) return read === true ? undefined : read
    }
    const left = termAt(line, 0)
    if (left === null) return void notRead()
    if ('marker' in left) {
      if (left.marker === 'activity') return own('activity')
      return states ? link(left, line) : STATE_DIAGRAM
    }
    const after = afterBlanks(line, left.next)
    const short = left.form !== 'bare' && left.form !== 'quoted'
    if (short) foreign = true
    if (short && (after === line.length || wordAt(line, after, 'as') || line.startsWith('<<', after) || line[after] === '#')) {
      return void declared(KIND_OF_FORM[left.form], false, left, line)
    }
    return link(left, line)
  }

  function end(whole: boolean): Drawn | Refused {
    if (skipping !== null || body !== null) notRead()
    rowsNotRead()
    if (body !== null) closeBody(body)
    if (sight && foreign) return own('mixed')
    if (!foreign && (sight || (onlyMessages && (marked || count.connectors > 0)))) return own('sequence')
    const held = Math.max(peak, made())
    if (held > most || count.connectors > most) return { kind: 'tooMany', shapes: held, connectors: count.connectors, most }
    if (made() === 0) return drawsElsewhere ? own('macros') : { kind: whole ? 'notThis' : 'nothingDrawn' }
    leaveOut(tally, 'otherShapes', bars.size)
    return { ...settled(), zones, direction }
  }

  /**
   * The shapes and the connectors once the last line is read. Of a state diagram, a shape that became the zone of
   * a state with braces is taken out, what ended on it ends on that zone, and a transition of a state with braces
   * to itself is left out and counted.
   */
  function settled(): Pick<Drawn, 'shapes' | 'connectors'> {
    if (!states) return { shapes, connectors }
    const stay: Shape[] = []
    const place = shapes.map((shape, at) => (became.has(at) ? -1 : stay.push(shape) - 1))
    const settledEnd = (end: End): End => ('zone' in end ? end : became.has(end.shape) ? { zone: became.get(end.shape) as number } : { shape: place[end.shape] })
    const joined: Connector[] = []
    for (const one of connectors) {
      const [from, to] = [settledEnd(one.from), settledEnd(one.to)]
      if ('zone' in from && 'zone' in to && from.zone === to.zone && stateZones.has(from.zone)) leaveOut(tally, 'looseConnectors')
      else joined.push({ ...one, from, to })
    }
    return { shapes: stay, connectors: joined }
  }

  return { take, drawn: () => ({ shapes: made(), connectors: count.connectors }), end }
}

/**
 * Reads the lines of a component, deployment, use case, class or state diagram. What a diagram does not carry is
 * counted into `tally`. A state diagram is told by a line of it, wherever that line stands: the lines so far are
 * then read once more as lines of a state diagram, so that the same lines draw the same in any order.
 */
export function blockReader(tally: Tally): BlockReader {
  /** The lines so far, while no line has told a state diagram. */
  const taken: string[] = []
  let states = false
  let reader = linesReader(tally, states)

  function take(line: string): Refused | undefined {
    if (!states) taken.push(line)
    const told = reader.take(line)
    if (told !== STATE_DIAGRAM) return told
    states = true
    tally.clear()
    reader = linesReader(tally, states)
    for (const one of taken.splice(0)) {
      const refused = reader.take(one)
      if (refused !== undefined && refused !== STATE_DIAGRAM) return refused
    }
    return undefined
  }

  return { take, drawn: () => reader.drawn(), end: (whole) => reader.end(whole) }
}
