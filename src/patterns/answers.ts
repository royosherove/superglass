import { refusals } from './words'
import type { Answer, Answers, Pattern, Question, Refused } from './types'

/**
 * The answers to a pattern's questions as a door or the page hands them over, read as untrusted: the usual
 * answers are filled in, and anything that is not offered is refused in a sentence that names what is.
 */

/** Whatever asks questions: a pattern, or a part laid alone, which asks the ones that shape it. */
export type Asking = Pick<Pattern, 'name' | 'questions'>

/** The usual answer to every question of a pattern: what a room sees before anyone answers. */
export function usualAnswers(pattern: Asking): Answers {
  return Object.fromEntries(pattern.questions.map((question) => [question.id, question.usual]))
}

/** A number as a door hands it over: a number, or the digits of one (a command line knows only text). */
function numberOf(given: unknown): number | null {
  if (typeof given === 'number') return given
  return typeof given === 'string' && /^-?\d+(\.\d+)?$/.test(given.trim()) ? Number(given) : null
}

/** Several choices as a door hands them over: a list, or their ids with commas between ("none" and "" for none). */
function severalOf(given: unknown): unknown[] | null {
  if (Array.isArray(given)) return given
  if (typeof given !== 'string') return null
  const text = given.trim()
  return text === '' || text === 'none' ? [] : text.split(',').map((one) => one.trim())
}

/** One answer as its question offers it; null when it is not offered. */
function readAnswer(question: Question, given: unknown): Answer | null {
  if (question.kind === 'number') {
    const value = numberOf(given)
    const onStep = value !== null && Number.isInteger((value - question.least) / question.step)
    return value !== null && value >= question.least && value <= question.most && onStep ? value : null
  }
  const offered = (id: unknown): id is string => question.choices.some((choice) => choice.id === id)
  if (question.kind === 'one') return offered(given) ? given : null
  const several = severalOf(given)
  if (several === null || !several.every(offered) || new Set(several).size !== several.length) return null
  // In the order the question lists them, whatever order they were given in: the same answers, the same drawing.
  return question.choices.map((choice) => choice.id).filter((id) => several.includes(id))
}

export function isRefused(read: object): read is Refused {
  return 'refused' in read
}

/** The answers a pattern is made with: the given ones as offered, the usual ones for the rest; or the refusal. */
export function readAnswers(pattern: Asking, given: Readonly<Record<string, unknown>> = {}): Answers | Refused {
  const unknown = Object.keys(given).find((id) => !pattern.questions.some((question) => question.id === id))
  if (unknown !== undefined) return { refused: refusals.notAQuestion(pattern, unknown) }
  const answers: Record<string, Answer> = {}
  for (const question of pattern.questions) {
    if (given[question.id] === undefined) {
      answers[question.id] = question.usual
      continue
    }
    const answer = readAnswer(question, given[question.id])
    if (answer === null) return { refused: refusals.notOffered(question) }
    answers[question.id] = answer
  }
  return answers
}
