import { YAML_LIMITS } from './limits'
import type { YamlLimits } from './limits'
import { isPlainKey, writtenAs } from './patch'

/**
 * The app's own printer of YAML: a counted part of what the reader reads. A text, a bare word, keys with their
 * values in their order, a list of nothing, a list of texts, and a list whose items are keys with a text, a
 * bare word, or keys with texts one level deep; whatever else is handed is refused by its name. A text is printed in the one form of quotation marks that a patch writes, so the
 * reader reads back that very text.
 */

/** Keys with their values, in the order in which they are printed: pairs, never an object, so a key may be any word. */
export interface YamlKeys {
  entries: ReadonlyArray<readonly [key: string, value: YamlPrintable]>
}

/** Keys with texts, under a key of an item of a list. */
export interface YamlTexts {
  entries: ReadonlyArray<readonly [key: string, value: string]>
}

/** One item of a list: keys in the order in which they are printed, each with a text, a bare word, or keys with texts. */
export interface YamlItem {
  entries: ReadonlyArray<readonly [key: string, value: string | YamlBare | YamlTexts]>
}

/** A word that stands without quotation marks, so that every reader of YAML takes it for a number or for a truth. */
export interface YamlBare {
  bare: string
}

/** What is printed: a text, a bare word, keys with their values, or a list: of nothing, of texts, or of items. */
export type YamlPrintable = string | YamlBare | YamlKeys | { items: readonly YamlItem[] | readonly string[] }

/**
 * Why nothing is printed. `notPrinted`: something that is no text, no keys and no list. `listInList`: an item
 * of a list is a list. `itemValue`: a value of an item is no text, no bare word and no keys with texts.
 * `bare`: a bare word that is no number in the one form and neither true nor false. `emptyMapping`: keys, or an item,
 * with no entry. `key`: the reader would not read the key back as that key.
 * `keyTwice`: the key stands twice at its level. `text`: no form says the text so that it reads back. `deep`:
 * more levels than the reader reads.
 */
export type YamlPrintRefused = 'notPrinted' | 'listInList' | 'itemValue' | 'bare' | 'emptyMapping' | 'key' | 'keyTwice' | 'text' | 'deep'

/** The printed text, each key on a line of its own; or what was refused, with the keys that lead to it from the top, an item by its number. */
export type YamlPrinted = { text: string } | { refused: YamlPrintRefused; at: string[] }

type Refused = Extract<YamlPrinted, { refused: unknown }>

const INDENT = '  '

/** The form of a text that no reader of YAML takes for a number, a mark or a second key: a word that begins with a letter, with single blanks between its parts. */
const WORDS = /^[A-Za-z](?:[A-Za-z0-9_./-]| (?=[A-Za-z0-9]))*$/

/** The words that some reader of YAML takes for true, for false or for nothing. */
const OF_ANOTHER_KIND: ReadonlySet<string> = new Set(['y', 'yes', 'n', 'no', 'true', 'false', 'on', 'off', 'null'])

/** Whether a text may stand without quotation marks: every reader then reads it as that text. */
const staysAText = (text: string): boolean => WORDS.test(text) && !text.includes('---') && !OF_ANOTHER_KIND.has(text.toLowerCase())

/**
 * The one form of a bare word: true, false, or a number in digits alone with no leading nought, whole or with
 * one point and one to six digits behind it. No sign and no exponent: every reader reads the same number.
 */
const BARE = /^(?:true|false|(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,6})?)$/

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const isList = (value: unknown): value is { items: readonly unknown[] } => isObject(value) && Array.isArray(value.items)

/** An entry as its key, its value and the keys that lead to it; or why it is not printed. `seen`: the keys of its level so far. */
function entryOf(entry: unknown, seen: Set<string>, at: readonly string[]): { key: string; value: unknown; here: string[] } | Refused {
  if (!Array.isArray(entry) || typeof entry[0] !== 'string') return { refused: 'notPrinted', at: [...at] }
  const [key, value] = entry as [string, unknown]
  const here = [...at, key]
  if (!isPlainKey(key)) return { refused: 'key', at: here }
  if (seen.has(key)) return { refused: 'keyTwice', at: here }
  seen.add(key)
  return { key, value, here }
}

/** A text as it stands after its key; undefined where no form says it so that it reads back. */
const textWritten = (text: string): string | undefined => writtenAs(text, staysAText(text) ? undefined : '"', false)?.written

/** A text or a bare word as it stands after its key, or why it is not printed; nothing where the value is neither. */
function wordWritten(value: unknown, here: string[]): string | Refused | undefined {
  if (typeof value === 'string') return textWritten(value) ?? { refused: 'text', at: here }
  if (!isObject(value) || !Object.hasOwn(value, 'bare')) return undefined
  return typeof value.bare === 'string' && BARE.test(value.bare) ? value.bare : { refused: 'bare', at: here }
}

/** The lines of keys with texts under a key of an item, `depth` levels in. */
function textsOf(entries: readonly unknown[], depth: number, at: readonly string[], lines: string[]): Refused | null {
  if (entries.length === 0) return { refused: 'emptyMapping', at: [...at] }
  const seen = new Set<string>()
  for (const entry of entries) {
    const one = entryOf(entry, seen, at)
    if ('refused' in one) return one
    const written = typeof one.value === 'string' ? wordWritten(one.value, one.here) : undefined
    if (written === undefined) return { refused: 'itemValue', at: one.here }
    if (typeof written !== 'string') return written
    lines.push(`${INDENT.repeat(depth)}${one.key}: ${written}`)
  }
  return null
}

/**
 * The lines of a list, `depth` levels in: a text after its dash; of an item, a dash before its first key and
 * its other keys under that key, and the keys with texts of one of them one level further in.
 */
function itemsOf(items: readonly unknown[], depth: number, at: readonly string[], lines: string[], limits: YamlLimits): Refused | null {
  // The reader counts the list as one level and the keys of its items as one more.
  if (depth + 1 >= limits.depth) return { refused: 'deep', at: [...at] }
  for (const [nth, item] of items.entries()) {
    const numbered = [...at, String(nth)]
    if (typeof item === 'string') {
      const written = wordWritten(item, numbered)
      if (typeof written !== 'string') return written ?? { refused: 'notPrinted', at: numbered }
      lines.push(`${INDENT.repeat(depth)}- ${written}`)
      continue
    }
    if (isList(item)) return { refused: 'listInList', at: numbered }
    if (!isObject(item) || !Array.isArray(item.entries)) return { refused: 'notPrinted', at: numbered }
    if (item.entries.length === 0) return { refused: 'emptyMapping', at: numbered }
    const seen = new Set<string>()
    for (const [first, entry] of (item.entries as readonly unknown[]).entries()) {
      const one = entryOf(entry, seen, numbered)
      if ('refused' in one) return one
      const line = `${INDENT.repeat(depth)}${first === 0 ? '- ' : INDENT}${one.key}:`
      const written = wordWritten(one.value, one.here)
      if (typeof written === 'string') lines.push(`${line} ${written}`)
      else if (written !== undefined) return written
      else if (isList(one.value) || !isObject(one.value) || !Array.isArray(one.value.entries)) return { refused: 'itemValue', at: one.here }
      else {
        if (depth + 2 >= limits.depth) return { refused: 'deep', at: one.here }
        lines.push(line)
        const refused = textsOf(one.value.entries, depth + 2, one.here, lines)
        if (refused !== null) return refused
      }
    }
  }
  return null
}

/** The lines of keys with their values, `depth` levels in; what is refused is answered, and nothing more is printed. */
function linesOf(keys: unknown, depth: number, at: readonly string[], lines: string[], limits: YamlLimits): Refused | null {
  if (!isObject(keys) || !Array.isArray(keys.entries)) return { refused: 'notPrinted', at: [...at] }
  if (keys.entries.length === 0) return { refused: 'emptyMapping', at: [...at] }
  if (depth >= limits.depth) return { refused: 'deep', at: [...at] }
  const seen = new Set<string>()
  for (const entry of keys.entries as readonly unknown[]) {
    const one = entryOf(entry, seen, at)
    if ('refused' in one) return one
    const { key, value, here } = one
    const line = `${INDENT.repeat(depth)}${key}:`
    const written = wordWritten(value, here)
    if (typeof written === 'string') lines.push(`${line} ${written}`)
    else if (written !== undefined) return written
    else if (isList(value)) {
      if (value.items.length === 0) lines.push(`${line} []`)
      else {
        lines.push(line)
        const refused = itemsOf(value.items, depth + 1, here, lines, limits)
        if (refused !== null) return refused
      }
    } else {
      lines.push(line)
      const refused = linesOf(value, depth + 1, here, lines, limits)
      if (refused !== null) return refused
    }
  }
  return null
}

/**
 * Keys with their values as a YAML text, or why it is not printed. It never throws, and each text and each key
 * is read back once or twice as it is written: the work grows with what is handed and with nothing else.
 */
export function printYaml(top: YamlKeys, limits: YamlLimits = YAML_LIMITS): YamlPrinted {
  const lines: string[] = []
  return linesOf(top, 0, [], lines, limits) ?? { text: lines.map((line) => `${line}\n`).join('') }
}
