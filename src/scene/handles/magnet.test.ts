// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { tiny } from '../../samples/testing'
import { workflowFlat } from '../../samples/workflow'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { cancelHandleDrag } from './drag'
import { startBendMove, startLinePull } from './edgeDrags'
import { useHandleState } from './handleStore'
import { planOf } from './waypointMath'

/**
 * Rule B's magnet at the zooms a person works at: a slid leg that stands off the grid is brought back into
 * line from 6 px either side of its own place, however near the view is. The scene is a stand-in camera that
 * looks straight down with `view.zoom` pixels per world unit: a pointer at client (x, y) is over the plan's
 * point (x / zoom, y / zoom), and one pixel is 1 / zoom units.
 *
 * The drawn line rounds each corner (12 units), so a corner of the plan lies 4.97 units off it: asked of the
 * drawn line, a leg at its very own place was "on the line" only where 6 px is more than that (under 1.2 px a
 * unit), and never at the zoom `tiny` opens with.
 */
const view = vi.hoisted(() => ({ zoom: 1 }))

vi.mock('../bridge', () => {
  const camera = new THREE.OrthographicCamera(-640, 640, 360, -360, 0.1, 20000)
  camera.position.set(0, 5000, 0)
  camera.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0))
  const root = {
    get camera() {
      camera.zoom = view.zoom
      return camera
    },
    size: { width: 1280, height: 720 },
    internal: { lastEvent: { current: null } },
    events: {},
  }
  return {
    bridge: { camera: null, root, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
    pointerRay: (x: number, y: number) => ({ origin: { x: x / view.zoom, y: 5000, z: y / view.zoom }, direction: { x: 0, y: -1, z: 0 } }),
    screenToPlane: (x: number, y: number, planeY: number) => ({ x: x / view.zoom, y: planeY, z: y / view.zoom }),
    worldToScreen: (p: { x: number; z: number }) => ({ x: p.x * view.zoom, y: p.z * view.zoom, behind: false }),
    invalidate: () => {},
  }
})
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))

function press(x: number, y: number): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y })
  return { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

/** Where the pointer was last seen: a press is let go where it is. */
let pointer = { x: 0, y: 0 }

function fire(type: 'pointermove' | 'pointerup', x: number, y: number): void {
  pointer = { x, y }
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: x, clientY: y }))
}

const letGo = (): void => fire('pointerup', pointer.x, pointer.y)

const doc = (): ArchDocument => useDoc.getState().doc
const bends = (id: ID): Vec2[] | undefined => doc().edges[id].waypoints
const corners = (id: ID): Vec2[] => planOf(getRoutes(doc()).get(id)!.points).corners
const hollow = (): boolean => useHandleState.getState().givenBack !== null

function open(document: ArchDocument, edgeId: ID, zoom: number): void {
  // A press a failed case left held would take the next one's.
  cancelHandleDrag()
  view.zoom = zoom
  useDoc.getState().setDocument(document)
  useUI.setState({ selection: { nodeIds: [], edgeIds: [edgeId] }, viewMode: '2d', gesture: null, toasts: [] })
  useHandleState.setState({ hovered: null, pressed: null, dragging: false, endPreview: null, inHand: null, givenBack: null })
}

/**
 * Presses the upright middle leg of a connector at its middle, pulls it 48 px aside and brings it back to
 * `px` pixels from its own place. Answers whether the handle is hollow there; the press is still held.
 */
function pullAndReturn(edgeId: ID, px: number): boolean {
  const [, a, b] = corners(edgeId)
  const x = a.x * view.zoom
  const y = ((a.z + b.z) / 2) * view.zoom
  expect(startLinePull(press(x, y), edgeId)).toBe(true)
  fire('pointermove', x + 24, y)
  fire('pointermove', x + 48, y)
  expect(bends(edgeId)).toHaveLength(2)
  expect(hollow()).toBe(false)
  fire('pointermove', x + px, y)
  return hollow()
}

/** `tiny` with Route 100 units down: Client > Route has three legs, the middle one upright at x -77.5. */
function tinyWithThreeLegs(): ArchDocument {
  const next: ArchDocument = JSON.parse(JSON.stringify(tiny()))
  next.nodes.n_b.position.z = 100
  return next
}

/** The plan's own case: `dev-workflow`, a connector whose middle leg stands off the grid, at about x -1133. */
const OFF_GRID = 'e_production_issue_to_decide_triage'
function workflowBare(): ArchDocument {
  const next: ArchDocument = JSON.parse(JSON.stringify(workflowFlat()))
  delete next.edges[OFF_GRID].waypoints
  return next
}

describe("rule B's magnet for a slid leg, at every zoom", () => {
  // As `tiny` opens at 1280 x 720 (1.34 px a unit), as `dev-workflow` opens (0.29), fitted to the connector
  // (0.97) and four wheel notches closer (2.0); 4 px a unit is closer than any of them.
  for (const zoom of [0.29, 0.97, 1.34, 2, 4]) {
    it(`tiny, a middle leg off the grid, at ${zoom} px a unit: hollow within 6 px of its own place, and let go there nothing is left`, () => {
      const start = tinyWithThreeLegs()
      const leg = planOf(getRoutes(start).get('e_ab')!.points).corners[1].x
      expect(leg).toBe(-77.5)
      for (const px of [-5, -3, -1, 0, 1, 3, 5]) {
        open(start, 'e_ab', zoom)
        const before = doc()
        expect(pullAndReturn('e_ab', px), `${px} px from its own place`).toBe(true)
        // Not written, and the grid is not applied: the leg is drawn where it stands by itself.
        expect(bends('e_ab')).toBeUndefined()
        expect(corners('e_ab')[1].x).toBe(leg)
        letGo()
        expect(doc()).toBe(before)
        expect(useDoc.getState().past).toHaveLength(0)
        expect(hollow()).toBe(false)
      }
    })
  }

  it('beyond 6 px the leg is kept where the pointer puts it, on the grid', () => {
    for (const zoom of [1.34, 2, 4]) {
      for (const px of [-8, 8]) {
        open(tinyWithThreeLegs(), 'e_ab', zoom)
        expect(pullAndReturn('e_ab', px), `${px} px at ${zoom} px a unit`).toBe(false)
        const at = bends('e_ab')!
        expect(at).toHaveLength(2)
        expect(at[0].x % 20 === 0 && at[0].x === at[1].x).toBe(true)
        letGo()
      }
    }
  })

  for (const zoom of [0.29, 0.97, 2]) {
    it(`dev-workflow's leg off the grid at ${zoom} px a unit: hollow from -5 to +5 px, and let go at its own place no bend point is left`, () => {
      const start = workflowBare()
      const leg = planOf(getRoutes(start).get(OFF_GRID)!.points).corners[1].x
      // The document's own router has it more than 3 units off a grid line: with the grid first it never came back.
      expect(Math.abs(leg - Math.round(leg / 20) * 20)).toBeGreaterThan(3)
      for (const px of [-5, -2, 0, 2, 5]) {
        open(start, OFF_GRID, zoom)
        const before = doc()
        expect(pullAndReturn(OFF_GRID, px), `${px} px from its own place`).toBe(true)
        expect(bends(OFF_GRID)).toBeUndefined()
        letGo()
        expect(doc()).toBe(before)
      }
      // 8 px away it is no magnet's: the leg lands on a grid line and stays there (the tidy end keeps the one
      // corner the line needs).
      open(start, OFF_GRID, zoom)
      expect(pullAndReturn(OFF_GRID, 8)).toBe(false)
      letGo()
      expect(bends(OFF_GRID)?.length).toBeGreaterThan(0)
      expect(corners(OFF_GRID)[1].x).not.toBe(leg)
      expect(Math.abs(corners(OFF_GRID)[1].x % 20)).toBe(0)
    })
  }

  it('a bend point of a right-angled connector, dragged back onto a corner of the line, is given back too', () => {
    // One corner of the three-legged line is held by a bend point 40 units off it; brought back to 4 px from
    // the corner the line has anyway (where the drawn line is rounded), it is not written.
    const start = tinyWithThreeLegs()
    start.edges.e_ab.waypoints = [{ x: -40, z: 0 }]
    open(start, 'e_ab', 2)
    const y = getRoutes(doc()).get('e_ab')!.points[0].y
    startBendMove(press(-40 * 2, 0), 'e_ab', 0, { x: -40, y, z: 0 })
    fire('pointermove', -60 * 2, 20 * 2)
    expect(hollow()).toBe(false)
    fire('pointermove', -77.5 * 2 + 4, 0 + 4)
    expect(hollow()).toBe(true)
    expect(bends('e_ab')).toBeUndefined()
    letGo()
    expect(bends('e_ab')).toBeUndefined()
    expect(corners('e_ab')[1]).toEqual({ x: -77.5, z: 0 })
  })
})
