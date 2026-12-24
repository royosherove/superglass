import { handOff, MINUTE } from '../samples/factory/kit'
import { everyFor } from './parts'
import { MAIL_TOLD } from './words'
import type { Answers, Part } from './types'

/**
 * The parts of a mailbox whose mail is answered, each of concepts of the catalogue with the figures of the
 * example "Every email, filtered, answered": no figure here is anybody's guess. As every part does, each lays
 * its shapes on the street and says how it joins.
 */

/** What the filter keeps, by the answer: the share that its concept says, and the share of the example's what-if. */
export const KEEPS = {
  'three-in-ten': { kept: 0.3, dropped: 0.7 },
  half: { kept: 0.5, dropped: 0.5 },
} as const

/** The answer that gathers the mail: twenty mails, or what an hour brings, go on as one. */
export const IN_BATCHES = 'twenty'
const inBatches = (answers: Answers): boolean => answers.batches === IN_BATCHES

const people = (answers: Answers): number => answers.approvers as number

const mailbox: Part = {
  id: 'mailbox',
  name: 'Mailbox',
  about: 'Mail arrives in a watched mailbox, and a listener turns each mail into a signal.',
  words: ['mailbox', 'mail arrives', 'email', 'listener'],
  questions: ['mail'],
  startsWork: true,
  lay(street, answers) {
    // Evenly, so that a working day brings exactly its count.
    street.stop('agents', 'mailbox', { concept: 'event-stream', label: 'Mailbox', factory: { varies: 0, every: everyFor(answers.mail as number) } })
    street.stop('agents', 'listener', { concept: 'listener' })
    street.join('mailbox', 'listener', handOff)
    return {
      outs: [{ from: 'listener' }],
      backs: [],
      steps: [
        { ...MAIL_TOLD.mail, at: 'mailbox' },
        { ...MAIL_TOLD.signal, hop: 'mailbox_to_listener' },
      ],
    }
  },
}

const mailFilter: Part = {
  id: 'mail-filter',
  name: 'Mail filter',
  about: 'A rule in code keeps a part of the mail; what it drops ends there and is counted.',
  words: ['mail filter', 'filter', 'rule in code', 'keep or drop'],
  questions: ['kept'],
  lay(street, answers) {
    street.stop('agents', 'filter', { concept: 'filter', factory: { outcomes: KEEPS[answers.kept as keyof typeof KEEPS] } })
    return { in: 'filter', outs: [{ from: 'filter', on: 'kept' }], backs: [], steps: [{ ...MAIL_TOLD.filter, at: 'filter' }] }
  },
}

const mailBatch: Part = {
  id: 'mail-batch',
  name: 'Mail batch',
  about: 'Twenty mails, or what an hour brings, go on to the agent as one run with one approval.',
  words: ['mail batch', 'batch', 'in batches', 'gather mail'],
  questions: [],
  lay(street) {
    // What its concept says by itself is the example's what-if: twenty mails, or what an hour brings.
    street.stop('agents', 'batch', { concept: 'batch' })
    return { in: 'batch', outs: [{ from: 'batch' }], backs: [], steps: [{ ...MAIL_TOLD.batch, at: 'batch' }] }
  },
}

/** The part that the question `batches` takes out: it is the pattern's question, and stands in no part's own. */
export const BATCH = mailBatch.id

const emailAgent: Part = {
  id: 'email-agent',
  name: 'Email agent',
  about: 'An email agent drafts a reply to each mail that is kept.',
  words: ['email agent', 'draft a reply', 'answer mail'],
  questions: ['batches'],
  lay(street, answers) {
    // A reply is a small job: four agents at once, two minutes each.
    street.stop('agents', 'email_agent', { concept: 'ephemeral-agent', label: 'Email agent', factory: { workers: 4, takes: 2 * MINUTE, tokens: 20_000, cost: 0.3 } })
    return { in: 'email_agent', outs: [{ from: 'email_agent' }], backs: [], steps: [{ ...(inBatches(answers) ? MAIL_TOLD.draftOfBatch : MAIL_TOLD.draft), at: 'email_agent' }] }
  },
}

const replyApproval: Part = {
  id: 'reply-approval',
  name: 'Reply approval',
  about: 'A person reads each draft and approves it or changes it, and the work ends there.',
  words: ['reply approval', 'approve a reply', 'account owner', 'a person approves'],
  questions: ['approvers'],
  lay(street, answers) {
    // The account owner approves a reply or changes it themself: either way the work ends with them.
    street.stop('people', 'account_owner', { concept: 'human-in-the-loop', label: people(answers) === 1 ? 'Account owner' : 'Account owners', factory: { workers: people(answers), takes: 2 * MINUTE, outcomes: { approved: 0.85, changed: 0.15 } } })
    return { in: 'account_owner', outs: [], backs: [], steps: [{ ...MAIL_TOLD.approval, at: 'account_owner' }] }
  },
}

/** The parts of the mailbox, in the order a mail meets them: each is a block when it is laid alone. */
export const MAIL_PARTS: readonly Part[] = [mailbox, mailFilter, mailBatch, emailAgent, replyApproval]
