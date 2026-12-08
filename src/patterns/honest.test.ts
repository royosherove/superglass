import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, shapeThemes } from '../art/registry'
import { readFactory, simulate } from '../factory/engine'
import { groupOf, LUCKS, summaryOf } from '../factory/lucks'
import { hasLoad, nodeFactoryDefaults, scenariosOf } from '../model/factory'
import type { ArchDocument, Scenario } from '../model/types'
import { startDiagram } from '../samples/builder'
import { drawingProblems } from '../samples/standards'
import { registerTestThemes } from '../samples/testThemes'
import { readAnswers, usualAnswers } from './answers'
import { BANDS } from './bands'
import { blockDocument } from './block'
import { PARTS, PATTERNS, REFERENCES } from './registry'
import { layRow } from './row'
import { startStreet } from './street'
import { drawn, held, made, runs } from './testing'
import { MOST_QUESTIONS } from './types'
import type { Answer, Answers, Block, Part, Pattern, Question } from './types'

/**
 * EVERY ANSWER IS HELD HONEST, WITH NO PINNED CASE: whatever a pattern is asked, the drawing it makes meets the
 * examples' standards (how it is drawn, how it runs) and the document's own check, with nothing left to fix.
 * No figure of a run stands here: a verdict is asked only to be a sentence, and of the usual answers to keep up.
 */
registerTestThemes()
const THEMES = [CLASSIC_THEME, ...shapeThemes().map((theme) => theme.id).filter((id) => id !== CLASSIC_THEME)]

/** A number that has more than this many values is tried at its least, its usual and its most. */
const EVERY_VALUE_UP_TO = 8
/** Every combination is tried while there are no more than this. */
const ALL_UP_TO = 400

const subsets = <T>(items: readonly T[]): T[][] => items.reduce<T[][]>((sets, item) => [...sets, ...sets.map((set) => [...set, item])], [[]])

/** The answers a question is tried with. */
function tried(question: Question): Answer[] {
  if (question.kind === 'one') return question.choices.map((choice) => choice.id)
  if (question.kind === 'several') return subsets(question.choices.map((choice) => choice.id))
  const count = (question.most - question.least) / question.step + 1
  if (count <= EVERY_VALUE_UP_TO) return Array.from({ length: count }, (_, index) => question.least + index * question.step)
  return [...new Set([question.least, question.usual, question.most])]
}

/** Every combination of the answers the questions are tried with. */
function combinations(pattern: Pattern): Answers[] {
  return pattern.questions.reduce<Answers[]>((sets, question) => sets.flatMap((set) => tried(question).map((answer) => ({ ...set, [question.id]: answer }))), [{}])
}

/** What a drawing shows, without the figures of its run: its shapes with their names and places, its connectors with their words and bends. */
function pictureOf(doc: ArchDocument): string {
  const shapes = Object.values(doc.nodes).map((node) => [node.id, node.label, node.position])
  const lines = Object.values(doc.edges).map((edge) => [edge.id, edge.label, edge.source, edge.target, edge.waypoints])
  return JSON.stringify([shapes, lines])
}

/** The run numbers stored on shapes that say only what the shape's concept says by itself. */
function storedUsual(doc: ArchDocument): string[] {
  return Object.values(doc.nodes).flatMap((node) => {
    const usual: Readonly<Record<string, unknown>> = { ...nodeFactoryDefaults(doc, node) }
    return Object.entries(node.factory ?? {}).flatMap(([key, value]) => (JSON.stringify(usual[key]) === JSON.stringify(value) ? `${node.id}.${key}` : []))
  })
}

const titled = (answers: Answers): string => Object.entries(answers).map(([id, answer]) => `${id}=${String(answer)}`).join(' ')

describe.each(PATTERNS)('the pattern $id', (pattern) => {
  const usual = usualAnswers(pattern)
  const all = combinations(pattern)
  /** The drawings already asked in every theme. */
  const drawings = new Set<string>()

  it(`asks ${MOST_QUESTIONS} questions at the most, each a sentence that ends with "?", each with a usual answer it offers`, () => {
    expect(pattern.questions.length).toBeLessThanOrEqual(MOST_QUESTIONS)
    for (const question of pattern.questions) expect(question.ask).toMatch(/^[A-Z].*\?$/)
    expect(readAnswers(pattern, usual)).toEqual(usual)
    expect(readAnswers(pattern)).toEqual(usual)
  })

  it('is tried with every combination of its answers', () => {
    // More than this is a cover of pairs, which the sitting that asks more questions writes.
    expect(all.length).toBeLessThanOrEqual(ALL_UP_TO)
  })

  it.each(all.map((answers) => ({ title: titled(answers), answers })))('is honest for $title', ({ answers }) => {
    const drawing = made({ pattern: pattern.id, answers }, { theme: CLASSIC_THEME })
    expect(held(drawing.doc)).toEqual([])
    // What a screen and a door say of it was asked of these very answers; the figures are one sentence.
    expect(drawing.toFix).toEqual([])
    expect(drawing.verdict).toMatch(/^[A-Z].*\.$/)
    expect(drawing.standsOn).toMatch(/^[A-Z][^.]*\.$/)
    expect(storedUsual(drawing.doc), 'run numbers stored that the concept says by itself').toEqual([])
    // A shape theme changes how it is drawn and nothing of how it runs: in each other theme the drawing is asked,
    // once for each drawing (two answers that differ only in a number of a run draw the same shapes and lines).
    if (drawings.has(pictureOf(drawing.doc))) return
    drawings.add(pictureOf(drawing.doc))
    for (const theme of THEMES.slice(1)) expect(drawn(made({ pattern: pattern.id, answers }, { theme }).doc), `in the ${theme} theme`).toEqual([])
  })

  it('keeps up with its usual answers on every run that Simulate’s card counts, not on the first alone', () => {
    const { doc } = made({ pattern: pattern.id })
    const graph = readFactory(doc)
    const week = scenariosOf(doc).find(hasLoad) as Scenario
    // The card counts the runs of the seeds 1 to LUCKS.
    const groups = Array.from({ length: LUCKS }, (_, index) => groupOf(summaryOf(graph, week, { part: 'load', seed: index + 1 })))
    expect(groups.filter((group) => group !== 'keepsUp' && group !== 'allDone')).toEqual([])
  })

  it.each(THEMES)('is honest for its usual answers in the %s theme, and keeps up', (theme) => {
    const drawing = made({ pattern: pattern.id }, { theme })
    expect(held(drawing.doc)).toEqual([])
    expect(drawing.verdict).toMatch(/^(Keeps up|All )/)
  })

  it('makes the same drawing from the same answers, ids too, but for the id of the document', () => {
    const [first, second] = [made({ pattern: pattern.id }), made({ pattern: pattern.id })]
    expect(second.doc.id).not.toBe(first.doc.id)
    expect({ ...second.doc, id: '' }).toEqual({ ...first.doc, id: '' })
  })
})

describe('the first pattern', () => {
  /** The days of its clock: a working week. */
  const DAYS = 5

  it.each([5, 40, 125, 400])('brings %i tickets on each day of its week, and the story’s own ticket', (work) => {
    const { doc } = made({ pattern: 'ticket-to-production', answers: { work } })
    const load = simulate(readFactory(doc), scenariosOf(doc)[0], { part: 'load' })
    expect(load.totals.started).toBe(DAYS * work + 1)
  })

  it.each(['gate', 'pipeline'])('with release=%s leaves no hole in the row: no two neighbours stand further apart than a pitch and the room of a word', (release) => {
    const { doc } = made({ pattern: 'ticket-to-production', answers: { release } })
    const xs = Object.values(doc.nodes).map((node) => node.position.x).sort((a, b) => a - b)
    expect(Math.max(...xs.slice(1).map((x, index) => x - xs[index]))).toBeLessThanOrEqual(360)
    expect(Object.values(doc.nodes).some((node) => node.concept === 'approval-gate')).toBe(release === 'gate')
  })
})

describe('a maker broken on purpose', () => {
  /** A part of the test's own: its red runs go back to a part that is nowhere. */
  const broken: Part = {
    id: 'broken',
    name: 'Broken',
    about: 'A check whose way back names no part.',
    words: [],
    questions: [],
    lay(street) {
      street.stop('delivery', 'broken', { concept: 'ci-pipeline', label: 'Broken' })
      return { in: 'broken', outs: [{ from: 'broken', on: 'passed' }], backs: [{ from: 'broken', on: 'failed', to: 'nowhere' }], steps: [{ say: 'It is checked.', title: 'Checked', at: 'broken' }] }
    },
  }

  it('is caught by the same helper: a way back to nowhere, and two shapes on one place', () => {
    const part = (id: string): Part => PARTS.find((one) => one.id === id) as Part
    const d = startDiagram('Broken')
    const street = startStreet(BANDS)
    const { steps } = layRow(street, [part('tickets'), part('coding-agents'), broken, part('deploy')], usualAnswers(PATTERNS[0]))
    street.draw(d)
    d.scenario('week', { name: 'A broken week', about: 'It does not hold.', load: 'stream', steps })
    const doc = d.build()
    // The street gives every stop a column of its own, so a second shape on a place is laid past it.
    doc.nodes.n_twice = { ...doc.nodes.n_production, id: 'n_twice' }
    const said = held(doc).join('\n')
    expect(said).toMatch(/n_production and n_twice overlap|n_twice and n_production overlap/)
    expect(said).toMatch(/Broken can end as failed, and .* has no way on/)
  })
})

describe('the reference factories that ship', () => {
  it('are each signed, with an industry and a size', () => {
    for (const reference of REFERENCES) {
      expect(reference.signedBy.trim(), reference.id).not.toBe('')
      expect(reference.industry.trim(), reference.id).not.toBe('')
      expect(reference.size.trim(), reference.id).not.toBe('')
    }
  })

  it.each(THEMES)('are each honest in the %s theme; one of answers keeps up, one of a drawing is held to how it runs and to the check', (theme) => {
    for (const reference of REFERENCES) {
      const drawing = made({ reference }, { theme })
      // What the standards of a drawing say of a signer's own drawing goes to the lead when its row is laid.
      const said = 'pattern' in reference ? held(drawing.doc) : runs(drawing.doc)
      expect(said, reference.id).toEqual([])
      expect(drawing.toFix, reference.id).toEqual([])
      if ('pattern' in reference) expect(drawing.verdict, reference.id).toMatch(/^(Keeps up|All )/)
    }
  })
})

describe.each(PARTS)('the part $id, laid alone', (part) => {
  const asked = PATTERNS.flatMap((pattern) => pattern.questions).filter((question) => part.questions.includes(question.id))
  const each = asked.reduce<Answers[]>((sets, question) => sets.flatMap((set) => tried(question).map((answer) => ({ ...set, [question.id]: answer }))), [{}])

  it.each(each.map((answers) => ({ title: titled(answers) || 'no answer', answers })))('is a block that is drawn to the standard for $title, with ways that name its own shapes', ({ answers }) => {
    const block = blockDocument(part.id, answers, CLASSIC_THEME) as Block
    expect(drawingProblems(block.doc)).toEqual([])
    const { ways, doc } = block
    for (const id of [...(ways.in === undefined ? [] : [ways.in]), ...ways.outs.map((out) => out.from), ...ways.backs.map((back) => back.from)]) expect(doc.nodes[id], id).toBeDefined()
    // Its story is one scenario whose first step is its arrival: a caption at its way in, with no hop.
    const [first, ...rest] = doc.factory?.scenarios[0].steps ?? []
    expect(first.hops).toEqual([])
    expect(first.at?.node).toBe(ways.in ?? Object.keys(doc.nodes)[0])
    for (const step of rest) for (const hop of step.hops) expect(doc.edges[hop.edge], hop.edge).toBeDefined()
    expect(Boolean(part.startsWork)).toBe(ways.in === undefined)
  })

  it('refuses an answer to a question that does not shape it, in a sentence', () => {
    expect(blockDocument(part.id, { colour: 'red' })).toEqual({ refused: expect.stringMatching(/^“colour” is not a question of “.+”\. It asks: .*\.$/) })
  })
})

describe('the parts', () => {
  it('are what the brief names of them: an agent first has two ways on; Checks, Review and Release gate send work back to the coding agents', () => {
    const ways = (id: string, answers: Answers = {}) => (blockDocument(id, answers) as Block).ways
    expect(ways('review', { review: 'agent-first' }).outs).toEqual([{ from: 'n_risk_router', on: 'routine' }, { from: 'n_reviewers', on: 'approved' }])
    for (const id of ['checks', 'review', 'release-gate']) expect(ways(id).backs.map((back) => back.to), id).toContain('coding-agents')
    expect(blockDocument('nothing')).toEqual({ refused: 'There is no block “nothing”. The blocks are: tickets, coding-agents, checks, review, release-gate, deploy.' })
  })
})
