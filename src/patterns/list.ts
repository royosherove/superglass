import { PARTS, PATTERNS, REFERENCES } from './registry'
import { offered, WHERE_PATTERNS } from './words'
import type { Part, Pattern, Question, Reference } from './types'

/**
 * What every door lists: each pattern with its questions and its parts, each reference factory that ships, every
 * row marked with what it is and where a person finds it. Plain data: a door hands it over as it is.
 */

/** A question without what only a maker reads: what is asked, what may be answered, the usual answer. */
type QuestionRow = Omit<Question, 'says' | 'shapes' | 'choices'> & { offered: string; choices?: Array<{ id: string; name: string; hint?: string }> }

/** A part as a block is listed: its sentence, the words a person finds it by, the questions that shape it. */
type PartRow = Pick<Part, 'id' | 'name' | 'about' | 'words' | 'questions'>

export interface PatternRow {
  kind: 'pattern'
  where: string
  id: string
  name: string
  about: string
  questions: QuestionRow[]
  parts: PartRow[]
}

export type ReferenceRow = { kind: 'reference'; where: string } & Omit<Reference, 'document'>

function questionRow(question: Question): QuestionRow {
  const { id, ask, hint, kind, usual } = question
  const asked = { id, ask, ...(hint !== undefined ? { hint } : {}), kind, usual, offered: offered(question) }
  if (question.kind === 'number') return { ...asked, least: question.least, most: question.most, step: question.step, unit: question.unit } as QuestionRow
  return { ...asked, choices: question.choices.map((choice) => ({ id: choice.id, name: choice.name, ...(choice.hint !== undefined ? { hint: choice.hint } : {}) })) } as QuestionRow
}

const partRow = ({ id, name, about, words, questions }: Part): PartRow => ({ id, name, about, words, questions })

/** The parts a pattern lays, in its order. */
export const partsOf = (pattern: Pattern): Part[] => pattern.parts.flatMap((id) => PARTS.filter((part) => part.id === id))

export function patternRow(pattern: Pattern): PatternRow {
  return { kind: 'pattern', where: WHERE_PATTERNS, id: pattern.id, name: pattern.name, about: pattern.about, questions: pattern.questions.map(questionRow), parts: partsOf(pattern).map(partRow) }
}

function referenceRow(reference: Reference): ReferenceRow {
  const { document: _drawing, ...signed } = reference as Reference & { document?: unknown }
  return { kind: 'reference', where: WHERE_PATTERNS, ...signed }
}

/** Every row a door lists: the patterns, then the reference factories that ship. */
export function listed(): Array<PatternRow | ReferenceRow> {
  return [...PATTERNS.map(patternRow), ...REFERENCES.map(referenceRow)]
}
