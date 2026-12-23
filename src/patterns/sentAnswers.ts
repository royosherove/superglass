import { isRecord } from '../api/fields'
import { MOST_QUESTIONS } from './types'
import { refusals } from './words'

/**
 * The answers to a pattern's questions as a door is sent them, held to their bounds before a maker reads one:
 * how many there may be and how long each may be, read by the keys that were sent alone. What each answer may
 * say is the maker's (answers.ts).
 */

/** The most that "answers" holds: answers, the letters of an id or of a text (UTF-16 units), the texts of a list. */
export const SENT_MOST = { answers: MOST_QUESTIONS, letters: 80, chosen: 20 } as const

/** Answers by the id of the question, each as the reader of the maker takes one. */
export type AnswersSent = Record<string, number | string | string[]>

const isText = (given: unknown): given is string => typeof given === 'string' && given.length <= SENT_MOST.letters

const isAnswer = (given: unknown): boolean => typeof given === 'number' || isText(given) || (Array.isArray(given) && given.length <= SENT_MOST.chosen && given.every(isText))

/** Whether what was sent as "answers" keeps the bounds. */
export function isAnswersSent(given: unknown): given is AnswersSent {
  if (!isRecord(given)) return false
  const sent = Object.entries(given)
  return sent.length <= SENT_MOST.answers && sent.every(([id, answer]) => id.length <= SENT_MOST.letters && isAnswer(answer))
}

/** What a door answers where "answers" is no object of answers or is past a bound. */
export const sentBoundsSays = refusals.sentBounds(SENT_MOST)
