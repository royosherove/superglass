import { startDiagram } from '../samples/builder'
import { background } from '../samples/palette'
import { isRefused, readAnswers } from './answers'
import { BANDS } from './bands'
import { PARTS, PATTERNS } from './registry'
import { layRow, onlyWhatDiffers } from './row'
import { startStreet } from './street'
import { blockStory, refusals } from './words'
import type { Answers, Block, Joints, Part, Question, Refused } from './types'

/**
 * A part laid alone: a document of its own with a scenario of its steps. That document IS a block, and whoever
 * lands it is handed its ways and guesses none.
 */

/** The questions that shape a part, as the first pattern that lays the part asks them. */
function questionsOf(part: Part): Question[] {
  const asked = PATTERNS.find((pattern) => pattern.parts.includes(part.id))?.questions ?? []
  return asked.filter((question) => part.questions.includes(question.id))
}

/** The id the examples' builder gives the shape of a key in a main diagram (`builder.ts`: `n_<key>`). */
const shapeId = (key: string): string => `n_${key}`

/** The joints of a part by the ids of its document. A way back still names a part: it is open until the block lands. */
function byIds(ways: Joints): Joints {
  return {
    ...(ways.in !== undefined ? { in: shapeId(ways.in) } : {}),
    outs: ways.outs.map((out) => ({ ...out, from: shapeId(out.from) })),
    backs: ways.backs.map((back) => ({ ...back, from: shapeId(back.from) })),
    ...(ways.uses !== undefined ? { uses: ways.uses.map(shapeId) } : {}),
  }
}

export function blockDocument(partId: string, given?: Answers, theme?: string): Block | Refused {
  const part = PARTS.find((one) => one.id === partId)
  if (!part) return { refused: refusals.noPart(partId, PARTS) }
  const answers = readAnswers({ name: part.name, questions: questionsOf(part) }, given)
  if (isRefused(answers)) return answers
  const d = startDiagram(part.name, { background: background('blueprint'), shapeTheme: theme })
  const street = startStreet(BANDS)
  const { laid, steps } = layRow(street, [part], answers)
  street.draw(d)
  d.scenario('block', { ...blockStory(part.name), steps })
  return { doc: onlyWhatDiffers(d.build()), ways: byIds(laid[0].ways) }
}
