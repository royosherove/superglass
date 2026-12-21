// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { endAttachY, nodeBaseY } from '../../model/geometry'
import type { ArchDocument, EdgeEnd, NodeItem, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { Ray3 } from '../handles/axisMath'
import { findSlide } from '../handles/dropTarget'
import { startEndDrag } from '../handles/edgeDrags'
import { IDLE, useHandleState } from '../handles/handleStore'
import { cancelRimDrag, startRimDrag } from '../inside/rimDrag'
import { useRim } from '../inside/rimState'
import { endCarry, landCarried } from './carry'
import { useVisuals } from './visuals'

/**
 * What the stage is told of a carried end on the wall of a shape that stands tall (`carriedOnWall`), against
 * the real rule, the real drag of an end and the real stores. The scene is a stand-in: in the 3D view an eye
 * that looks north and down at 45 degrees with one pixel a unit, so the south walls stand before it; in the
 * flat view it looks straight down.
 *
 * A made-up yard: a silo 200 by 120 and 120 high, a ledge 32 high, a low bench, a pen (a zone), and a hose
 * from the bench to the south wall of the silo.
 */
const eye = vi.hoisted(() => ({ flat: false, root: null as unknown }))
const S = Math.SQRT1_2

vi.mock('../bridge', () => ({
  bridge: {
    camera: null,
    store: null,
    pointer: { clientX: 0, clientY: 0, overStage: false },
    get root() {
      return eye.root
    },
  },
  pointerRay: (x: number, y: number) => rayThrough({ x, y }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: eye.flat ? y : 2 * y * Math.SQRT1_2 + planeY }),
  worldToScreen: (p: Vec3) => ({ x: p.x, y: eye.flat ? p.z : (p.z - p.y) * Math.SQRT1_2, behind: false }),
  invalidate: () => {},
}))
vi.mock('./index', () => ({ interaction: { claimPointer: vi.fn() } }))
vi.mock('./controller', async (original) => ({ ...(await original<typeof import('./controller')>()), claimPointer: vi.fn() }))
vi.mock('../../ui/inside/ends', () => ({
  readEnd: (doc: ArchDocument) => ({ rows: Object.keys(doc.nodes).map((id) => ({ id, greyed: false })) }),
}))
vi.mock('../../ui/inside/setEndInside', () => ({ setEndInside: vi.fn() }))

interface Pixel {
  x: number
  y: number
}

/** The ray of the eye through a pixel. Hoisted: the stand-in bridge asks it. */
function rayThrough(at: Pixel): Ray3 {
  const s = Math.SQRT1_2
  return eye.flat
    ? { origin: { x: at.x, y: 5000, z: at.y }, direction: { x: 0, y: -1, z: 0 } }
    : { origin: { x: at.x, y: (3000 - at.y) * s, z: (3000 + at.y) * s }, direction: { x: 0, y: -s, z: -s } }
}

const SILO = { width: 200, depth: 120, height: 120 }

function yard(): ArchDocument {
  const doc = createDocument('yard')
  const layerId = doc.layers[0].id
  for (const node of [
    createNode({ id: 'pen', layerId, kind: 'zone', x: 700, z: 0, size: { width: 300, depth: 200 } }),
    createNode({ id: 'silo', layerId, kind: 'box', x: 0, z: 0, size: SILO }),
    createNode({ id: 'ledge', layerId, kind: 'box', x: 350, z: 0, size: { width: 160, depth: 100, height: 32 } }),
    createNode({ id: 'bench', layerId, kind: 'box', x: -400, z: 300 }),
  ]) {
    doc.nodes[node.id] = node
  }
  doc.edges.hose = createEdge({ id: 'hose', source: 'bench', target: 'silo', targetSide: 's', targetOffset: 0.4 })
  return doc
}

const doc = (): ArchDocument => useDoc.getState().doc
const node = (id: string): NodeItem => doc().nodes[id]
const told = () => useVisuals.getState().carriedOnWall

/** The pixel at which a point of the south wall of a shape is seen: `along` from its middle, `up` over its base. */
function onSouthWall(id: string, along: number, up: number): Pixel {
  const z = node(id).position.z + node(id).size.depth / 2
  return { x: node(id).position.x + along, y: eye.flat ? z : (z - nodeBaseY(doc(), node(id)) - up) * S }
}

/** The pixel at which a point of the top face of a shape is seen, given on the plan from its middle. */
function onTopFace(id: string, x: number, z: number): Pixel {
  return { x: node(id).position.x + x, y: (node(id).position.z + z - nodeBaseY(doc(), node(id)) - node(id).size.height) * S }
}

function press(at: Pixel): ThreeEvent<PointerEvent> {
  const nativeEvent = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: at.x, clientY: at.y })
  return { clientX: at.x, clientY: at.y, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

function fire(type: 'pointermove' | 'pointerup', at: Pixel, mod = false): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: at.x, clientY: at.y, ctrlKey: mod, metaKey: mod }))
}

/** Takes the hose's end on the silo where it is drawn and carries it through `over`, without letting go. */
function takeEnd(...over: Pixel[]): void {
  const at = getRoutes(doc()).get('hose')!.points.at(-1)!
  expect(startEndDrag(press({ x: at.x, y: eye.flat ? at.z : (at.z - at.y) * S }), 'hose', 'target')).toBe(true)
  for (const pixel of over) fire('pointermove', pixel)
}

/** An end carried to a pixel by the one door of the drags, with nothing in front of the rule. */
function carriedTo(at: Pixel, snap = true, shows?: { wallPlaces: boolean }) {
  return landCarried(doc(), rayThrough(at), at, { accept: () => true, otherId: 'bench', snap, scaleAt: () => 1 }, null, shows)
}

function open(flat: boolean): void {
  eye.flat = flat
  eye.root = null
  useDoc.getState().setDocument(yard())
  useUI.setState({ selection: { nodeIds: [], edgeIds: ['hose'] }, viewMode: flat ? '2d' : '3d', gesture: null, toasts: [], focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null })
  useHandleState.setState({ ...IDLE })
  useVisuals.setState({ carriedTo: null, carriedOnWall: null })
  useRim.setState({ drag: null })
}

beforeEach(() => open(false))
afterEach(() => {
  fire('pointerup', { x: -5000, y: -5000 })
  cancelRimDrag()
  endCarry()
  // A frame that was asked for meanwhile finds no scene.
  eye.root = null
})

describe('an end carried over the wall of a shape that stands tall', () => {
  it('tells the shape, the wall and the place that holds the end: near the middle, half way up', () => {
    takeEnd(onSouthWall('silo', 3, 58))
    expect(told()).toEqual({ nodeId: 'silo', side: 's', held: { offset: 0, rise: 0.5 } })
    expect(useVisuals.getState().carriedTo).toEqual({ nodeId: 'silo', dot: null })
  })

  it('tells the wall and no place between the places', () => {
    takeEnd(onSouthWall('silo', 40, 90))
    expect(told()).toEqual({ nodeId: 'silo', side: 's', held: null })
  })

  it('tells the place at the foot in the middle where the dot of that side holds too', () => {
    takeEnd(onSouthWall('silo', 2, 9))
    expect(told()).toEqual({ nodeId: 'silo', side: 's', held: { offset: 0, rise: 0 } })
    expect(useVisuals.getState().carriedTo).toEqual({ nodeId: 'silo', dot: 's' })
  })

  it('with the snap off tells the wall and no place, wherever the end is', () => {
    takeEnd()
    fire('pointermove', onSouthWall('silo', 1, 60), true)
    expect(told()).toEqual({ nodeId: 'silo', side: 's', held: null })
    fire('pointermove', onSouthWall('silo', 0, 4), true)
    expect(told()).toEqual({ nodeId: 'silo', side: 's', held: null })
  })

  it('tells one wall at a time: from the south wall on to the top face by the east side', () => {
    takeEnd(onSouthWall('silo', 60, 110))
    expect(told()?.side).toBe('s')
    fire('pointermove', onTopFace('silo', 92, 0))
    expect(told()).toEqual({ nodeId: 'silo', side: 'e', held: { offset: 0, rise: 1 } })
  })

  it('300 ends carried onto the south wall: the place told is the one whose offset and rise the answer says; with the snap off none', () => {
    let state = 4606
    const next = (): number => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32
    let held = 0
    for (let i = 0; i < 300; i++) {
      const at = onSouthWall('silo', (next() * 2 - 1) * 86, 1 + next() * 118)
      const answer = carriedTo(at)?.attachment
      const says = answer && answer.side !== 'auto' ? answer : null
      const onPlace = says !== null && [-1, 0, 1].includes(says.offset) && [0, 0.5, 1].includes(says.rise ?? NaN)
      expect(told()).toEqual({ nodeId: 'silo', side: 's', held: onPlace ? { offset: says.offset, rise: says.rise } : null })
      if (onPlace) held++
      carriedTo(at, false)
      expect(told()).toEqual({ nodeId: 'silo', side: 's', held: null })
    }
    expect(held).toBeGreaterThan(20)
    expect(held).toBeLessThan(280)
  })
})

describe('nothing is told of a wall', () => {
  it('from straight above', () => {
    open(true)
    takeEnd(onSouthWall('silo', 30, 0), { x: 30, y: 40 })
    expect(useVisuals.getState().carriedTo?.nodeId).toBe('silo')
    expect(told()).toBeNull()
  })

  it('on a box 32 high, on a zone and over the middle of the top face', () => {
    expect(carriedTo(onSouthWall('ledge', 20, 20))?.node.id).toBe('ledge')
    expect(told()).toBeNull()
    expect(carriedTo({ x: 700 - 148, y: 40 * S })?.node.id).toBe('pen')
    expect(told()).toBeNull()
    expect(carriedTo(onTopFace('silo', 0, 0))?.attachment).toEqual({ side: 'auto' })
    expect(told()).toBeNull()
  })

  it('on a wall at the back that the end slides on', () => {
    const silo = node('silo')
    const at = { x: 30, y: (-60 - endAttachY(doc(), silo)) * S }
    const slide = findSlide(doc(), rayThrough(at), silo, endAttachY(doc(), silo), { snap: true, scaleAt: () => 1, current: { nodeId: 'silo', side: 'n' } })
    expect(slide?.attachment).toMatchObject({ side: 'n' })
    expect(landCarried(doc(), rayThrough(at), at, { accept: () => true, otherId: 'bench', snap: true, scaleAt: () => 1 }, slide)).toBe(slide)
    expect(useVisuals.getState().carriedTo?.nodeId).toBe('silo')
    expect(told()).toBeNull()
  })

  it('off every shape, after the let-go and after Escape', () => {
    takeEnd(onSouthWall('silo', 3, 58))
    expect(told()).not.toBeNull()
    fire('pointermove', { x: 900, y: 900 })
    expect(told()).toBeNull()
    fire('pointermove', onSouthWall('silo', 3, 58))
    fire('pointerup', onSouthWall('silo', 3, 58))
    expect(told()).toBeNull()
    expect(doc().edges.hose.target).toMatchObject<Partial<EdgeEnd>>({ side: 's', offset: 0, rise: 0.5 })

    takeEnd(onSouthWall('silo', 99, 118))
    expect(told()).toEqual({ nodeId: 'silo', side: 's', held: { offset: 1, rise: 1 } })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(told()).toBeNull()
    expect(useVisuals.getState().carriedTo).toBeNull()
  })

  it('by a drag that keeps no height: the arrow of a diagram inside carried over the same wall', () => {
    expect(carriedTo(onSouthWall('silo', 3, 58), true, { wallPlaces: false })?.attachment).toEqual({ side: 's', offset: 0, rise: 0.5 })
    expect(told()).toBeNull()

    eye.root = { camera: new THREE.OrthographicCamera(-640, 640, 360, -360, 1, 9000), size: { width: 1280, height: 720 }, gl: { domElement: document.createElement('canvas') } }
    expect(startRimDrag(press({ x: 900, y: 900 }), { key: 'rim', edgeId: 'hose', end: 'target', y: 0, factory: false, onTap: vi.fn() })).toBe(true)
    fire('pointermove', onSouthWall('silo', 3, 58))
    expect(useRim.getState().drag).toMatchObject({ key: 'rim', overId: 'silo' })
    expect(useVisuals.getState().carriedTo?.nodeId).toBe('silo')
    expect(told()).toBeNull()
  })
})
