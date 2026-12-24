import { YAML_LIMITS } from './limits'
import type { YamlLimits } from './limits'
import { readYaml } from './read'
import type { YamlEntry, YamlMap, YamlValue } from './read'

/**
 * Changes of a YAML text that leave every other byte as it was: the text of a value that stands on one line
 * (plain or in quotation marks; the value of a key, or an item of a list in a block or between brackets) and
 * the name of a key. Nothing is added or taken out, and no block text, list or mapping is written.
 *
 * A text may be a stranger's. The reader says on which line a value stands, a pass over that one line finds
 * where, and the reader then proves the patch: the new text is read once and must hold what the old text held
 * but for what was asked. Where it does not, the text comes back as it was.
 */

/** One step from the top of a text towards a value: the key of a mapping, or the number of an item of a list, from 0. */
export type YamlStep = string | number

/** `text`: what the value at the end of `at` says from now on. `key`: the new name of the key that `at` ends with. */
export type YamlChange = { at: readonly YamlStep[]; text: string } | { at: readonly YamlStep[]; key: string }

/**
 * Why a change is not laid. `unread`: the text itself is refused by the reader. `noPlace`: the steps lead to
 * nothing. `notOneLine`: a mapping, a list, a block text or nothing stands there. `lineBreak`: the new text
 * holds one. `noPlainKey`: the reader would not read the new name back as that key. `keyTwice`: another key of
 * the mapping has the name. `twice`: an earlier change is of the same place. `unkept`: the patched text does
 * not read back as asked.
 */
export type YamlPatchRefused = 'unread' | 'noPlace' | 'notOneLine' | 'lineBreak' | 'noPlainKey' | 'keyTwice' | 'twice' | 'unkept'

export interface YamlPatched {
  /** The text with every change that was laid; the text as it was handed where none was. */
  text: string
  /** The changes that were not laid, each by its number in the list that was handed. */
  refused: Array<{ change: number; why: YamlPatchRefused }>
}

interface Line {
  text: string
  /** Where the line begins in the whole text. */
  from: number
}

/** A piece of the whole text that gives way to `written`; `hold` says the change to the reading that it is proved against. */
interface Laid {
  from: number
  to: number
  written: string
  hold: () => void
}

/** What the steps of a change lead to: a value, with the entry that it is the value of, or the list that it is an item of. */
interface Met {
  value: YamlValue
  entry?: YamlEntry
  /** The mapping that `entry` is an entry of. */
  map?: YamlMap
  /** The number of the value in the list that it is an item of. */
  item?: number
}

const isBlank = (letter: string | undefined): boolean => letter === ' ' || letter === '\t'
const standsAlone = (line: string, after: number): boolean => after >= line.length || isBlank(line[after])
const LINE_BREAK = /[\r\n]/

/** The lines of a text as the reader counts them. */
function linesOf(text: string): Line[] {
  const lines: Line[] = []
  let from = text.startsWith('\ufeff') ? 1 : 0
  for (const end of text.matchAll(/\r\n|\r|\n/g)) {
    lines.push({ text: text.slice(from, end.index), from })
    from = end.index + end[0].length
  }
  lines.push({ text: text.slice(from), from })
  return lines
}

/** Where a line's own text begins: after its indentation and the dashes of the lists that begin on it. */
function beginsAt(line: string): number {
  let at = 0
  while (line[at] === ' ') at += 1
  while (line[at] === '-' && standsAlone(line, at + 1)) {
    at += 1
    while (isBlank(line[at])) at += 1
  }
  return at
}

/** Where the value of `key` begins on the line of that key; -1 where the line does not begin with the key and its colon. */
function afterKey(line: string, key: string): number {
  let at = beginsAt(line)
  if (!line.startsWith(key, at)) return -1
  at += key.length
  while (isBlank(line[at])) at += 1
  if (line[at] !== ':') return -1
  at += 1
  while (isBlank(line[at])) at += 1
  return at
}

/**
 * Where a text that begins at `from` ends on its line: after the mark that closes it, or before one of `ends`,
 * a comment and the blanks at its end. -1 where its mark is never closed.
 */
function textEnd(line: string, from: number, ends: string): number {
  const mark = line[from]
  if (mark === '"' || mark === "'") {
    for (let at = from + 1; at < line.length; at += 1) {
      if (mark === '"' && line[at] === '\\') at += 1
      else if (line[at] === mark) {
        if (mark === '"' || line[at + 1] !== "'") return at + 1
        at += 1
      }
    }
    return -1
  }
  let end = from
  while (end < line.length && !ends.includes(line[end]) && !(line[end] === '#' && isBlank(line[end - 1]))) end += 1
  while (end > from && isBlank(line[end - 1])) end -= 1
  return end
}

/** Where each item stands between the brackets that open at `from`. */
function itemsBetween(line: string, from: number): Array<[from: number, to: number]> {
  const items: Array<[number, number]> = []
  let at = from + 1
  for (;;) {
    while (isBlank(line[at])) at += 1
    if (at >= line.length || line[at] === ']') return items
    const to = textEnd(line, at, ',]')
    if (to <= at) return items
    items.push([at, to])
    at = to
    while (isBlank(line[at])) at += 1
    if (line[at] === ',') at += 1
  }
}

/** The marks that stand between double quotation marks only as an escape that the reader knows. */
// oxlint-disable-next-line no-control-regex -- the marks that no person sees are exactly what is written out here
const ESCAPED = /[\\"\u0000-\u001f\u007f\u0085\u2028\u2029\ufeff]/g

function escaped(mark: string): string {
  if (mark === '\\' || mark === '"') return `\\${mark}`
  if (mark === '\t') return '\\t'
  const unit = mark.charCodeAt(0)
  return unit < 0x100 ? `\\x${unit.toString(16).padStart(2, '0')}` : `\\u${unit.toString(16).padStart(4, '0')}`
}

/** Whether `written` is read as the text `text` where a value stands: after a key, or as the one item between brackets. */
function readsBack(written: string, text: string, plain: boolean, between: boolean): boolean {
  const read = readYaml(between ? `k: [${written}]` : `k: ${written}`)
  if ('refused' in read || read.value?.kind !== 'map') return false
  const held = read.value.entries[0].value
  const value = !between ? held : held.kind === 'list' && held.items.length === 1 ? held.items[0] : undefined
  return value?.kind === 'text' && value.text === text && value.plain === plain
}

/**
 * A text as it is written in the place of a value that stood `plain`, or between the mark `mark`: in the same
 * form where the reader reads it back so, else between double quotation marks. Undefined where no form says it.
 */
export function writtenAs(text: string, mark: string | undefined, between: boolean): { written: string; plain: boolean } | undefined {
  if (mark === undefined && text !== '' && readsBack(text, text, true, between)) return { written: text, plain: true }
  const single = `'${text.replaceAll("'", "''")}'`
  if (mark === "'" && readsBack(single, text, false, between)) return { written: single, plain: false }
  const double = `"${text.replace(ESCAPED, escaped)}"`
  return readsBack(double, text, false, between) ? { written: double, plain: false } : undefined
}

function met(top: YamlValue | null, at: readonly YamlStep[]): Met | undefined {
  let here: Met | undefined = top === null ? undefined : { value: top }
  for (const step of at) {
    if (here === undefined) return undefined
    const { value, entry, item } = here
    if (typeof step === 'string' && value.kind === 'map') {
      const next = value.entries.find((one) => one.key === step)
      here = next === undefined ? undefined : { value: next.value, entry: next, map: value }
    } else if (typeof step === 'number' && value.kind === 'list' && value.items[step] !== undefined) {
      // A list between brackets stands on the line of its key: the items of a list in a list never do.
      here = { value: value.items[step], item: step, ...(item === undefined && entry !== undefined ? { entry } : {}) }
    } else return undefined
  }
  return here
}

/** The place of the text that a change asks, with what stands there from now on. */
function textLaid(top: YamlValue | null, at: readonly YamlStep[], text: string, lines: readonly Line[], between: Map<number, Array<[number, number]>>): Laid | YamlPatchRefused {
  const found = met(top, at)
  if (found === undefined) return 'noPlace'
  const { value, entry, item } = found
  if (value.kind !== 'text' || (value.plain && value.text === '')) return 'notOneLine'
  if (LINE_BREAK.test(text)) return 'lineBreak'
  const line = lines[value.line - 1]
  const begins = entry !== undefined && entry.line === value.line ? afterKey(line.text, entry.key) : beginsAt(line.text)
  if (begins < 0) return 'noPlace'
  const first = line.text[begins]
  if (first === '|' || first === '>') return 'notOneLine'
  const inBrackets = item !== undefined && first === '['
  let span: [number, number] | undefined
  if (inBrackets) {
    const items = between.get(value.line) ?? itemsBetween(line.text, begins)
    between.set(value.line, items)
    span = items[item]
  } else span = [begins, textEnd(line.text, begins, '')]
  if (span === undefined || span[1] < 0) return 'noPlace'
  const mark = value.plain ? undefined : line.text[span[0]]
  if (value.plain ? line.text.slice(...span) !== value.text : mark !== '"' && mark !== "'") return 'noPlace'
  const as = writtenAs(text, mark, inBrackets)
  if (as === undefined) return 'unkept'
  return {
    from: line.from + span[0],
    to: line.from + span[1],
    written: as.written,
    hold: () => {
      value.text = text
      value.plain = as.plain
    },
  }
}

/** Whether the reader reads `key` back as the one key of a line. */
export function isPlainKey(key: string): boolean {
  const read = readYaml(`${key}: v`)
  return !('refused' in read) && read.value?.kind === 'map' && read.value.entries.length === 1 && read.value.entries[0].key === key
}

/** The place of the key that a change renames, with its new name. */
function keyLaid(top: YamlValue | null, at: readonly YamlStep[], key: string, lines: readonly Line[]): Laid | YamlPatchRefused {
  const { entry, map } = met(top, at) ?? {}
  if (entry === undefined || map === undefined) return 'noPlace'
  if (!isPlainKey(key)) return 'noPlainKey'
  if (map.entries.some((one) => one !== entry && one.key === key)) return 'keyTwice'
  const line = lines[entry.line - 1]
  const begins = beginsAt(line.text)
  if (!line.text.startsWith(entry.key, begins)) return 'noPlace'
  return {
    from: line.from + begins,
    to: line.from + begins + entry.key.length,
    written: key,
    hold: () => {
      entry.key = key
    },
  }
}

/**
 * A YAML text with the changes that can be laid, and the changes that are refused, each by its name. It never
 * throws. The text is read twice however many changes are handed, once as it stands and once as it is patched,
 * and each line that holds a change is passed over once for each change: the work grows with the length of the
 * text and of what is asked, and with nothing else.
 */
export function patchYaml(text: string, changes: readonly YamlChange[], limits: YamlLimits = YAML_LIMITS): YamlPatched {
  const refusedAll = (why: YamlPatchRefused, but: YamlPatched['refused'] = []): YamlPatched => {
    const named = new Map(but.map((one) => [one.change, one]))
    return { text, refused: changes.map((_, change) => named.get(change) ?? { change, why }) }
  }
  const read = readYaml(text, limits)
  if ('refused' in read) return refusedAll('unread')

  const lines = linesOf(text)
  const between = new Map<number, Array<[number, number]>>()
  const refused: YamlPatched['refused'] = []
  const found: Array<Laid & { change: number }> = []
  changes.forEach((asked, change) => {
    const laid = 'key' in asked ? keyLaid(read.value, asked.at, asked.key, lines) : textLaid(read.value, asked.at, asked.text, lines, between)
    if (typeof laid === 'string') refused.push({ change, why: laid })
    else found.push({ ...laid, change })
  })

  // In the order of the text; of two changes of one place the one that was handed first is laid.
  found.sort((a, b) => a.from - b.from || a.change - b.change)
  let patched = ''
  let at = 0
  for (const laid of found) {
    if (laid.from < at) {
      refused.push({ change: laid.change, why: 'twice' })
      continue
    }
    patched += text.slice(at, laid.from) + laid.written
    at = laid.to
    laid.hold()
  }
  refused.sort((a, b) => a.change - b.change)
  if (at === 0) return { text, refused }

  const again = readYaml(patched + text.slice(at), limits)
  if ('refused' in again || JSON.stringify(again.value) !== JSON.stringify(read.value)) return refusedAll('unkept', refused)
  return { text: patched + text.slice(at), refused }
}
