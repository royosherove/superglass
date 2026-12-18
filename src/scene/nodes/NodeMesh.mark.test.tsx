// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The mark of a state on the real shape of the stage: a shape that has a state takes a slot of the one object
 * of the marks (../cornerMarks) and tells it how it stands from its own step. What a mark looks like and how
 * wide it is at a zoom are held by the rows of that folder.
 */

// The AI factory's looks, the sheets of the layers and the scene's text: stand-ins that the rows turn.
vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)

import { applyOps } from '../../api/ops'
import { createNode } from '../../model/defaults'
import { rotateLocal } from '../../model/geometry'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { setNodeState } from '../../ui/inspector/edits'
import { CornerMarks } from '../cornerMarks/CornerMarks'
import { drawn, geometry, handed, objects, seen } from '../cornerMarks/marks.testkit'
import { seatOnStage } from '../cornerMarks/markRules'
import { stageFrame } from '../factory/frame'
import { DIMMED_OPACITY } from './constants'
import { LeavingNodeMesh, NodeMesh } from './NodeMesh'
import { emphasis, layers } from './ringLooks.testkit'
import { closeStage, frame, look, node, openStage, shape, show, SHAPES } from './ringStage.testkit'

/**
 * Puts this on the stage inside the marks, as the canvas does, and draws a frame: flat, from above, a unit of
 * the drawing one pixel wide, so that a mark is as wide in pixels as in the drawing.
 */
function onStage(children: ReactNode): void {
  show(<CornerMarks>{children}</CornerMarks>)
  look(1)
  frame()
}

/** Puts these shapes of the diagram on that stage. */
const mount = (ids: readonly string[]) => onStage(ids.map((id) => <NodeMesh key={id} id={id} />))

/** Changes the drawing as a person or an agent does, and draws a frame. */
function change(how: () => void): void {
  act(how)
  frame()
}

/** The row "State" of the side panel writes this word on these shapes. */
const sayState = (ids: readonly string[], word: string) => change(() => setNodeState(ids, word))
/** An agent sends these operations. */
const agentSends = (ops: Parameters<typeof applyOps>[1]) => change(() => useDoc.setState({ doc: applyOps(useDoc.getState().doc, ops).doc }))
/** The form the first mark shows: its cell of the one picture. */
const cell = () => handed().array[7]

let pictures: ReturnType<typeof vi.spyOn>

beforeEach(async () => {
  await openStage()
  stageFrame.width = 800
  stageFrame.height = 600
  stageFrame.pixelRatio.value = 1
  const context = { fillStyle: '', clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, closePath() {}, fill() {} }
  pictures = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
})

afterEach(() => {
  closeStage()
  vi.restoreAllMocks()
})

describe('a drawing in which no shape has a state', () => {
  it('holds no object of the marks and paints no picture for them, through every frame', () => {
    mount(SHAPES)
    frame()
    expect(objects()).toEqual([])
    expect(pictures).not.toHaveBeenCalled()
  })
})

describe('a shape that has a state', () => {
  it.each(SHAPES)('a %s wears one mark at its south-west, on the shape, lifted with it', (id) => {
    sayState([id], 'planned')
    mount([id])
    expect(objects()).toHaveLength(1)
    const [mark] = seen()
    const { position, size } = node(id)
    expect(mark.strength).toBe(1)
    expect(mark.solid).toBe(1)
    expect(mark.x).toBeLessThan(position.x)
    expect(mark.x - mark.across / 2).toBeGreaterThanOrEqual(position.x - size.width / 2 - 1e-6)
    expect(mark.z).toBeGreaterThan(position.z)
    expect(mark.z + mark.across / 2).toBeLessThanOrEqual(position.z + size.depth / 2 + 1e-6)
    expect(mark.y).toBeGreaterThan(shape(id).position.y)
  })

  it('a shape that is not rectangular and a picture are seated by their own face: the picture hands its outline', () => {
    sayState(['diamond', 'robot'], 'built')
    mount(['diamond', 'robot'])
    const [onDiamond, onPicture] = seen()
    const diamond = node('diamond')
    const seat = seatOnStage('bottom-left', 'diamond', diamond.size)
    expect(onDiamond.x).toBeCloseTo(diamond.position.x + seat.x + seat.across / 2, 4)
    expect(onDiamond.z).toBeCloseTo(diamond.position.z + seat.z - seat.across / 2, 4)
    // A picture stands taller than its base: its mark lies level with the top of its relief, above the mark of a block of its size.
    const picture = node('robot')
    expect(onPicture.y - shape('robot').position.y).toBeGreaterThan(seatOnStage('bottom-left', 'box', picture.size).y)
  })

  it('moves and turns with its shape: what was its south-west is its north-west after a quarter turn', () => {
    sayState(['box'], 'tested')
    mount(['box'])
    const before = seen()[0]
    const from = node('box').position
    const local = { x: before.x - from.x, z: before.z - from.z }
    change(() =>
      useDoc.getState().apply((draft) => {
        draft.nodes.box.position = { x: from.x + 120, z: from.z - 40 }
        draft.nodes.box.rotation = 90
      }),
    )
    const turned = rotateLocal(node('box'), local.x, local.z)
    const after = seen()[0]
    expect(after.x).toBeCloseTo(from.x + 120 + turned.x, 4)
    expect(after.z).toBeCloseTo(from.z - 40 + turned.z, 4)
    expect(after.z).toBeLessThan(from.z - 40)
    // The shape's own object is where the mark was told it is.
    expect(shape('box').position.x).toBe(from.x + 120)
  })

  it('is as solid as its shape: fainter while another shape is lit and on a layer that fades, and not drawn with a layer that is not there', () => {
    sayState(['box'], 'open')
    mount(['box'])
    emphasis.set('box', 0.4)
    frame()
    expect(seen()[0].solid).toBeCloseTo(0.4, 6)
    layers.set(node('box').layerId, 0.5)
    frame()
    expect(seen()[0].solid).toBeCloseTo(0.2, 6)
    layers.set(node('box').layerId, 0)
    frame()
    expect(seen()[0].solid).toBe(0)
    expect(shape('box').visible).toBe(false)
  })

  it('is as faint as its shape while another layer is in focus, and whole again when the focus is let go', () => {
    sayState(['box'], 'built')
    mount(['box'])
    change(() => useUI.setState({ focusLayerIds: ['another-layer'] }))
    expect(seen()[0].solid).toBeCloseTo(DIMMED_OPACITY, 6)
    change(() => useUI.setState({ focusLayerIds: [] }))
    expect(seen()[0].solid).toBe(1)
  })

  it('a shape that leaves the drawing fades its mark with it, and the mark is gone when the shape is', () => {
    sayState(['box'], 'closed')
    const doc = useDoc.getState().doc
    const leaving = { progress: 0.5 }
    onStage(<LeavingNodeMesh node={doc.nodes.box} doc={doc} leaving={leaving} />)
    const half = seen()[0].solid
    expect(half).toBeGreaterThan(0)
    expect(half).toBeLessThan(1)
    leaving.progress = 0.9
    frame()
    expect(seen()[0].solid).toBeLessThan(half)
    onStage(null)
    expect(objects()).toEqual([])
  })
})

describe('a state that is set, turned and taken off', () => {
  it('by the row State: the mark comes, shows the other form and goes, and one Undo takes each step back', () => {
    mount(['box', 'cylinder'])
    expect(objects()).toEqual([])
    sayState(['box'], 'planned')
    expect(geometry().instanceCount).toBe(1)
    const planned = cell()
    sayState(['box'], 'built')
    expect(geometry().instanceCount).toBe(1)
    expect(cell()).not.toBe(planned)
    sayState(['box'], 'None')
    expect(objects()).toEqual([])
    // The object of the marks is made anew when a first shape has a state again: its forms are told apart, not named.
    change(() => useDoc.getState().undo())
    expect(node('box').state).toBe('built')
    expect(geometry().instanceCount).toBe(1)
    const built = cell()
    change(() => useDoc.getState().undo())
    expect(node('box').state).toBe('planned')
    expect(geometry().instanceCount).toBe(1)
    expect(cell()).not.toBe(built)
    change(() => useDoc.getState().undo())
    expect(objects()).toEqual([])
    change(() => useDoc.getState().redo())
    expect(geometry().instanceCount).toBe(1)
  })

  it('by the operations of an agent: the stage follows the drawing, whoever wrote it', () => {
    mount(['box', 'cylinder'])
    agentSends([{ op: 'updateShape', shape: 'Queue', state: 'planned' }])
    expect(geometry().instanceCount).toBe(1)
    const planned = cell()
    agentSends([
      { op: 'updateShape', shape: 'Queue', state: 'tested' },
      { op: 'updateShape', shape: 'Store', state: 'on hold' },
    ])
    expect(geometry().instanceCount).toBe(2)
    expect(cell()).not.toBe(planned)
    agentSends([
      { op: 'updateShape', shape: 'Queue', state: null },
      { op: 'updateShape', shape: 'Store', state: null },
    ])
    expect(objects()).toEqual([])
  })
})

describe('what the marks cost', () => {
  it('a camera that moves writes no number of a mark and hands the graphics card nothing', () => {
    sayState(['box', 'diamond', 'person'], 'built')
    mount(['box', 'diamond', 'person'])
    drawn()
    const version = handed().version
    frame()
    look(0.4)
    frame()
    look(2, 40)
    frame()
    expect(handed().version).toBe(version)
    expect(handed().updateRanges).toEqual([])
  })

  it('three hundred shapes with a state are one object more in the scene', () => {
    const ids = Array.from({ length: 300 }, (_, at) => `many-${at}`)
    act(() =>
      useDoc.getState().apply((draft) => {
        for (const [at, id] of ids.entries()) draft.nodes[id] = { ...createNode({ id, kind: 'box', layerId: draft.layers[0].id, x: (at % 20) * 200, z: 2000 + Math.floor(at / 20) * 120 }), state: 'planned' }
      }),
    )
    mount(ids)
    expect(objects()).toHaveLength(1)
    expect(geometry().instanceCount).toBe(300)
  })
})
