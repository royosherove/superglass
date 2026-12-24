import { describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../factory/engine'
import { captionCut, cutWords } from '../factory/story/captionFit'
import { resolveNodeFactory, scenariosOf } from '../model/factory'
import { MAIL_PARTS } from './mailParts'
import { PARTS, PATTERNS } from './registry'
import { made } from './testing'
import type { Answers, Pattern, Question } from './types'

/** The second pattern beside the first: what its answers bring, the room its words have, and the first pattern as it was. */

const [FIRST, MAILBOX] = PATTERNS

/** The ids of the six parts of the first pattern, in the order of its row. */
const THE_SIX = ['tickets', 'coding-agents', 'checks', 'review', 'release-gate', 'deploy']

const mailbox = (answers: Answers = {}) => made({ pattern: MAILBOX.id, answers }).doc

/** The longest of some texts, in letters. */
const longest = (texts: readonly (string | undefined)[]): number => Math.max(0, ...texts.map((text) => text?.length ?? 0))
/** What a row of a question shows: the question, the names of its choices, and the hints of both. */
const asks = (pattern: Pattern): string[] => pattern.questions.map((question) => question.ask)
const choices = (question: Question) => (question.kind === 'number' ? [] : question.choices)
const choiceNames = (pattern: Pattern): string[] => pattern.questions.flatMap((question) => choices(question).map((choice) => choice.name))
const hints = (pattern: Pattern): (string | undefined)[] => pattern.questions.flatMap((question) => [question.hint, ...choices(question).map((choice) => choice.hint)])

describe('the mailbox', () => {
  it.each([20, 160, 500, 800])('brings %i mails in its working day, and the story\u2019s own mail', (mail) => {
    const doc = mailbox({ mail })
    const load = simulate(readFactory(doc), scenariosOf(doc)[0], { part: 'load' })
    expect(load.totals.started).toBe(mail + 1)
  })

  it.each([
    ['three-in-ten', { kept: 0.3, dropped: 0.7 }],
    ['half', { kept: 0.5, dropped: 0.5 }],
  ])('with kept=%s the filter keeps that share, and the row has no hole', (kept, shares) => {
    const doc = mailbox({ kept })
    const filter = Object.values(doc.nodes).find((node) => node.concept === 'filter')
    expect(filter && resolveNodeFactory(doc, filter).outcomes).toEqual(shares)
    const xs = Object.values(doc.nodes).map((node) => node.position.x).sort((a, b) => a - b)
    expect(Math.max(...xs.slice(1).map((x, index) => x - xs[index]))).toBeLessThanOrEqual(360)
  })

  it.each([
    ['one-by-one', ['Mailbox', 'Listener', 'Filter', 'Email agent', 'Account owner']],
    ['twenty', ['Mailbox', 'Listener', 'Filter', 'Batch', 'Email agent', 'Account owner']],
  ])('with batches=%s is these shapes west to east, and leaves no hole in the row where the batch is left out', (batches, labels) => {
    const shapes = Object.values(mailbox({ batches }).nodes).sort((a, b) => a.position.x - b.position.x)
    expect(shapes.map((node) => node.label)).toEqual(labels)
    expect(Math.max(...shapes.slice(1).map((node, index) => node.position.x - shapes[index].position.x))).toBeLessThanOrEqual(360)
  })

  it.each([1, 2, 4])('with approvers=%i so many people approve at once', (approvers) => {
    const doc = mailbox({ approvers })
    const owner = Object.values(doc.nodes).find((node) => node.concept === 'human-in-the-loop')
    expect(owner && [owner.label, resolveNodeFactory(doc, owner).workers]).toEqual([approvers === 1 ? 'Account owner' : 'Account owners', approvers])
  })

  it('is five shapes in a row with four ways on and no way back: work ends at the person, and at the filter for what it drops', () => {
    const doc = mailbox()
    expect(Object.values(doc.nodes).map((node) => node.label)).toEqual(['Mailbox', 'Listener', 'Filter', 'Email agent', 'Account owner'])
    const ways = Object.values(doc.edges).map((edge) => [doc.nodes[edge.source.nodeId].label, doc.nodes[edge.target.nodeId].label])
    expect(ways).toEqual([['Mailbox', 'Listener'], ['Listener', 'Filter'], ['Filter', 'Email agent'], ['Email agent', 'Account owner']])
  })

  const answersThatTell: Answers[] = MAILBOX.questions.flatMap((question) => (question.kind === 'number' ? [question.least, question.most] : choices(question).map((choice) => choice.id)).map((answer) => ({ [question.id]: answer })))

  it.each([{}, ...answersThatTell])('shows every caption, every title and its opening sentence whole for %o', (answers) => {
    const [scenario] = scenariosOf(mailbox(answers))
    expect(scenario.steps.length).toBeGreaterThan(0)
    expect(captionCut(scenario.about)).toBeNull()
    expect(scenario.steps.flatMap((step, index) => cutWords(index + 1, step))).toEqual([])
  })

  it('has a name, a sentence, questions, choices and hints that are no longer than those of the first pattern: its card and its rows stand as high', () => {
    expect(MAILBOX.name.length).toBeLessThanOrEqual(FIRST.name.length)
    expect(MAILBOX.about.length).toBeLessThanOrEqual(FIRST.about.length)
    expect(longest(asks(MAILBOX))).toBeLessThanOrEqual(longest(asks(FIRST)))
    expect(longest(choiceNames(MAILBOX))).toBeLessThanOrEqual(longest(choiceNames(FIRST)))
    expect(longest(hints(MAILBOX))).toBeLessThanOrEqual(longest(hints(FIRST)))
  })

  it('writes a plain mark wherever a word of its own takes one, and none in its name and its id', () => {
    const words = [MAILBOX.id, MAILBOX.name, MAILBOX.about, ...asks(MAILBOX), ...choiceNames(MAILBOX), ...hints(MAILBOX).flatMap((hint) => hint ?? []), ...scenariosOf(mailbox()).flatMap((scenario) => [scenario.name, scenario.about, ...scenario.steps.flatMap((step) => [step.say, step.title ?? ''])])]
    // The curly marks, by their numbers: the two single ones and the two double ones.
    expect(words.filter((word) => /[\u2018\u2019\u201c\u201d]/.test(word))).toEqual([])
    expect(`${MAILBOX.id}${MAILBOX.name}`).not.toMatch(/["']/)
  })
})

describe('the first pattern beside a second', () => {
  it('is as it was: its parts are the six in their order, and its usual drawing has 11 shapes and 16 connectors', () => {
    expect(FIRST.id).toBe('ticket-to-production')
    expect(FIRST.parts).toEqual(THE_SIX)
    const { doc } = made({ pattern: FIRST.id })
    expect([Object.keys(doc.nodes).length, Object.keys(doc.edges).length]).toEqual([11, 16])
  })
})

describe('the patterns together', () => {
  const twice = (ids: readonly string[]): string[] => ids.filter((id, index) => ids.indexOf(id) !== index)

  it('ask no question under an id that another pattern asks under, and lay no part under an id of another part', () => {
    expect(twice(PATTERNS.flatMap((pattern) => pattern.questions.map((question) => question.id)))).toEqual([])
    expect(twice(PARTS.map((part) => part.id))).toEqual([])
    expect(PARTS.map((part) => part.id)).toEqual([...THE_SIX, ...MAILBOX.parts])
  })

  it('find a part of the mailbox by no word that is the name or a word of one of the six', () => {
    const lower = (words: readonly string[]): string[] => words.map((word) => word.toLowerCase())
    const ofTheSix = new Set(PARTS.filter((part) => THE_SIX.includes(part.id)).flatMap((part) => lower([part.name, ...part.words])))
    expect(MAIL_PARTS.flatMap((part) => lower([part.name, ...part.words])).filter((word) => ofTheSix.has(word))).toEqual([])
  })
})
