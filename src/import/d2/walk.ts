import { leaveOut } from '../leftOut'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { ArrowHead } from '../../model/types'
import { D2_LIMITS } from './limits'
import { BOARDS, HEAD_OF, HEADS, isHead, LOOKS, RESERVED, TEXT } from './reserved'
import { arrowAt, blanks, damaged, entryEnd, keyAt, lineEnd, Stop, valueAt } from './scan'
import type { Arrow, Key, Step, Value } from './scan'

/** The key of the refusal of a file that names more keys or connections than are read. */
export const PAST_READING = 'pastReading'

/** The key of the refusal of a file whose maps set something on its connections more often than is read. */
export const PAST_SETTING = 'pastSetting'

/** A key of the file: a shape, a zone, a row of a table, or nothing, as the end of the file tells. */
export interface Thing {
  /** The key that it stands in: 0 is the board itself. */
  parent: number
  /** The key as it was first written. */
  written: string
  label?: string
  /** The words after its colon, or the text of the block string there. */
  words?: string
  /** Its shape word, in lower case. */
  shape?: string
  round: boolean
  icon: boolean
  /** It has a size, a place or a look of its own that is not kept. */
  styled: boolean
  /** The file took it away again. */
  removed: boolean
}

/** A connection of the file, between two keys as they were written. */
export interface Line {
  source: number
  target: number
  /** Whether the arrow has a head at the key before it, and at the key after it. */
  fromArrow: boolean
  toArrow: boolean
  label?: string
  sourceHead?: ArrowHead
  targetHead?: ArrowHead
  dashed: boolean
  styled: boolean
  removed: boolean
}

type End = (typeof HEADS)[keyof typeof HEADS]
type Owner = { thing: number } | { lines: number[] }

/** What a map that is open belongs to, so that each entry inside it is read as that. */
type Frame =
  | { kind: 'thing'; thing: number }
  | { kind: 'line'; lines: number[] }
  | { kind: 'style'; of: Owner }
  | { kind: 'head'; lines: number[]; end: End }
  | { kind: 'boards' }
  | { kind: 'skip' }

const SKIP: Frame = { kind: 'skip' }
const NO_VALUE = { kind: 'none', map: false } as const
const lower = (step: Step | undefined): string | undefined => step?.text.toLowerCase()
const wordsOf = (value: Value): string | undefined => (value.kind === 'words' ? value.words : undefined)
/** What a value says as a label: its words, or the text of a block string that has some. */
const labelOf = (value: Value): string | undefined => (value.kind === 'block' && value.words !== '' ? value.words : wordsOf(value))
/** A number of a style. Longer than a number is written, or no number: not one. */
const numberOf = (value: Value): number => (value.kind === 'words' && value.words.length <= 32 ? Number(value.words) : Number.NaN)
const nameOf = (source: number, target: number, arrow: Arrow): string => `${source}\u0000${target}\u0000${arrow.source ? 1 : 0}${arrow.target ? 1 : 0}`

/**
 * The walk of the root board of a D2 text, from the left, once. It keeps the keys and the connections as they are
 * named and a list of the maps that are open; no function calls itself, so a file can nest as deep as it likes.
 * It opens no other file and asks no address: an import and an address are counted and never kept.
 */
export class Walk {
  at = 0
  readonly things: Thing[] = [{ parent: 0, written: '', round: false, icon: false, styled: false, removed: false }]
  readonly lines: Line[] = []
  readonly leftOut: Tally = new Map()
  /** The direction that the root asks for, in lower case; none: ''. */
  direction = ''
  /** The boards of the file beside its root. */
  boards = 0
  /** Times that an entry inside a map has set something on a connection. */
  touched = 0
  private readonly text: string
  private readonly ids = new Map<string, number>()
  private readonly written = new Map<string, number[]>()
  private readonly open: Frame[] = [{ kind: 'thing', thing: 0 }]

  constructor(text: string) {
    this.text = text
  }

  /** Reads entries until one ends at or after `upTo`. */
  to(upTo: number): void {
    const { text } = this
    while (this.at < upTo && this.at < text.length) {
      const code = text.charCodeAt(this.at)
      if (code === 32 || code === 9 || code === 13 || code === 10 || code === 59) this.at++
      else if (code === 35) this.at = lineEnd(text, this.at)
      else if (code === 34 && text.startsWith('"""', this.at)) this.at = this.commentEnd()
      else if (code === 125) this.close()
      else this.entry()
    }
  }

  /** The end of the text: every map must be closed by now. */
  ended(): void {
    if (this.open.length > 1) damaged()
  }

  private commentEnd(): number {
    const end = this.text.indexOf('"""', this.at + 3)
    return end < 0 ? damaged() : end + 3
  }

  private close(): void {
    if (this.open.length === 1) damaged()
    this.open.pop()
    this.at++
  }

  private count(kind: string, count = 1): null {
    leaveOut(this.leftOut, kind, count)
    return null
  }

  private entry(): void {
    const { text } = this
    const frame = this.open[this.open.length - 1] ?? SKIP
    let at = this.at
    const code = text.charCodeAt(at)
    if (code === 64 || text.startsWith('...', at)) {
      if (frame.kind === 'thing') this.count(code === 64 || text.charCodeAt(at + 3) === 64 ? 'imports' : 'notRead')
      this.at = entryEnd(text, at)
      return
    }
    const again = code === 40
    const first = keyAt(text, again ? at + 1 : at, again)
    const keys = [first]
    const arrows: Arrow[] = []
    at = first.at
    for (let arrow = arrowAt(text, at); arrow; arrow = arrowAt(text, at)) {
      if (arrows.length >= D2_LIMITS.named) throw new Stop({ kind: 'own', key: PAST_READING })
      const key = keyAt(text, arrow.at, again)
      arrows.push(arrow)
      keys.push(key)
      at = key.at
    }
    let nth: string | undefined
    let rest: Key | undefined
    if (again) {
      if (text.charCodeAt(at) !== 41) damaged()
      at++
      if (text.charCodeAt(at) === 91) {
        const end = text.indexOf(']', at)
        if (end < 0 || text.slice(at, end).includes('\n')) damaged()
        nth = text.slice(at + 1, end).trim()
        at = end + 1
      }
      if (text.charCodeAt(at) === 46) {
        rest = keyAt(text, at + 1)
        at = rest.at
      }
    }
    at = blanks(text, at)
    const after = text.charCodeAt(at)
    const value: Value = after === 58 ? valueAt(text, at + 1) : after === 123 ? { kind: 'none', map: true, at: at + 1 } : { ...NO_VALUE, at }
    this.at = value.at
    const inside = again ? this.again(frame, keys, arrows, nth, rest, value) : this.apply(frame, keys, arrows, value)
    if (!value.map) return
    if (this.open.length > IMPORT_LIMITS.depth) throw new Stop({ kind: 'tooDeep' })
    this.open.push(inside ?? SKIP)
  }

  /** Reads one entry as what the map around it is. The answer: what a map of the entry belongs to; null: it is passed over. */
  private apply(frame: Frame, keys: Key[], arrows: Arrow[], value: Value): Frame | null {
    const [key] = keys
    if (!key || frame.kind === 'skip') return null
    if (frame.kind === 'thing') return arrows.length ? this.connect(frame.thing, keys, arrows, value) : this.declare(frame.thing, key, value)
    if (arrows.length || !key.read || key.wildcard) return null
    if (frame.kind === 'boards') this.boards++
    else if (frame.kind === 'line') return this.said({ lines: frame.lines }, key.steps, 0, value)
    else if (frame.kind === 'style') this.look(frame.of, lower(key.steps[0]), value)
    else this.head(frame.lines, frame.end, key.steps.length === 1 && lower(key.steps[0]) === 'shape' ? wordsOf(value) : undefined)
    return null
  }

  /** The key of a step under another key, made where the file names it first. */
  private thing(parent: number, step: Step): number {
    const id = `${parent}\u0000${step.text.toLowerCase()}`
    const known = this.ids.get(id)
    if (known !== undefined) return known
    if (this.things.length > D2_LIMITS.named) throw new Stop({ kind: 'own', key: PAST_READING })
    this.ids.set(id, this.things.length)
    return this.things.push({ parent, written: step.text, round: false, icon: false, styled: false, removed: false }) - 1
  }

  private above(thing: number): number {
    return this.things[thing]?.parent ?? 0
  }

  /** An entry of one key: a shape, or a word that D2 keeps for itself said of the shape before it. */
  private declare(from: number, key: Key, value: Value): Frame | null {
    if (key.wildcard) return this.count('wildcards')
    if (!key.read) return this.count('notRead')
    let at = from
    for (const [nth, step] of key.steps.entries()) {
      const word = step.quoted ? undefined : step.text.toLowerCase()
      if (word !== undefined && RESERVED.has(word)) return this.said({ thing: at }, key.steps, nth, value)
      at = word === '_' ? this.above(at) : this.thing(at, step)
    }
    const thing = this.things[at]
    if (!thing || at === 0) return null
    if (value.kind === 'null') {
      thing.removed = true
      return this.count('removed')
    }
    if (value.kind === 'import') this.count('imports')
    else if (value.kind === 'block') thing.shape ??= TEXT
    thing.words = labelOf(value) ?? thing.words
    return { kind: 'thing', thing: at }
  }

  /** The key that an end of a connection names, made where it is not there yet. */
  private end(from: number, key: Key): number {
    let at = from
    for (const step of key.steps) at = !step.quoted && step.text === '_' ? this.above(at) : this.thing(at, step)
    return at
  }

  /** An entry of keys with arrows between them: one connection for each arrow. */
  private connect(from: number, keys: Key[], arrows: Arrow[], value: Value): Frame | null {
    if (keys.some((key) => key.wildcard)) return this.count('wildcards')
    if (keys.some((key) => !key.read)) return this.count('notRead')
    const ends = keys.map((key) => this.end(from, key))
    if (ends.includes(0)) return this.count('notRead')
    const lines: number[] = []
    for (const [nth, arrow] of arrows.entries()) {
      if (this.lines.length >= D2_LIMITS.named) throw new Stop({ kind: 'own', key: PAST_READING })
      const [source = 0, target = 0] = ends.slice(nth, nth + 2)
      const line: Line = { source, target, fromArrow: arrow.source, toArrow: arrow.target, dashed: false, styled: false, removed: value.kind === 'null' }
      const label = labelOf(value)
      if (label !== undefined) line.label = label
      const id = this.lines.push(line) - 1
      lines.push(id)
      const name = nameOf(source, target, arrow)
      const same = this.written.get(name)
      if (same) same.push(id)
      else this.written.set(name, [id])
    }
    if (value.kind === 'null') return this.count('removed', lines.length)
    if (value.kind === 'import') this.count('imports')
    return { kind: 'line', lines }
  }

  /** The key that steps name, where it is there already. */
  private found(from: number, key: Key): number | undefined {
    let at: number | undefined = from
    for (const step of key.steps) {
      if (at === undefined) break
      at = !step.quoted && step.text === '_' ? this.above(at) : this.ids.get(`${at}\u0000${step.text.toLowerCase()}`)
    }
    return at
  }

  /** An entry that names a connection which is there already, as `(a -> b)[0]`: it makes nothing. */
  private again(frame: Frame, keys: Key[], arrows: Arrow[], nth: string | undefined, rest: Key | undefined, value: Value): Frame | null {
    if (frame.kind !== 'thing') return null
    if (nth === '*' || rest?.wildcard || keys.some((key) => key.wildcard)) return this.count('wildcards')
    const [source, target] = keys.map((key) => (key.read ? this.found(frame.thing, key) : undefined))
    const [arrow] = arrows
    const which = nth === undefined || nth === '' ? Number.NaN : Number(nth)
    const id = arrow && arrows.length === 1 && source !== undefined && target !== undefined ? this.written.get(nameOf(source, target, arrow))?.[which] : undefined
    const line = id === undefined ? undefined : this.lines[id]
    if (id === undefined || !line) return this.count('notRead')
    if (rest) return rest.read ? this.said({ lines: [id] }, rest.steps, 0, value) : null
    if (value.kind === 'null') {
      if (!line.removed) this.count('removed')
      line.removed = true
      return null
    }
    const label = labelOf(value)
    if (label !== undefined) line.label = label
    return { kind: 'line', lines: [id] }
  }

  /** A word that D2 keeps for itself, said of a shape or of connections: read where the app has it, counted or passed over where not. */
  private said(owner: Owner, steps: Step[], nth: number, value: Value): Frame | null {
    const step = steps[nth]
    if (!step || step.quoted) return null
    const word = step.text.toLowerCase()
    const next = lower(steps[nth + 1])
    const last = next === undefined
    const words = last ? wordsOf(value) : undefined
    const label = last ? labelOf(value) : undefined
    if (word === 'style') {
      if (last) return { kind: 'style', of: owner }
      this.look(owner, next, value)
    } else if ('thing' in owner) {
      const thing = this.things[owner.thing]
      const root = owner.thing === 0
      if (!thing) return null
      if (word === 'label' && !root) thing.label = label ?? thing.label
      else if (word === 'shape') thing.shape = words?.toLowerCase() ?? thing.shape
      else if (word === 'direction' && root) this.direction = words?.toLowerCase() ?? this.direction
      else if (word === 'icon') thing.icon = true
      else if (word === 'link' && !root) this.count('links')
      else if (LOOKS.has(word)) thing.styled = true
      else if (BOARDS.has(word) && root && last) return { kind: 'boards' }
    } else if (word === 'label') {
      if (label !== undefined) for (const id of this.touch(owner.lines)) this.line(id).label = label
    } else if (isHead(word)) {
      if (last && words === undefined) return { kind: 'head', lines: owner.lines, end: HEADS[word] }
      this.head(owner.lines, HEADS[word], next === 'shape' && steps.length === nth + 2 ? wordsOf(value) : undefined)
      if (last) return { kind: 'head', lines: owner.lines, end: HEADS[word] }
    } else {
      for (const id of this.touch(owner.lines)) this.line(id).styled = true
    }
    return null
  }

  /** The connections that one entry inside a map sets something on, counted before they are walked. */
  private touch(lines: number[]): number[] {
    this.touched += lines.length
    if (this.touched > D2_LIMITS.touched) throw new Stop({ kind: 'own', key: PAST_SETTING })
    return lines
  }

  private line(id: number): Line {
    return this.lines[id] ?? damaged()
  }

  /** One key of `style`: a dashed line and a round corner are kept, every other look is the app's own. */
  private look(owner: Owner, word: string | undefined, value: Value): void {
    const set = numberOf(value) > 0
    if ('thing' in owner) {
      const thing = this.things[owner.thing]
      if (!thing) return
      if (word === 'border-radius') thing.round = set
      else thing.styled = true
    } else {
      for (const id of this.touch(owner.lines)) {
        if (word === 'stroke-dash') this.line(id).dashed = set
        else this.line(id).styled = true
      }
    }
  }

  /** The head of one end of connections, by its shape word. No word: something else was said of the head, which is not kept. */
  private head(lines: number[], end: End, word: string | undefined): void {
    const head = word === undefined ? undefined : HEAD_OF.get(word.toLowerCase())
    for (const id of this.touch(lines)) {
      const line = this.line(id)
      if (!head) line.styled = true
      if (word !== undefined) line[end === 'source' ? 'sourceHead' : 'targetHead'] = head ?? 'arrow'
    }
  }
}
