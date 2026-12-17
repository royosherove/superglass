import { IMPORT_LIMITS } from '../limits'
import type { Refused } from '../result'

/**
 * A value that is cut out of a JSON before it is parsed, by the key that it stands under. `depth`: only a key
 * with that many objects and lists open round it (1: a key of the top object). `over`: only a value that holds
 * more lists than that. A cut value is read as null.
 */
export type JsonCut = { key: string; depth?: number; over?: number }

const QUOTE = 0x22
const BACKSLASH = 0x5c
const COLON = 0x3a
const BRACE = 0x7b
const BRACE_CLOSED = 0x7d
const BRACKET = 0x5b
const BRACKET_CLOSED = 0x5d

const NULL = new TextEncoder().encode('null')
const DAMAGED = { refused: { kind: 'damaged' } } as const

const opens = (byte: number): boolean => byte === BRACE || byte === BRACKET
const closes = (byte: number): boolean => byte === BRACE_CLOSED || byte === BRACKET_CLOSED
const isBlank = (byte: number): boolean => byte === 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d

/** The first place from `at` on that holds no blank. */
function pastBlanks(json: Uint8Array, at: number): number {
  while (at < json.length && isBlank(json[at])) at++
  return at
}

/** The place after the string that opens at `at`; -1 where it never closes. */
function pastText(json: Uint8Array, at: number): number {
  for (let next = at + 1; next < json.length; next++) {
    if (json[next] === BACKSLASH) next++
    else if (json[next] === QUOTE) return next + 1
  }
  return -1
}

/** What one list or object weighs: where it ends, its brackets, the lists inside it, and how deep it opens (1: itself alone). */
interface Weighed {
  end: number
  opened: number
  lists: number
  deepest: number
}

/** Steps once over the list or object that opens at `at`, strings stepped over. Null where it never closes. */
function weighed(json: Uint8Array, at: number): Weighed | null {
  let depth = 0
  const found = { opened: 0, lists: 0, deepest: 0 }
  for (let next = at; next >= 0 && next < json.length; next++) {
    const byte = json[next]
    if (byte === QUOTE) next = pastText(json, next) - 1
    else if (opens(byte)) {
      found.opened++
      if (byte === BRACKET && depth > 0) found.lists++
      found.deepest = Math.max(found.deepest, ++depth)
    } else if (closes(byte) && --depth === 0) return { end: next + 1, ...found }
  }
  return null
}

/** The value that a string names as a key: where it begins, or -1 where the string is no key (no colon follows it). */
function valueOfKey(json: Uint8Array, afterKey: number): number {
  const colon = pastBlanks(json, afterKey)
  return json[colon] === COLON ? pastBlanks(json, colon + 1) : -1
}

/** Whether the bytes from `from` to `to` are these letters. A key that is written with an escape is not: its value then counts like any other. */
function spells(json: Uint8Array, from: number, to: number, letters: Uint8Array): boolean {
  return to - from === letters.length && letters.every((letter, at) => json[from + at] === letter)
}

/**
 * The bytes of a JSON that are parsed: all but the values that are cut, each of which is the word null. ONE walk
 * from the left that never begins again, strings stepped over, with no call of itself: a list or an object under
 * a key of `cuts` is stepped once, and where it stays, its brackets and its depth are added afterwards.
 */
function kept(json: Uint8Array, cuts: readonly JsonCut[]): { parts: Uint8Array[]; bytes: number } | { refused: Refused } {
  const keys = cuts.map((cut) => ({ ...cut, letters: new TextEncoder().encode(cut.key) }))
  const parts: Uint8Array[] = []
  let bytes = 0
  let from = 0
  const keepTo = (to: number): void => {
    parts.push(json.subarray(from, to))
    bytes += to - from
  }
  let depth = 0
  let opened = 0
  let at = 0
  while (at < json.length) {
    const byte = json[at]
    if (opens(byte)) {
      if (++depth > IMPORT_LIMITS.depth) return { refused: { kind: 'tooDeep' } }
      if (++opened > IMPORT_LIMITS.jsonBrackets) return { refused: { kind: 'tooManyValues' } }
    } else if (closes(byte)) {
      if (--depth < 0) return DAMAGED
    } else if (byte === QUOTE) {
      const end = pastText(json, at)
      if (end < 0) return DAMAGED
      const value = valueOfKey(json, end)
      const cut = value >= 0 && opens(json[value]) ? keys.find((key) => (key.depth ?? depth) === depth && spells(json, at + 1, end - 1, key.letters)) : undefined
      if (cut) {
        const weight = weighed(json, value)
        if (!weight) return DAMAGED
        if (cut.over === undefined || weight.lists > cut.over) {
          keepTo(value)
          parts.push(NULL)
          bytes += NULL.length
          from = weight.end
          // Every cut keeps its key and the word null: a file of cuts alone is past the bound long before its end.
          if (bytes > IMPORT_LIMITS.jsonParsedBytes) return { refused: { kind: 'tooLarge' } }
        } else {
          if (depth + weight.deepest > IMPORT_LIMITS.depth) return { refused: { kind: 'tooDeep' } }
          if ((opened += weight.opened) > IMPORT_LIMITS.jsonBrackets) return { refused: { kind: 'tooManyValues' } }
        }
        at = weight.end
      } else at = end
      continue
    }
    at++
  }
  if (depth !== 0) return DAMAGED
  keepTo(json.length)
  return { parts, bytes }
}

/** The parts as one run of bytes. */
function joined(parts: readonly Uint8Array[], bytes: number): Uint8Array {
  if (parts.length === 1) return parts[0]
  const whole = new Uint8Array(bytes)
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}

/**
 * The value of a JSON file of a stranger, read within bounds that are held BEFORE the language's parser is asked:
 * lists and objects open in one another (`tooDeep`), lists and objects in all (`tooManyValues`), and the bytes
 * that are left once the values of `cuts` are out (`tooLarge`). A cut value counts no bracket, no depth and no
 * byte. A list, an object or a string that never closes, and what the parser refuses, is `damaged`; bytes that
 * are no UTF-8 are `notText`.
 */
export function boundedJson(bytes: Uint8Array, cuts: readonly JsonCut[]): { value: unknown } | { refused: Refused } {
  const left = kept(bytes, cuts)
  if ('refused' in left) return left
  if (left.bytes > IMPORT_LIMITS.jsonParsedBytes) return { refused: { kind: 'tooLarge' } }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(joined(left.parts, left.bytes))
  } catch {
    return { refused: { kind: 'notText' } }
  }
  try {
    return { value: JSON.parse(text) }
  } catch {
    return DAMAGED
  }
}
