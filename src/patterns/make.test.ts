import { describe, expect, it } from 'vitest'
import { readAnswers } from './answers'
import type { Asking } from './answers'
import { makeFrom, whatChanged } from './make'
import { made } from './testing'
import { answerText, offered } from './words'
import type { Answers, Reference } from './types'

/** The one way in: what it says of what it made, and how it refuses. */

const PATTERN = 'ticket-to-production'

describe('makeFrom, of a pattern', () => {
  it('makes the usual drawing with no answer, and says it in one sentence with the answers as used', () => {
    const drawing = made({ pattern: PATTERN })
    expect(drawing.says).toBe('Made “Ticket to production”: 40 tickets a day, an agent reviews first and a person the risky ones, 3 people to review and approve, a person lets a change into production.')
    expect(drawing.answers).toEqual({ work: 40, review: 'agent-first', reviewers: 3, release: 'gate' })
    expect(drawing.doc.name).toBe('Ticket to production')
    expect(drawing.pattern).toBe(PATTERN)
  })

  it('leaves the people out of the sentence when no person reviews or approves', () => {
    expect(made({ pattern: PATTERN, answers: { review: 'agent', release: 'pipeline', reviewers: 3 } }).says).toBe('Made “Ticket to production”: 40 tickets a day, an agent reviews every change, the pipeline alone lets a change into production.')
  })

  it('says what the people do by the shapes that stand: approve, review, or both', () => {
    const says = (answers: Answers): string => made({ pattern: PATTERN, answers }).says
    expect(says({ review: 'agent', reviewers: 1 })).toContain(', 1 person to approve, ')
    expect(says({ review: 'person', release: 'pipeline' })).toContain(', 3 people to review, ')
    expect(says({ review: 'person' })).toContain(', 3 people to review and approve, ')
  })

  it('moves a word of a connector off another one where the shapes of a theme bring the two together, and leaves the rest', () => {
    const moved = (theme: string): string[] => Object.values(made({ pattern: PATTERN, answers: { work: 5, review: 'person', reviewers: 2 } }, { theme }).doc.edges).flatMap(({ label, labelAlong }) => (labelAlong === undefined ? [] : [label]))
    expect({ slate: moved('slate'), classic: moved('classic') }).toEqual({ slate: ['passed'], classic: [] })
  })

  it('refuses a shape theme that is not there, with the themes that are', () => {
    expect(makeFrom({ pattern: PATTERN }, { theme: 'nonsense' })).toEqual({ refused: expect.stringMatching(/^There is no shape theme “nonsense”\. The shape themes are: .*classic.*\.$/) })
  })

  it('says in one sentence the figures its verdict stands on, from the drawing as it runs: what the people in it typically do', () => {
    expect(made({ pattern: PATTERN }).standsOn).toBe('It stands on what the people in it typically do: Developer, 1 at once, 10 min each; Reviewers, 3 at once, 20 min each, 20% sent back; Approval, 3 at once, 10 min each, 10% sent back.')
    expect(made({ pattern: PATTERN, answers: { reviewers: 1, release: 'pipeline' } }).standsOn).toContain('Reviewer, 1 at once, 20 min each, 20% sent back.')
  })

  it('names the drawing as it is asked to', () => {
    const drawing = made({ pattern: PATTERN }, { name: 'Our factory' })
    expect(drawing.doc.name).toBe('Our factory')
    expect(drawing.says).toMatch(/^Made “Our factory”: /)
  })

  it.each([
    [{ review: 'nobody' }, 'review is one of: person, agent, agent-first.'],
    [{ work: 0 }, 'work is a number from 5 to 400 in steps of 5.'],
    [{ work: 42 }, 'work is a number from 5 to 400 in steps of 5.'],
    [{ reviewers: 7 }, 'reviewers is a number from 1 to 6.'],
    [{ colour: 'red' }, '“colour” is not a question of “Ticket to production”. It asks: work, review, reviewers, release.'],
  ])('refuses %o in one sentence that names what is offered', (answers, sentence) => {
    expect(makeFrom({ pattern: PATTERN, answers })).toEqual({ refused: sentence })
  })

  it('refuses a pattern that is not there, with the list', () => {
    expect(makeFrom({ pattern: 'nothing' })).toEqual({ refused: 'There is no pattern “nothing”. The patterns are: ticket-to-production, mailbox-to-reply.' })
  })

  it('takes a number as its digits, as a command line hands it over', () => {
    expect(made({ pattern: PATTERN, answers: { work: '60', reviewers: '3' } }).answers).toMatchObject({ work: 60, reviewers: 3 })
  })
})

describe('makeFrom, of the mailbox', () => {
  const MAILBOX = 'mailbox-to-reply'

  it('makes the usual drawing with no answer, and says it in one sentence with the answers as used', () => {
    const drawing = made({ pattern: MAILBOX })
    expect(drawing.says).toBe('Made “Mailbox to reply”: 160 mails a day, the filter keeps three in ten, each mail goes on by itself, 1 person approves.')
    expect(drawing.answers).toEqual({ mail: 160, kept: 'three-in-ten', batches: 'one-by-one', approvers: 1 })
    expect(drawing.doc.name).toBe('Mailbox to reply')
    expect(drawing.pattern).toBe(MAILBOX)
  })

  it.each([
    [{ mail: 10 }, 'mail is a number from 20 to 800 in steps of 20.'],
    [{ mail: 170 }, 'mail is a number from 20 to 800 in steps of 20.'],
    [{ kept: 'all' }, 'kept is one of: three-in-ten, half.'],
    [{ batches: 'ten' }, 'batches is one of: one-by-one, twenty.'],
    [{ approvers: 5 }, 'approvers is a number from 1 to 4.'],
    [{ work: 40 }, '“work” is not a question of “Mailbox to reply”. It asks: mail, kept, batches, approvers.'],
  ])('refuses %o in one sentence that names what is offered', (answers, sentence) => {
    expect(makeFrom({ pattern: MAILBOX, answers })).toEqual({ refused: sentence })
  })

  it('says the choice that differs with the shape that came, and a number alone', () => {
    const usual = made({ pattern: MAILBOX })
    expect(whatChanged(usual, made({ pattern: MAILBOX, answers: { batches: 'twenty' } }))).toBe('Now twenty mails go on as one batch. New: Batch.')
    expect(whatChanged(usual, made({ pattern: MAILBOX, answers: { kept: 'half' } }))).toBe('Now the filter keeps half.')
    expect(whatChanged(usual, made({ pattern: MAILBOX, answers: { mail: 400 } }))).toBe('Now 400 mails a day.')
    expect(whatChanged(usual, made({ pattern: MAILBOX, answers: { approvers: 2 } }))).toBe('Now 2 people approve.')
  })

  it('says the figures of its one person as the drawing runs: what the person changes is not sent back, for no connector takes it back', () => {
    expect(made({ pattern: MAILBOX }).standsOn).toBe('It stands on what the people in it typically do: Account owner, 1 at once, 2 min each, 15% changed.')
    expect(made({ pattern: MAILBOX, answers: { approvers: 3 } }).standsOn).toContain('Account owners, 3 at once, 2 min each, 15% changed.')
  })
})

describe('whatChanged', () => {
  it('says the answer that differs, then the shapes that went', () => {
    const [before, after] = [made({ pattern: PATTERN }), made({ pattern: PATTERN, answers: { release: 'pipeline' } })]
    expect(whatChanged(before, after)).toBe('Now the pipeline alone lets a change into production. Gone: Approval.')
  })

  it('says the shapes that came, and a number alone', () => {
    const [before, after] = [made({ pattern: PATTERN, answers: { review: 'agent' } }), made({ pattern: PATTERN })]
    expect(whatChanged(before, after)).toBe('Now an agent reviews first and a person the risky ones. New: Risk router, Reviewers.')
    expect(whatChanged(made({ pattern: PATTERN }), made({ pattern: PATTERN, answers: { work: 60 } }))).toBe('Now 60 tickets a day.')
    expect(whatChanged(before, before)).toBe('Nothing changed.')
  })
})

describe('makeFrom, of a reference factory', () => {
  const signed = { id: 'a-test', name: 'A test factory', industry: 'Testing', size: 'Small', about: 'A reference of this test.', notes: ['Its own sentence.'], signedBy: 'The test', signedOn: '2026-11-27' }
  const ofAnswers: Reference = { ...signed, pattern: PATTERN, answers: { work: 20, review: 'person', reviewers: 3, release: 'gate' } }
  const ofDrawing: Reference = { ...signed, id: 'a-drawing', name: 'A drawing of the test', document: made({ pattern: PATTERN, answers: { release: 'pipeline' } }).doc }

  it('of answers makes its pattern with its answers, under its own name, and says who signed it', () => {
    const drawing = made({ reference: ofAnswers })
    expect(drawing.answers).toEqual(ofAnswers.answers)
    expect(drawing.doc.name).toBe('A test factory')
    expect(drawing.says).toBe('From the reference factory signed by The test (Testing, Small). Made “A test factory”: 20 tickets a day, a person reviews every change, 3 people to review and approve, a person lets a change into production.')
  })

  it('of answers takes an answer beside it in place of its own, one by one', () => {
    expect(made({ reference: ofAnswers, answers: { work: 60 } }).answers).toEqual({ ...ofAnswers.answers, work: 60 })
    expect(makeFrom({ reference: ofAnswers, answers: { review: 'nobody' } })).toEqual({ refused: 'review is one of: person, agent, agent-first.' })
  })

  it('of a drawing answers that drawing under a new id, with no answers and the verdict of its load', () => {
    const drawing = made({ reference: ofDrawing })
    expect(drawing.doc.id).not.toBe(ofDrawing.document.id)
    expect({ ...drawing.doc, id: '', name: '' }).toEqual({ ...ofDrawing.document, id: '', name: '' })
    expect(drawing.answers).toEqual({})
    expect(drawing.pattern).toBeUndefined()
    expect(drawing.verdict).toMatch(/^Keeps up/)
    expect(drawing.says).toBe('From the reference factory signed by The test (Testing, Small). Made “A drawing of the test”: the drawing as it was signed.')
  })

  it('of a drawing takes no answer, and one that does not ship is said with what to do', () => {
    expect(makeFrom({ reference: ofDrawing, answers: { work: 60 } })).toEqual({ refused: '“A drawing of the test” is a drawing of its signer’s own: it asks no question, so it takes no answer.' })
    expect(makeFrom({ reference: 'nothing' })).toEqual({ refused: 'There is no reference factory “nothing”. No reference factory ships yet: make from a reference’s file.' })
  })
})

describe('readAnswers', () => {
  /** A set of questions of the test's own, with one that takes several. */
  const asking: Asking = {
    name: 'A test',
    questions: [
      { id: 'checks', ask: 'Which checks?', kind: 'several', usual: ['lint'], choices: ['unit-tests', 'lint', 'evals'].map((id) => ({ id, name: id, says: id })) },
      { id: 'count', ask: 'How many?', kind: 'number', usual: 2, least: 1, most: 3, step: 1, unit: 'things', says: (value) => `${value} things` },
    ],
  }

  it('fills the usual answers in', () => {
    expect(readAnswers(asking)).toEqual({ checks: ['lint'], count: 2 })
  })

  it('takes several as a list or as ids with commas, in the order the question lists them, and none', () => {
    expect(readAnswers(asking, { checks: ['evals', 'unit-tests'] })).toMatchObject({ checks: ['unit-tests', 'evals'] })
    expect(readAnswers(asking, { checks: 'evals, lint' })).toMatchObject({ checks: ['lint', 'evals'] })
    expect(readAnswers(asking, { checks: 'none' })).toMatchObject({ checks: [] })
  })

  it('refuses a choice that is not offered or is given twice, and a number that is none', () => {
    expect(readAnswers(asking, { checks: ['lint', 'fuzz'] })).toEqual({ refused: 'checks is any of: unit-tests, lint, evals.' })
    expect(readAnswers(asking, { checks: ['lint', 'lint'] })).toEqual({ refused: 'checks is any of: unit-tests, lint, evals.' })
    expect(readAnswers(asking, { count: 'two' })).toEqual({ refused: 'count is a number from 1 to 3.' })
  })

  it('says an answer as a door prints it', () => {
    expect([answerText(40), answerText('agent'), answerText(['lint', 'evals']), answerText([])]).toEqual(['40', 'agent', 'lint, evals', 'none'])
    expect(offered(asking.questions[1])).toBe('count is a number from 1 to 3')
  })
})
