import { startDiagram } from '../samples/builder'
import { DAY } from '../samples/factory/kit'
import { background } from '../samples/palette'
import { BANDS } from './bands'
import { PARTS } from './parts'
import { layRow, onlyWhatDiffers } from './row'
import { startStreet } from './street'
import { THE_WEEK } from './words'
import type { Answers, Pattern, Question } from './types'

/**
 * The first pattern, from what the repository knows and nothing else: a ticket is written into a change by
 * coding agents, checked, reviewed and let into production. Its usual figures are the catalogue's.
 */

const NAME = 'Ticket to production'

/** The five days of a working week, Monday morning to Saturday morning. */
const WEEK = 5 * DAY

/** Where the people of `reviewers` stand: at the review unless an agent reviews every change, and at the gate where there is one. */
const peopleReview = (answers: Answers): boolean => answers.review !== 'agent'
const peopleApprove = (answers: Answers): boolean => answers.release === 'gate'
/** "review and approve", or the one of the two that people do in this drawing. */
const peopleDo = (answers: Answers): string => [...(peopleReview(answers) ? ['review'] : []), ...(peopleApprove(answers) ? ['approve'] : [])].join(' and ')

const QUESTIONS: readonly Question[] = [
  { id: 'work', ask: 'How much work arrives in a working day?', kind: 'number', usual: 40, least: 5, most: 400, step: 5, unit: 'tickets a day', says: (value) => `${value} tickets a day` },
  {
    id: 'review',
    ask: 'Who reviews a change?',
    kind: 'one',
    usual: 'agent-first',
    choices: [
      { id: 'person', name: 'A person', says: 'a person reviews every change' },
      { id: 'agent', name: 'An agent', says: 'an agent reviews every change' },
      { id: 'agent-first', name: 'An agent first, a person for the rest', hint: 'A router sends the risky changes to a person.', says: 'an agent reviews first and a person the risky ones' },
    ],
  },
  {
    id: 'reviewers',
    ask: 'How many people review?',
    hint: 'As many stand at the release gate.',
    kind: 'number',
    usual: 3,
    least: 1,
    most: 6,
    step: 1,
    unit: 'people',
    says: (value, answers) => `${value} ${value === 1 ? 'person' : 'people'} to ${peopleDo(answers)}`,
    shapes: (answers) => peopleReview(answers) || peopleApprove(answers),
  },
  {
    id: 'release',
    ask: 'Who lets a change into production?',
    kind: 'one',
    usual: 'gate',
    choices: [
      { id: 'gate', name: 'A person at a gate', says: 'a person lets a change into production' },
      { id: 'pipeline', name: 'The pipeline alone', says: 'the pipeline alone lets a change into production' },
    ],
  },
]

/** The part that the question `release` takes out: it is the pattern's question, and stands in no part's own. */
const GATE = 'release-gate'

export const ticketToProduction: Pattern = {
  id: 'ticket-to-production',
  name: NAME,
  about: 'A ticket is written into a change by coding agents, checked, reviewed and let into production.',
  questions: QUESTIONS,
  parts: PARTS.map((part) => part.id),
  make(answers: Answers, theme?: string) {
    const d = startDiagram(NAME, { background: background('blueprint'), shapeTheme: theme })
    const street = startStreet(BANDS)
    const { steps } = layRow(street, PARTS.filter((part) => part.id !== GATE || answers.release === 'gate'), answers)
    street.draw(d)
    // A working week on the clock: one day is too short for the scorecard to tell a line that grows from a busy
    // afternoon (measured). Each of its five days brings what the answer says.
    d.scenario('week', { name: THE_WEEK.name, about: THE_WEEK.about, starts: [{ at: 'tickets', label: THE_WEEK.lead }], load: 'stream', clock: { lasts: WEEK }, steps })
    return onlyWhatDiffers(d.build())
  },
}
