import { isRefused, readAnswers, usualAnswers } from '../../patterns/answers'
import type { Answers, Pattern } from '../../patterns/types'
import { browserKey, readItem, writeItem } from '../../store/browserMemory'

/**
 * The last answers a person gave to each pattern, kept in THIS BROWSER (its local storage): what its questions
 * open with the next time. The text may be from anywhere: it is read through the model's one reader, and
 * answers that are no longer offered give way to the usual ones.
 */

export const KEPT_KEY = browserKey('patterns.v1')

type Raw = Record<string, unknown>
const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)

function readText(text: string | null): Raw {
  if (text === null) return {}
  try {
    const parsed: unknown = JSON.parse(text)
    return isRaw(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

/** The answers the questions of `pattern` open with, from the kept text: the last ones given, else the usual ones. */
export function lastAnswersIn(text: string | null, pattern: Pattern): Answers {
  const last = readText(text)[pattern.id]
  const read = isRaw(last) ? readAnswers(pattern, last) : null
  return read && !isRefused(read) ? read : usualAnswers(pattern)
}

/** The kept text with the answers to one pattern written anew. */
export function keptWith(text: string | null, pattern: Pattern, answers: Answers): string {
  return JSON.stringify({ ...readText(text), [pattern.id]: answers })
}

/** A browser that refuses its storage (a private window) keeps nothing: the questions then open with the usual answers. */
export function lastAnswers(pattern: Pattern): Answers {
  return lastAnswersIn(readItem(KEPT_KEY), pattern)
}

export function keepAnswers(pattern: Pattern, answers: Answers): void {
  // Where the storage is full or switched off, the answers are still on the screen, and nothing else is lost.
  writeItem(KEPT_KEY, keptWith(readItem(KEPT_KEY), pattern, answers))
}
