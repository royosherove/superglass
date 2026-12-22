import { TECH } from '../name.mjs'

/**
 * The marks by which a file says inside what it is, made of the technical word of the declaration. Some are a
 * value: the "format" of a drawing, a run, a recording, an extension, a pack's small file and a note of where a
 * pack came from, and the "madeBy" of a starter's mark. The others are a key: the one under which a shape's parts say
 * their form, a pattern's reference and a copied fragment say what they are, a recorded request holds what a
 * connection resolved, and a kept chat's head says its version. A mark is read under today's word and under
 * every earlier one, and is written as the declaration says. No other module asks which words a mark is read
 * with.
 */

/** The kinds of mark inside a file that follow the technical word. */
export type MarkKind = 'drawing' | 'run' | 'recording' | 'parts' | 'extension' | 'pack' | 'origin' | 'reference' | 'fragment' | 'resolved' | 'chat' | 'starter'

/** What each kind adds behind the word. A drawing's "format" is the word alone, and so is each key but a chat's. */
const TAILS: Record<MarkKind, string> = {
  drawing: '',
  run: '-run',
  recording: '-recording',
  parts: '',
  extension: '-extension',
  pack: '-pack',
  origin: '-pack-origin',
  reference: '',
  fragment: '',
  resolved: '',
  chat: 'Chat',
  starter: ' scaffold',
}

/** A mark as a pattern needs it. No mark of today holds such a character: the pattern stays right if one ever does. */
const escaped = (mark: string): string => mark.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')

/** The mark of a kind as it is written. */
export function markWritten(kind: MarkKind): string {
  return `${TECH.fileMark.written}${TAILS[kind]}`
}

/** Every mark of a kind that is read, today's word first. */
export function marksRead(kind: MarkKind): string[] {
  return TECH.fileMark.read.map((word) => `${word}${TAILS[kind]}`)
}

/** Whether a value is a mark of a kind, to the letter. */
export function isMark(kind: MarkKind, value: unknown): boolean {
  return typeof value === 'string' && marksRead(kind).includes(value)
}

/**
 * The key under which an object carries the mark of a kind: the one mark that it holds as a key of its own.
 * Nothing for what is no object, and for an object that holds none of the marks or more than one of them.
 */
export function markKey(kind: MarkKind, holder: unknown): string | undefined {
  if (typeof holder !== 'object' || holder === null) return undefined
  const held = marksRead(kind).filter((mark) => Object.hasOwn(holder, mark))
  return held.length === 1 ? held[0] : undefined
}

/** The marks of a kind as one group of a pattern that captures nothing: for a teller that looks into a text before it is parsed. */
export function marksPattern(kind: MarkKind): string {
  return `(?:${marksRead(kind).map(escaped).join('|')})`
}
