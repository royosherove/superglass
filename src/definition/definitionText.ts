import { LINE_BOUNDS, isPlainWord, readLine } from './oneLine'
import type { Line, Pair } from './oneLine'
import { MOST } from './said'

/**
 * The text of a definition file as the tree that wrote it: the other half of `writeYaml`. A key stands on a line,
 * bare where it is a plain word and else in double quotes; its value stands beside it, as one line reads it, or
 * its entries stand on the lines below, two blanks deeper; an item of a list stands behind a dash and a blank,
 * with its first entry beside the dash. Beside that the reader takes what an editor or a checkout adds: a byte
 * order mark, carriage returns before line breaks, blank lines, blanks at the end of a line and lines that are a
 * comment whole. Everything else is refused by a key of `TEXT_REFUSED` and the number of its line: nothing is
 * guessed, nothing is read in part, and no word of the file stands in a refusal.
 *
 * The reading is one walk from the first letter to the last, with no call inside a call for a level of the file.
 */

/**
 * Every bound of reading a definition file. The room of a shape is the model's (`FACTORY_LIMITS`, `LIMITS`), and
 * the shapes and connectors are what a drawing opens with (`IMPORT_LIMITS`): a row holds each equal.
 */
export const READ_BOUNDS = {
  /** The letters of the file: what the writer writes at the most. */
  letters: MOST.letters,
  lines: 50_000,
  /** The letters of one line: what one value holds. */
  lineLetters: LINE_BOUNDS.letters,
  /** The mappings and lists that stand inside one another on lines of their own. */
  levels: 16,
  /** The entries of one mapping or list. */
  entries: LINE_BOUNDS.entries,
  shapes: 1_000,
  connectors: 1_000,
  /** What a shape holds: its facts, the letters of a fact's name and of its text, and of its label. */
  facts: 24,
  factName: 40,
  factValue: 200,
  label: 10_000,
  /** The letters of an id. */
  id: 64,
} as const

/** Why a text is not read, each by its own key. */
export const TEXT_REFUSED = {
  /** A tab where a line begins. */
  tab: 'tab',
  /** A control that stands raw in a line. */
  control: 'control',
  /** An indent that is no step of two blanks from the line that holds it. */
  indent: 'indent',
  /** A key that stands twice in one mapping. */
  twice: 'twice',
  anchor: 'anchor',
  alias: 'alias',
  tag: 'tag',
  mergeKey: 'mergeKey',
  /** A text over several lines. */
  severalLines: 'severalLines',
  /** The mark of a document. */
  document: 'document',
  directive: 'directive',
  /** A key behind a question mark. */
  questionKey: 'questionKey',
  /** A comment behind a value. */
  commentBehind: 'commentBehind',
  /** A value that goes on in the next line. */
  goesOn: 'goesOn',
  /** A key or a dash with nothing beside it and nothing under it. */
  noValue: 'noValue',
  /** A bare key that is no plain word. */
  bareKey: 'bareKey',
  emptyKey: 'emptyKey',
  /** A line among keys that names no key. */
  noKey: 'noKey',
  /** A key among the items of a list, or an item among keys. */
  mixed: 'mixed',
  /** A value that its line does not read. */
  value: 'value',
  levels: 'levels',
  entries: 'entries',
  lines: 'lines',
  lineLetters: 'lineLetters',
} as const
export type TextRefusedKey = (typeof TEXT_REFUSED)[keyof typeof TEXT_REFUSED]

/** Why a file is not read: it is too large, or a key of a fixed table with the number of the line. */
export type NotRead = { readonly kind: 'tooLarge' } | { readonly kind: 'own'; readonly key: TextRefusedKey; readonly line: number }

/** The pairs of the head as `writeYaml` takes them, with the letters that the walk looked at; or a refusal. */
export type TextRead = { readonly head: readonly Pair[]; readonly looked: number } | { readonly refused: NotRead }

const BYTE_ORDER_MARK = 0xfeff
const TAB = 9
const LINE_FEED = 10
const CARRIAGE_RETURN = 13
const BLANK = 32
const DELETE = 127
const STEP = 2

/** What a bare value cannot begin with, each with the key that refuses it. */
const BEGINS: ReadonlyMap<string, TextRefusedKey> = new Map([
  ['&', TEXT_REFUSED.anchor],
  ['*', TEXT_REFUSED.alias],
  ['!', TEXT_REFUSED.tag],
  ['|', TEXT_REFUSED.severalLines],
  ['>', TEXT_REFUSED.severalLines],
  ['#', TEXT_REFUSED.commentBehind],
  ['%', TEXT_REFUSED.value],
  ['@', TEXT_REFUSED.value],
  ['`', TEXT_REFUSED.value],
  [',', TEXT_REFUSED.value],
  [']', TEXT_REFUSED.value],
  ['}', TEXT_REFUSED.value],
])

/** A refusal: thrown where the fault is met, and caught by `readDefinitionText` alone. */
class Stopped extends Error {
  readonly key: TextRefusedKey
  readonly line: number
  constructor(key: TextRefusedKey, line: number) {
    super(key)
    this.key = key
    this.line = line
  }
}

function refuse(key: TextRefusedKey, line: number): never {
  throw new Stopped(key, line)
}

/** A mapping or a list whose entries stand on lines of their own, while its lines are read. */
interface Open {
  /** The column at which its entries begin. */
  readonly indent: number
  /** What it is, once its first entry says so. */
  kind: 'mapping' | 'list' | undefined
  readonly pairs: Pair[]
  readonly items: Line[]
  readonly keys: Set<string>
  /** The line that opened it. */
  readonly line: number
  /** Lays it where it belongs, once it is known what it is. */
  readonly lay: (tree: Line) => void
}

/** The walk: the open mappings and lists from the head down, the letters looked at, and whether the last line ended a value. */
interface Walk {
  readonly open: Open[]
  looked: number
  valueEnded: boolean
}

const opened = (indent: number, line: number, lay: (tree: Line) => void): Open => ({ indent, kind: undefined, pairs: [], items: [], keys: new Set(), line, lay })

/** The tree of the text of a definition file; or why it is not read. */
export function readDefinitionText(text: string): TextRead {
  if (text.length > READ_BOUNDS.letters) return { refused: { kind: 'tooLarge' } }
  try {
    return walked(text)
  } catch (fault) {
    if (fault instanceof Stopped) return { refused: { kind: 'own', key: fault.key, line: fault.line } }
    throw fault
  }
}

function walked(text: string): { head: readonly Pair[]; looked: number } {
  const head: Pair[] = []
  const walk: Walk = { open: [{ ...opened(0, 0, () => undefined), kind: 'mapping', pairs: head }], looked: 0, valueEnded: false }
  let at = text.charCodeAt(0) === BYTE_ORDER_MARK ? 1 : 0
  for (let number = 1; at < text.length; number += 1) {
    if (number > READ_BOUNDS.lines) refuse(TEXT_REFUSED.lines, number)
    const from = at
    let first = -1
    let last = -1
    for (; at < text.length; at += 1) {
      const code = text.charCodeAt(at)
      if (code === LINE_FEED) break
      if (at - from >= READ_BOUNDS.lineLetters) refuse(TEXT_REFUSED.lineLetters, number)
      if (code === BLANK || (code === CARRIAGE_RETURN && text.charCodeAt(at + 1) === LINE_FEED)) continue
      if (code === TAB && first === -1) refuse(TEXT_REFUSED.tab, number)
      if (code < BLANK || code === DELETE) refuse(TEXT_REFUSED.control, number)
      if (first === -1) first = at
      last = at
    }
    walk.looked += at - from
    at += 1
    if (first !== -1 && text[first] !== '#') lineRead(walk, text.slice(first, last + 1), first - from, number)
  }
  closeTo(walk, 0)
  return { head, looked: walk.looked }
}

/** Closes what stands deeper than this column: a key under which nothing followed is refused at its own line. */
function closeTo(walk: Walk, indent: number): Open {
  for (;;) {
    const top = walk.open[walk.open.length - 1]
    if (top.indent <= indent) return top
    if (top.kind === undefined) refuse(TEXT_REFUSED.noValue, top.line)
    walk.open.pop()
  }
}

/** One line that is neither blank nor a comment: the dashes that it begins with, then a key with its value or a value alone. */
function lineRead(walk: Walk, written: string, indent: number, number: number): void {
  if (written === '---' || written === '...' || written.startsWith('--- ')) refuse(TEXT_REFUSED.document, number)
  if (indent === 0 && written[0] === '%') refuse(TEXT_REFUSED.directive, number)
  if (indent % STEP !== 0) refuse(TEXT_REFUSED.indent, number)
  let into = closeTo(walk, indent)
  if (into.indent < indent) refuse(walk.valueEnded ? TEXT_REFUSED.goesOn : TEXT_REFUSED.indent, number)
  let rest = written
  while (isDash(rest)) {
    if (rest.length === 1) refuse(TEXT_REFUSED.noValue, number)
    if (rest[STEP] === ' ') refuse(TEXT_REFUSED.indent, number)
    entryOf(into, 'list', number)
    rest = rest.slice(STEP)
    walk.looked += rest.length
    const list = into
    if (!isDash(rest) && keyAt(rest, number) === undefined) {
      list.items.push(valueOf(rest, number))
      walk.valueEnded = true
      return
    }
    into = opened(list.indent + STEP, number, (tree) => list.items.push(tree))
    walk.open.push(into)
    if (walk.open.length - 1 > READ_BOUNDS.levels) refuse(TEXT_REFUSED.levels, number)
  }
  walk.looked += rest.length
  const key = keyAt(rest, number)
  if (key === undefined) refuse(TEXT_REFUSED.noKey, number)
  entryOf(into, 'mapping', number)
  if (key.key === '') refuse(TEXT_REFUSED.emptyKey, number)
  if (into.keys.has(key.key)) refuse(TEXT_REFUSED.twice, number)
  into.keys.add(key.key)
  const { pairs } = into
  walk.valueEnded = key.after < rest.length
  if (walk.valueEnded) {
    pairs.push([key.key, valueOf(rest.slice(key.after), number)])
    return
  }
  walk.open.push(opened(into.indent + STEP, number, (tree) => pairs.push([key.key, tree])))
  if (walk.open.length - 1 > READ_BOUNDS.levels) refuse(TEXT_REFUSED.levels, number)
}

const isDash = (written: string): boolean => written[0] === '-' && (written.length === 1 || written[1] === ' ')

/** One more entry of a mapping or a list that is open: the first says what it is and lays it where it belongs. */
function entryOf(into: Open, kind: 'mapping' | 'list', number: number): void {
  if (into.kind === undefined) {
    into.kind = kind
    into.lay(kind === 'mapping' ? { kind, pairs: into.pairs } : { kind, items: into.items })
  }
  if (into.kind !== kind) refuse(TEXT_REFUSED.mixed, number)
  if (into.pairs.length + into.items.length >= READ_BOUNDS.entries) refuse(TEXT_REFUSED.entries, number)
}

/** The key that this begins with, and where its value begins; nothing where it begins with no key. */
function keyAt(written: string, number: number): { readonly key: string; readonly after: number } | undefined {
  const opens = written[0]
  if (opens === '[' || opens === '{' || opens === "'") return undefined
  if (opens === '"') {
    let end = 1
    while (end < written.length && written[end] !== '"') end += written[end] === '\\' ? 2 : 1
    if (written[end + 1] !== ':' || !endsKey(written, end + 1)) return undefined
    const read = readLine(written.slice(0, end + 1))
    if ('refused' in read || read.line.kind !== 'text') refuse(TEXT_REFUSED.value, number)
    return { key: read.line.text, after: afterBlanks(written, end + 2) }
  }
  if (written === '?' || written.startsWith('? ')) refuse(TEXT_REFUSED.questionKey, number)
  let colon = 0
  while (colon < written.length && !(written[colon] === ':' && endsKey(written, colon))) colon += 1
  if (colon === written.length) return undefined
  const key = written.slice(0, colon)
  if (key === '<<') refuse(TEXT_REFUSED.mergeKey, number)
  if (!isPlainWord(key)) refuse(TEXT_REFUSED.bareKey, number)
  return { key, after: afterBlanks(written, colon + 1) }
}

/** Whether the colon here ends a key: the line ends behind it, or a blank follows. */
const endsKey = (written: string, colon: number): boolean => colon + 1 === written.length || written[colon + 1] === ' '

function afterBlanks(written: string, from: number): number {
  let at = from
  while (written[at] === ' ') at += 1
  return at
}

/** A value on one line, as the line reads it. A bare text is one that a reader of YAML would take as the same text. */
function valueOf(written: string, number: number): Line {
  const opens = written[0]
  const whole = opens === '[' || opens === '{' || opens === '"' || opens === "'"
  if (!whole) refuseBare(written, number)
  const read = readLine(written, undefined, true)
  if ('refused' in read) refuse(TEXT_REFUSED.value, number)
  if (whole) refuseBareInside(read.line, number)
  return read.line
}

/** Refuses a bare text that means something else to a reader of YAML: a sign of the form at its head, a comment behind it, or a second colon. */
function refuseBare(text: string, number: number): void {
  const begins = BEGINS.get(text[0])
  if (begins !== undefined) refuse(begins, number)
  if (text.includes(' #')) refuse(TEXT_REFUSED.commentBehind, number)
  if (isDash(text) || text.startsWith('? ') || text.includes(': ') || text.endsWith(':')) refuse(TEXT_REFUSED.value, number)
}

/** The same for every bare text inside brackets or braces: they stand no deeper than one line holds levels. */
function refuseBareInside(line: Line, number: number): void {
  if (line.kind === 'text' && !line.quoted && line.text !== '') refuseBare(line.text, number)
  else if (line.kind === 'list') for (const item of line.items) refuseBareInside(item, number)
  else if (line.kind === 'mapping') for (const [, value] of line.pairs) refuseBareInside(value, number)
}
