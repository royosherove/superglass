import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setPointedWork } from '../../commands/pointedWork'
import { group } from '../../model/group'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { sayNamesUnderPoint } from '../names'
import type { Projector } from './labelPlacement'
import { edgeNear, pointedAt, pointedFor, pointedNow, selectionNear, selectTarget, targetByKey, targetFromHover, targetOf } from './menuTarget'
import { mountFakeStage } from './testing/fakeStage'

const store = () => useDoc.getState()
const ui = () => useUI.getState()

/** One pixel per world unit, seen straight from above, world origin at pixel (400, 300). */
const topDown: Projector = (p) => ({ x: 400 + p.x, y: 300 + p.z, behind: false })

/** The same view as a real scene root, with `hovered` objects under the pointer. */
const mountStage = (hovered: number) => mountFakeStage({ hovered })

let layer = ''
let a = ''
let b = ''
let edge = ''

beforeEach(() => {
  store().newDocument('Test')
  layer = store().doc.layers[0].id
  // Two 160 × 80 boxes: a around pixel (400, 300), b around pixel (700, 300).
  a = store().addNode({ layerId: layer, x: 0, z: 0 })
  b = store().addNode({ layerId: layer, x: 300, z: 0 })
  edge = store().addEdge({ source: a, target: b })!
  useUI.setState({
    selection: { nodeIds: [], edgeIds: [] },
    hoveredNodeId: null,
    hoveredEdgeId: null,
    focusLayerIds: [],
    ghostLayerIds: [],
    shownNodeIds: null,
  })
})

afterEach(() => {
  bridge.store = null
})

describe('what the scene hovers', () => {
  it('is the target: a shape first, then a connector, else empty space', () => {
    expect(targetFromHover({ nodeId: a, edgeId: edge })).toEqual({ type: 'node', id: a })
    expect(targetFromHover({ nodeId: null, edgeId: edge })).toEqual({ type: 'edge', id: edge })
    expect(targetFromHover({ nodeId: null, edgeId: null })).toEqual({ type: 'empty' })
  })

  it('is ignored when it names something that no longer exists', () => {
    expect(targetFromHover({ nodeId: 'gone', edgeId: 'gone' })).toEqual({ type: 'empty' })
  })

  it('is read from the stores and the scene', () => {
    expect(pointedNow()).toEqual({ nodeId: null, edgeId: null, onSceneObject: false })
    mountStage(1)
    useUI.setState({ hoveredNodeId: a })
    expect(pointedNow()).toEqual({ nodeId: a, edgeId: null, onSceneObject: true })
  })
})

describe('a right-click on a selection handle', () => {
  it('is a right-click on the selected shape', () => {
    const selection = { nodeIds: [a], edgeIds: [] }
    // The gizmo in the middle of the shape, a corner handle, the rotate knob just outside a corner.
    for (const at of [{ x: 400, y: 300 }, { x: 320, y: 260 }, { x: 495, y: 254 }]) {
      expect(selectionNear(store().doc, selection, topDown, at)).toEqual({ type: 'node', id: a })
    }
  })

  it('is not when it is far from the selection', () => {
    const selection = { nodeIds: [a], edgeIds: [] }
    // Over the other, unselected shape: one of its connection dots, say.
    expect(selectionNear(store().doc, selection, topDown, { x: 700, y: 300 })).toBeNull()
    expect(selectionNear(store().doc, selection, topDown, { x: 400, y: 500 })).toBeNull()
  })

  it('covers the frame around several selected shapes', () => {
    const c = store().addNode({ layerId: layer, x: 300, z: 300 })
    const selection = { nodeIds: [a, c], edgeIds: [] }
    // The far corner of the frame around both, which is near neither of them.
    expect(selectionNear(store().doc, selection, topDown, { x: 780, y: 260 })).toEqual({ type: 'node', id: a })
  })

  it('is a right-click on the selected connector when it is on its line', () => {
    const selection = { nodeIds: [], edgeIds: [edge] }
    // Halfway between the two shapes, where a bend handle would be; then well off the line.
    expect(selectionNear(store().doc, selection, topDown, { x: 550, y: 304 })).toEqual({ type: 'edge', id: edge })
    expect(selectionNear(store().doc, selection, topDown, { x: 550, y: 380 })).toBeNull()
  })

  it('needs a selection', () => {
    expect(selectionNear(store().doc, { nodeIds: [], edgeIds: [] }, topDown, { x: 400, y: 300 })).toBeNull()
    expect(selectionNear(store().doc, { nodeIds: ['gone'], edgeIds: ['gone'] }, topDown, { x: 400, y: 300 })).toBeNull()
  })
})

describe('the target of a right-click', () => {
  const at = { x: 400, y: 300 }

  it('is what the scene hovers, whatever is selected', () => {
    mountStage(1)
    ui().select({ nodeIds: [b] })
    expect(targetOf({ nodeId: a, edgeId: null, onSceneObject: true }, at)).toEqual({ type: 'node', id: a })
  })

  it('is the selection when the pointer is on one of its handles', () => {
    mountStage(1)
    ui().select({ nodeIds: [a] })
    expect(targetOf({ nodeId: null, edgeId: null, onSceneObject: true }, at)).toEqual({ type: 'node', id: a })
  })

  it('is empty space next to the selection when the pointer is on nothing', () => {
    mountStage(0)
    ui().select({ nodeIds: [a] })
    expect(targetOf({ nodeId: null, edgeId: null, onSceneObject: false }, { x: 400, y: 380 })).toEqual({ type: 'empty' })
  })

  it('is empty space when the reacting object is not near the selection', () => {
    mountStage(1)
    ui().select({ nodeIds: [b] })
    expect(targetOf({ nodeId: null, edgeId: null, onSceneObject: true }, { x: 100, y: 100 })).toEqual({ type: 'empty' })
  })
})

describe('a right-click on a piece of work of a run', () => {
  /** The tile of a piece of work takes the pointer: the scene hovers no shape, and something reacts under the pointer. */
  const onTile = { nodeId: null, edgeId: null, onSceneObject: true }

  afterEach(() => setPointedWork(null))

  it('that rests at a shape is a right-click on that shape', () => {
    mountStage(1)
    setPointedWork(7, b)
    expect(targetOf(onTile, { x: 700, y: 262 })).toEqual({ type: 'node', id: b })
  })

  it('is on its shape for the tile of the work inside a shape too, which is no piece to follow', () => {
    mountStage(1)
    setPointedWork(null, a)
    expect(targetOf(onTile, { x: 400, y: 262 })).toEqual({ type: 'node', id: a })
  })

  it('that travels a connector is the canvas’s, as before', () => {
    mountStage(1)
    setPointedWork(7)
    expect(targetOf(onTile, { x: 550, y: 300 })).toEqual({ type: 'empty' })
  })

  it('is the canvas’s again once the pointer has left the piece, and when its shape is gone', () => {
    mountStage(1)
    setPointedWork(7, b)
    setPointedWork(null)
    expect(targetOf(onTile, { x: 700, y: 262 })).toEqual({ type: 'empty' })
    setPointedWork(7, 'gone')
    expect(targetOf(onTile, { x: 700, y: 262 })).toEqual({ type: 'empty' })
  })

  it('gives way to what the scene hovers', () => {
    mountStage(1)
    setPointedWork(7, b)
    expect(targetOf({ nodeId: a, edgeId: null, onSceneObject: true }, { x: 400, y: 300 })).toEqual({ type: 'node', id: a })
  })
})

describe('selecting the target', () => {
  it('selects an unselected shape on its own, and keeps a selection it is part of', () => {
    const c = store().addNode({ layerId: layer, x: 600 })
    ui().select({ nodeIds: [a, b] })
    selectTarget({ type: 'node', id: a })
    expect(ui().selection.nodeIds).toEqual([a, b])
    selectTarget({ type: 'node', id: c })
    expect(ui().selection.nodeIds).toEqual([c])
  })

  it('selects an unselected connector, and leaves the selection alone on empty space', () => {
    ui().select({ nodeIds: [a] })
    selectTarget({ type: 'empty' })
    expect(ui().selection).toEqual({ nodeIds: [a], edgeIds: [] })
    selectTarget({ type: 'edge', id: edge })
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [edge] })
  })

  it('selects the whole group of an unselected shape, as a press on it does, and leaves out what is off the stage', () => {
    const c = store().addNode({ layerId: layer, x: 600 })
    const d = store().addNode({ layerId: layer, x: 900 })
    store().apply((draft) => void group(draft, [a, b, c], 'u1'))
    selectTarget({ type: 'node', id: b })
    expect(ui().selection.nodeIds).toEqual([a, c, b])
    selectTarget({ type: 'node', id: a })
    expect(ui().selection.nodeIds).toEqual([a, c, b])
    ui().select({ nodeIds: [d] })
    selectTarget({ type: 'node', id: c })
    expect(ui().selection.nodeIds).toEqual([a, b, c])
    ui().select({ nodeIds: [a] })
    selectTarget({ type: 'node', id: b })
    expect(ui().selection.nodeIds).toEqual([b])
    ui().select({ nodeIds: [] })
    ui().showOnly([a, b, d])
    selectTarget({ type: 'node', id: a })
    expect(ui().selection.nodeIds).toEqual([b, a])
  })

  it('in a drawing with no group selects what it selected before there were groups', () => {
    ui().select({ nodeIds: [a], edgeIds: [edge] })
    selectTarget({ type: 'node', id: b })
    expect(ui().selection).toEqual({ nodeIds: [b], edgeIds: [] })
    selectTarget({ type: 'node', id: b })
    expect(ui().selection).toEqual({ nodeIds: [b], edgeIds: [] })
  })
})

describe('what is under a finger: the scene has nothing to say, a finger does not hover', () => {
  it('is the shape the finger is on', () => {
    mountStage(0)
    expect(pointedAt({ x: 400, y: 300 })).toEqual({ nodeId: a, edgeId: null, onSceneObject: true })
    expect(pointedAt({ x: 760, y: 330 })).toEqual({ nodeId: b, edgeId: null, onSceneObject: true })
    expect(targetOf(pointedAt({ x: 400, y: 300 }), { x: 400, y: 300 })).toEqual({ type: 'node', id: a })
  })

  it('is the connector running under the finger, within a finger\'s reach', () => {
    mountStage(0)
    // Between the two boxes, a little off the line.
    expect(pointedAt({ x: 550, y: 308 })).toEqual({ nodeId: null, edgeId: edge, onSceneObject: true })
    expect(pointedAt({ x: 550, y: 340 })).toEqual({ nodeId: null, edgeId: null, onSceneObject: false })
    expect(edgeNear(store().doc, topDown, { x: 550, y: 308 }, 16)).toBe(edge)
    expect(edgeNear(store().doc, topDown, { x: 550, y: 308 }, 4)).toBeNull()
    expect(edgeNear(store().doc, topDown, { x: 550, y: 300 }, 16, () => false)).toBeNull()
  })

  it('is the shape whose name is read on a plate there, whatever is behind the plate, and not one that would not answer a mouse', () => {
    mountStage(0)
    const takeBack = sayNamesUnderPoint((at, answers) => (Math.abs(at.x - 400) < 20 && Math.abs(at.y - 300) < 8 && answers(b, false) ? b : null))
    try {
      expect(pointedAt({ x: 405, y: 300 })).toEqual({ nodeId: b, edgeId: null, onSceneObject: true })
      expect(pointedAt({ x: 430, y: 300 }).nodeId).toBe(a)
      ui().showOnly([a])
      expect(pointedAt({ x: 405, y: 300 }).nodeId).toBe(a)
    } finally {
      takeBack()
    }
  })

  it('is empty space where nothing is', () => {
    mountStage(0)
    expect(targetOf(pointedAt({ x: 100, y: 100 }), { x: 100, y: 100 })).toEqual({ type: 'empty' })
  })

  it('is the shape itself, not the box around it: the corner of a diamond is empty space', () => {
    mountStage(0)
    const diamond = store().addNode({ layerId: layer, kind: 'diamond', x: 0, z: 200, size: { width: 160, depth: 100, height: 40 } })
    expect(pointedAt({ x: 400, y: 500 }).nodeId).toBe(diamond)
    expect(pointedAt({ x: 330, y: 460 }).nodeId).toBeNull()
  })

  it('leaves out what would not answer a mouse either', () => {
    mountStage(0)
    store().updateLayer(layer, { locked: true })
    expect(pointedAt({ x: 400, y: 300 }).nodeId).toBeNull()
    store().updateLayer(layer, { locked: false })
    // Out of focus.
    useUI.setState({ focusLayerIds: ['another-layer'] })
    expect(pointedAt({ x: 400, y: 300 }).nodeId).toBeNull()
    expect(pointedAt({ x: 550, y: 300 }).edgeId).toBeNull()
    useUI.setState({ focusLayerIds: [] })
    // Out of sight.
    ui().showOnly([b])
    expect(pointedAt({ x: 400, y: 300 }).nodeId).toBeNull()
    expect(pointedAt({ x: 550, y: 300 }).edgeId).toBeNull()
    expect(pointedAt({ x: 700, y: 300 }).nodeId).toBe(b)
  })

  it('takes the scene at its word when it has one (Ctrl-click with a mouse)', () => {
    mountStage(1)
    useUI.setState({ hoveredNodeId: b })
    // The pointer is over a, but the scene says b: a handle of b drawn over a, say.
    expect(pointedFor({ x: 400, y: 300 }).nodeId).toBe(b)
    mountStage(0)
    useUI.setState({ hoveredNodeId: null })
    expect(pointedFor({ x: 400, y: 300 }).nodeId).toBe(a)
  })
})

describe('a menu asked for by a key', () => {
  it('is the canvas’s, at the middle of the stage, with nothing selected', () => {
    mountStage(0)
    expect(targetByKey()).toEqual({ target: { type: 'empty' }, at: { x: 400, y: 300 } })
  })

  it('is the selected shape’s, at its middle on the screen', () => {
    mountStage(0)
    ui().select({ nodeIds: [b] })
    const asked = targetByKey()!
    expect(asked.target).toEqual({ type: 'node', id: b })
    expect([Math.round(asked.at.x), Math.round(asked.at.y)]).toEqual([700, 300])
  })

  it('is at the middle of the frame round several selected shapes', () => {
    mountStage(0)
    ui().select({ nodeIds: [a, b] })
    const asked = targetByKey()!
    expect(asked.target).toEqual({ type: 'node', id: a })
    expect([Math.round(asked.at.x), Math.round(asked.at.y)]).toEqual([550, 300])
  })

  it('is the selected connector’s, on its line', () => {
    mountStage(0)
    ui().select({ edgeIds: [edge] })
    const asked = targetByKey()!
    expect(asked.target).toEqual({ type: 'edge', id: edge })
    expect(asked.at.x).toBeGreaterThan(400)
    expect(asked.at.x).toBeLessThan(700)
    expect(Math.round(asked.at.y)).toBe(300)
  })

  it('stands at the middle of the stage for a selection that is out of view', () => {
    mountStage(0)
    store().updateNodes([b], { position: { x: 5000, z: 0 } })
    ui().select({ nodeIds: [b] })
    expect(targetByKey()).toEqual({ target: { type: 'node', id: b }, at: { x: 400, y: 300 } })
  })

  it('never changes the selection', () => {
    mountStage(0)
    ui().select({ nodeIds: [a, b] })
    targetByKey()
    expect(ui().selection.nodeIds).toEqual([a, b])
  })

  it('is nothing while there is no stage', () => {
    expect(targetByKey()).toBeNull()
  })
})

describe('a right-click on a band of a Sankey', () => {
  const NOTHING = { nodeId: null, edgeId: null, onSceneObject: false }
  const none = () => null

  it('is on the connector that a click there would select, where the scene names nothing under the pointer and no loop is there', () => {
    expect(targetOf(NOTHING, { x: 550, y: 250 }, none, () => 'band')).toEqual({ type: 'edge', id: 'band' })
    expect(targetOf(NOTHING, { x: 550, y: 250 }, () => 'loop', () => 'band')).toEqual({ type: 'loop', id: 'loop' })
    expect(targetOf(NOTHING, { x: 550, y: 250 }, none, none)).toEqual({ type: 'empty' })
  })

  it('is on a shape as before: the bands are not asked', () => {
    const never = () => {
      throw new Error('asked')
    }
    expect(targetOf({ nodeId: a, edgeId: null, onSceneObject: true }, { x: 0, y: 0 }, never, never)).toEqual({ type: 'node', id: a })
  })
})

describe('a right-click on the line of a loop', () => {
  const NOTHING = { nodeId: null, edgeId: null, onSceneObject: false }
  let loop = ''
  beforeEach(() => {
    loop = store().addHomeLoop({ home: a, end: b }) as string
  })

  it('is on the loop that a click there would pick, where the scene names nothing under the pointer', () => {
    expect(targetOf(NOTHING, { x: 550, y: 250 }, () => loop)).toEqual({ type: 'loop', id: loop })
    expect(targetOf(NOTHING, { x: 550, y: 250 }, () => null)).toEqual({ type: 'empty' })
    expect(targetOf(NOTHING, { x: 550, y: 250 })).toEqual({ type: 'empty' })
  })

  it('is on a shape, a connector or a handle as before: the loop is not asked', () => {
    const never = () => {
      throw new Error('asked')
    }
    expect(targetOf({ nodeId: a, edgeId: null, onSceneObject: true }, { x: 400, y: 300 }, never)).toEqual({ type: 'node', id: a })
    expect(targetOf({ nodeId: null, edgeId: edge, onSceneObject: true }, { x: 550, y: 300 }, never)).toEqual({ type: 'edge', id: edge })
    mountStage(1)
    ui().select({ nodeIds: [a] })
    expect(targetOf(pointedNow(), { x: 470, y: 300 }, never)).toEqual({ type: 'node', id: a })
  })

  it('picks the loop as a click picks it: what was selected is let go; and the key that opens the menu of the selection knows no loop', () => {
    ui().select({ nodeIds: [a] })
    selectTarget({ type: 'loop', id: loop })
    expect([ui().pickedHomeLoopId, ui().selection]).toEqual([loop, { nodeIds: [], edgeIds: [] }])
    mountStage(0)
    expect(targetByKey()?.target).toEqual({ type: 'empty' })
  })
})
