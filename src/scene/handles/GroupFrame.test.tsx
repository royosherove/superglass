// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { footprintUnion } from '../../model/geometry'
import { group } from '../../model/group'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { Handles } from './Handles'
import { IDLE, useHandleState } from './handleStore'
import { visibleHandles } from './registry'

/**
 * The one frame round a group that is selected whole: which handles stand on the stage for a selection, asked of
 * the real handles in a react-three-fiber scene with no graphics card behind it. The camera looks straight down
 * at the middle of the drawing, one pixel a unit.
 */
extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

const state = (): RootState => store.getState()

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

const FRAME_CORNERS = ['frame:ne', 'frame:nw', 'frame:se', 'frame:sw']

/** Three boxes that are one group (`a`, `b`, `c`), two that are another (`d`, `e`) and a loose one (`f`), on one layer. */
function drawing(change: (doc: ArchDocument) => void = () => {}): ArchDocument {
  const doc = createDocument('Test')
  const layerId = doc.layers[0].id
  const places: Array<[ID, number, number]> = [['a', -200, -100], ['b', 0, -100], ['c', -100, 60], ['d', 220, -100], ['e', 220, 60], ['f', 0, 200]]
  for (const [id, x, z] of places) doc.nodes[id] = createNode({ id, layerId, kind: 'box', x, z })
  group(doc, ['a', 'b', 'c'], 'u1')
  group(doc, ['d', 'e'], 'u2')
  change(doc)
  return doc
}

/** The drawing on the stage with these shapes selected, and the handles drawn. */
function open(selected: ID[], change?: (doc: ArchDocument) => void): void {
  useDoc.getState().setDocument(drawing(change))
  useUI.setState({ selection: { nodeIds: selected, edgeIds: [] } })
  act(() => {
    store = root.render(<Handles />)
  })
  bridge.store = store
  frame()
  frame()
}

function select(nodeIds: ID[]): void {
  act(() => useUI.setState({ selection: { nodeIds, edgeIds: [] } }))
  frame()
}

const onStage = (): string[] =>
  visibleHandles()
    .map(({ entry }) => entry.id)
    .sort()
const corners = (): string[] => onStage().filter((id) => id.startsWith('frame:'))
/** Where a handle stands in the drawing. */
const placeOf = (id: string) => visibleHandles().find(({ entry }) => entry.id === id)!.entry.extent(state().camera, state().size.height)!.a
/** How far apart two handles stand in the drawing, across and down the page. */
const span = (from: string, to: string) => ({ across: placeOf(to).x - placeOf(from).x, down: placeOf(to).z - placeOf(from).z })
const boxOf = (ids: ID[]) => footprintUnion(ids.map((id) => useDoc.getState().doc.nodes[id]))!

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  useUI.setState({ viewMode: '2d', tool: 'select', editing: null, gesture: null, exporting: false, diagramTransition: null, gizmo: true, presenting: false })
  useHandleState.setState({ ...IDLE })
  root = createRoot(document.createElement('canvas'))
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: document.createElement('canvas'),
    shadowMap: { enabled: false, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
})

afterEach(() => {
  act(() => root.unmount())
  bridge.store = null
  useUI.setState({ viewMode: '2d', gizmo: true, exporting: false })
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the frame round a group that is selected whole', () => {
  it('has a handle on each of its four corners and no other handle, in the flat view; the corners stand at the corners of the box round its shapes', () => {
    open(['a', 'b', 'c'])
    expect(onStage()).toEqual(FRAME_CORNERS)
    const box = boxOf(['a', 'b', 'c'])
    expect(span('frame:nw', 'frame:se').across).toBeCloseTo(box.maxX - box.minX, 3)
    expect(span('frame:nw', 'frame:se').down).toBeCloseTo(box.maxZ - box.minZ, 3)
    expect(span('frame:nw', 'frame:ne').down).toBeCloseTo(0, 3)
    expect(span('frame:sw', 'frame:se').down).toBeCloseTo(0, 3)
  })

  it('in the 3D view with the gizmo on stands beside the gizmo of several shapes; with the gizmo off it stands alone', () => {
    useUI.setState({ viewMode: '3d' })
    open(['a', 'b', 'c'])
    expect(corners()).toEqual(FRAME_CORNERS)
    // Seen from straight above, as here, the handle of the heights has no way to go and is not drawn.
    expect(onStage().filter((id) => !id.startsWith('frame:'))).toEqual(['axis:plane', 'axis:x', 'axis:z'])

    act(() => useUI.setState({ gizmo: false }))
    frame()
    expect(onStage()).toEqual(FRAME_CORNERS)
  })

  it('stands for one whole group and for nothing else: not for a group and a loose shape, some shapes of a group, two groups or several loose shapes', () => {
    open(['a', 'b', 'c', 'f'])
    expect(onStage()).toEqual([])
    select(['a', 'b'])
    expect(onStage()).toEqual([])
    select(['a', 'b', 'c', 'd', 'e'])
    expect(onStage()).toEqual([])
    act(() => useDoc.getState().apply((d) => void group(d, ['a', 'b', 'c', 'd', 'e'], 'u3')))
    select(['a', 'b', 'c', 'd', 'e'])
    expect(corners()).toEqual(FRAME_CORNERS)
  })

  it('one shape of a group has the handles of one shape and no frame', () => {
    open(['a'])
    expect(corners()).toEqual([])
    expect(onStage()).toContain('resize:se')
    expect(onStage()).toContain('rotate')
  })

  it('stands round the shapes that can be changed: a locked shape of the group is left outside it, and a group of locked shapes has none', () => {
    open(['a', 'b', 'c'])
    const whole = span('frame:nw', 'frame:se')
    act(() => useDoc.getState().updateNode('c', { locked: true }))
    frame()
    const box = boxOf(['a', 'b'])
    expect(span('frame:nw', 'frame:se').across).toBeCloseTo(box.maxX - box.minX, 3)
    expect(span('frame:nw', 'frame:se').down).toBeCloseTo(box.maxZ - box.minZ, 3)
    expect(span('frame:nw', 'frame:se').down).toBeLessThan(whole.down)
    act(() => {
      useDoc.getState().updateNode('a', { locked: true })
      useDoc.getState().updateNode('b', { locked: true })
    })
    frame()
    expect(onStage()).toEqual([])
  })

  it('is not there while a picture of the stage is made, with another tool and while a text is typed', () => {
    open(['a', 'b', 'c'])
    for (const hides of [{ exporting: true }, { tool: 'connect' as const }, { editing: { type: 'node' as const, id: 'a' } }]) {
      act(() => useUI.setState(hides))
      frame()
      expect(onStage(), JSON.stringify(hides)).toEqual([])
      act(() => useUI.setState({ exporting: false, tool: 'select', editing: null }))
      frame()
      expect(onStage()).toEqual(FRAME_CORNERS)
    }
  })

  it('while one of its corners is dragged the corners stay, and the gizmo and the handle of the heights are away', () => {
    useUI.setState({ viewMode: '3d' })
    open(['a', 'b', 'c'])
    act(() => {
      useUI.setState({ gesture: 'resize' })
      useHandleState.setState({ pressed: 'frame:se', dragging: true })
    })
    frame()
    expect(onStage()).toEqual(FRAME_CORNERS)
    act(() => {
      useUI.setState({ gesture: null })
      useHandleState.setState({ pressed: null, dragging: false })
    })
    frame()
    expect(onStage().length).toBeGreaterThan(FRAME_CORNERS.length)
  })

  it('has no corners where the box is too small on the screen for four', () => {
    open(['a', 'b', 'c'])
    const camera = state().camera as THREE.OrthographicCamera
    camera.zoom = 0.02
    camera.updateProjectionMatrix()
    frame()
    frame()
    expect(onStage()).toEqual([])
  })
})
