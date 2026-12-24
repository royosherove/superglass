import { YAML_LIMITS } from './limits'
import type { YamlLimits } from './limits'
import { isPlainKey, writtenAs } from './patch'

/**
 * The app's own printer of YAML: a counted part of what the reader reads. A text, keys with their values in
 * their order, and a list of nothing; whatever else is handed is refused by its name. A text is printed in the
 * one form of quotation marks that a patch writes, so the reader reads back that very text.
 */

/** Keys with their values, in the order in which they are printed: pairs, never an object, so a key may be any word. */
export interface YamlKeys {
  entries: ReadonlyArray<readonly [key: string, value: YamlPrintable]>
}

/** What is printed: a text, keys with their values, or a list of nothing. */
export type YamlPrintable = string | YamlKeys | { items: readonly [] }

/**
 * Why nothing is printed. `notPrinted`: something that is no text, no keys and no list. `listWithItems`: a list
 * that holds something. `emptyMapping`: keys with no entry. `key`: the reader would not read the key back as
 * that key. `keyTwice`: the key stands twice at its level. `text`: no form says the text so that it reads back.
 * `deep`: more levels than the reader reads.
 */
export type YamlPrintRefused = 'notPrinted' | 'listWithItems' | 'emptyMapping' | 'key' | 'keyTwice' | 'text' | 'deep'

/** The printed text, each key on a line of its own; or what was refused, with the keys that lead to it from the top. */
export type YamlPrinted = { text: string } | { refused: YamlPrintRefused; at: string[] }

type Refused = Extract<YamlPrinted, { refused: unknown }>

const INDENT = '  '

/** The form of a text that no reader of YAML takes for a number, a mark or a second key: a word that begins with a letter, with single blanks between its parts. */
const WORDS = /^[A-Za-z](?:[A-Za-z0-9_./-]| (?=[A-Za-z0-9]))*$/

/** The words that some reader of YAML takes for true, for false or for nothing. */
const OF_ANOTHER_KIND: ReadonlySet<string> = new Set(['y', 'yes', 'n', 'no', 'true', 'false', 'on', 'off', 'null'])

/** Whether a text may stand without quotation marks: every reader then reads it as that text. */
const staysAText = (text: string): boolean => WORDS.test(text) && !text.includes('---') && !OF_ANOTHER_KIND.has(text.toLowerCase())

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/** The lines of keys with their values, `depth` levels in; what is refused is answered, and nothing more is printed. */
function linesOf(keys: unknown, depth: number, at: readonly string[], lines: string[], limits: YamlLimits): Refused | null {
  if (!isObject(keys) || !Array.isArray(keys.entries)) return { refused: 'notPrinted', at: [...at] }
  if (keys.entries.length === 0) return { refused: 'emptyMapping', at: [...at] }
  if (depth >= limits.depth) return { refused: 'deep', at: [...at] }
  const seen = new Set<string>()
  for (const entry of keys.entries as readonly unknown[]) {
    if (!Array.isArray(entry) || typeof entry[0] !== 'string') return { refused: 'notPrinted', at: [...at] }
    const [key, value] = entry as [string, unknown]
    const here = [...at, key]
    if (!isPlainKey(key)) return { refused: 'key', at: here }
    if (seen.has(key)) return { refused: 'keyTwice', at: here }
    seen.add(key)
    const line = `${INDENT.repeat(depth)}${key}:`
    if (typeof value === 'string') {
      const as = writtenAs(value, staysAText(value) ? undefined : '"', false)
      if (as === undefined) return { refused: 'text', at: here }
      lines.push(`${line} ${as.written}`)
    } else if (isObject(value) && Array.isArray(value.items)) {
      if (value.items.length > 0) return { refused: 'listWithItems', at: here }
      lines.push(`${line} []`)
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
