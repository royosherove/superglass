import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps, createFromOps } from '../api/ops'
import type { ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { doc, resetApp } from './defs/testkit'
import { layDrawing } from './layDrawing'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

/** Each step of the store: whether another diagram was opened by it, and whether shapes came or went in the whole drawing. */
let steps: { walked: boolean; to: ID | null }[] = []
let stop = (): void => {}

beforeEach(() => {
  resetApp(
    createFromOps('Bakery', [
      { op: 'addShape', kind: 'box', id: 'bakery', label: 'Bakery' },
      { op: 'createSubDiagram', shape: 'bakery', name: 'Inside' },
      { op: 'addShape', kind: 'box', id: 'oven', label: 'Oven', diagram: 'Inside' },
      { op: 'addShape', kind: 'box', id: 'counter', label: 'Counter', diagram: 'Inside' },
      { op: 'createSubDiagram', shape: 'oven', name: 'In the oven', diagram: 'Inside' },
      { op: 'addShape', kind: 'box', id: 'tray', label: 'Tray', diagram: 'In the oven' },
    ]).doc,
  )
  useDoc.getState().enterDiagram('bakery')
  useDoc.getState().enterDiagram('oven')
  steps = []
  stop = useDoc.subscribe((state, before) => {
    if (state.doc !== before.doc) steps.push({ walked: (state.doc.openDiagramId ?? null) !== (before.doc.openDiagramId ?? null), to: state.doc.openDiagramId ?? null })
  })
})

afterEach(() => stop())

describe('an answer laid while a diagram inside a shape is open', () => {
  it('keeps that diagram open where the answer still has it', () => {
    const open = doc().openDiagramId
    expect(layDrawing(applyOps(doc(), [{ op: 'removeShape', shape: 'counter', diagram: 'Inside' }]).doc)).toBe(true)
    expect([doc().openDiagramId, Object.keys(doc().nodes)]).toEqual([open, ['tray']])
    expect(steps).toEqual([{ walked: false, to: open }])
  })

  it('leaves that diagram first where the answer has it no more, so that the change is a step of its own', () => {
    const inside = doc().trail![1].diagramId
    expect(layDrawing(applyOps(doc(), [{ op: 'removeShape', shape: 'oven', diagram: 'Inside' }]).doc)).toBe(true)
    expect([doc().openDiagramId, Object.keys(doc().nodes)]).toEqual([inside, ['counter']])
    expect(steps).toEqual([{ walked: true, to: inside }, { walked: false, to: inside }])
    useDoc.getState().undo()
    expect(Object.keys(doc().nodes).sort()).toEqual(['counter', 'oven'])
  })

  it('goes out as far as it must', () => {
    expect(layDrawing(applyOps(doc(), [{ op: 'removeShape', shape: 'bakery' }]).doc)).toBe(true)
    expect([doc().openDiagramId ?? null, Object.keys(doc().nodes)]).toEqual([null, []])
    expect(steps.map(({ walked }) => walked)).toEqual([true, true, false])
  })
})
