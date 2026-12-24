import { startDiagram } from '../samples/builder'
import { HOUR } from '../samples/factory/kit'
import { background } from '../samples/palette'
import { BANDS } from './bands'
import { BATCH, IN_BATCHES, KEEPS, MAIL_PARTS } from './mailParts'
import { layRow, onlyWhatDiffers } from './row'
import { startStreet } from './street'
import { THE_DAY } from './words'
import type { Answers, Choice, Pattern, Question } from './types'

/**
 * The second pattern, from the example "Every email, filtered, answered" and nothing else: mail arrives, a rule
 * in code keeps a part of it, an agent drafts a reply to each mail that is kept and a person approves the reply
 * or changes it. Its usual figures are the example's.
 */

const NAME = 'Mailbox to reply'

/** The office hours of one working day: what the example's own clock lasts. */
const WORKING_DAY = 8 * HOUR

/** What the filter may keep, as a person reads each share and as the made drawing's sentence says it. */
const KEPT: Readonly<Record<keyof typeof KEEPS, Omit<Choice, 'id'>>> = {
  'three-in-ten': { name: 'Three in ten', says: 'the filter keeps three in ten' },
  half: { name: 'Half', says: 'the filter keeps half' },
}

const QUESTIONS: readonly Question[] = [
  { id: 'mail', ask: 'How much mail arrives in a working day?', kind: 'number', usual: 160, least: 20, most: 800, step: 20, unit: 'mails a day', says: (value) => `${value} mails a day` },
  { id: 'kept', ask: 'How much of it does the filter keep?', kind: 'one', usual: 'three-in-ten', choices: Object.entries(KEPT).map(([id, choice]) => ({ id, ...choice })) },
  {
    id: 'batches',
    ask: 'Does a mail go on alone or in a batch?',
    kind: 'one',
    usual: 'one-by-one',
    choices: [
      { id: 'one-by-one', name: 'One by one', says: 'each mail goes on by itself' },
      { id: IN_BATCHES, name: 'In batches of twenty', hint: 'Or what an hour brings, as one run.', says: 'twenty mails go on as one batch' },
    ],
  },
  { id: 'approvers', ask: 'How many people approve a reply?', kind: 'number', usual: 1, least: 1, most: 4, step: 1, unit: 'people', says: (value) => `${value} ${value === 1 ? 'person approves' : 'people approve'}` },
]

export const mailboxToReply: Pattern = {
  id: 'mailbox-to-reply',
  name: NAME,
  about: 'Mail is filtered by a rule in code, answered by an agent and approved by a person.',
  questions: QUESTIONS,
  parts: MAIL_PARTS.map((part) => part.id),
  make(answers: Answers, theme?: string) {
    const d = startDiagram(NAME, { background: background('blueprint'), shapeTheme: theme })
    const street = startStreet(BANDS)
    const { steps } = layRow(street, MAIL_PARTS.filter((part) => part.id !== BATCH || answers.batches === IN_BATCHES), answers)
    street.draw(d)
    d.scenario('day', { name: THE_DAY.name, about: THE_DAY.about, starts: [{ at: 'mailbox', label: THE_DAY.lead }], load: 'stream', clock: { lasts: WORKING_DAY }, steps })
    return onlyWhatDiffers(d.build())
  },
}
