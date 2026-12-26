// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { alongStageWay, layVersion, setStage } from './layVersion'
import tabSource from './sync.ts?raw'

/** The one place that lays a sent version of the drawing on the stage, held by what the store holds after it. */

/** A drawing of a lighthouse: two shapes on the main diagram, and two inside the shape `lamp`. */
function lighthouse(): ArchDocument {
  const doc = createDocument('Lighthouse')
  doc.id = 'd_lighthouse'
  return applyOps(doc, [
    { op: 'addShape', id: 'lamp', kind: 'roundedBox', label: 'Lamp room', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'stair', kind: 'box', label: 'Stair', position: { x: 300, z: 0 } },
    { op: 'createSubDiagram', shape: 'lamp', name: 'Inside the lamp room' },
    { op: 'addShape', id: 'lens', kind: 'box', label: 'Lens', diagram: 'g1', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'wick', kind: 'box', label: 'Wick', diagram: 'g1', position: { x: 300, z: 0 } },
  ]).doc
}

/** A later version of the lighthouse: these operations on it. */
const later = (ops: readonly unknown[]): ArchDocument => applyOps(lighthouse(), ops).doc

/** How often the store was set while `work` ran, and what it holds of history and of unsaved work after it. */
function counted(work: () => void): { sets: number; revision: number; undo: number; redo: number; unsaved: boolean } {
  let sets = 0
  const from = useDoc.getState().revision
  const unheard = useDoc.subscribe(() => void (sets += 1))
  work()
  unheard()
  const { revision, past, future, dirty } = useDoc.getState()
  return { sets, revision: revision - from, undo: past.length, redo: future.length, unsaved: dirty }
}

beforeEach(() => {
  useDoc.getState().setDocument(lighthouse())
})

describe('a sent version of the drawing on the stage, laid by a caller with nothing of its own', () => {
  it('stands on the main diagram as the very object that was sent, frozen, after one setting of the store', () => {
    const sent = later([{ op: 'addShape', id: 'bell', kind: 'box', label: 'Fog bell', position: { x: 600, z: 0 } }])
    let laid: ArchDocument | null = null
    const after = counted(() => void (laid = layVersion(sent)))
    expect(laid).toBe(sent)
    expect(useDoc.getState().doc).toBe(sent)
    expect([Object.isFrozen(sent), Object.isFrozen(sent.nodes.bell.position)]).toEqual([true, true])
    expect(after).toEqual({ sets: 1, revision: 1, undo: 0, redo: 0, unsaved: false })
  })

  it('makes no step of Undo, empties no step of Redo and leaves the word of unsaved work as it stands', () => {
    useDoc.getState().renameDocument('Lighthouse, first draft')
    useDoc.getState().renameDocument('Lighthouse, second draft')
    useDoc.getState().undo()
    const before = counted(() => undefined)
    expect(before).toMatchObject({ undo: 1, redo: 1, unsaved: true })
    const after = counted(() => void layVersion(later([{ op: 'updateShape', shape: 'stair', label: 'Spiral stair' }])))
    expect(after).toEqual({ ...before, sets: 1, revision: 1 })
  })

  it('keeps the inner diagram open that the stage has open, with what the version says of that diagram', () => {
    expect(useDoc.getState().enterDiagram('lamp')).toBe(true)
    const way = useDoc.getState().doc.trail
    const sent = later([
      { op: 'updateShape', shape: 'wick', diagram: 'g1', label: 'Mantle' },
      { op: 'addShape', id: 'bell', kind: 'box', label: 'Fog bell', position: { x: 600, z: 0 } },
    ])
    expect(sent.openDiagramId ?? null).toBeNull()
    const laid = layVersion(sent)
    const { doc } = useDoc.getState()
    expect(doc).toBe(laid)
    expect(doc.openDiagramId).toBe('g1')
    expect(Object.values(doc.nodes).map((node) => node.label)).toEqual(['Lens', 'Mantle'])
    expect(doc.trail?.map((frame) => frame.viaNodeId)).toEqual(way?.map((frame) => frame.viaNodeId))
    // The main diagram of the version waits where the way came from: the shape that it added stands there.
    expect(Object.keys(doc.trail?.[0].nodes ?? {})).toContain('bell')
  })

  it('stands where the way ends once the shape of the way is gone, and throws nothing', () => {
    expect(useDoc.getState().enterDiagram('lamp')).toBe(true)
    const sent = later([{ op: 'removeShape', shape: 'lamp' }])
    expect(layVersion(sent)).toBe(sent)
    const { doc } = useDoc.getState()
    expect([doc.openDiagramId ?? null, Object.keys(doc.nodes)]).toEqual([null, ['stair']])
  })

  it('lays nothing of another drawing and says so: the store is not set', () => {
    const other = lighthouse()
    other.id = 'd_harbour_light'
    const stood = useDoc.getState().doc
    let laid: ArchDocument | null = stood
    const after = counted(() => void (laid = layVersion(other)))
    expect(laid).toBeNull()
    expect(after).toMatchObject({ sets: 0, revision: 0 })
    expect(useDoc.getState().doc).toBe(stood)
  })
})

describe('the parts that a tab calls with what is its own', () => {
  it('sets the history and the word of unsaved work that it is handed, and empties Redo with the history', () => {
    useDoc.getState().renameDocument('Lighthouse, first draft')
    useDoc.getState().undo()
    expect(useDoc.getState().future).toHaveLength(1)
    const stood = useDoc.getState().doc
    const sent = later([{ op: 'updateShape', shape: 'stair', label: 'Spiral stair' }])
    const after = counted(() => setStage(sent, { past: [stood], dirty: true }))
    expect(after).toEqual({ sets: 1, revision: 1, undo: 1, redo: 0, unsaved: true })
    expect(useDoc.getState().past[0]).toBe(stood)
  })

  it('opens a version along the way of the document that it is handed, and answers the version itself where no diagram is open', () => {
    const sent = later([])
    expect(alongStageWay(useDoc.getState().doc, sent)).toBe(sent)
    expect(useDoc.getState().enterDiagram('lamp')).toBe(true)
    expect(alongStageWay(useDoc.getState().doc, sent).openDiagramId).toBe('g1')
  })

  it('is the only place of the link of a tab that opens a version along a way', () => {
    expect(tabSource).not.toContain('openAlong')
    expect(tabSource).toContain("from './layVersion'")
  })
})
