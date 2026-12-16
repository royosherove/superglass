import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The engine is tested where it lives; here a small stand-in works out a record and counts what it is asked.
vi.mock('../factory/engine', async () => (await import('../factory/testkit')).fakeEngine)

// The way into a shape's diagram is the stage's; nothing here goes inside.
vi.mock('../scene/diagramTransition', () => ({ openDiagramOf: async () => false, closeTo: async () => true }))

import { REDO_DELAY, useRun } from '../factory/runStore'
import { fake } from '../factory/testkit'
import { blockDocument } from '../patterns/block'
import { docOf } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { applyInsert, isRefusal, landedBy, planInsert } from './block'
import { createDocument, createEdge, createNode } from './defaults'
import { DEFAULT_FACTORY_DOC, withoutRefs } from './factory'
import { lightsOf, STEP_EITHER_LISTS, STEP_NO_RUN_READS, STEP_SHAPE_LISTS } from './stepFields'
import type { StepNoRunReads } from './stepFields'
import type { ArchDocument, EdgeRef, ID, NodeRef, ScenarioStep } from './types'
import { applyUnwrap, planUnwrap } from './unwrap'
import { applyWrap, planWrap, wrapShape } from './wrap'

/** Trigger → Agent → CI → Review, each connector named by its two ends. */
function line(): ArchDocument {
  const doc = docOf(
    [
      { id: 'a', x: 0, label: 'Trigger' },
      { id: 'b', x: 240, label: 'Agent' },
      { id: 'c', x: 480, label: 'CI' },
      { id: 'd', x: 720, label: 'Review' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
      { id: 'cd', source: 'c', target: 'd' },
    ],
  )
  doc.nodes.b.factory = { takes: 100 }
  doc.nodes.c.factory = { takes: 200 }
  doc.nodes.d.factory = { takes: 300 }
  return doc
}

/** One value for every field of a step that no run reads: a field that joins the list says its value here. */
const SAID: Required<Pick<ScenarioStep, StepNoRunReads>> = {
  say: 'The ticket comes from the support desk',
  title: 'A ticket',
  notes: 'Say where the ticket comes from',
  shot: 'whole',
  shows: [{ node: 'b' }],
  looks: [{ node: 'b', label: 'Closed', style: { fill: '#8a8f98' } }],
  lights: [{ node: 'c' }, { edge: 'cd' }],
}

/** Lays one of those values on a step. */
function say(step: ScenarioStep, key: StepNoRunReads): void {
  Object.assign(step, { [key]: SAID[key] })
}

describe('the fields of a step that no run reads', () => {
  const run = () => useRun.getState()

  beforeEach(() => {
    vi.useFakeTimers()
    fake.reset()
    // Through Basic and back: the store forgets under which view a run was last asked for.
    useUI.setState({ appMode: 'basic' })
    useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
    useDoc.getState().setDocument(line())
    useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
    useRun.getState().wantPart('keep')
    useRun.getState().setPart('load')
    fake.reset()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  /** A told scenario of one step, in hand, with its run on the stage. */
  function told(): string {
    const id = useDoc.getState().addScenario({ name: 'A ticket', steps: [{ id: 's1', hops: [{ edge: 'ab' }], say: 'The ticket arrives', at: { node: 'a' } }] })
    useUI.getState().setScenario(id)
    run().seekBeat(0)
    return id
  }

  it('a step that says another one of them leaves the run on the stage as it is', () => {
    const id = told()
    const record = run().run
    const made = fake.calls.startSimulation
    expect(record).not.toBeNull()
    for (const key of STEP_NO_RUN_READS) {
      useDoc.getState().updateScenario(id, (draft) => say(draft.steps[0], key))
      expect(run().status, key).toBe('ready')
      vi.advanceTimersByTime(REDO_DELAY * 2)
      expect(run().run, key).toBe(record)
      expect(fake.calls.startSimulation, key).toBe(made)
    }
  })

  it('the record says each of them as the step says it now: the caption in its place, the others after the rest', () => {
    const id = told()
    for (const key of STEP_NO_RUN_READS) {
      useDoc.getState().updateScenario(id, (draft) => say(draft.steps[0], key))
      expect(run().run?.scenario.steps[0][key], key).toEqual(SAID[key])
    }
    expect(Object.keys(run().run?.scenario.steps[0] ?? {})).toEqual(['id', 'hops', 'say', 'at', ...STEP_NO_RUN_READS.filter((key) => key !== 'say')])
  })

  it('a step that says another one of them leaves the list of what was tried as it is', () => {
    const id = useDoc.getState().addScenario({ name: 'A week', load: 'stream', steps: [{ id: 's1', hops: [{ edge: 'ab' }], say: 'The ticket arrives' }] })
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = [{ id: 'slow', name: 'A slow review', changes: [{ target: { node: 'd' }, set: { takes: 900 } }] }]
    })
    useUI.getState().setScenario(id)
    useUI.getState().setFactoryView('simulate')
    run().wantPart('load')
    run().ensure()
    run().setWhatIf('slow')
    vi.advanceTimersByTime(REDO_DELAY)
    const tried = run().tried
    expect(tried).toHaveLength(2)
    for (const key of STEP_NO_RUN_READS) {
      useDoc.getState().updateScenario(id, (draft) => say(draft.steps[0], key))
      vi.advanceTimersByTime(REDO_DELAY)
      expect(run().tried, key).toBe(tried)
    }
  })
})

describe('the lists of shapes of a step', () => {
  /** An entry that holds more than the shape it names: every place that walks a list keeps the rest of it. */
  const more = (node: ID): NodeRef => ({ node, kept: 1 }) as NodeRef

  /** Every list of shapes of a step, each naming these shapes. */
  const listing = (refs: NodeRef[]): Partial<ScenarioStep> => Object.fromEntries(STEP_SHAPE_LISTS.map((key) => [key, structuredClone(refs)]))

  /** Source → Middle → Next → After on one layer, with a story of the steps it is handed that starts at Source. `taken`: one shape more, under that id. */
  function small(steps: ScenarioStep[], taken?: ID): ArchDocument {
    const doc = createDocument('Small')
    const put = (id: ID, label: string, x: number): void => {
      doc.nodes[id] = createNode({ id, concept: 'step', label, layerId: doc.groundLayerId, x, z: 0, theme: 'classic' })
    }
    put('source', 'Source', -240)
    put('middle', 'Middle', 0)
    put('next', 'Next', 240)
    put('after', 'After', 480)
    if (taken) put(taken, 'Taken', 720)
    doc.edges.e1 = createEdge({ id: 'e1', source: 'source', target: 'middle' })
    doc.edges.e2 = createEdge({ id: 'e2', source: 'middle', target: 'next' })
    doc.edges.e3 = createEdge({ id: 'e3', source: 'next', target: 'after' })
    const told = { id: 'told', name: 'Told', about: '', load: 'one' as const, starts: [{ at: { node: 'source' }, when: 0 }], steps, changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } }
    doc.factory = { ...DEFAULT_FACTORY_DOC, scenarios: [told] }
    return doc
  }

  const stepsOf = (doc: ArchDocument): ScenarioStep[] => doc.factory?.scenarios[0].steps ?? []

  it('a shape that is gone leaves each of them, a list that loses its last shape goes with it, and a step that named none of the gone is the step it was', () => {
    const doc = small([
      { id: 's1', hops: [], say: 'Two.', ...listing([{ node: 'middle' }, more('source')]) },
      { id: 's2', hops: [], say: 'One.', ...listing([{ node: 'middle' }]) },
      { id: 's3', hops: [], say: 'The other.', ...listing([{ node: 'source' }]) },
    ])
    const before = stepsOf(doc)
    const [two, one, other] = withoutRefs(doc.factory ?? DEFAULT_FACTORY_DOC, { nodes: new Set(['middle']), edges: new Set(), diagram: null }).scenarios[0].steps
    for (const key of STEP_SHAPE_LISTS) {
      expect(two[key], key).toEqual([{ node: 'source', kept: 1 }])
      expect(two[key]?.[0], key).toBe(before[0][key]?.[1])
      expect(key in one, key).toBe(false)
    }
    expect(Object.keys(two)).toEqual(Object.keys(before[0]))
    expect(other).toBe(before[2])
  })

  it('a shape that goes inside a new shape is named in the diagram inside by each of them, and in this diagram again when the shape is taken apart', () => {
    const doc = small([{ id: 's1', hops: [], say: 'Both.', ...listing([{ node: 'source' }, more('middle')]) }])
    const wrap = planWrap(doc, ['middle', 'next'], wrapShape(doc, { concept: 'step', label: 'Step' }, 'w'))
    if (!wrap) throw new Error('no plan to wrap')
    applyWrap(doc, doc, null, wrap, { diagram: 'g1', layers: wrap.layers.map((_, i) => `gl${i + 1}`) })
    for (const key of STEP_SHAPE_LISTS) expect(stepsOf(doc)[0][key], key).toEqual([{ node: 'source' }, { node: 'middle', diagram: 'g1', kept: 1 }])
    const unwrap = planUnwrap(doc, doc, 'w', {})
    if (!unwrap) throw new Error('no plan to unwrap')
    applyUnwrap(doc, doc, null, unwrap)
    for (const key of STEP_SHAPE_LISTS) expect(stepsOf(doc)[0][key], key).toEqual([{ node: 'source' }, { node: 'middle', kept: 1 }])
  })

  it('a step that a block brings names by each of them the shapes of the block where they land, and has no camera', () => {
    const block = blockDocument('release-gate')
    if ('refused' in block) throw new Error(block.refused)
    const brought = block.doc.factory?.scenarios[0].steps[0]
    if (!brought) throw new Error('the block tells no step')
    const [gate] = Object.keys(block.doc.nodes)
    Object.assign(brought, listing([more(gate)]), { shot: 'whole' })
    // The drawing has a shape under the id of the block's own: the block's lands under another.
    const doc = small(
      [
        { id: 's1', hops: [{ edge: 'e1' }], say: 'It arrives.' },
        { id: 's2', hops: [{ edge: 'e2' }], say: 'It goes on.' },
        { id: 's3', hops: [{ edge: 'e3' }], say: 'It ends.' },
      ],
      gate,
    )
    const plan = planInsert(doc, doc, { name: block.doc.name, doc: block.doc, ways: block.ways }, { on: 'e3' })
    if (isRefusal(plan)) throw new Error(plan)
    applyInsert(doc, doc, null, plan)
    const laid = stepsOf(doc).find((step) => STEP_SHAPE_LISTS.some((key) => key in step))
    expect(laid?.id).not.toBe(brought.id)
    expect(landedBy(plan)).not.toContain(gate)
    for (const key of STEP_SHAPE_LISTS) expect(laid?.[key], key).toEqual([{ node: landedBy(plan)[0], kept: 1 }])
    expect(laid && 'shot' in laid).toBe(false)
  })

  describe('a list in which an entry names a shape or a connector', () => {
    type Either = NodeRef | EdgeRef

    /** Every such list of a step, each with these entries. */
    const naming = (refs: Either[]): Partial<ScenarioStep> => Object.fromEntries(STEP_EITHER_LISTS.map((key) => [key, structuredClone(refs)]))
    const kept = <R extends Either>(ref: R): R => ({ ...ref, kept: 1 })

    it('a shape or a connector that is gone leaves it, a list that loses its last entry goes with it, and a step that named none of the gone is the step it was', () => {
      const doc = small([
        { id: 's1', hops: [{ edge: 'e3' }], say: 'Four.', ...naming([{ node: 'middle' }, { edge: 'e1' }, kept({ node: 'after' }), kept({ edge: 'e3' })]) },
        { id: 's2', hops: [], say: 'A shape.', ...naming([{ node: 'middle' }]) },
        { id: 's3', hops: [], say: 'A connector.', ...naming([{ edge: 'e1' }]) },
        { id: 's4', hops: [], say: 'Others.', ...naming([{ node: 'after' }, { edge: 'e3' }, { node: 'e1' }, { edge: 'middle' }, { node: 'middle', diagram: 'g1' }]) },
      ])
      const before = stepsOf(doc)
      const [four, shape, link, others] = withoutRefs(doc.factory ?? DEFAULT_FACTORY_DOC, { nodes: new Set(['middle']), edges: new Set(['e1']), diagram: null }).scenarios[0].steps
      for (const key of STEP_EITHER_LISTS) {
        // The connector that the step travels is lit too: it stays in both places.
        expect(four[key], key).toEqual([{ node: 'after', kept: 1 }, { edge: 'e3', kept: 1 }])
        expect(four[key]?.[1], key).toBe(before[0][key]?.[3])
        expect(key in shape, key).toBe(false)
        expect(key in link, key).toBe(false)
      }
      expect(four.hops).toEqual([{ edge: 'e3' }])
      expect(Object.keys(four)).toEqual(Object.keys(before[0]))
      expect(others).toBe(before[3])
    })

    it('a shape that goes inside a new shape, and a connector that goes with it, is named in the diagram inside, and in this diagram again when the shape is taken apart', () => {
      const doc = small([{ id: 's1', hops: [], say: 'Both.', ...naming([{ node: 'source' }, { edge: 'e3' }, kept({ node: 'middle' }), kept({ edge: 'e2' })]) }])
      const wrap = planWrap(doc, ['middle', 'next'], wrapShape(doc, { concept: 'step', label: 'Step' }, 'w'))
      if (!wrap) throw new Error('no plan to wrap')
      applyWrap(doc, doc, null, wrap, { diagram: 'g1', layers: wrap.layers.map((_, i) => `gl${i + 1}`) })
      for (const key of STEP_EITHER_LISTS) expect(stepsOf(doc)[0][key], key).toEqual([{ node: 'source' }, { edge: 'e3' }, { node: 'middle', diagram: 'g1', kept: 1 }, { edge: 'e2', diagram: 'g1', kept: 1 }])
      const unwrap = planUnwrap(doc, doc, 'w', {})
      if (!unwrap) throw new Error('no plan to unwrap')
      applyUnwrap(doc, doc, null, unwrap)
      for (const key of STEP_EITHER_LISTS) expect(stepsOf(doc)[0][key], key).toEqual([{ node: 'source' }, { edge: 'e3' }, { node: 'middle', kept: 1 }, { edge: 'e2', kept: 1 }])
    })

    it('a step that a block brings names by it the shapes and connectors of the block where they land', () => {
      const block = blockDocument('review')
      if ('refused' in block) throw new Error(block.refused)
      const brought = block.doc.factory?.scenarios[0].steps.find((step) => step.hops.length === 1)
      if (!brought) throw new Error('the block tells no step of one hop')
      const travelled = block.doc.edges[brought.hops[0].edge]
      Object.assign(brought, naming([kept({ node: travelled.source.nodeId }), kept({ edge: travelled.id })]))
      const doc = small([
        { id: 's1', hops: [{ edge: 'e1' }], say: 'It arrives.' },
        { id: 's2', hops: [{ edge: 'e2' }], say: 'It goes on.' },
        { id: 's3', hops: [{ edge: 'e3' }], say: 'It ends.' },
      ])
      const plan = planInsert(doc, doc, { name: block.doc.name, doc: block.doc, ways: block.ways }, { on: 'e3' })
      if (isRefusal(plan)) throw new Error(plan)
      applyInsert(doc, doc, null, plan)
      const laid = stepsOf(doc).find((step) => STEP_EITHER_LISTS.some((key) => key in step))
      if (!laid) throw new Error('no step with such a list was laid')
      const landed = doc.edges[laid.hops[0].edge]
      for (const key of STEP_EITHER_LISTS) expect(laid[key], key).toEqual([{ node: landed.source.nodeId, kept: 1 }, { edge: landed.id, kept: 1 }])
      expect(landedBy(plan)).toContain(landed.source.nodeId)
    })
  })
})

describe('lightsOf: what steps light beside the work in one diagram', () => {
  const steps: Pick<ScenarioStep, 'lights'>[] = [
    { lights: [{ node: 'c' }, { edge: 'cd' }, { node: 'i', diagram: 'inner' }, { node: 'c' }] },
    {},
    { lights: [{ edge: 'cd' }, { edge: 'ij', diagram: 'inner' }, { node: 'a' }, { edge: 'ab' }] },
  ]

  it('names each shape and each connector once, in the order they are first named, and only those of the diagram asked for', () => {
    expect(lightsOf(steps)).toEqual({ nodes: ['c', 'a'], edges: ['cd', 'ab'] })
    expect(lightsOf(steps, null)).toEqual(lightsOf(steps))
    expect(lightsOf(steps, 'inner')).toEqual({ nodes: ['i'], edges: ['ij'] })
    expect(lightsOf(steps, 'elsewhere')).toEqual({ nodes: [], edges: [] })
    expect(lightsOf(steps.slice(0, 1), 'inner')).toEqual({ nodes: ['i'], edges: [] })
  })

  it('names nothing for no steps, a step with no lights and a step whose lights are no list', () => {
    expect(lightsOf([])).toEqual({ nodes: [], edges: [] })
    expect(lightsOf([{}, undefined])).toEqual({ nodes: [], edges: [] })
    expect(lightsOf([{ lights: 'all' as unknown as ScenarioStep['lights'] }])).toEqual({ nodes: [], edges: [] })
  })
})
