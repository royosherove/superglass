import { cutTo, oneLine } from '../../model/line'
import { formatCount } from '../words'

/**
 * A name of a trace is data: compared whole, kept as one line and cut, never markup and never a key of a plain
 * object (docs/traces.md). The helpers every step of this folder shares, and the folder's own hash.
 */

// A text as one line, and a text cut to a bound, live in a leaf of the model (line.ts); they are handed on here for this folder.
export { cutTo, oneLine }

/**
 * A name as it is KEPT: one line, and cut so that it is `limit` characters IN ALL, its true length among them:
 * "ABCDEFGHIJKLMNOPQRSTUVWX… (10,000 characters)". What is compared is the whole name (`foldName`), never this.
 */
export function keepName(raw: string, limit: number): string {
  const line = oneLine(raw)
  if (line.length <= limit) return line
  const tail = `… (${formatCount(line.length)} characters)`
  return `${cutTo(line, limit - tail.length).trimEnd()}${tail}`
}

/**
 * What tells a name that was CUT from every other: this folder's hash of the whole name as one line; '' for a
 * name that is kept whole. Two long names that begin alike and are as long are kept alike ("xxx… (220
 * characters)"), and are still two names: each is a row of its own, compared whole.
 */
export function cutMark(raw: string, limit: number): string {
  const line = oneLine(raw)
  return line.length <= limit ? '' : hashText(line)
}

/** The note of its true length that a cut name ends with. */
const LENGTH_NOTE = /… \([0-9][0-9,]* characters\)$/

/**
 * A name that is KEPT, made to fit into less room (a label that also carries an id): cut again in its own text,
 * never through the note of its true length, which stays readable at its end. A name that was whole until now
 * gets its note here.
 */
export function refitName(kept: string, limit: number): string {
  if (kept.length <= limit) return kept
  const note = LENGTH_NOTE.exec(kept)
  const head = note ? kept.slice(0, note.index) : kept
  const tail = note ? note[0] : `… (${formatCount(kept.length)} characters)`
  return `${cutTo(head, limit - tail.length).trimEnd()}${tail}`
}

/**
 * A name as it is COMPARED: lower case, every run of characters that are neither letters nor digits one space,
 * trimmed ("billing-agent" is "Billing agent"), and a first word "amazon" or "aws" left off ("DynamoDB" is the
 * shape "Amazon DynamoDB": a new AWS shape starts with its vendor word).
 */
export function foldName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^(?:amazon|aws) (?=.)/, '')
}

/** This folder's own hash of a text (53 bits, as eleven characters at most that are safe in an id). The same text, the same hash; it guards nothing. */
export function hashText(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/** Whether a value is an object that is no list: what a file's JSON calls an object. */
export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A property a parsed object has of its own, whatever its name ("__proto__" too): never one every object has. */
export function own(value: unknown, key: string): unknown {
  return isObject(value) && Object.prototype.hasOwnProperty.call(value, key) ? value[key] : undefined
}
