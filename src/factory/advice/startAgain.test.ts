import { describe, expect, it } from 'vitest'
import { describeScenario } from '../../api/factoryText'
import { applyOps, createFromOps } from '../../api/ops'
import { startsAgainBy } from '../../api/stepWords'
import type { ArchDocument, Scenario } from '../../model/types'
import { readFactory } from '../engine'
import { adviseFactory } from './advice'
import { START_AGAIN_FIX, startsAgainAt } from './startAgain'

const call = { role: 'call' }

/** Two parts that no connector joins; the second begins at "Task board", which is no source. "Notes" takes no part in a run. */
const PARTS = [
  { op: 'addShape', concept: 'new-ticket', label: 'Ticket' },
  { op: 'addShape', concept: 'claude-code', label: 'Coding agent' },
  { op: 'addShape', concept: 'reviewer', label: 'On-call' },
  { op: 'addShape', concept: 'reviewer', label: 'Task board' },
  { op: 'addShape', concept: 'claude-code', label: 'Second agent' },
  { op: 'addShape', concept: 'pull-request', label: 'Merged' },
  { op: 'addShape', concept: 'reviewer', label: 'Model' },
  { op: 'connect', from: 'Ticket', to: 'Coding agent' },
  { op: 'connect', from: 'Coding agent', to: 'On-call' },
  { op: 'connect', from: 'Task board', to: 'Second agent' },
  { op: 'connect', from: 'Second agent', to: 'Merged' },
  { op: 'connect', from: 'Second agent', to: 'Model', label: 'asks', factory: call },
]
const NAME = 'Walk'
const drawing = (hops: string[]): ArchDocument =>
  applyOps(createFromOps('Two parts', PARTS).doc, [{ op: 'setScenario', scenario: NAME, steps: hops.map((hop, index) => ({ hop, say: `Step ${index + 1}.` })) }]).doc
const story = (doc: ArchDocument): Scenario => doc.factory?.scenarios.find((one) => one.name === NAME) as Scenario
const findings = (doc: ArchDocument) => adviseFactory(doc, readFactory(doc), story(doc)).filter((one) => one.code === 'stepCannotHappen')
const labels = (doc: ArchDocument): string[][] => findings(doc).map((one) => one.fixes.map((fix) => fix.label))
const WALK = ['Ticket -> Coding agent', 'Coding agent -> On-call', 'Task board -> Second agent', 'Second agent -> Merged']

describe('the fix "Start the work again at …" of a step that cannot happen because the work is elsewhere', () => {
  it('stands between "Open the step in Story" and "Remove the step", and the sentence of the step stays', () => {
    const doc = drawing(WALK)
    expect(findings(doc).map((one) => one.say.replace(/the work is at .+ then/, 'the work is elsewhere then'))).toEqual(['Step 3 starts at Task board, but the work is elsewhere then.', 'Step 4 starts at Second agent, but the work is elsewhere then.'])
    expect(labels(doc)).toEqual([
      ['Open the step in Story', 'Start the work again at Task board', 'Remove the step'],
      ['Open the step in Story', 'Start the work again at Second agent', 'Remove the step'],
    ])
  })

  it('sets the field on that step alone, and the story then has no step that cannot happen', () => {
    const doc = drawing(WALK)
    const fix = findings(doc)[0].fixes.find((one) => one.id === START_AGAIN_FIX)
    expect(fix?.say).toBe('Step 3 now starts the work again at Task board.')
    const draft = structuredClone(doc)
    expect(fix?.apply(draft)).toEqual({ nodes: [], edges: [] })
    expect(story(draft).steps.map((step) => step.startsAgain)).toEqual([undefined, undefined, true, undefined])
    expect(findings(draft)).toEqual([])
    // Nothing else of the drawing is written.
    story(draft).steps[2] = story(doc).steps[2]
    expect(draft).toEqual(doc)
  })

  it('an agent reads the name of the fix under the step, and the operation that does it', () => {
    const doc = drawing(WALK)
    const text = describeScenario(doc, story(doc))
    expect(text).toMatch(/\n {4}- Step 3 starts at Task board, but the work is at .+ then\.\n {6}Fixes: "Open the step in Story" · "Start the work again at Task board" · "Remove the step"\n {6}To start the work again there: /)
    expect(text).toContain(startsAgainBy(story(doc).id, story(doc).steps[2].id))
  })

  it('is offered for a step of one hop alone: a step of several hops has no such fix, and an agent reads no field under it', () => {
    const both = { hops: ['Task board -> Second agent', 'Second agent -> Merged'], say: 'Both at once.' }
    const doc = applyOps(createFromOps('Two parts', PARTS).doc, [{ op: 'setScenario', scenario: NAME, steps: [{ hop: WALK[0], say: 'Step 1.' }, both] }])
    expect(doc.warnings.filter((warning) => warning.includes('Step 2 cannot happen'))).toHaveLength(1)
    expect(doc.warnings.join('\n')).not.toContain('To start the work again there')
    expect(labels(doc.doc)).toEqual([['Open the step in Story', 'Remove the step']])
    expect(describeScenario(doc.doc, story(doc.doc))).not.toContain('To start the work again there')
    const graph = readFactory(doc.doc)
    expect(startsAgainAt(graph, story(doc.doc).steps[1])).toBeUndefined()
    expect(startsAgainAt(graph, { ...story(doc.doc).steps[1], hops: story(doc.doc).steps[1].hops.slice(0, 1) })?.label).toBe('Task board')
  })

  it('is not offered for a step whose connector is gone, for a step that is calls alone, or for a step that says so already', () => {
    const graph = readFactory(drawing(WALK))
    const step = (edge: string) => ({ id: 'x', hops: [{ edge }], say: '' })
    const from = (edge: string) => startsAgainAt(graph, step(edge))?.label
    const edges = Object.values(drawing(WALK).edges)
    const id = (label: string) => edges.find((edge) => edge.label === label)?.id ?? ''
    expect(from(edges[2].id)).toBe('Task board')
    expect(from('gone')).toBeUndefined()
    expect(from(id('asks'))).toBeUndefined()
    expect(startsAgainAt(graph, { ...step(edges[2].id), startsAgain: true })).toBeUndefined()
    // The call alone keeps its own fixes: the work is elsewhere and the step is a call and nothing else.
    const calls = drawing(['Ticket -> Coding agent', 'asks'])
    expect(labels(calls).flat()).not.toContain('Start the work again at Second agent')
  })
})
