// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dragOfShapes, getRoutes, ROUTES_IN_PARTS } from '../../geometry/routing'
import { built } from '../../geometry/testing/builtRoutes'
import { makeDoc } from '../../geometry/testing/drawing'
import { homeLoopsOf } from '../../model/homeLoop'
import { thereIn } from '../../model/phases'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from '../../model/phasesFixture'
import { phasesFixtureScaleSays, SCALE_SAYS } from '../../model/testing/phaseEdits'
import { movedFromPhaseOnBreaks } from '../../model/testing/placesByPhase'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { kitchen, tiny } from '../../samples/testing'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { READ_AS_WRITTEN, readAgain } from '../../testing/readAgain'
import { loopsOf } from '../../ui/connectors/handling/loops'
import { bendsBesideMoved, movedEndSays, movedShapeSays } from './bendRemoval'
import { cancelHandleDrag } from './drag'
import { startEndDrag } from './edgeDrags'
import { useHandleState } from './handleStore'
import { startAxisMove, startPlaneMove } from './nodeDrags'
import { planOf } from './waypointMath'

/**
 * Rule D where a drag of a HANDLE ends: a shape moved by the 3D gizmo's arrows or its square,
 * and an end of a connector dragged to another shape, give back the bend points that would leave the line
 * looping back on itself, in the drag's own undo step, with one toast. And of a moved shape's connector the
 * bend point beside the shape goes, not one far down the line. A moved END takes the short way:
 * the bend point its line would run out to and come back from is given back at any width.
 *
 * The scene is a stand-in camera that looks straight down with one pixel per world unit: a pointer at client
 * (x, y) is over the plan's point (x, z = y).
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  screenToVertical: () => null,
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))
vi.mock('../../geometry/path', async (importOriginal) => (await import('../../geometry/testing/builtRoutes')).pathThatCounts(importOriginal))

function press(x: number, y: number): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y })
  return { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

function fire(type: 'pointermove' | 'pointerup', x: number, y: number): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: x, clientY: y }))
}

const doc = (): ArchDocument => useDoc.getState().doc
const bends = (id: ID = 'e_ab'): Vec2[] | undefined => doc().edges[id].waypoints
const past = (): number => useDoc.getState().past.length
const toasts = (): string[] => useUI.getState().toasts.map((t) => t.message)

/** Client > Route of `tiny` with its one leg slid `by` units down: two bend points, five square legs, no loop. */
function slidTiny(by: number): ArchDocument {
  const next: ArchDocument = JSON.parse(JSON.stringify(tiny()))
  next.edges.e_ab.waypoints = [{ x: -98.75, z: by }, { x: -56.25, z: by }]
  return next
}

function open(document: ArchDocument): void {
  cancelHandleDrag()
  useDoc.getState().setDocument(document)
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, viewMode: '3d', gesture: null, toasts: [] })
  useHandleState.setState({ hovered: null, pressed: null, dragging: false, endPreview: null, inHand: null, givenBack: null })
}

beforeEach(() => open(slidTiny(40)))

describe('a shape moved by the 3D gizmo asks rule D at its release', () => {
  /** Client stands at (-200, 0): the gizmo is pressed there and pulled `dx` units toward Route. */
  const cases: Array<[string, () => void]> = [
    ["the arrow along x", () => startAxisMove(press(-200, 0), ['n_a'], { x: -200, y: 0, z: 0 }, 'x', 'ew-resize')],
    ['the square between the arrows', () => startPlaneMove(press(-200, 0), ['n_a'], { x: -200, y: 0, z: 0 })],
  ]
  for (const [name, start] of cases) {
    it(`${name}: Client moved 80 toward Route after a slide gives the bend points back, with the toast, in one undo step`, () => {
      const before = doc()
      expect(loopsOf(before, 'e_ab')).toBe(0)
      start()
      fire('pointermove', -160, 0)
      fire('pointermove', -120, 0)
      // While the shape is in hand the bend points stay, and the line loops: this is what was left before.
      expect(doc().nodes.n_a.position.x).toBe(-120)
      expect(bends()).toHaveLength(2)
      expect(loopsOf(doc(), 'e_ab')).toBeGreaterThan(0)
      fire('pointerup', -120, 0)
      expect(doc().nodes.n_a.position).toMatchObject({ x: -120, z: 0 })
      expect(loopsOf(doc(), 'e_ab')).toBe(0)
      const gone = 2 - (bends()?.length ?? 0)
      expect(gone).toBeGreaterThan(0)
      expect(toasts()).toEqual([movedShapeSays(gone)])
      expect(past()).toBe(1)
      useDoc.getState().undo()
      expect(doc()).toEqual(before)
    })
  }

  it('a move that leaves no loop gives nothing back and says nothing', () => {
    startAxisMove(press(-200, 0), ['n_a'], { x: -200, y: 0, z: 0 }, 'x', 'ew-resize')
    fire('pointermove', -220, 0)
    fire('pointermove', -240, 0)
    fire('pointerup', -240, 0)
    expect(doc().nodes.n_a.position.x).toBe(-240)
    expect(bends()).toEqual([{ x: -98.75, z: 40 }, { x: -56.25, z: 40 }])
    expect(toasts()).toEqual([])
    expect(past()).toBe(1)
  })

  it('both shapes of a bent connector moved together: its bend points move along, and none is given back', () => {
    startAxisMove(press(-200, 0), ['n_a', 'n_b'], { x: -200, y: 0, z: 0 }, 'x', 'ew-resize')
    fire('pointermove', -160, 0)
    fire('pointermove', -120, 0)
    fire('pointerup', -120, 0)
    expect(bends()).toEqual([{ x: -18.75, z: 40 }, { x: 23.75, z: 40 }])
    expect(toasts()).toEqual([])
  })
})

describe('many shapes moved by the 3D gizmo take the routes between them along', () => {
  const ids = Array.from({ length: 60 }, (_, i) => `g${i}`)
  /** These shapes in a grid, sixty unless said, each joined to the next by a connector of two bend points. */
  const grid = (shapes: readonly ID[] = ids): ArchDocument =>
    makeDoc(
      shapes.map((id, i) => ({ id, x: (i % 10) * 260, z: Math.floor(i / 10) * 200 })),
      shapes.map((id, i) => {
        const at = { x: (i % 10) * 260 + 130, z: Math.floor(i / 10) * 200 }
        return { id: `c${i}`, source: id, target: shapes[(i + 1) % shapes.length], waypoints: [{ x: at.x, z: at.z - 60 }, { x: at.x, z: at.z + 60 }] }
      }),
    )
  /** How many routes the router builds while this runs. */
  const builtIn = (run: () => void): number => {
    built.routes = 0
    run()
    return built.routes
  }
  /** The routes of a drawing as text: two that are the same to the last digit are the same text. */
  const routesOf = (drawing: ArchDocument) => JSON.stringify([...getRoutes(drawing)])
  const starts: Array<[string, (shapes?: readonly ID[]) => void]> = [
    ['an arrow', (shapes = ids) => startAxisMove(press(0, 0), shapes, { x: 0, y: 0, z: 0 }, 'x', 'ew-resize')],
    ['the square', (shapes = ids) => startPlaneMove(press(0, 0), shapes, { x: 0, y: 0, z: 0 })],
  ]
  /** How the drag ends, and how many routes are built by then: each that moved once, and none where the shapes went back. */
  const ends: Array<[string, () => void, number]> = [
    ['the release', () => fire('pointerup', 70, 30), ids.length],
    ['Escape', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), 0],
    ['a drag that another hand ended', () => (useDoc.getState().commit(), fire('pointermove', 90, 40)), ids.length],
  ]
  for (const [by, start] of starts) {
    for (const [end, finish, builtByTheEnd] of ends) {
      it(`${by}: no route is built at a step, and after ${end} the routes are those of the drawing read afresh`, () => {
        open(grid())
        getRoutes(doc())
        start()
        const steps = [[20, 10], [50, 20], [70, 30]].map(([x, y]) => builtIn(() => (fire('pointermove', x, y), getRoutes(doc()))))
        expect(steps).toEqual([0, 0, 0])
        expect(builtIn(() => (finish(), getRoutes(doc())))).toBe(builtByTheEnd)
        expect(routesOf(doc())).toBe(routesOf(JSON.parse(JSON.stringify(doc())) as ArchDocument))
      })
    }

    it(`${by}: a step that moves nothing, as the one of the release, leaves the document the very one it was`, () => {
      open(grid())
      start()
      fire('pointermove', 50, 20)
      const stood = doc()
      fire('pointermove', 50, 20)
      expect(doc()).toBe(stood)
      fire('pointerup', 50, 20)
      expect(doc()).toBe(stood)
    })

    it(`${by}: with more connectors than are worked out at once, the release builds no route, each part after it builds its share, and the routes are then those of the drawing read afresh`, () => {
      const { over, each } = ROUTES_IN_PARTS
      const many = Array.from({ length: over + each + 10 }, (_, i) => `g${i}`)
      open(grid(many))
      getRoutes(doc())
      start(many)
      for (const [x, y] of [[20, 10], [50, 20], [70, 30]]) {
        fire('pointermove', x, y)
        getRoutes(doc())
      }
      const lastStep = JSON.stringify(doc())
      expect(builtIn(() => fire('pointerup', 70, 30))).toBe(0)
      expect(JSON.stringify(doc())).toBe(lastStep)
      const parts: number[] = []
      for (let left = many.length; left > 0; ) parts.push(builtIn(() => (left = dragOfShapes.part())))
      expect(parts).toEqual([...Array<number>(Math.floor(many.length / each)).fill(each), many.length % each])
      expect(builtIn(() => getRoutes(doc()))).toBe(0)
      expect(routesOf(doc())).toBe(routesOf(JSON.parse(JSON.stringify(doc())) as ArchDocument))
    })
  }

  it('Option pressed in a drag by the handle brings the loop between the two shapes into their copies', () => {
    open(slidTiny(40))
    useDoc.getState().addHomeLoop({ home: 'n_a', end: 'n_b' })
    startPlaneMove(press(-200, 0), ['n_a', 'n_b'], { x: -200, y: 0, z: 0 })
    fire('pointermove', -160, 0)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', altKey: true }))
    expect(homeLoopsOf(doc()).map(({ home, end }) => [home, end])).toEqual([['n_a', 'n_b'], useUI.getState().selection.nodeIds])
    cancelHandleDrag()
  })

  it('Option pressed while the pointer stands still lays a step: the copies stand where the shapes were moved to, the bend points between them too, and the shapes are back', () => {
    open(slidTiny(40))
    const before = doc()
    startPlaneMove(press(-200, 0), ['n_a', 'n_b'], { x: -200, y: 0, z: 0 })
    fire('pointermove', -160, 0)
    const by = doc().nodes.n_a.position.x - before.nodes.n_a.position.x
    expect(by).toBeGreaterThan(0)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', altKey: true }))
    const copies = useUI.getState().selection.nodeIds
    expect(copies).toHaveLength(2)
    expect(copies.map((id) => doc().nodes[id].position)).toEqual([before.nodes.n_a, before.nodes.n_b].map(({ position }) => ({ x: position.x + by, z: position.z })))
    const between = Object.values(doc().edges).find((edge) => copies.includes(edge.source.nodeId) && copies.includes(edge.target.nodeId))
    expect(between?.waypoints).toEqual(before.edges.e_ab.waypoints?.map((bend) => ({ x: bend.x + by, z: bend.z })))
    expect(doc().nodes.n_a.position).toEqual(before.nodes.n_a.position)
    expect(bends()).toEqual(before.edges.e_ab.waypoints)
    cancelHandleDrag()
  })

  for (const [by, start] of starts) {
    const PAIR = ['n_a', 'n_b']
    /** The pair pulled 40 to the right by the handle with Option pressed on the way: two copies stand there, with the connector between them. */
    const copied = (): ArchDocument => {
      open(slidTiny(40))
      useUI.getState().select({ nodeIds: PAIR, edgeIds: [] })
      const before = doc()
      start(PAIR)
      fire('pointermove', 40, 0)
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', altKey: true }))
      expect([Object.keys(doc().nodes).length, Object.keys(doc().edges).length]).toEqual([Object.keys(before.nodes).length + 2, Object.keys(before.edges).length + 1])
      return before
    }

    it(`${by}: copies brought back to where the drag began and let go make nothing: no copy, no step of Undo, nothing said, and the shapes are selected again`, () => {
      const before = copied()
      fire('pointermove', 0, 0)
      fire('pointerup', 0, 0)
      expect(doc()).toEqual(before)
      expect([Object.keys(doc().nodes).length, Object.keys(doc().edges).length]).toEqual([Object.keys(before.nodes).length, Object.keys(before.edges).length])
      expect(useUI.getState().selection).toEqual({ nodeIds: PAIR, edgeIds: [] })
      expect(past()).toBe(0)
      expect(toasts()).toEqual([])
    })

    it(`${by}: shapes moved away and brought back to where the drag began, with no copy, add no step of Undo, and the steps to redo wait`, () => {
      open(slidTiny(40))
      useDoc.getState().updateNode('n_a', { label: 'Later' })
      useDoc.getState().undo()
      useUI.getState().select({ nodeIds: PAIR, edgeIds: [] })
      const before = doc()
      start(PAIR)
      fire('pointermove', 40, 0)
      expect(doc().nodes.n_a.position.x).toBe(before.nodes.n_a.position.x + 40)
      fire('pointermove', 0, 0)
      fire('pointerup', 0, 0)
      expect(doc()).toBe(before)
      expect([past(), useDoc.getState().future.length]).toEqual([0, 1])
      expect(useUI.getState().selection).toEqual({ nodeIds: PAIR, edgeIds: [] })
      expect(toasts()).toEqual([])
    })

    it(`${by}: copies let go one step of the grid from where the drag began stay, as one step of Undo`, () => {
      const before = copied()
      const step = before.settings.gridSize
      fire('pointermove', step, 0)
      fire('pointerup', step, 0)
      const copies = useUI.getState().selection.nodeIds
      expect(copies.map((id) => doc().nodes[id].position)).toEqual(PAIR.map((id) => ({ x: before.nodes[id].position.x + step, z: before.nodes[id].position.z })))
      expect([Object.keys(doc().nodes).length, Object.keys(doc().edges).length]).toEqual([Object.keys(before.nodes).length + 2, Object.keys(before.edges).length + 1])
      expect(past()).toBe(1)
      useDoc.getState().undo()
      expect(doc()).toEqual(before)
    })
  }
})

describe("an end's drag asks rule D where the end is held, and says so at its release", () => {
  it('the source end dropped on the third shape after a slide: the bend point that would make the line loop goes, and the toast says so', () => {
    // Slid 60: with the end on Database the line runs under the shapes to the leg and back up beside itself.
    open(slidTiny(60))
    const before = doc()
    const from = getRoutes(before).get('e_ab')!.points[0]
    expect(startEndDrag(press(from.x, from.z), 'e_ab', 'source')).toBe(true)
    fire('pointermove', 100, 0)
    fire('pointermove', 280, 0)
    // In hand the connector is drawn as it will land: on Database, without the bend point that would make it
    // loop, and nothing is said yet.
    expect(doc().edges.e_ab.source.nodeId).toBe('n_c')
    expect(loopsOf(doc(), 'e_ab')).toBe(0)
    expect(bends()?.length ?? 0).toBeLessThan(2)
    expect(toasts()).toEqual([])
    // Carried on over nothing, the document has it as it was, every bend point with it; and back on Database, as before.
    fire('pointermove', 280, 300)
    expect(doc()).toEqual(before)
    fire('pointermove', 280, 0)
    expect(loopsOf(doc(), 'e_ab')).toBe(0)
    fire('pointerup', 280, 0)
    expect(doc().edges.e_ab.source).toMatchObject({ nodeId: 'n_c', side: 'auto' })
    expect(loopsOf(doc(), 'e_ab')).toBe(0)
    const gone = 2 - (bends()?.length ?? 0)
    expect(gone).toBeGreaterThan(0)
    expect(toasts()).toEqual([movedEndSays(gone)])
    expect(past()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('an end moved behind its bend points takes the short way: the bend points its line would run out to and back from are given back, however wide that turn, and the toast says so', () => {
    const before = doc()
    const from = getRoutes(before).get('e_ab')!.points[0]
    startEndDrag(press(from.x, from.z), 'e_ab', 'source')
    fire('pointermove', 100, 0)
    fire('pointermove', 280, 0)
    fire('pointerup', 280, 0)
    expect(doc().edges.e_ab.source.nodeId).toBe('n_c')
    // Slid 40, the line from Database ran out to the leg and back 42.5 units apart: no loop by rule D's count
    // of a stub, and a turn back all the same for an end that was moved.
    expect(loopsOf(doc(), 'e_ab')).toBe(0)
    const gone = 2 - (bends()?.length ?? 0)
    expect(gone).toBeGreaterThan(0)
    expect(toasts()).toEqual([movedEndSays(gone)])
    expect(past()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  describe("the look's own case: the kitchen's bent connector, its end at the pipe moved behind its bend points", () => {
    /** The elbowed connector with its long piece dragged 45 px down: two bend points, the far one beside the pipe. */
    const NEAR: Vec2 = { x: -400, z: 160 }
    const FAR: Vec2 = { x: 77, z: 160 }

    it.each([
      ['west', 'w', -250],
      ['east', 'e', -150],
    ] as const)('held on the %s side of the sticky note the far bend point is away already; let go, the toast says so, and one undo gives it back', (_name, side, x) => {
      const bent = kitchen()
      bent.edges.e_7.waypoints = [{ ...NEAR }, { ...FAR }]
      open(bent)
      const before = doc()
      const line = getRoutes(before).get('e_7')!.points
      startEndDrag(press(line[line.length - 1].x, line[line.length - 1].z), 'e_7', 'target')
      fire('pointermove', -100, 120)
      fire('pointermove', x, 230)
      // Held there the line is drawn as it will land: it no longer runs past the note to the far bend point and back.
      expect(doc().edges.e_7.target).toMatchObject({ nodeId: 'n_note', side })
      expect(bends('e_7')).toEqual([NEAR])
      expect(toasts()).toEqual([])
      fire('pointerup', x, 230)
      expect(bends('e_7')).toEqual([NEAR])
      expect(toasts()).toEqual([movedEndSays(1)])
      expect(past()).toBe(1)
      useDoc.getState().undo()
      expect(doc()).toEqual(before)
    })
  })

  it('a hump drawn by hand before the drag is kept where the end moves on past it: both its bend points stay and nothing is said', () => {
    // The leg slid 40 units up: the line rises to it and comes down again 42.5 units on, past its two bend points.
    open(slidTiny(-40))
    const before = doc()
    const line = getRoutes(before).get('e_ab')!.points
    startEndDrag(press(line[line.length - 1].x, line[line.length - 1].z), 'e_ab', 'target')
    fire('pointermove', 150, -90)
    fire('pointermove', 280, 0)
    // On Database the line still rises at the hump's first corner and runs on the way it ran: the turn it had.
    expect(doc().edges.e_ab.target.nodeId).toBe('n_c')
    expect(bends()).toEqual(before.edges.e_ab.waypoints)
    fire('pointerup', 280, 0)
    expect(bends()).toEqual(before.edges.e_ab.waypoints)
    expect(toasts()).toEqual([])
    expect(past()).toBe(1)
  })

  it('a line that looped before the drag keeps what it had', () => {
    // A hairpin a person left: the second corner of a slid leg alone.
    const start = slidTiny(40)
    start.edges.e_ab.waypoints = [{ x: -56.25, z: 40 }]
    open(start)
    const had = loopsOf(doc(), 'e_ab')
    expect(had).toBeGreaterThan(0)
    const to = getRoutes(doc()).get('e_bc')!.points[0]
    const from = getRoutes(doc()).get('e_ab')!.points
    startEndDrag(press(from[from.length - 1].x, from[from.length - 1].z), 'e_ab', 'target')
    fire('pointermove', to.x + 60, 0)
    fire('pointermove', 280, 0)
    fire('pointerup', 280, 0)
    expect(doc().edges.e_ab.target.nodeId).toBe('n_c')
    expect(loopsOf(doc(), 'e_ab')).toBeLessThanOrEqual(had)
    expect(toasts()).toEqual([])
  })
})

describe('of a moved shape the bend point beside it goes, not one far down the line', () => {
  const far = (at: Vec2, shape: Vec2): number => Math.hypot(at.x - shape.x, at.z - shape.z)

  it("the reference's Kill switch moved 60 down: the corner beside it is given back and the hand-made route stays", () => {
    const base = agentPlatform()
    const id = 'e_kill_switch_to_lead_runtime'
    const shape = base.nodes.n_kill_switch
    const had = base.edges[id].waypoints!
    expect(had).toEqual([{ x: 840, z: -1040 }, { x: 840, z: -290 }, { x: -840, z: -290 }])
    const moved: ArchDocument = JSON.parse(JSON.stringify(base))
    moved.nodes.n_kill_switch.position.z += 60
    expect(loopsOf(moved, id)).toBe(1)
    const { left, gone } = bendsBesideMoved(moved, new Map([['n_kill_switch', { x: shape.position.x, z: shape.position.z }]]))
    expect(gone).toBe(1)
    // The one that went stood 120 units from the shape; before, the one 700 units away went and this one stayed.
    expect(left.get(id)).toEqual([{ x: 840, z: -290 }, { x: -840, z: -290 }])
    expect(far(had[0], shape.position)).toBeLessThan(130)
    const after: ArchDocument = { ...moved, edges: { ...moved.edges, [id]: { ...moved.edges[id], waypoints: left.get(id) } } }
    expect(loopsOf(after, id)).toBe(0)
    // It still runs down the right and along the bottom, as it was drawn.
    const corners = planOf(getRoutes(after).get(id)!.points).corners
    expect(corners.some((c) => Math.abs(c.x - 840) < 1 && Math.abs(c.z + 290) < 1)).toBe(true)
    expect(corners.every((c) => c.z > -1041)).toBe(true)
  })
})

describe('a shape moved by the 3D gizmo while a later phase is shown moves from that phase on', () => {
  const REVIEW = FIXTURE_MOVED.shape
  const { today: TODAY, pilot: PILOT } = FIXTURE_PHASES
  /** Opens a drawing with no snapping to a grid and shows a phase as the app does: it holds the stage and is the phase in hand. */
  const show = (drawing: ArchDocument, phase: ID): void => {
    drawing.settings.snapToGrid = false
    open(drawing)
    useUI.getState().holdPhase({ phase, ...thereIn(doc(), phase, null) })
    useDoc.getState().setPhaseForNew(phase)
  }
  /** The gizmo of "Review" pressed where the stage draws the shape and pulled that far, by its arrow along x or by its square. */
  const pull = (stood: Vec2, by: Vec2, handle: 'arrow' | 'square'): void => {
    const origin = { x: stood.x, y: 0, z: stood.z }
    if (handle === 'arrow') startAxisMove(press(stood.x, stood.z), [REVIEW], origin, 'x', 'ew-resize')
    else startPlaneMove(press(stood.x, stood.z), [REVIEW], origin)
    fire('pointermove', stood.x + by.x / 2, stood.z + by.z / 2)
    fire('pointermove', stood.x + by.x, stood.z + by.z)
    fire('pointerup', stood.x + by.x, stood.z + by.z)
  }
  afterEach(() => {
    useUI.getState().holdPhase(null)
    useDoc.getState().setPhaseForNew(null)
  })

  it.each([
    ['the arrow along x', 'arrow', { x: 38, z: 0 }],
    ['the square between the arrows', 'square', { x: 38, z: 54 }],
  ] as const)('%s: earlier phases draw every shape where they did, the phase shown where the handle left it, in one step of Undo that gives back the document of before; nothing is refused', (_name, handle, by) => {
    show(phasesFixtureMoved(), PILOT)
    const was = doc()
    const stood = FIXTURE_MOVED.later[0].position
    pull(stood, by, handle)
    expect(movedFromPhaseOnBreaks(was, doc(), PILOT, REVIEW, { x: stood.x + by.x, z: stood.z + by.z })).toEqual([])
    expect(toasts()).toEqual([])
    expect(past()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(was)
  })

  it('let go on the very place that a later phase says: the file reads back with no repair as the same text', () => {
    show(phasesFixtureScaleSays(), PILOT)
    const was = doc()
    const stood = was.nodes[REVIEW].position
    pull(stood, { x: SCALE_SAYS.x - stood.x, z: SCALE_SAYS.z - stood.z }, 'square')
    expect(movedFromPhaseOnBreaks(was, doc(), PILOT, REVIEW, SCALE_SAYS)).toEqual([])
    expect(readAgain(doc())).toMatchObject(READ_AS_WRITTEN)
  })

  it('leaves the bend points of the file as they are and says of none that it was given back; with the first phase shown the same pull gives one back and says so', () => {
    const bent = (): ArchDocument => {
      const drawing = phasesFixture()
      const { x, z } = drawing.nodes[REVIEW].position
      Object.assign(drawing.edges.e_build_review, { routing: 'orthogonal', waypoints: [{ x: x - 120, z: z + 180 }] })
      return drawing
    }
    show(bent(), PILOT)
    const bends = doc().edges.e_build_review.waypoints
    pull(doc().nodes[REVIEW].position, { x: -120, z: 180 }, 'square')
    expect(doc().edges.e_build_review.waypoints).toBe(bends)
    expect(toasts()).toEqual([])

    show(bent(), TODAY)
    pull(doc().nodes[REVIEW].position, { x: -120, z: 180 }, 'square')
    expect(toasts()).toEqual([movedShapeSays(1)])
  })
})
