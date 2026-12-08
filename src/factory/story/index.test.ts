import { describe, expect, it } from 'vitest'
import type { ArchDocument, FactoryRun, ID, Scenario, ScenarioStep, StepHop, WorkKindId } from '../../model/types'
import { readFactory, readRun, simulate } from '../engine'
import type { Beat, FactoryGraph, RunReader, WayOn } from '../engine'
import { factoryDoc, scenario } from '../engine/testkit'
import { describeStep as describeStepOfCaptions } from './captions'
import * as story from './index'
import { buildStoryboard, describeStep, stepFor, stepsFromRun, stepsFromSelection, storyScript } from './index'
import type { Storyboard, StoryFrame } from './index'
import { storyScript as storyScriptOfScript } from './script'
import * as steps from './steps'
import { buildStoryboard as buildStoryboardOfStoryboard } from './storyboard'

/**
 * The contract of Story's pure half (docs/design/ai-factory-spec.md, 9.6 and 9.9): the names and the
 * signatures other modules call. What each makes is tested beside the code that makes it.
 */

/** The signatures: an export that takes or gives anything else does not compile. */
const fromRun: (doc: ArchDocument, graph: FactoryGraph, run: FactoryRun, reader: RunReader, caseId?: number) => ScenarioStep[] = stepsFromRun
const fromSelection: (doc: ArchDocument, graph: FactoryGraph, selection: { nodes: ID[]; edges: ID[] }) => { scenario: Scenario; cannotHappen: number } | null = stepsFromSelection
const along: (doc: ArchDocument, graph: FactoryGraph, way: WayOn) => ScenarioStep = stepFor
const sentence: (doc: ArchDocument, graph: FactoryGraph, hops: readonly StepHop[], kinds: { before: WorkKindId; after: WorkKindId }) => string = describeStep
const board: (doc: ArchDocument, graph: FactoryGraph, run: FactoryRun, reader: RunReader, beats: readonly Beat[]) => Storyboard = buildStoryboard
const script: (board: Storyboard) => string = storyScript

describe('Story, the pure half: the names other modules call', () => {
  const doc = factoryDoc(
    [
      { id: 'chat', role: 'source', by: 'system', every: 600 },
      { id: 'agent', by: 'agent', takes: 60 },
    ],
    [{ id: 'e1', from: 'chat', to: 'agent' }],
  )
  const graph = readFactory(doc)
  const told = scenario({ id: 'close', name: 'Month-end close', about: 'One request, start to end.' })
  const run = simulate(graph, told)
  const reader = readRun(run, graph)

  it('exports the six names of the contract, and no other', () => {
    expect(Object.keys(story).sort()).toEqual(['buildStoryboard', 'describeStep', 'stepFor', 'stepsFromRun', 'stepsFromSelection', 'storyScript'])
  })

  it('has one writer of a hop in words: the one of captions.ts', () => {
    expect(describeStep).toBe(describeStepOfCaptions)
    expect(sentence(doc, graph, [], { before: 'task', after: 'task' })).toBe('')
  })

  it('has each of the others from the file that holds it: no stand-in is left', () => {
    expect(stepsFromRun).toBe(steps.stepsFromRun)
    expect(stepsFromSelection).toBe(steps.stepsFromSelection)
    expect(stepFor).toBe(steps.stepFor)
    expect(buildStoryboard).toBe(buildStoryboardOfStoryboard)
    expect(storyScript).toBe(storyScriptOfScript)
  })

  it('makes of a way on a step along its connector, with an id of its own', () => {
    const way: WayOn = { hop: { edge: 'e1' }, to: { node: 'agent' }, role: 'flow', on: '', kind: 'next', label: 'agent' }
    const first = along(doc, graph, way)
    const second = along(doc, graph, way)
    expect(first.hops).toEqual([{ edge: 'e1' }])
    expect(first.id).not.toBe(second.id)
    // Its caption is the sentence of the hop. The lead leaves its source once: its own hand-off out of one is
    // "the first hop, out of a source" (9.6, the first row), which only a story knows beside the two kinds.
    expect(first.say).toBe(describeStep(doc, graph, [{ edge: 'e1' }], { before: 'task', after: 'task', first: true }))
    expect(first.say).toBe('A task comes in at chat and goes to agent.')
    expect(first.say).not.toBe(sentence(doc, graph, [{ edge: 'e1' }], { before: 'task', after: 'task' }))
  })

  it('gives a board that is the scenario that was run, each frame of the shape of 9.9', () => {
    const made = board(doc, graph, run, reader, reader.beats())
    expect(made.scenarioId).toBe('close')
    expect(made.name).toBe('Month-end close')
    expect(made.about).toBe('One request, start to end.')
    const frames: StoryFrame[] = made.frames
    for (const frame of frames) expect(['title', 'step', 'end']).toContain(frame.kind)
    expect(script(made)).toBeTypeOf('string')
  })

  it('makes no scenario of a selection in which nothing takes part, and one told along the shapes that do', () => {
    expect(fromSelection(doc, graph, { nodes: [], edges: [] })).toBeNull()
    const made = fromSelection(doc, graph, { nodes: ['chat', 'agent'], edges: [] })
    expect(made?.cannotHappen).toBe(0)
    expect(made?.scenario.name).toBe('chat to agent')
    expect(made?.scenario.steps.map((step) => step.hops)).toEqual([[{ edge: 'e1' }]])
    expect(made?.scenario.steps[0].say).not.toBe('')
  })

  it('gives the path of a piece of work as a list of steps, each with its sentence', () => {
    const kept = fromRun(doc, graph, run, reader)
    expect(kept.map((step) => step.hops)).toEqual([[{ edge: 'e1' }]])
    // The sentence of the first step: `describeStep` with what only a story knows beside the two kinds.
    expect(kept[0].say).toBe(describeStep(doc, graph, [{ edge: 'e1' }], { before: 'task', after: 'task', first: true }))
    expect(kept[0].say).toBe('A task comes in at chat and goes to agent.')
    expect(fromRun(doc, graph, run, reader, 4711)).toEqual([])
  })
})
