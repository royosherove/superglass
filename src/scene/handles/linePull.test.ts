// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IS_MAC } from '../../commands/registry'
import { nodeFootprint } from '../../geometry/outline'
import { getRoutes } from '../../geometry/routing'
import { createNode } from '../../model/defaults'
import { thereIn } from '../../model/phases'
import { FIXTURE_PHASES, phasesFixtureMoved } from '../../model/phasesFixture'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { tiny } from '../../samples/testing'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { DOT_OFFSET_PX } from '../interaction/dots'
import { flatCamera, STAGE } from '../interaction/view/testing'
import { useVisuals } from '../interaction/visuals'
import { nameRoom } from '../nodes/labelLayout'
import { giveBackBesideMoved, movedShapeSays, wentWithItSays } from './bendRemoval'
import { drawnRoutes } from './carried'
import { HANDLING_SAYS, pullAt, pullCursor, removeBend, removeBendInHand, startBendMove, startEndDrag, startLinePull } from './edgeDrags'
import { cancelHandleDrag } from './drag'
import { NONE_LEFT, useHandleState } from './handleStore'
import { DRAG_THRESHOLD } from './metrics'
import { doublingsBack, planOf } from './waypointMath'

/**
 * A pull on a connector's line, a drag of a bend point and of an end, against the real drag (drag.ts), the real
 * stores and the document's own router. The scene is a stand-in camera that looks straight down with one pixel
 * per world unit: a pointer at client (x, y) is over the plan's point (x, z = y).
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))

type Pointer = 'mouse' | 'pen' | 'touch'

function press(x: number, y: number, pointerType: Pointer = 'mouse'): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType, clientX: x, clientY: y })
  return { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType, ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

function fire(type: 'pointermove' | 'pointerup', x: number, y: number, init: PointerEventInit = {}): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: x, clientY: y, ...init }))
}

const doc = (): ArchDocument => useDoc.getState().doc
const bends = (id = 'e_ab'): Vec2[] | undefined => doc().edges[id].waypoints
const past = (): number => useDoc.getState().past.length
const corners = (id = 'e_ab'): Vec2[] => planOf(getRoutes(doc()).get(id)!.points).corners
const toasts = (): string[] => useUI.getState().toasts.map((t) => t.message)

/** Client > Route of the tiny example runs level from (-120, 0) to (-35, 0): one leg of 85 units. */
beforeEach(() => {
  useDoc.getState().setDocument(tiny())
  useUI.setState({ selection: { nodeIds: [], edgeIds: ['e_ab'] }, viewMode: '2d', gesture: null, toasts: [] })
  useHandleState.setState({ hovered: null, pressed: null, dragging: false, endPreview: null, inHand: null, givenBack: null })
})

describe('a press and a click on a connector', () => {
  it('write nothing to the document: a press that does not travel is a click', () => {
    const before = doc()
    expect(startLinePull(press(-80, 0), 'e_ab')).toBe(true)
    expect(doc()).toBe(before)
    fire('pointerup', -80, 0)
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
    expect(useHandleState.getState()).toMatchObject({ pressed: null, dragging: false, inHand: null })
  })

  it('becomes a pull after 3 px with a mouse, 4 with a pen, 8 with a finger', () => {
    expect(DRAG_THRESHOLD).toEqual({ mouse: 3, pen: 4, touch: 8 })
    for (const [pointer, travel] of [['mouse', 3], ['pen', 4], ['touch', 8]] as const) {
      useDoc.getState().setDocument(tiny())
      const before = doc()
      startLinePull(press(-80, 0, pointer), 'e_ab')
      fire('pointermove', -80, travel - 1, { pointerType: pointer })
      expect(useHandleState.getState().dragging, `${pointer} at ${travel - 1} px`).toBe(false)
      expect(doc()).toBe(before)
      fire('pointermove', -80, travel, { pointerType: pointer })
      expect(useHandleState.getState().dragging, `${pointer} at ${travel} px`).toBe(true)
      fire('pointerup', -80, 0, { pointerType: pointer })
    }
  })
})

describe('a pull on a right-angled connector slides the leg under the pointer', () => {
  it('stores the leg as its two corners, on the grid, in one undo step, the first of them in hand', () => {
    const before = doc()
    startLinePull(press(-67, 0), 'e_ab')
    fire('pointermove', -67, 30)
    fire('pointermove', -67, 44)
    expect(bends()).toEqual([{ x: -98.75, z: 40 }, { x: -56.25, z: 40 }])
    fire('pointerup', -67, 44)
    expect(bends()).toEqual([{ x: -98.75, z: 40 }, { x: -56.25, z: 40 }])
    // Five square legs, and no loop.
    expect(corners()).toHaveLength(6)
    expect(doublingsBack(getRoutes(doc()).get('e_ab')!.points)).toBe(0)
    expect(past()).toBe(1)
    expect(useHandleState.getState().inHand).toEqual({ edgeId: 'e_ab', index: 0 })
    // Nothing else of the connector is written.
    const { waypoints: _now, ...rest } = doc().edges.e_ab
    const { waypoints: _was, ...restBefore } = before.edges.e_ab
    expect(rest).toEqual(restBefore)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('Escape in the middle puts the document back, with nothing to undo', () => {
    const before = doc()
    startLinePull(press(-80, 0), 'e_ab')
    fire('pointermove', -80, 60)
    expect(bends()).toHaveLength(2)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
    expect(useHandleState.getState().inHand).toBeNull()
  })

  it('gives the leg back where it would lie on the line anyway: a hollow handle, and nothing written at the end', () => {
    const before = doc()
    startLinePull(press(-80, 0), 'e_ab')
    fire('pointermove', -80, 60)
    expect(bends()).toHaveLength(2)
    expect(useHandleState.getState().givenBack).toBeNull()
    // Back within 6 px of the line it would take without them: not written, and the grid is not applied.
    fire('pointermove', -80, 5)
    expect(bends()).toBeUndefined()
    expect(useHandleState.getState().givenBack).toMatchObject({ x: -80, z: 0 })
    fire('pointerup', -80, 5)
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
    expect(useHandleState.getState()).toMatchObject({ givenBack: null, inHand: null })
  })

  it('is not given back for its two corners alone: the bar of a U is pulled in, though its corners run along the line', () => {
    // Both ends leave northward: the line is a U over the two shapes, its bar 28 units above the higher one.
    useDoc.getState().apply((d) => {
      d.edges.e_ab.source = { nodeId: 'n_a', side: 'n', offset: 0 }
      d.edges.e_ab.target = { nodeId: 'n_b', side: 'n', offset: 0 }
    })
    const u = corners()
    expect(u).toHaveLength(4)
    const bar = u[1].z
    expect(bar).toBe(-83)
    expect(u[2].z).toBe(bar)
    const steps = past()
    // Pulled 10 px toward the shapes: both corners still lie on the uprights the line has anyway, the bar does
    // not. It is no hollow handle: the bar lands on the grid line it was pulled to.
    startLinePull(press(-80, bar), 'e_ab')
    fire('pointermove', -80, bar + 5)
    fire('pointermove', -80, bar + 10)
    expect(useHandleState.getState().givenBack).toBeFalsy()
    expect(corners()[1].z).toBe(-80)
    fire('pointerup', -80, bar + 10)
    expect(bends()?.length).toBeGreaterThan(0)
    expect(corners()).toHaveLength(4)
    expect(corners()[1].z).toBe(-80)
    expect(corners()[2].z).toBe(-80)
    expect(past()).toBe(steps + 1)
    // Pulled on and brought back to within 6 px of where the bar stands by itself, it is given back as ever.
    startLinePull(press(-80, -80), 'e_ab')
    fire('pointermove', -80, -70)
    expect(useHandleState.getState().givenBack).toBeFalsy()
    fire('pointermove', -80, bar + 1)
    expect(useHandleState.getState().givenBack).toBeTruthy()
    fire('pointerup', -80, bar + 1)
    expect(bends()).toBeUndefined()
    expect(corners()[1].z).toBe(bar)
  })

  it('with Mod held there is no magnet: the leg stays where it is put', () => {
    startLinePull(press(-80, 0), 'e_ab')
    fire('pointermove', -80, 60)
    fire('pointermove', -80, 5, { ctrlKey: true, metaKey: true })
    expect(bends()).toEqual([{ x: -98.75, z: 5 }, { x: -56.25, z: 5 }])
    expect(useHandleState.getState().givenBack).toBeNull()
    fire('pointerup', -80, 5, { ctrlKey: true, metaKey: true })
  })

  it('says beforehand what a pull would do: the two-way arrow square to the leg, in the flat view', () => {
    const ray = { origin: { x: -80, y: 5000, z: 2 }, direction: { x: 0, y: -1, z: 0 } }
    const pull = pullAt(doc(), 'e_ab', ray)
    expect(pull).toMatchObject({ kind: 'slide', axis: 'x', leg: 0 })
    expect(pullCursor(pull, true)).toBe('ns-resize')
    expect(pullCursor(pull, false)).toBe('move')
    expect(pullCursor({ ...pull!, axis: 'z' }, true)).toBe('ew-resize')
    expect(pullCursor({ ...pull!, kind: 'bend' }, true)).toBe('move')
    expect(pullCursor({ ...pull!, kind: 'none', why: 'short' }, true)).toBeNull()
    expect(pullCursor(null, true)).toBeNull()
  })

  it('answers for the line it is handed where one is handed, and for the router\'s own line where none is', () => {
    const own = getRoutes(doc()).get('e_ab')!
    const lower = (p: { x: number; y: number; z: number }) => ({ ...p, z: p.z + 50 })
    const drawn = { ...own, points: own.points.map(lower), samples: own.samples.map(lower) }
    const ray = { origin: { x: -80, y: 5000, z: 52 }, direction: { x: 0, y: -1, z: 0 } }
    expect(pullAt(doc(), 'e_ab', ray, drawn)?.at.z).toBeCloseTo(50)
    expect(pullAt(doc(), 'e_ab', ray)?.at.z).toBeCloseTo(0)
  })

  it('does not slide a first or last leg under 42 units: the press is not taken', () => {
    useDoc.getState().apply((d) => {
      d.nodes.n_b.position.x = -10
    })
    const leg = corners()
    expect(Math.abs(leg[1].x - leg[0].x)).toBeLessThan(42)
    const before = doc()
    expect(startLinePull(press((leg[0].x + leg[1].x) / 2, 0), 'e_ab')).toBe(false)
    expect(doc()).toBe(before)
  })
})

describe('a pull on a straight or a curved connector', () => {
  for (const routing of ['straight', 'curved'] as const) {
    it(`${routing}: one bend point where it was grabbed, and the line passes through it`, () => {
      useDoc.getState().apply((d) => {
        d.edges.e_ab.routing = routing
      })
      const line = getRoutes(doc()).get('e_ab')!
      const grabbed = line.samples[Math.floor(line.samples.length / 2)]
      startLinePull(press(grabbed.x, grabbed.z), 'e_ab')
      fire('pointermove', grabbed.x, grabbed.z + 44)
      fire('pointerup', grabbed.x, grabbed.z + 44)
      expect(bends()).toHaveLength(1)
      const [bend] = bends()!
      expect(Math.abs(bend.x - grabbed.x)).toBeLessThanOrEqual(10)
      expect(Math.abs(bend.z - (grabbed.z + 44))).toBeLessThanOrEqual(10)
      const through = getRoutes(doc()).get('e_ab')!.samples
      expect(Math.min(...through.map((p) => Math.hypot(p.x - bend.x, p.z - bend.z)))).toBeLessThan(1)
      expect(past()).toBe(2)
      expect(useHandleState.getState().inHand).toEqual({ edgeId: 'e_ab', index: 0 })
    })
  }

  it('a bend point dragged back to within 6 px of the line is given back; with Mod it stays', () => {
    useDoc.getState().apply((d) => {
      d.edges.e_ab.routing = 'straight'
      d.edges.e_ab.waypoints = [{ x: -80, z: 60 }]
    })
    const bare = getRoutes({ ...doc(), edges: { ...doc().edges, e_ab: { ...doc().edges.e_ab, waypoints: undefined } } }).get('e_ab')!
    const home = bare.samples[Math.floor(bare.samples.length / 2)]
    startBendMove(press(-80, 60), 'e_ab', 0, { x: -80, y: home.y, z: 60 })
    fire('pointermove', -80, 30)
    expect(bends()).toHaveLength(1)
    fire('pointermove', home.x, home.z + 4)
    expect(bends()).toBeUndefined()
    expect(useHandleState.getState().givenBack).not.toBeNull()
    fire('pointermove', home.x, home.z + 4, { ctrlKey: true, metaKey: true })
    expect(bends()).toHaveLength(1)
    fire('pointermove', home.x, home.z + 4)
    fire('pointerup', home.x, home.z + 4)
    expect(bends()).toBeUndefined()
    expect(useHandleState.getState().inHand).toBeNull()
  })

  it('a bend point the grid step puts on the line is shown hollow too: letting go never takes what looked kept', () => {
    useDoc.getState().apply((d) => {
      d.edges.e_ab.routing = 'straight'
      d.edges.e_ab.waypoints = [{ x: -80, z: 60 }]
    })
    expect(doc().settings.gridSize).toBe(20)
    startBendMove(press(-80, 60), 'e_ab', 0, { x: -80, y: getRoutes(doc()).get('e_ab')!.points[0].y, z: 60 })
    fire('pointermove', -80, 30)
    expect(bends()).toEqual([{ x: -80, z: 40 }])
    expect(useHandleState.getState().givenBack).toBeNull()
    // 9 px from the straight line: beyond the magnet's 6 px, and the grid puts the bend point on the line.
    fire('pointermove', -80, 9)
    expect(bends()).toBeUndefined()
    expect(useHandleState.getState().givenBack).toMatchObject({ x: -80, z: 0 })
    // 11 px: the grid puts it a step off the line, and it is kept and solid again.
    fire('pointermove', -80, 11)
    expect(bends()).toEqual([{ x: -80, z: 20 }])
    expect(useHandleState.getState().givenBack).toBeNull()
    fire('pointermove', -80, 9)
    fire('pointerup', -80, 9)
    expect(bends()).toBeUndefined()
    expect(useHandleState.getState()).toMatchObject({ givenBack: null, inHand: null })
    // One undo step for the drag, after the one that set this test up.
    expect(past()).toBe(2)
  })

  it('a bend point the drag did not touch is never removed, though it lies on a straight run', () => {
    useDoc.getState().apply((d) => {
      d.edges.e_ab.waypoints = [{ x: -100, z: 0 }]
    })
    startLinePull(press(-60, 0), 'e_ab')
    fire('pointermove', -60, 40)
    fire('pointermove', -60, 3)
    fire('pointerup', -60, 3)
    expect(bends()).toEqual([{ x: -100, z: 0 }])
  })
})

describe('a bend point in hand, and removing one', () => {
  function slide(): void {
    startLinePull(press(-80, 0), 'e_ab')
    fire('pointermove', -80, 40)
    fire('pointerup', -80, 40)
  }

  it('a click on its dot takes it in hand and writes nothing', () => {
    slide()
    const before = doc()
    startBendMove(press(-56, 40), 'e_ab', 1, { x: -56.25, y: 12, z: 40 })
    fire('pointerup', -56, 40)
    expect(useHandleState.getState().inHand).toEqual({ edgeId: 'e_ab', index: 1 })
    expect(doc()).toBe(before)
  })

  it('Delete, Delete takes both corners of a slid leg and never the connector', () => {
    slide()
    useHandleState.setState({ inHand: { edgeId: 'e_ab', index: 1 } })
    expect(removeBendInHand()).toBe(true)
    // The second went: the first is left, in hand, and the line does not loop.
    expect(bends()).toEqual([{ x: -98.75, z: 40 }])
    expect(doublingsBack(getRoutes(doc()).get('e_ab')!.points)).toBe(0)
    expect(useHandleState.getState().inHand).toEqual({ edgeId: 'e_ab', index: 0 })
    expect(removeBendInHand()).toBe(true)
    expect(bends()).toBeUndefined()
    expect(doc().edges.e_ab).toBeDefined()
    expect(useHandleState.getState().inHand).toBeNull()
    // With none in hand the key is the selection's again.
    expect(removeBendInHand()).toBe(false)
    expect(past()).toBe(3)
  })

  it('straight after a slide Delete takes the first corner, and the second with it where it would leave a hairpin', () => {
    slide()
    expect(useHandleState.getState().inHand).toEqual({ edgeId: 'e_ab', index: 0 })
    expect(removeBendInHand()).toBe(true)
    expect(bends()).toBeUndefined()
    expect(corners()).toHaveLength(2)
    expect(doc().edges.e_ab).toBeDefined()
    expect(past()).toBe(2)
    // It says that the other corner went too.
    expect(toasts()).toEqual([wentWithItSays(1)])
    expect(wentWithItSays(1)).toBe('1 more bend point went with it: the line would have looped.')
    expect(wentWithItSays(3)).toBe('3 more bend points went with it: the line would have looped.')
  })

  it('Delete, Delete straight after a slide never takes the connector: the key pressed again takes nothing, once', () => {
    slide()
    removeBendInHand()
    // Both corners went at the first press: no bend point is in hand, and the key is not the selection's yet.
    expect(useHandleState.getState().inHand).toEqual({ edgeId: 'e_ab', index: NONE_LEFT })
    const before = doc()
    expect(removeBendInHand()).toBe(false)
    expect(doc()).toBe(before)
    expect(past()).toBe(2)
    // Only now is nothing in hand: the key deletes the selection, as it does with no bend point in hand.
    expect(useHandleState.getState().inHand).toBeNull()
  })

  it('the last ONE bend point removed leaves nothing in hand: the key is the selection’s at once', () => {
    slide()
    useHandleState.setState({ inHand: { edgeId: 'e_ab', index: 1 } })
    removeBendInHand()
    expect(bends()).toHaveLength(1)
    removeBendInHand()
    expect(bends()).toBeUndefined()
    expect(useHandleState.getState().inHand).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('a double click on the second corner leaves one bend point and no loop; on the first, none', () => {
    slide()
    expect(removeBend('e_ab', 1)).toEqual([{ x: -98.75, z: 40 }])
    expect(doublingsBack(getRoutes(doc()).get('e_ab')!.points)).toBe(0)
    useDoc.getState().undo()
    expect(removeBend('e_ab', 0)).toEqual([])
    expect(bends()).toBeUndefined()
  })
})

describe('a shape moved alone beside a slid leg (rule D, 2)', () => {
  it('gives back the bend points that would make the line loop, and says how many', () => {
    startLinePull(press(-80, 0), 'e_ab')
    fire('pointermove', -80, 40)
    fire('pointerup', -80, 40)
    expect(bends()).toHaveLength(2)
    // Client moved 60 units toward Route: its corner of the slid leg now stands behind the connector's end.
    const stood = { ...doc().nodes.n_a.position }
    useDoc.getState().apply((d) => {
      d.nodes.n_a.position.x += 60
    })
    expect(doublingsBack(getRoutes(doc()).get('e_ab')!.points)).toBeGreaterThan(0)
    const gone = giveBackBesideMoved(new Map([['n_a', stood]]))
    expect(gone).toBeGreaterThan(0)
    expect((bends() ?? []).length).toBe(2 - gone)
    expect(doublingsBack(getRoutes(doc()).get('e_ab')!.points)).toBe(0)
    expect(movedShapeSays(2)).toBe('2 bend points by the moved shape were given back: the line would have looped.')
    expect(movedShapeSays(1)).toBe('1 bend point by the moved shape was given back: the line would have looped.')
  })

  it('gives back a corner the moved shape now stands on, and the one that would then leave a hairpin', () => {
    startLinePull(press(-80, 0), 'e_ab')
    fire('pointermove', -80, 20)
    fire('pointerup', -80, 20)
    expect(bends()).toEqual([{ x: -98.75, z: 20 }, { x: -56.25, z: 20 }])
    // Client moved 40 units toward Route: it stands on its corner of the slid leg. The router leads the line
    // round by a detour that turns back nowhere by the count (the two legs are 48 units apart).
    const stood = { ...doc().nodes.n_a.position }
    useDoc.getState().apply((d) => {
      d.nodes.n_a.position.x += 40
    })
    expect(doublingsBack(getRoutes(doc()).get('e_ab')!.points)).toBe(0)
    expect(corners().length).toBeGreaterThan(5)
    expect(giveBackBesideMoved(new Map([['n_a', stood]]))).toBe(2)
    expect(bends()).toBeUndefined()
    expect(corners()).toHaveLength(2)
  })

  it('gives both corners back where the leg was slid past the shape’s own side, whichever way and however far', () => {
    // Slid 60 to 110 units either way (past Client's upper or lower side), then Client moved 70 to 100 units
    // toward Route: the nearer corner's going alone makes two loops of one, so both go together.
    for (const slide of [70, 90, 110, -90, -110, 60]) {
      for (const move of [70, 80, 100]) {
        useDoc.getState().setDocument(tiny())
        startLinePull(press(-67, 0), 'e_ab')
        fire('pointermove', -67, slide)
        fire('pointerup', -67, slide)
        const what = `slid ${slide}, Client moved ${move}`
        expect(bends(), what).toHaveLength(2)
        expect(doublingsBack(getRoutes(doc()).get('e_ab')!.points), what).toBe(0)
        const stood = { ...doc().nodes.n_a.position }
        useDoc.getState().apply((d) => {
          d.nodes.n_a.position.x += move
        })
        const looped = doublingsBack(getRoutes(doc()).get('e_ab')!.points)
        const gone = giveBackBesideMoved(new Map([['n_a', stood]]))
        expect(doublingsBack(getRoutes(doc()).get('e_ab')!.points), what).toBe(0)
        // Nothing goes where nothing looped.
        if (looped === 0) expect(gone, what).toBe(0)
        else expect((bends() ?? []).length, what).toBe(2 - gone)
      }
    }
  })

  it('leaves the bend points of a line that does not loop, and of one whose two shapes moved together', () => {
    startLinePull(press(-80, 0), 'e_ab')
    fire('pointermove', -80, 40)
    fire('pointerup', -80, 40)
    const before = doc()
    // Client moved 10 units away from Route: nothing loops.
    const stood = { ...doc().nodes.n_a.position }
    useDoc.getState().apply((d) => {
      d.nodes.n_a.position.x -= 10
    })
    expect(giveBackBesideMoved(new Map([['n_a', stood]]))).toBe(0)
    expect(bends()).toEqual(before.edges.e_ab.waypoints)
    // Both ends moved: the connector is not asked at all.
    expect(giveBackBesideMoved(new Map([['n_a', stood], ['n_b', { ...doc().nodes.n_b.position }]]))).toBe(0)
  })
})

describe('what cannot be done says so, once it is tried', () => {
  it('a connector that holds 200 bend points takes no 201st', () => {
    useDoc.getState().apply((d) => {
      d.edges.e_ab.routing = 'straight'
      d.edges.e_ab.waypoints = Array.from({ length: 200 }, (_, i) => ({ x: -119 + i * 0.4, z: 0 }))
    })
    const before = doc()
    expect(startLinePull(press(-80, 0), 'e_ab')).toBe(true)
    fire('pointerup', -80, 0)
    expect(toasts()).toEqual([])
    startLinePull(press(-80, 0), 'e_ab')
    fire('pointermove', -80, 40)
    fire('pointerup', -80, 40)
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([HANDLING_SAYS.full])
    expect(HANDLING_SAYS.full).toBe('A connector holds 200 bend points at most.')
  })

  it('a right-angled connector that holds 200 takes no slide that would store more', () => {
    // 200 bend points along one level run under the two shapes: the line goes down to it, along it and up again.
    useDoc.getState().apply((d) => {
      d.edges.e_ab.waypoints = Array.from({ length: 200 }, (_, i) => ({ x: -110 + i * 0.3, z: 60 }))
    })
    const before = doc()
    const plan = corners()
    // A leg that runs up or down beside the run has none of them on it but the one at its corner: slid, it
    // would be stored as two corners more than it takes away.
    const full = plan.slice(1).flatMap((b, i) => {
      const a = plan[i]
      const at = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
      const pull = pullAt(before, 'e_ab', { origin: { x: at.x, y: 5000, z: at.z }, direction: { x: 0, y: -1, z: 0 } })
      return pull?.kind === 'none' && pull.why === 'full' ? [at] : []
    })
    expect(full.length).toBeGreaterThan(0)
    const [at] = full
    startLinePull(press(at.x, at.z), 'e_ab')
    fire('pointermove', at.x + 30, at.z)
    fire('pointerup', at.x + 30, at.z)
    expect(doc()).toBe(before)
    expect(bends()).toHaveLength(200)
    expect(toasts()).toEqual([HANDLING_SAYS.full])
  })

  it('a sheet seen edge-on bends nothing: the press is taken, and says so once when it travels', () => {
    // The eye stands level with the sheet the connector lies on: it looks along the sheet.
    const level = getRoutes(doc()).get('e_ab')!.points[0].y
    const camera = new THREE.PerspectiveCamera()
    camera.position.set(-80, level, 2000)
    const scene = bridge as unknown as { root: { camera: THREE.Camera } | null }
    scene.root = { camera }
    try {
      const ray = { origin: { x: -80, y: 5000, z: 0 }, direction: { x: 0, y: -1, z: 0 } }
      for (const routing of ['orthogonal', 'straight', 'curved'] as const) {
        useDoc.getState().setDocument(tiny())
        useDoc.getState().apply((d) => {
          d.edges.e_ab.routing = routing
        })
        useUI.setState({ toasts: [] })
        const before = doc()
        const steps = past()
        const pull = pullAt(before, 'e_ab', ray)
        expect(pull, routing).toMatchObject({ kind: 'none', why: 'edgeOn' })
        // The pointer promises nothing there: the connector keeps the cursor it has.
        expect(pullCursor(pull, false)).toBeNull()
        // A click says nothing.
        expect(startLinePull(press(-80, 0), 'e_ab')).toBe(true)
        fire('pointerup', -80, 0)
        expect(toasts()).toEqual([])
        startLinePull(press(-80, 0), 'e_ab')
        fire('pointermove', -80, 40)
        fire('pointermove', -80, 60)
        fire('pointerup', -80, 60)
        expect(doc(), routing).toBe(before)
        expect(past()).toBe(steps)
        expect(toasts(), routing).toEqual([HANDLING_SAYS.edgeOn])
      }
      expect(HANDLING_SAYS.edgeOn).toBe('This layer is seen edge-on. Tilt the view to bend its connectors.')
      // Tilted past the blind angle (a sine of 0.1), the line is pulled again: 5 degrees is too little, 12 enough.
      useDoc.getState().setDocument(tiny())
      camera.position.set(-80, level + 2000 * Math.tan((5 * Math.PI) / 180), 2000)
      expect(pullAt(doc(), 'e_ab', ray)).toMatchObject({ kind: 'none', why: 'edgeOn' })
      camera.position.set(-80, level + 2000 * Math.tan((12 * Math.PI) / 180), 2000)
      expect(pullAt(doc(), 'e_ab', ray)).toMatchObject({ kind: 'slide', axis: 'x' })
    } finally {
      scene.root = null
    }
  })
})

describe('an end of a connector', () => {
  /** The top of Database, the round shape around (280, 0): the middle of its north side, where its north dot points. */
  const north = tiny().nodes.n_c.position.z - tiny().nodes.n_c.size.depth / 2

  it('let go over nothing goes back, with nothing to undo, and says so', () => {
    const before = doc()
    expect(startEndDrag(press(-35, 0), 'e_ab', 'target')).toBe(true)
    fire('pointermove', -40, 200)
    fire('pointermove', -40, 300)
    fire('pointerup', -40, 300)
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
    expect(toasts()).toEqual(['An end needs a shape: it went back to where it was.'])
  })

  it('let go on the shape at its other end goes back, with nothing to undo, and says that the other end is there', () => {
    const before = doc()
    startEndDrag(press(-35, 0), 'e_ab', 'target')
    fire('pointermove', -100, 0)
    fire('pointermove', -200, 0)
    fire('pointerup', -200, 0)
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
    expect(toasts()).toEqual(["The connector's other end is on that shape: this end went back to where it was. Press Reverse on its bar to turn it round."])
  })

  it('over nothing the document keeps the connector and the stage draws it to the pointer, until the end is called off', () => {
    const before = doc()
    startEndDrag(press(-35, 0), 'e_ab', 'target')
    fire('pointermove', -40, 200)
    fire('pointermove', -40, 300)
    // The document says what it said: what is drawn is the connector with its end where the handle is, and no other route with it.
    expect(doc()).toEqual(before)
    const routes = getRoutes(doc())
    const drawn = drawnRoutes(doc())
    expect(drawn).not.toBe(routes)
    const carried = drawn.get('e_ab')!.points
    expect(carried[carried.length - 1]).toMatchObject({ x: -40, z: 300 })
    for (const [id, route] of routes) if (id !== 'e_ab') expect(drawn.get(id), id).toBe(route)
    // Over Client, the shape at its other end, the router has no route to the pointer: the connector is a plain
    // line from the end that stays to the pointer, and never the line as it was.
    fire('pointermove', -200, 0)
    const plain = drawnRoutes(doc()).get('e_ab')!.points
    expect(plain).toHaveLength(2)
    expect(plain[0]).toEqual(routes.get('e_ab')!.points[0])
    expect(plain[1]).toMatchObject({ x: -200, z: 0 })
    fire('pointermove', -40, 300)
    expect(drawnRoutes(doc())).not.toBe(getRoutes(doc()))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(doc()).toBe(before)
    expect(drawnRoutes(before)).toBe(getRoutes(before))
    expect(past()).toBe(0)
  })

  it('an automatic end that slips into its own shape, where it already stands, stays automatic', () => {
    const before = doc()
    const end = getRoutes(before).get('e_ab')!.points[1]
    startEndDrag(press(end.x, end.z), 'e_ab', 'target')
    // The end stands on the west tip of the diamond. A slip of 7 px into the tip is within the snap to it (the
    // slope straight above is 8.7 px from the tip there): the place the route already gives the end.
    fire('pointermove', end.x + 4, end.z)
    fire('pointermove', end.x + 7, end.z)
    fire('pointerup', end.x + 7, end.z)
    expect(doc().edges.e_ab.target).toEqual({ nodeId: 'n_b', side: 'auto' })
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
    expect(toasts()).toEqual([])
  })

  it('says which shape it has found while it is carried, and no more once it is let go, called off or cut off', () => {
    const carried = () => useVisuals.getState().carriedTo
    const end = getRoutes(doc()).get('e_ab')!.points[1]
    const carry = (): void => {
      startEndDrag(press(end.x, end.z), 'e_ab', 'target')
      expect(carried()).toBeNull()
      // Onto the edge of Database, 20 px east of the middle of its north side (the snap reaches 12).
      fire('pointermove', 300, north + 10)
      fire('pointermove', 300, north + 4)
      expect(carried()).toEqual({ nodeId: 'n_c', dot: null })
      // Within the snap of that middle the end stands on the dot's point, and the word names the dot.
      fire('pointermove', 284, north + 4)
      expect(carried()).toEqual({ nodeId: 'n_c', dot: 'n' })
      expect(doc().edges.e_ab.target).toMatchObject({ nodeId: 'n_c', side: 'n', offset: 0 })
    }
    carry()
    fire('pointerup', 284, north + 4)
    expect(carried()).toBeNull()
    useDoc.getState().setDocument(tiny())
    carry()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(carried()).toBeNull()
    useDoc.getState().setDocument(tiny())
    carry()
    window.dispatchEvent(new Event('blur'))
    expect(carried()).toBeNull()
  })

  it('names no dot while Mod is held: the end stays where it is put, and back where it was picked up nothing is up', () => {
    const end = getRoutes(doc()).get('e_ab')!.points[1]
    const mod = IS_MAC ? { metaKey: true } : { ctrlKey: true }
    startEndDrag(press(end.x, end.z), 'e_ab', 'target')
    fire('pointermove', 284, north + 4, mod)
    expect(useVisuals.getState().carriedTo).toEqual({ nodeId: 'n_c', dot: null })
    expect(doc().edges.e_ab.target.offset).toBeGreaterThan(0)
    fire('pointermove', end.x + 1, end.z)
    expect(useVisuals.getState().carriedTo).toBeNull()
    fire('pointerup', end.x + 1, end.z)
  })

  it('let go on a dot as it is drawn stands on that dot\'s point, where the outline alone finds nothing', () => {
    // The dots are placed for a camera: the one of this file's stand-in scene, straight down at one pixel a unit.
    const scene = bridge as unknown as { root: { camera: THREE.Camera; size: { width: number; height: number } } | null }
    scene.root = { camera: flatCamera(), size: STAGE }
    try {
      const end = getRoutes(doc()).get('e_ab')!.points[1]
      // The north dot of Database is drawn 14 px outside the middle of its north side: beyond the catch of 12.
      startEndDrag(press(end.x, end.z), 'e_ab', 'target')
      fire('pointermove', 283, north - 17)
      expect(useVisuals.getState().carriedTo).toEqual({ nodeId: 'n_c', dot: 'n' })
      fire('pointerup', 283, north - 17)
      expect(doc().edges.e_ab.target).toMatchObject({ nodeId: 'n_c', side: 'n', offset: 0 })
      expect(toasts()).toEqual([])
      expect(past()).toBe(1)
    } finally {
      scene.root = null
    }
  })

  it('carried from a shape straight to its south dot, which is drawn 6 px inside the shape below, stays on its own shape all the way', () => {
    const scene = bridge as unknown as { root: { camera: THREE.Camera; size: { width: number; height: number } } | null }
    scene.root = { camera: flatCamera(), size: STAGE }
    try {
      // A person has its name underneath, so its south dot stands 14 px below the name: here inside the box
      // below, whose outline is the nearer one for the second half of the way. (A dot drawn deeper in another
      // shape than a press reaches, 10 px, cannot be come to: the pointer is on that shape first.)
      const layerId = doc().layers[0].id
      const person = createNode({ id: 'p', layerId, kind: 'person', x: 0, z: 300 })
      const foot = person.position.z + Math.max(...nodeFootprint(person).map((p) => p.z))
      const dot = person.position.z + nameRoom(person)!.bottom + DOT_OFFSET_PX
      useDoc.getState().apply((d) => {
        d.nodes.p = person
        d.nodes.below = createNode({ id: 'below', layerId, kind: 'box', x: 0, z: dot - 6 + 40, size: { width: 160, depth: 80, height: 24 } })
      })
      const end = getRoutes(doc()).get('e_ab')!.points[1]
      startEndDrag(press(end.x, end.z), 'e_ab', 'target')
      const strayed: string[] = []
      for (let z = person.position.z; z <= dot; z++) {
        fire('pointermove', 0, z)
        const has = doc().edges.e_ab.target.nodeId
        const up = useVisuals.getState().carriedTo?.nodeId
        if (has !== 'p' || up !== 'p') strayed.push(`${Math.round(z - foot)} px below the person: the end on ${has}, the dots of ${up}`)
      }
      const held = useVisuals.getState().carriedTo
      fire('pointerup', 0, dot)
      expect(strayed).toEqual([])
      expect(held).toEqual({ nodeId: 'p', dot: 's' })
      expect(doc().edges.e_ab.target).toMatchObject({ nodeId: 'p', side: 's', offset: 0 })
    } finally {
      scene.root = null
    }
  })

  it('let go just outside a shape, or on a dot of it, while the dots of the neighbour it came over are up: it lands there', () => {
    const scene = bridge as unknown as { root: { camera: THREE.Camera; size: { width: number; height: number } } | null }
    scene.root = { camera: flatCamera(), size: STAGE }
    try {
      // Two boxes 38 px apart: the east edge of the left one at x 40, the west edge of the right one at x 78,
      // whose west dot is drawn at (64, 300).
      const layerId = doc().layers[0].id
      useDoc.getState().apply((d) => {
        d.nodes.left = createNode({ id: 'left', layerId, kind: 'box', x: 0, z: 300, size: { width: 80, depth: 80, height: 24 } })
        d.nodes.right = createNode({ id: 'right', layerId, kind: 'box', x: 118, z: 300, size: { width: 80, depth: 80, height: 24 } })
      })
      const end = getRoutes(doc()).get('e_ab')!.points[1]
      const steps = past()
      const overRight = (): void => {
        startEndDrag(press(end.x, end.z), 'e_ab', 'target')
        fire('pointermove', 118, 300)
        expect(useVisuals.getState().carriedTo).toEqual({ nodeId: 'right', dot: null })
      }
      // 6 px outside the left box, 32 px from the right one (its dots are up to 34 px) and beside the way to
      // its west dot: the left box has the end before the button is let go.
      overRight()
      fire('pointermove', 46, 300)
      expect(useVisuals.getState().carriedTo).toEqual({ nodeId: 'left', dot: 'e' })
      fire('pointerup', 46, 300)
      expect(doc().edges.e_ab.target).toMatchObject({ nodeId: 'left', side: 'e', offset: 0 })
      expect(toasts()).toEqual([])
      expect(past()).toBe(steps + 1)
      // On the left box's east dot, 1 px from its centre at (54, 300) and 13 px outside the box: the dot has it.
      useDoc.getState().undo()
      overRight()
      fire('pointermove', 53, 300)
      expect(useVisuals.getState().carriedTo).toEqual({ nodeId: 'left', dot: 'e' })
      fire('pointerup', 53, 300)
      expect(doc().edges.e_ab.target).toMatchObject({ nodeId: 'left', side: 'e', offset: 0 })
      expect(toasts()).toEqual([])
    } finally {
      scene.root = null
    }
  })

  it('keeps every other field it holds when it passes over another shape and comes back to its own', () => {
    useDoc.getState().apply((d) => {
      Object.assign(d.edges.e_ab.target, { side: 'w', offset: 0, inside: 'door-1' })
    })
    const before = doc()
    const steps = past()
    const end = getRoutes(before).get('e_ab')!.points[1]
    startEndDrag(press(end.x, end.z), 'e_ab', 'target')
    // Over the middle of Database, then back to where it was picked up.
    fire('pointermove', 280, 0)
    expect(doc().edges.e_ab.target.nodeId).toBe('n_c')
    fire('pointermove', end.x, end.z)
    fire('pointerup', end.x, end.z)
    expect(doc().edges.e_ab.target).toEqual({ nodeId: 'n_b', side: 'w', offset: 0, inside: 'door-1' })
    expect(doc()).toBe(before)
    expect(past()).toBe(steps)
  })
})

/*
 * "Review" stands one step south of its row from "Pilot" on (`phasesFixtureMoved`), and its connector to the
 * manual deploy, which "Today" and "Pilot" both draw, is bent by hand north of the row.
 */
describe('a pull on a connector of which an end stands elsewhere while a later phase is shown', () => {
  const LINE = 'e_review_manual_deploy'
  const ROUTED_AFRESH = 'From “Pilot” on an end of this connector stands elsewhere. Show an earlier phase to bend it.'
  const hold = (phase: ID): void => {
    const { shapes, gone } = thereIn(doc(), phase, null)
    useUI.getState().holdPhase({ phase, shapes, gone })
  }
  /** A place on the line of a connector as the stage draws it: the middle of its first piece. */
  const onLine = (id: ID = LINE): Vec2 => {
    const [a, b] = drawnRoutes(doc()).get(id)!.points
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
  }
  const rayOver = ({ x, z }: Vec2) => ({ origin: { x, y: 5000, z }, direction: { x: 0, y: -1, z: 0 } })
  /** A press there that travels and is let go. */
  const pull = (id: ID, { x, z }: Vec2): boolean => {
    const taken = startLinePull(press(x, z), id)
    fire('pointermove', x + 20, z + 30)
    fire('pointermove', x + 30, z + 40)
    fire('pointerup', x + 30, z + 40)
    return taken
  }

  beforeEach(() => {
    const file = phasesFixtureMoved()
    file.edges[LINE].waypoints = [{ x: 180, z: 0 }, { x: 300, z: 0 }]
    useDoc.getState().setDocument(file)
    useUI.setState({ selection: { nodeIds: [], edgeIds: [LINE] } })
  })
  afterEach(() => useUI.getState().holdPhase(null))

  it('bends nothing: the press is taken, nothing is written, no step of Undo is made, and it says why once', () => {
    hold(FIXTURE_PHASES.pilot)
    const before = doc()
    expect(pull(LINE, onLine())).toBe(true)
    expect(doc()).toBe(before)
    expect(past()).toBe(0)
    expect(toasts()).toEqual([ROUTED_AFRESH])
    expect(useHandleState.getState()).toMatchObject({ pressed: null, dragging: false, inHand: null })
  })

  it('a press that does not travel is a click: it says nothing', () => {
    hold(FIXTURE_PHASES.pilot)
    const at = onLine()
    expect(startLinePull(press(at.x, at.z), LINE)).toBe(true)
    fire('pointerup', at.x, at.z)
    expect(toasts()).toEqual([])
    expect(past()).toBe(0)
  })

  it('promises no pull to the cursor, which holds the drawing as drawn, and answers the press, which holds the file, alike', () => {
    hold(FIXTURE_PHASES.pilot)
    const ray = rayOver(onLine())
    const [asDrawn, ofTheFile] = [pullAt(withShapesOnStage(doc()), LINE, ray), pullAt(doc(), LINE, ray)]
    expect(withShapesOnStage(doc())).not.toBe(doc())
    expect(asDrawn).toMatchObject({ kind: 'none', why: 'aside' })
    expect(ofTheFile).toMatchObject({ kind: 'none', why: 'aside' })
    expect(pullCursor(asDrawn, true)).toBeNull()
  })

  it.each([
    ['that comes in after the shape moved', 'e_review_deploy_pipeline', FIXTURE_PHASES.scale],
    ['that has no bend point and comes in with the phase', 'e_reviewer_agent_review', FIXTURE_PHASES.pilot],
  ])('says of a connector %s that its route is automatic there, and writes nothing', (_which, id, phase) => {
    hold(phase)
    const before = doc()
    expect(pull(id, onLine(id))).toBe(true)
    expect(doc()).toBe(before)
    expect(toasts()).toEqual(['From “Pilot” on an end of this connector stands elsewhere. Its route is automatic there.'])
  })

  it('takes no bend point of the file in hand and moves none', () => {
    hold(FIXTURE_PHASES.pilot)
    const before = doc()
    startBendMove(press(180, 0), LINE, 0, { x: 180, y: 0, z: 0 })
    fire('pointermove', 200, 40)
    fire('pointerup', 200, 40)
    expect(doc()).toBe(before)
    expect(useHandleState.getState()).toMatchObject({ pressed: null, inHand: null })
  })

  it.each([
    ['with no phase shown', null],
    ['with the first phase shown', FIXTURE_PHASES.today],
  ])('is bent as ever %s: the pull is written in one step of Undo and no such sentence is said', (_when, phase) => {
    if (phase) hold(phase)
    const before = bends(LINE)
    expect(pullAt(doc(), LINE, rayOver({ x: 240, z: 0 }))?.kind).not.toBe('none')
    expect(pull(LINE, { x: 240, z: 0 })).toBe(true)
    expect(bends(LINE)).not.toEqual(before)
    expect(past()).toBe(1)
    expect(toasts()).toEqual([])
  })
})

describe('another drawing opens while a handle is held', () => {
  /** The drawing on the stage again, with the same shapes and connectors, under another id. */
  const twin = (): ArchDocument => ({ ...structuredClone(doc()), id: 'another' })
  const open = (drawing: ArchDocument): ArchDocument => {
    useDoc.getState().setDocument(drawing)
    return doc()
  }
  /** What a drag leaves behind while it lasts: steps of Undo, an open step, the unsaved mark, the handle, the word of the drag and its cursor. */
  const left = (): unknown[] => {
    const { past, inGesture, dirty } = useDoc.getState()
    const { pressed, dragging } = useHandleState.getState()
    const cursor = Array.from(document.head.querySelectorAll('style')).some((style) => style.textContent?.includes('cursor'))
    return [past.length, inGesture(), dirty, pressed, dragging, useUI.getState().gesture, cursor]
  }
  const NOTHING = [0, false, false, null, false, null, false]

  // A row that failed with a handle in hand leaves the next one a free pointer.
  afterEach(() => void cancelHandleDrag())

  it('a bend point pressed and not yet dragged is let go there: moving on begins no drag, and letting go writes nothing and is no click', () => {
    startLinePull(press(-80, 0), 'e_ab')
    fire('pointermove', -80, 40)
    fire('pointerup', -80, 40)
    useHandleState.setState({ inHand: null })
    startBendMove(press(-56, 40), 'e_ab', 1, { x: -56.25, y: 12, z: 40 })
    const arrived = open(twin())
    fire('pointermove', -56, 170)
    fire('pointerup', -56, 170)
    expect(doc()).toBe(arrived)
    expect(left()).toEqual(NOTHING)
    // A click on the dot would take the bend point in hand.
    expect(useHandleState.getState().inHand).toBeNull()
  })

  it('a pulled line that has travelled ends the moment the other drawing opens, before the pointer moves again, and the move and the release after it write nothing', () => {
    startLinePull(press(-80, 0), 'e_ab')
    fire('pointermove', -80, 60)
    expect(left().slice(4)).toEqual([true, 'move', true])
    const arrived = open(twin())
    expect(left()).toEqual(NOTHING)
    fire('pointermove', -80, 120)
    fire('pointerup', -80, 120)
    expect(doc()).toBe(arrived)
    expect(left()).toEqual(NOTHING)
  })

  it('the same drawing put anew under a pulled line ends nothing by itself: the line stays in hand until the pointer moves', () => {
    startLinePull(press(-80, 0), 'e_ab')
    fire('pointermove', -80, 60)
    open(structuredClone(doc()))
    expect(useHandleState.getState().dragging).toBe(true)
    expect(useUI.getState().gesture).not.toBeNull()
    fire('pointerup', -80, 60)
    expect(left().slice(3)).toEqual(NOTHING.slice(3))
  })

  it('a press hears of other drawings from the moment it lands until it ends, however it ends, and no longer', () => {
    let hearing = 0
    const subscribe = useDoc.subscribe
    const counted = vi.spyOn(useDoc, 'subscribe').mockImplementation(((listener: Parameters<typeof subscribe>[0]) => {
      const off = subscribe(listener)
      let on = true
      hearing += 1
      return () => {
        if (on) hearing -= 1
        on = false
        off()
      }
    }) as typeof subscribe)
    const ENDS: Array<() => unknown> = [
      () => fire('pointerup', -80, 60),
      () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })),
      () => window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 })),
      () => window.dispatchEvent(new Event('blur')),
      () => open(twin()),
    ]
    try {
      for (const travels of [false, true]) {
        for (const end of ENDS) {
          useDoc.getState().setDocument(tiny())
          expect(startLinePull(press(-80, 0), 'e_ab')).toBe(true)
          if (travels) fire('pointermove', -80, 60)
          expect(hearing).toBe(1)
          end()
          expect(hearing).toBe(0)
        }
      }
    } finally {
      counted.mockRestore()
    }
  })
})
