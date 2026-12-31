// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import type { ArchDocument, Vec2, Vec3 } from '../../model/types'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { HANDLING_SAYS, startLinePull } from './edgeDrags'
import { useHandleState } from './handleStore'
import { routeWith } from '../../ui/connectors/handling/loops'
import { isRise, planOf } from './waypointMath'

/**
 * A pull on the run that holds the rise between two layers, seen at a slant: the same pointer is over another
 * place of the plan on each sheet, so a drag that reads the wrong sheet shows at once. (linePull.test.ts looks
 * straight down, where every sheet gives the same place.)
 *
 * The stand-in camera: a pointer at client (x, y) is over the point (x + SLANT * h, h, z = y) of the sheet at
 * height h, one pixel a world unit.
 */
const { SLANT } = vi.hoisted(() => ({ SLANT: 0.5 }))

vi.mock('../bridge', () => {
  const high = 5000
  const long = Math.hypot(SLANT, 1)
  return {
    bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
    pointerRay: (x: number, y: number) => ({
      origin: { x: x + SLANT * high, y: high, z: y },
      direction: { x: -SLANT / long, y: -1 / long, z: 0 },
    }),
    screenToPlane: (x: number, y: number, planeY: number) => ({ x: x + SLANT * planeY, y: planeY, z: y }),
    worldToScreen: (p: Vec3) => ({ x: p.x - SLANT * p.y, y: p.z, behind: false }),
    invalidate: () => {},
  }
})
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))

const EDGE = 'e_schedule_to_fetch'

/** The reference with this connector led to the middle of its shape: its run holds the rise halfway. */
function reference(): ArchDocument {
  const doc = agentPlatform()
  const edge = doc.edges[EDGE]
  delete edge.target.offset
  edge.waypoints = [edge.waypoints![0], { x: edge.waypoints![0].x, z: doc.nodes[edge.target.nodeId].position.z }]
  return doc
}

function press(x: number, y: number): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y })
  return { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

function fire(type: 'pointermove' | 'pointerup', x: number, y: number): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: x, clientY: y }))
}

/** Where on the screen a point in space is. */
const seen = (p: Vec3): { x: number; y: number } => ({ x: p.x - SLANT * p.y, y: p.z })
const points = (): Vec3[] => getRoutes(useDoc.getState().doc).get(EDGE)!.points
const bends = (): Vec2[] | undefined => useDoc.getState().doc.edges[EDGE].waypoints

/** The run that holds the rise: the corner before it, the rise's foot and head, the corner after it. */
function run(): { from: Vec3; foot: Vec3; head: Vec3; to: Vec3 } {
  const route = points()
  const rise = route.findIndex((_, i) => isRise(route, i))
  return { from: route[rise - 1], foot: route[rise], head: route[rise + 1], to: route[rise + 2] }
}

/** A place on the run in space: `part` of the way from `a` to `b`. */
function between(a: Vec3, b: Vec3, part = 0.5): Vec3 {
  return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part, z: a.z + (b.z - a.z) * part }
}

beforeEach(() => {
  // A test that failed in the middle of a drag leaves it open: end it, so the next one can begin.
  fire('pointerup', 0, 0)
  useDoc.getState().setDocument(reference())
  useUI.setState({ selection: { nodeIds: [], edgeIds: [EDGE] }, viewMode: '3d', gesture: null, toasts: [] })
  useHandleState.setState({ hovered: null, pressed: null, dragging: false, endPreview: null, inHand: null, givenBack: null })
})

describe('a pull on the run that holds the rise, seen at a slant', () => {
  it('lies on two sheets: upright on the plan, the rise in its middle', () => {
    const { from, foot, head, to } = run()
    expect(from.x).toBe(to.x)
    expect(from.y).toBe(foot.y)
    expect(head.y).toBe(to.y)
    expect(Math.abs(from.y - to.y)).toBeGreaterThan(100)
    // At this slant the same pointer is over places of the two sheets far further apart than the run can slide.
    expect(SLANT * Math.abs(from.y - to.y)).toBeGreaterThan(100)
  })

  it('follows the pointer on the half beyond the rise as on the half before it: the same two corners', () => {
    const { from, foot, head, to } = run()
    const halves = { before: between(from, foot), beyond: between(head, to) }
    // Where the run stands by itself, with its two bend points taken off: the magnet's line.
    const home = planOf(routeWith(reference(), EDGE, [])!.points).corners[1].x
    expect(home).toBeCloseTo(-845.67, 1)
    for (const by of [40, -40]) {
      const left: Record<string, Vec2[]> = {}
      for (const [half, at] of Object.entries(halves)) {
        useDoc.getState().setDocument(reference())
        const down = seen(at)
        expect(startLinePull(press(down.x, down.y), EDGE), half).toBe(true)
        // The pointer travels across the run in several moves: the sheet is read again at each of them.
        for (const part of [0.25, 0.5, 0.75, 1]) {
          fire('pointermove', down.x + by * part, down.y)
          // Within 6 px of where the run stands without its two bend points it is given back (rule B): the
          // reference keeps this run 5.67 units aside of the router's own line.
          if (Math.abs(at.x + by * part - home) <= 6) {
            expect(bends(), `${half} ${by} at ${part}`).toBeUndefined()
            expect(useHandleState.getState().givenBack, `${half} ${by} at ${part}`).not.toBeNull()
            continue
          }
          expect(useHandleState.getState().givenBack, `${half} ${by} at ${part}`).toBeNull()
          const placed = bends()!
          expect(placed, `${half} ${by} at ${part}`).toHaveLength(2)
          // On the grid, within a step of where the pointer is on the sheet it took hold of.
          expect(Math.abs(placed[0].x - (at.x + by * part)), `${half} ${by} at ${part}`).toBeLessThanOrEqual(10)
          expect(placed[1].x).toBe(placed[0].x)
        }
        expect(bends(), `${half} ${by}`).toEqual([{ x: from.x + by, z: from.z }, { x: to.x + by, z: to.z }])
        left[half] = bends()!
        fire('pointerup', down.x + by, down.y)
        // The whole run slid, and the rise went with it.
        const after = planOf(points()).corners
        expect(after.filter((c) => c.x === from.x + by).map((c) => c.z), `${half} ${by}`).toEqual([from.z, to.z])
        expect(useDoc.getState().past.length).toBe(1)
      }
      expect(left.beyond).toEqual(left.before)
    }
  })

  it('stays on the sheet it is on where the rise passes under the pointer and the other sheet would send it back', () => {
    const { from, head, to } = run()
    // Taken hold of just beyond the rise and pulled so that the rise moves past the pointer's place.
    const at = between(head, to, 0.04)
    const down = seen(at)
    expect(startLinePull(press(down.x, down.y), EDGE)).toBe(true)
    const places: Array<number | null> = []
    for (const part of [0.25, 0.5, 0.75, 1, 1, 1]) {
      fire('pointermove', down.x - 40 * part, down.y)
      places.push(bends()?.[0].x ?? null)
    }
    // The place in hand is now before the rise, on the other sheet; the run did not jump there and back.
    const { foot } = run()
    expect(Math.abs(foot.z - from.z)).toBeGreaterThan(Math.abs(at.z - from.z))
    // The first move passes within 6 px of the line the run takes without its bend points: given back there.
    expect(places).toEqual([null, from.x - 20, from.x - 20, from.x - 40, from.x - 40, from.x - 40])
    fire('pointerup', down.x - 40, down.y)
  })

  it('says its sentence for a pull on the part that rises, and bends nothing', () => {
    const { foot, head } = run()
    const before = useDoc.getState().doc
    const down = seen(between(foot, head))
    expect(startLinePull(press(down.x, down.y), EDGE)).toBe(true)
    fire('pointermove', down.x + 20, down.y)
    fire('pointermove', down.x + 40, down.y)
    fire('pointerup', down.x + 40, down.y)
    expect(useDoc.getState().doc).toBe(before)
    expect(useDoc.getState().past.length).toBe(0)
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual([HANDLING_SAYS.rise])
    expect(HANDLING_SAYS.rise).toBe("This part rises between two layers. A connector bends on a layer's sheet.")
  })
})
