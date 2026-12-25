import { YAML_LIMITS } from './limits'
import type { YamlLimits } from './limits'
import { isPlainKey, writtenAs } from './patch'

/**
 * The app's own printer of YAML: a counted part of what the reader reads. A text, a bare word, keys with their
 * values in their order, a list of nothing, and a list whose items are keys with texts; whatever else is handed
 * is refused by its name. A text is printed in the one form of quotation marks that a patch writes, so the
 * reader reads back that very text.
 */

/** Keys with their values, in the order in which they are printed: pairs, never an object, so a key may be any word. */
export interface YamlKeys {
  entries: ReadonlyArray<readonly [key: string, value: YamlPrintable]>
}

/** One item of a list: keys with texts, in the order in which they are printed. */
export interface YamlItem {
  entries: ReadonlyArray<readonly [key: string, value: string]>
}

/** A word that stands without quotation marks, so that every reader of YAML takes it for a whole number or for a truth. */
export interface YamlBare {
  bare: string
}

/** What is printed: a text, a bare word, keys with their values, or a list: of nothing, or of items. */
export type YamlPrintable = string | YamlBare | YamlKeys | { items: readonly YamlItem[] }

/**
 * Why nothing is printed. `notPrinted`: something that is no text, no keys and no list. `listOfTexts`: an item
 * of a list is a text. `listInList`: an item of a list is a list. `itemValue`: a value of an item is no text.
 * `bare`: a bare word that is no whole number and neither true nor false. `emptyMapping`: keys, or an item,
 * with no entry. `key`: the reader would not read the key back as that key.
 * `keyTwice`: the key stands twice at its level. `text`: no form says the text so that it reads back. `deep`:
 * more levels than the reader reads.
 */
export type YamlPrintRefused = 'notPrinted' | 'listOfTexts' | 'listInList' | 'itemValue' | 'bare' | 'emptyMapping' | 'key' | 'keyTwice' | 'text' | 'deep'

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

/** The one form of a bare word: true, false, or a whole number in digits alone with no leading nought, which every reader holds without loss. */
const BARE = /^(?:true|false|0|[1-9][0-9]{0,14})$/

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

/** The lines of a list whose items are keys with texts, `depth` levels in: a dash before the first key of an item, its other keys under that key. */
function itemsOf(items: readonly unknown[], depth: number, at: readonly string[], lines: string[], limits: YamlLimits): Refused | null {
  // The reader counts the list as one level and the keys of its items as one more.
  if (depth + 1 >= limits.depth) return { refused: 'deep', at: [...at] }
  for (const [nth, item] of items.entries()) {
    const numbered = [...at, String(nth)]
    if (typeof item === 'string') return { refused: 'listOfTexts', at: numbered }
    if (isList(item)) return { refused: 'listInList', at: numbered }
    if (!isObject(item) || !Array.isArray(item.entries)) return { refused: 'notPrinted', at: numbered }
    if (item.entries.length === 0) return { refused: 'emptyMapping', at: numbered }
    const seen = new Set<string>()
    for (const [first, entry] of (item.entries as readonly unknown[]).entries()) {
      const one = entryOf(entry, seen, numbered)
      if ('refused' in one) return one
      if (typeof one.value !== 'string') return { refused: 'itemValue', at: one.here }
      const written = textWritten(one.value)
      if (written === undefined) return { refused: 'text', at: one.here }
      lines.push(`${INDENT.repeat(depth)}${first === 0 ? '- ' : INDENT}${one.key}: ${written}`)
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
    if (typeof value === 'string') {
      const written = textWritten(value)
      if (written === undefined) return { refused: 'text', at: here }
      lines.push(`${line} ${written}`)
    } else if (isObject(value) && Object.hasOwn(value, 'bare')) {
      if (typeof value.bare !== 'string' || !BARE.test(value.bare)) return { refused: 'bare', at: here }
      lines.push(`${line} ${value.bare}`)
    } else if (isList(value)) {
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
