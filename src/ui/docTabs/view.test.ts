// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { resetApp } from '../../commands/defs/testkit'
import type { FakeCamera } from '../../commands/defs/testkit'
import { newSubDiagram } from '../../model/diagrams'
import type { ArchDocument, CameraPose } from '../../model/types'
import { diagram } from '../../persistence/testing/app'
import { putView, takeView } from '../../persistence/view'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * The two doors of src/persistence/view.ts that the diagrams' tabs read: the view of a diagram taken as it
 * leaves the stage, and given back at once when it returns.
 */

const POSE: CameraPose = { position: [10, 400, 10], target: [10, 0, 10], projection: 'orthographic', zoom: 2.5 }
let camera: FakeCamera

function withADiagramInside(): ArchDocument {
  const doc = diagram('Mine')
  doc.diagrams = { g_in: newSubDiagram('Inside API', 'g_in') }
  doc.nodes.n_api.explodesTo = 'g_in'
  return doc
}

const poses = () => camera.calls.filter(([name]) => name === 'setPose')

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  camera = resetApp(withADiagramInside())
})

describe('the view of a diagram, taken', () => {
  it('is what the window and the camera show of the diagram on the stage', () => {
    const { doc } = useDoc.getState()
    useUI.setState({ viewMode: '3d', projection: 'orthographic', pinnedLayerId: doc.layers[0].id })
    expect(takeView()).toEqual({ id: doc.id, mode: '3d', projection: 'orthographic', layer: doc.layers[0].id, pinned: true, trail: [], pose: camera.getPose() })
  })

  it('names the diagram that left and the way into it, where it is asked of one that left the stage this moment', () => {
    useDoc.getState().enterDiagram('n_api')
    const left = useDoc.getState().doc
    useDoc.setState({ doc: diagram('Another') })
    expect(takeView(left)).toMatchObject({ id: left.id, trail: ['n_api'] })
  })
})

describe('the view of a diagram, given back', () => {
  it('does nothing where the memory is of another diagram than the one on the stage', () => {
    const memory = { ...takeView(), id: 'd_elsewhere', mode: '3d' as const, pose: POSE }
    putView(memory)
    expect(useUI.getState().viewMode).toBe('2d')
    expect(poses()).toEqual([])
  })

  it('sets flat or 3D, the projection, the layer and its pin at once and hands the camera the pose in the same turn', () => {
    const { doc } = useDoc.getState()
    putView({ id: doc.id, mode: '3d', projection: 'orthographic', layer: doc.layers[0].id, pinned: true, trail: [], pose: POSE })
    expect(useUI.getState()).toMatchObject({ viewMode: '3d', projection: 'orthographic', activeLayerId: doc.layers[0].id, pinnedLayerId: doc.layers[0].id })
    expect(poses()).toEqual([['setPose', POSE, { animate: false }]])
  })

  it('walks nowhere where the document already stands in the diagram the view was taken in', () => {
    useDoc.getState().enterDiagram('n_api')
    const memory = { ...takeView(), pose: POSE }
    const stands = useDoc.getState().doc
    putView(memory)
    expect(useDoc.getState().doc).toBe(stands)
  })

  it('goes out to the main diagram and in through the memory’s shapes where the document stands elsewhere', () => {
    useDoc.getState().enterDiagram('n_api')
    const inside = { ...takeView(), pose: POSE }
    useDoc.getState().exitDiagram()
    putView(inside)
    expect(useDoc.getState().doc.openDiagramId).toBe('g_in')
    putView({ ...inside, trail: [] })
    expect(useDoc.getState().doc.openDiagramId ?? null).toBeNull()
  })

  it('never asks the address: a view taken flat comes back flat under ?mode=3d', () => {
    window.history.replaceState(null, '', '/?mode=3d')
    useUI.setState({ viewMode: '3d' })
    putView({ ...takeView(), mode: '2d' })
    expect(useUI.getState().viewMode).toBe('2d')
  })

  it('leaves the camera where it is where the way into the diagram is gone', () => {
    const { doc } = useDoc.getState()
    putView({ id: doc.id, mode: '2d', projection: 'perspective', layer: 'l_gone', pinned: false, trail: ['n_gone'], pose: POSE })
    expect(poses()).toEqual([])
  })
})
