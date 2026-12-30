import { isHexColor } from '../model/colors'
import type { Swatch } from '../model/defaults'
import { cleanText } from '../model/line'
import type { AutoColor, Color } from '../model/types'

/**
 * Reading the fields of one operation, strictly.
 *
 * Operations are written by agents, so every mistake gets a message that says which op, which field and what
 * would have been accepted. Nothing is repaired silently: a batch either applies as written or is refused.
 */

/** Thrown when an operation cannot be applied. `index` is its position in the batch. */
export class OpError extends Error {
  readonly index: number
  readonly op: string

  constructor(index: number, op: string, message: string) {
    // The name is whatever stood where an operation's name belongs: said as a message says any text, without the quotation marks.
    super(`ops[${index}] (${showBare(op)}): ${message}`)
    this.name = 'OpError'
    this.index = index
    this.op = op
  }
}

export type Fail = (message: string) => never

/** How the drawing keeps a text that an operation hands it: as the reader of a file names the three. */
type Kept = Parameters<typeof cleanText>[1]

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * What JSON leaves as it is and a message must not hand on as it came: what a terminal or a reader of lines
 * obeys (DEL and the controls after it, the separators of lines and of paragraphs), what turns the order of a
 * line (the marks of direction), and what hides a text from a person: the soft hyphen, the marks of no width,
 * the fillers, the marks of a note between lines, the mark that a copied page leaves where a picture stood
 * (U+FFFC), the tags and the selectors of a letter's variant, in which a whole text can be written that no
 * person sees.
 *
 * The two joiners (U+200C, U+200D) and the two selectors of an emoji (U+FE0E, U+FE0F) are not among them:
 * Persian, Hindi, Sinhala and an emoji of several parts are written with them. Nor is the blank of braille
 * (U+2800): a text of braille is written with it. The marks are listed here, not asked of the engine's tables,
 * so that every engine writes out the same ones.
 */
// oxlint-disable-next-line no-misleading-character-class -- each mark is written by its number and stands alone in the class
export const OBEYED = /[\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0d\ufeff\uffa0\ufff0-\ufffc\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]/gu

/** The controls that JSON writes out, but for the tab and the line break; and a half of a mark that stands alone. */
// oxlint-disable-next-line no-control-regex -- control characters are exactly what is written out
const CONTROLS = /[\u0000-\u0008\u000b-\u001f\ud800-\udfff]/gu

/**
 * One or more of those marks on end. A run is written out in one pass: a name of ten thousand marks asks the
 * writer once, not once a mark.
 */
const OBEYED_RUN = new RegExp(`${OBEYED.source}+`, 'gu')

/** What each unit of a mark is written as, kept from the first time that it is asked. */
const WRITTEN = new Map<number, string>()

function unitWrittenOut(unit: number): string {
  let written = WRITTEN.get(unit)
  if (written === undefined) {
    written = `\\u${unit.toString(16).padStart(4, '0')}`
    WRITTEN.set(unit, written)
  }
  return written
}

/** Marks as JSON writes a control: `\u` and four digits, for each half of a mark that has two. */
function writtenOut(marks: string): string {
  let out = ''
  for (let at = 0; at < marks.length; at += 1) out += unitWrittenOut(marks.charCodeAt(at))
  return out
}

/**
 * A text with each half of a pair of surrogates that stands alone turned into U+FFFD, as `toWellFormed` of a newer
 * JavaScript gives it: what `encodeURIComponent` takes, for a header or an address.
 */
export const wellFormed = (text: string): string => text.replace(/\p{Surrogate}/gu, '\ufffd')

/** The most of a text that a message says back, in UTF-16 units. */
export const LONGEST_SHOWN = 60

/** The longest id that the app makes for a diagram or lets a caller choose for a new one, in UTF-16 units. */
export const LONGEST_ID = 80

/** The longest id that finds a diagram, in UTF-16 units: a file laid into a workspace's folder is found by its own name. */
export const LONGEST_FOUND_ID = 120

// oxlint-disable-next-line no-control-regex -- control characters are exactly what a file name must not hold
const NEVER_IN_FOUND_ID = /[\\/\u0000-\u001f\p{Surrogate}]/u

/**
 * True for a text that can be the id of a diagram of a workspace, which is the name of its file without the
 * ending: not empty, no longer than an id that finds a diagram, no dot first, and no mark that parts the
 * folders of a path, is a control character, or is a half of a pair of surrogates that stands alone (no name
 * of a file holds one, and no address can be written with one).
 */
export function isFoundId(id: string): boolean {
  return id.length > 0 && id.length <= LONGEST_FOUND_ID && !id.startsWith('.') && !NEVER_IN_FOUND_ID.test(id)
}

/** A diagram's id as the app makes one: of a plain, inert alphabet, a small letter or a digit first. */
const PLAIN_ID = new RegExp(`^[a-z0-9][a-z0-9_-]{0,${LONGEST_ID - 1}}$`)

/** True for an id that the app would make for a diagram, or take from a caller for a new one. */
export function isPlainId(id: string): boolean {
  return PLAIN_ID.test(id)
}

/**
 * A text named for a message whole, on one line and in letters alone. It is not cut: for a text that whoever
 * takes it has held to a length before.
 */
export function showWhole(text: string): string {
  return JSON.stringify(text).replace(OBEYED_RUN, writtenOut)
}

/**
 * A value named for a message: short, on one line and in letters alone, whatever was sent. The bound is of the
 * text: written out, sixty units of it may take six times as many.
 */
export function show(value: unknown): string {
  if (typeof value === 'string') return showWhole(value.length > LONGEST_SHOWN ? `${value.slice(0, LONGEST_SHOWN)}…` : value)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value === null) return 'null'
  if (value === undefined) return 'nothing'
  return Array.isArray(value) ? 'a list' : `an ${typeof value}`
}

/**
 * A text named for a message where the sentence sets no marks around it: as `show` names it, short, on one
 * line and in letters alone, without the quotation marks. A quotation mark of its own stays written out.
 */
export function showBare(text: string): string {
  return show(text).slice(1, -1)
}

export { insideCurlyMarks } from '../model/line'

/** What stands where a diagram's id belongs, named for a message: whole where it is as long as an id may be, as any value otherwise. */
export function showId(value: unknown): string {
  return typeof value === 'string' && value.length <= LONGEST_ID ? showWhole(value) : show(value)
}

/**
 * A diagram's id said where whoever reads it will copy it: bare where it is of the plain alphabet, and else
 * whole as JSON writes it, in letters alone, so that what is read back is the id and finds its diagram. A text
 * longer than any id that finds one is said as any value is.
 */
export function idToCopy(id: string): string {
  if (isPlainId(id)) return id
  return id.length <= LONGEST_FOUND_ID ? showWhole(id) : show(id)
}

/**
 * A text of several lines named for a message: its line breaks and tabs stay, and every other mark that `show`
 * writes out is written out. It is not cut: how long it may be is for whoever takes it to say.
 */
export function showLines(text: string): string {
  return text.replace(CONTROLS, writtenOut).replace(OBEYED_RUN, writtenOut)
}

/** The most values that a message names one by one. */
export const MOST_SHOWN = 5

/** The most ids, short names or numbers that a message names one by one where whoever reads it must be able to tell each. */
export const MOST_IDS_SHOWN = 12

/** Several values named for a message: each as `show` says it, or as `each` does, five at the most or `most` of them, then how many more there are. */
export function showSome<Value>(values: readonly Value[], each: (value: Value) => string = show, most = MOST_SHOWN): string {
  const said = values.slice(0, most).map(each).join(', ')
  return values.length > most ? `${said} and ${values.length - most} more` : said
}

/** Edit distance, for "did you mean". Small inputs only (names, labels, ids). */
export function distance(a: string, b: string): number {
  const s = a.toLowerCase()
  const t = b.toLowerCase()
  let previous = Array.from({ length: t.length + 1 }, (_, i) => i)
  for (let i = 1; i <= s.length; i++) {
    const row = [i]
    for (let j = 1; j <= t.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1))
    }
    previous = row
  }
  return previous[t.length]
}

/** The most pairs of letters that one suggestion of near names compares: the letters of the text times the letters of every candidate that is measured, both in lower case. */
export const MOST_PAIRS_MEASURED = 32_000_000

/**
 * The candidates closest to what was written, nearest first; empty when nothing is close. Close is a third of
 * the text's length in edits, two at the least. Two texts are at least as far apart as their lengths differ, so
 * a candidate that much longer or shorter is not close and is not measured: a text of any length costs no
 * measure where no candidate is that long. The candidates that are left are measured all or not at all: where
 * they are more pairs of letters than `MOST_PAIRS_MEASURED`, none is measured and the answer is empty.
 */
export function closest(written: string, candidates: readonly string[], limit = 3): string[] {
  const allowed = Math.max(2, Math.floor(written.length / 3))
  // The lengths as `distance` measures them: in lower case.
  const size = written.toLowerCase().length
  let letters = 0
  const inReach = candidates.filter((candidate) => {
    const length = candidate.toLowerCase().length
    if (Math.abs(length - size) > allowed) return false
    letters += length
    return true
  })
  if (size * letters > MOST_PAIRS_MEASURED) return []
  return inReach
    .map((candidate) => ({ candidate, d: distance(written, candidate) }))
    .filter((entry) => entry.d <= allowed)
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map((entry) => entry.candidate)
}

export function didYouMean(written: string, candidates: readonly string[]): string {
  const near = closest(written, candidates)
  return near.length > 0 ? ` Did you mean ${near.map((n) => show(n)).join(' or ')}?` : ''
}

/** Ids become object keys and file contents: a letter first, then a plain, inert alphabet. */
const USABLE_ID = /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/

export function isUsableId(id: string): boolean {
  return USABLE_ID.test(id) && !(id in Object.prototype)
}

export interface ColorChoice {
  /** Accept `'auto'`. */
  auto?: boolean
  /** Named colours accepted next to hex values (`"blue"`). */
  names: readonly Swatch[]
  /** Said in the refusal of what asks for a gradient: the form in which this field's owner takes one, or that it takes none. */
  gradient?: string
}

/** What was sent where one colour stands and asks for several: an object or a list of them, or the gradient of a style sheet. */
const asksForAGradient = (sent: unknown): boolean => (typeof sent === 'string' ? /gradient/i.test(sent) : typeof sent === 'object')

/**
 * What to say of a field that an object does not take, although it is asked for by that name: the road that
 * does what was meant. A refusal says it before its list of fields, which alone leaves whoever wrote the field
 * to guess another from the list. A key is a field's name, wherever it stands, or its path inside the operation
 * (`parts.color`), which wins over the name alone.
 */
export type Roads = Readonly<Record<string, string>>

/**
 * The fields of one object in an operation. Every field that is read is remembered, so `finish()` can refuse
 * the ones nobody asked for: a misspelt field must not be dropped silently.
 */
export class Fields {
  private readonly raw: Record<string, unknown>
  private readonly fail: Fail
  /** Path of this object inside the op, for messages: `style.` */
  private readonly prefix: string
  /** Said of a field that is refused here, for this object and every object inside it. */
  private readonly roads: Roads
  private readonly known: string[] = []
  /** The object that this one stands in; none for the outermost. */
  private readonly outer: Fields | undefined
  /** How the objects that this one takes are read, by their fields: asked where a field is refused, for the object that takes it. */
  private readonly inner = new Map<string, (inside: Fields) => unknown>()
  /** Of the outermost object: whether the refusal of a field inside it waits until every field was read, and the one that waits. */
  private waits = false
  private waiting: (() => string) | undefined
  /** An entry of a list, or an object that a reader of its own reads: a field looks for its place here before it looks further out. */
  private listed = false
  /** Of the outermost object: the entries that are being read, the innermost last. */
  private readonly entries: Fields[] = []

  constructor(raw: Record<string, unknown>, fail: Fail, prefix = '', roads: Roads = {}, outer?: Fields) {
    this.raw = raw
    this.fail = fail
    this.prefix = prefix
    this.roads = roads
    this.outer = outer
  }

  /**
   * The fields of a whole operation. A field that an object inside it does not take is refused when all of the
   * operation was read, or by the next refusal of any kind, in its place: only then is it known which other
   * object takes the field. Whoever carries the operation out calls `settle` at its end, and lets `refusal` say
   * every refusal.
   */
  static ofOperation(raw: Record<string, unknown>, fail: Fail, roads: Roads): Fields {
    const whole = new Fields(raw, fail, '', roads)
    whole.waits = true
    return whole
  }

  /**
   * The fields of an entry of a list of this operation, by the path that messages name it with: `changes[0]`. A
   * field that it does not take is refused as one of any object is: its place is looked for in the entry first,
   * then in the entry around it, then in the whole operation. With another `fail` than the operation's own
   * (whoever asks catches the refusal) the entry stands alone.
   */
  entry(raw: Record<string, unknown>, path: string, fail: Fail = this.fail): Fields {
    const whole = this.outermost()
    if (fail !== whole.fail) return new Fields(raw, fail, `${path}.`)
    while (whole.entries.length > 0 && !path.startsWith(whole.entries[whole.entries.length - 1].prefix)) whole.entries.pop()
    const one = new Fields(raw, fail, `${path}.`, {}, whole.entries[whole.entries.length - 1] ?? whole)
    one.listed = true
    whole.entries.push(one)
    return one
  }

  /** What a refusal of this operation says: the field that waits to be refused, where there is one, for it came first. */
  refusal(message: string): string {
    const waits = this.waited()
    return waits?.() ?? message
  }

  /** Refuses the field that waits to be refused, where there is one. */
  settle(): void {
    const waits = this.waited()
    if (waits) this.fail(waits())
  }

  /** The refusal that waits, which waits no more: to say it this object is read again, and what that reading refuses is not to ask for it anew. */
  private waited(): (() => string) | undefined {
    const waits = this.waiting
    this.waiting = undefined
    return waits
  }

  private outermost(): Fields {
    return this.outer?.outermost() ?? this
  }

  private name(key: string): string {
    return show(`${this.prefix}${key}`)
  }

  /** A field of this object as messages name it, with its path inside the op: `factory.takes`. */
  path(key: string): string {
    return `${this.prefix}${key}`
  }

  /** The road of a field that is refused, a blank before it, or '' where the field has none. For whoever reads a field with no `Fields` of its own, by its path. */
  road(key: string): string {
    const known = [this.path(key), key].find((name) => Object.hasOwn(this.roads, name))
    return known === undefined ? '' : ` ${this.roads[known]}`
  }

  /** The object as it was written, for reading it again (once per diagram, by an op that works on several). */
  source(): Record<string, unknown> {
    return this.raw
  }

  /** The raw value (undefined when absent or null), marking the field as known. */
  peek(key: string): unknown {
    if (!this.known.includes(key)) this.known.push(key)
    const value = Object.hasOwn(this.raw, key) ? this.raw[key] : undefined
    return value === null ? undefined : value
  }

  /** True when the field was written, even as null. */
  wrote(key: string): boolean {
    if (!this.known.includes(key)) this.known.push(key)
    return Object.hasOwn(this.raw, key) && this.raw[key] !== undefined
  }

  /** True when the field was written as an explicit null. */
  isNull(key: string): boolean {
    return this.wrote(key) && this.raw[key] === null
  }

  /**
   * Text. A number or a boolean is read as its digits or its word (a label 3), but for a field that takes text
   * alone (`asWritten`). `kept`: the text goes into the drawing, as a label (its line breaks stay) or as a name
   * or a line, and is cleaned here as the reader of a file cleans it: the drawing holds at once what its file will.
   */
  text(key: string, options: { max?: number; empty?: boolean; asWritten?: boolean; kept?: Kept } = {}): string | undefined {
    const value = this.peek(key)
    if (value === undefined) return undefined
    if (!options.asWritten && (typeof value === 'number' || typeof value === 'boolean')) return String(value)
    if (typeof value !== 'string') return this.fail(`${this.name(key)} must be text, not ${show(value)}.`)
    const max = options.max ?? 10_000
    if (value.length > max) return this.fail(`${this.name(key)} is too long (${value.length} characters; the limit is ${max}).`)
    const text = options.kept === undefined ? value : cleanText(value, options.kept)
    if (options.empty === false && text.trim() === '') return this.fail(`${this.name(key)} must not be empty.`)
    return text
  }

  requiredText(key: string, what: string, options: { max?: number; kept?: Kept } = {}): string {
    const value = this.text(key, { ...options, empty: false })
    if (value === undefined) return this.fail(`${this.name(key)} is required: ${what}.`)
    return value
  }

  number(key: string, min: number, max: number): number | undefined {
    const value = this.peek(key)
    if (value === undefined) return undefined
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return this.fail(`${this.name(key)} must be a number, not ${show(value)}.`)
    }
    if (value < min || value > max) return this.fail(`${this.name(key)} must be between ${min} and ${max}, not ${value}.`)
    return value
  }

  integer(key: string, min: number, max: number): number | undefined {
    const value = this.number(key, min, max)
    if (value !== undefined && !Number.isInteger(value)) return this.fail(`${this.name(key)} must be a whole number, not ${value}.`)
    return value
  }

  boolean(key: string): boolean | undefined {
    const value = this.peek(key)
    if (value === undefined) return undefined
    if (typeof value !== 'boolean') return this.fail(`${this.name(key)} must be true or false, not ${show(value)}.`)
    return value
  }

  oneOf<T extends string>(key: string, allowed: readonly T[]): T | undefined {
    const value = this.peek(key)
    if (value === undefined) return undefined
    if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) return value as T
    const hint = typeof value === 'string' ? didYouMean(value, allowed) : ''
    return this.fail(`${this.name(key)} must be one of ${allowed.map((a) => `"${a}"`).join(', ')}, not ${show(value)}.${hint}`)
  }

  /** A `#rgb` / `#rrggbb` colour or one of the named swatches, as hex. */
  color(key: string, choice: ColorChoice & { auto: true }): AutoColor | undefined
  color(key: string, choice: ColorChoice): Color | undefined
  color(key: string, choice: ColorChoice): AutoColor | undefined {
    const value = this.peek(key)
    if (value === undefined) return undefined
    if (typeof value === 'string') {
      const written = value.trim().toLowerCase()
      if (choice.auto && written === 'auto') return 'auto'
      const named = choice.names.find((s) => s.id === written)
      if (named) return named.color
      if (isHexColor(written)) return written
    }
    const names = choice.names.map((s) => `"${s.id}"`).join(', ')
    return this.fail(
      `${this.name(key)} must be a colour like "#3d6dff"${choice.auto ? ', "auto"' : ''} or one of ${names}; got ${show(value)}.${choice.gradient !== undefined && asksForAGradient(value) ? ` ${choice.gradient}` : ''}`,
    )
  }

  /**
   * A colour written as # and three or six hex digits and nothing else: no name of a colour and no "auto". It is
   * laid without the blanks around it and in small letters. The refusal shows nothing of what was sent.
   */
  hexColor(key: string): Color | undefined {
    const value = this.peek(key)
    if (value === undefined) return undefined
    if (isHexColor(value)) return value.trim().toLowerCase()
    return this.fail(`${this.name(key)} must be a colour written as # and three or six hex digits, like "#3d6dff", or null for the usual colour.`)
  }

  /**
   * The one word that a field takes, to the letter. Anything else is refused by the sentence that `mustBe` ends,
   * which shows nothing of what was sent.
   */
  theWord<T extends string>(key: string, word: T, mustBe: string): T | undefined {
    const value = this.peek(key)
    if (value === undefined) return undefined
    return value === word ? word : this.fail(`${this.name(key)} ${mustBe}`)
  }

  /**
   * What `read` makes of a field. Where it makes nothing of it the field is refused by `refusal`, a whole sentence
   * of the caller's, which shows nothing of what was sent.
   */
  taken<T>(key: string, read: (sent: unknown) => T | undefined, refusal: string): T | undefined {
    const value = this.peek(key)
    if (value === undefined) return undefined
    return read(value) ?? this.fail(refusal)
  }

  /** A nested object, or undefined when the field is absent. `takes` says in the refusal which forms the field has, where an object is not the only one or its form is worth showing. */
  object(key: string, takes = 'must be an object'): Fields | undefined {
    const value = this.peek(key)
    if (value === undefined) return undefined
    if (!isRecord(value)) return this.fail(`${this.name(key)} ${takes}, not ${show(value)}.`)
    return new Fields(value, this.fail, `${this.prefix}${key}.`, this.roads, this)
  }

  /** Says how the object under `key` is read, for a field that `inside` does not read: a refusal asks `read` which fields it takes, with an object that holds nothing. */
  holds(key: string, read: (inside: Fields) => unknown): void {
    this.inner.set(key, read)
  }

  /** What `read` makes of the object under `key`, or undefined when the field is absent. `takes` as `object` has it. */
  inside<T>(key: string, read: (inside: Fields) => T, takes?: string): T | undefined {
    this.holds(key, read)
    const inside = this.object(key, takes)
    return inside && read(inside)
  }

  /** The object under `name` as `read` leaves it where it holds `sent`, and whether `read` refused it. */
  private tried(name: string, sent: Record<string, unknown>, read: (inside: Fields) => unknown): { inside: Fields; refused: boolean } {
    const refuse: Fail = (message) => {
      throw new Error(message)
    }
    const inside = new Fields(sent, refuse, `${this.prefix}${name}.`)
    try {
      read(inside)
      return { inside, refused: false }
    } catch {
      return { inside, refused: true }
    }
  }

  /** The places of a field `key` in the objects inside this one, in the order that they are read, each with whether it takes `value` there. */
  private takenInside(key: string, value: unknown): Array<{ path: string; fits: () => boolean }> {
    return [...this.inner].flatMap(([name, read]) => {
      const { inside } = this.tried(name, {}, read)
      const here = inside.known.includes(key) ? [{ path: inside.path(key), fits: () => !this.tried(name, { [key]: value }, read).refused }] : []
      return [...here, ...inside.takenInside(key, value)]
    })
  }

  /** The place of a refused field in another object of the operation, a blank before it; '' where no other object takes it. The nearest is named: the entry of a list before what stands around it. */
  private placed(key: string, sent: Fields = this): string {
    const here = this.outer === undefined || this.listed ? this.placeOf(key, sent) : ''
    return here || (this.outer?.placed(key, sent) ?? '')
  }

  /** The place in this object, or in one inside it, of a field that `sent` was given and does not take. */
  private placeOf(key: string, sent: Fields): string {
    // What was sent here as well is not what was meant.
    if (sent !== this && key !== 'op' && this.known.includes(key) && !Object.hasOwn(this.raw, key)) {
      const beside = sent.prefix.slice(this.prefix.length).split(/[.[]/)[0]
      return ` Did you mean ${show(this.path(key))} beside ${show(this.path(beside))}${this.prefix === '' ? ', at the top of the operation' : ''}?`
    }
    const places = this.takenInside(key, sent.raw[key])
    if (places.length === 0) return ''
    // A field that several objects have is meant where its value is taken: a "role" is another thing in "flow" than in "factory".
    const fitting = places.length > 1 ? places.filter(({ fits }) => fits()) : []
    const paths = (fitting.length > 0 ? fitting : places).map(({ path }) => path)
    const written = paths[0].slice(this.prefix.length).split('.').reduceRight((inside, name) => `${show(name)}: ${inside === '' ? '…' : `{ ${inside} }`}`, '')
    return ` Did you mean ${paths.map((path) => show(path)).join(' or ')}? Write ${written}.`
  }

  /** What is said of a field that this object does not take. */
  private unknownSaid(key: string): string {
    const allowed = this.known.filter((each) => this.prefix !== '' || (each !== 'op' && each !== 'diagram'))
    // A word that has a road means a known thing: a guess by its spelling ("info": did you mean "in"?) would lead away from it.
    // So does a field that another object of the operation takes. A key longer than a message says back is no
    // misspelling of a field: it is measured against none.
    const meant = this.road(key) || (key.length > LONGEST_SHOWN ? '' : this.placed(key) || didYouMean(key, allowed))
    return `unknown field ${this.name(key)}.${meant} Fields here: ${allowed.map((each) => `"${each}"`).join(', ') || 'none'}.`
  }

  /** Refuses fields that were written but never read. Call when everything has been read. */
  finish(): void {
    const whole = this.outermost()
    const unknown = Object.keys(this.raw).find((key) => !this.known.includes(key))
    if (unknown !== undefined) {
      if (whole.waits && whole !== this) whole.waiting ??= () => this.unknownSaid(unknown)
      else this.fail(whole.refusal(this.unknownSaid(unknown)))
    }
    if (whole === this) this.settle()
  }
}
