import { isRefused, readAnswers } from '../../patterns/answers'
import type { Answer, Answers, Pattern, Question } from '../../patterns/types'

/**
 * The questions of a pattern as rows of a form. Pure, and it keeps nothing: the answers come in, the rows go
 * out, and a key or a press hands back new answers. What may be answered is asked of the model's one reader
 * (`readAnswers`), so a row is refused in that reader's own sentence and no limit is written here.
 */

/** One thing a row offers. */
export interface RowChoice {
  id: string
  name: string
  hint?: string
}

interface AnyRow {
  id: string
  /** The question, as the row's label. */
  ask: string
  hint?: string
  /** False while the other answers leave this one nothing to shape: the row is greyed. */
  shapes: boolean
  /** Why the answer in the row is not offered, in the reader's words. */
  refused?: string
}

export interface NumberRow extends AnyRow {
  kind: 'number'
  /** Null where the answer is no number at all. */
  value: number | null
  least: number
  most: number
  step: number
  unit: string
}

export interface OneRow extends AnyRow {
  kind: 'one'
  value: string
  choices: readonly RowChoice[]
  /** Side by side while they are few; a list to open for more. */
  as: 'segmented' | 'select'
}

export interface SeveralRow extends AnyRow {
  kind: 'several'
  value: readonly string[]
  choices: readonly RowChoice[]
}

export type Row = NumberRow | OneRow | SeveralRow

/** How many choices still stand side by side. */
const MOST_SIDE_BY_SIDE = 3

/** Why this one answer is not offered; undefined where it is. */
function refusalOf(pattern: Pattern, question: Question, given: Answers): string | undefined {
  const read = readAnswers(pattern, { [question.id]: given[question.id] })
  return isRefused(read) ? read.refused : undefined
}

/** The answers with the usual one in place of each that is not offered: what the questions that are answered right shape. */
function offeredAnswers(pattern: Pattern, given: Answers): Answers {
  const kept = pattern.questions.filter((question) => refusalOf(pattern, question, given) === undefined)
  return readAnswers(pattern, Object.fromEntries(kept.map((question) => [question.id, given[question.id]]))) as Answers
}

function rowOf(question: Question, answer: Answer | undefined, common: AnyRow): Row {
  if (question.kind === 'number') {
    const { least, most, step, unit } = question
    return { ...common, kind: 'number', value: typeof answer === 'number' ? answer : null, least, most, step, unit }
  }
  const choices = question.choices.map(({ id, name, hint }) => ({ id, name, ...(hint ? { hint } : {}) }))
  if (question.kind === 'several') return { ...common, kind: 'several', value: Array.isArray(answer) ? answer : [], choices }
  return { ...common, kind: 'one', value: typeof answer === 'string' ? answer : '', choices, as: choices.length <= MOST_SIDE_BY_SIDE ? 'segmented' : 'select' }
}

/** The rows of a pattern's questions, in the pattern's order, as these answers fill them. */
export function rowsOf(pattern: Pattern, given: Answers): Row[] {
  const offered = offeredAnswers(pattern, given)
  return pattern.questions.map((question) => {
    const refused = refusalOf(pattern, question, given)
    const common: AnyRow = { id: question.id, ask: question.ask, shapes: question.shapes?.(offered) ?? true, ...(question.hint ? { hint: question.hint } : {}), ...(refused ? { refused } : {}) }
    return rowOf(question, given[question.id], common)
  })
}

/** The answers with one question answered anew. */
export function withAnswer(given: Answers, id: string, answer: Answer): Answers {
  return { ...given, [id]: answer }
}

/** The answers with one choice of a question that takes several ticked or not, in the order the row lists them. */
export function withTick(given: Answers, row: SeveralRow, choice: string, ticked: boolean): Answers {
  const chosen = row.choices.map((one) => one.id).filter((id) => (id === choice ? ticked : row.value.includes(id)))
  return withAnswer(given, row.id, chosen)
}

/** What typing in a number's field answers at once: the number, where only its digits are typed so far. */
export function typedNumber(text: string): number | null {
  return /^\d+$/.test(text.trim()) ? Number(text) : null
}

/**
 * Whether an arrow key in a number's field leaves the number between its least and its most (Shift steps ten
 * times as far, as the field does): a step that would leave them is not taken.
 */
export function arrowStays(row: NumberRow, key: 'ArrowUp' | 'ArrowDown', tenfold: boolean): boolean {
  if (row.value === null) return false
  const next = row.value + (key === 'ArrowUp' ? 1 : -1) * row.step * (tenfold ? 10 : 1)
  return next >= row.least && next <= row.most
}

/** Why "Make the drawing" would make nothing of these answers, in the reader's words; null where it would. */
export function refusalOfAll(pattern: Pattern, given: Answers): string | null {
  const read = readAnswers(pattern, given)
  return isRefused(read) ? read.refused : null
}
