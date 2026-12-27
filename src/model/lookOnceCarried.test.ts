import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The engine is tested where it lives; here a small stand-in works out a record and counts what it is asked.
vi.mock('../factory/engine', async () => (await import('../factory/testkit')).fakeEngine)

// The way into a shape's diagram is the stage's; nothing here goes inside.
vi.mock('../scene/diagramTransition', () => ({ openDiagramOf: async () => false, closeTo: async () => true }))

import { REDO_DELAY, useRun } from '../factory/runStore'
import { fake } from '../factory/testkit'
import { docOf } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { createDocument, createEdge, createNode } from './defaults'
import { DEFAULT_FACTORY_DOC, withoutRefs } from './factory'
import type { ArchDocument, ID, ScenarioStep, StepLook } from './types'
import { applyUnwrap, planUnwrap } from './unwrap'
import { applyWrap, planWrap, wrapShape } from './wrap'

/*
 * A look for one step (`forThisStep`) keeps its word wherever the shapes of a drawing are followed: where
 * another shape of its step is deleted, where its shape goes inside a new shape and comes out again; and a
 * step that changes by the word alone leaves the run on the stage as it is.
 */

const JAMMED: StepLook = { node: 'press', label: 'Press: jammed', forThisStep: true }

/** Paper → Press → Cutter → Folder on one layer, with a story of these steps that starts at Paper. */
function printShop(steps: ScenarioStep[]): ArchDocument {
  const doc = createDocument('Print shop')
  const put = (id: ID, label: string, x: number): void => {
    doc.nodes[id] = createNode({ id, concept: 'step', label, layerId: doc.groundLayerId, x, z: 0, theme: 'classic' })
  }
  put('paper', 'Paper', -240)
  put('press', 'Press', 0)
  put('cutter', 'Cutter', 240)
  put('folder', 'Folder', 480)
  doc.edges.e1 = createEdge({ id: 'e1', source: 'paper', target: 'press' })
  doc.edges.e2 = createEdge({ id: 'e2', source: 'press', target: 'cutter' })
  doc.edges.e3 = createEdge({ id: 'e3', source: 'cutter', target: 'folder' })
  const told = { id: 'run', name: 'A print run', about: '', load: 'one' as const, starts: [{ at: { node: 'paper' }, when: 0 }], steps, changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } }
  doc.factory = { ...DEFAULT_FACTORY_DOC, scenarios: [told] }
  return doc
}

const looksOf = (doc: ArchDocument): StepLook[] | undefined => doc.factory?.scenarios[0].steps[0].looks

describe('a look for one step where the shapes of a drawing are followed', () => {
  it('keeps its word where another shape of its step is deleted', () => {
    const doc = printShop([{ id: 's1', hops: [], say: 'Jam.', looks: [{ node: 'cutter', label: 'Cutter: waiting' }, structuredClone(JAMMED)] }])
    const [step] = withoutRefs(doc.factory ?? DEFAULT_FACTORY_DOC, { nodes: new Set(['cutter']), edges: new Set(), diagram: null }).scenarios[0].steps
    expect(step.looks).toEqual([JAMMED])
    expect(Object.keys(step.looks?.[0] ?? {})).toEqual(['node', 'label', 'forThisStep'])
  })

  it('keeps its word where its shape goes inside a new shape, and where that shape is taken apart again', () => {
    const doc = printShop([{ id: 's1', hops: [], say: 'Jam.', looks: [structuredClone(JAMMED), { node: 'paper', label: 'Paper: low' }] }])
    const wrap = planWrap(doc, ['press', 'cutter'], wrapShape(doc, { concept: 'step', label: 'Print line' }, 'line'))
    if (!wrap) throw new Error('no plan to wrap')
    applyWrap(doc, doc, null, wrap, { diagram: 'inside', layers: wrap.layers.map((_, at) => `layer${at + 1}`) })
    expect(looksOf(doc)).toEqual([{ ...JAMMED, diagram: 'inside' }, { node: 'paper', label: 'Paper: low' }])
    const unwrap = planUnwrap(doc, doc, 'line', {})
    if (!unwrap) throw new Error('no plan to unwrap')
    applyUnwrap(doc, doc, null, unwrap)
    expect(looksOf(doc)).toEqual([JAMMED, { node: 'paper', label: 'Paper: low' }])
  })
})

describe('a step that changes by the word of a look alone', () => {
  const run = () => useRun.getState()

  beforeEach(() => {
    vi.useFakeTimers()
    fake.reset()
    // Through Basic and back: the store forgets under which view a run was last asked for.
    useUI.setState({ appMode: 'basic' })
    useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
    const doc = docOf(
      [
        { id: 'paper', x: 0, label: 'Paper' },
        { id: 'press', x: 240, label: 'Press' },
      ],
      [{ id: 'feed', source: 'paper', target: 'press' }],
    )
    doc.nodes.press.factory = { takes: 100 }
    useDoc.getState().setDocument(doc)
    useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
    useRun.getState().wantPart('keep')
    useRun.getState().setPart('load')
    fake.reset()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('leaves the run on the stage as it is: no run more is worked out', () => {
    const id = useDoc.getState().addScenario({ name: 'A print run', steps: [{ id: 's1', hops: [{ edge: 'feed' }], say: 'The sheet is fed.', at: { node: 'paper' }, looks: [{ node: 'press', label: 'Press: jammed' }] }] })
    useUI.getState().setScenario(id)
    run().seekBeat(0)
    const record = run().run
    const made = fake.calls.startSimulation
    expect(record).not.toBeNull()
    for (const looks of [[structuredClone(JAMMED)], [{ node: 'press', label: 'Press: jammed' }]] satisfies StepLook[][]) {
      useDoc.getState().updateScenario(id, (draft) => {
        draft.steps[0].looks = looks
      })
      expect(run().status).toBe('ready')
      vi.advanceTimersByTime(REDO_DELAY * 2)
      expect(run().run).toBe(record)
      expect(fake.calls.startSimulation).toBe(made)
    }
  })
})
