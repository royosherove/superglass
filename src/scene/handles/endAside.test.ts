// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { movedEndSays } from './bendRemoval'
import { BENDS, BENT, bentFixture, PILOT, showPhase, TODAY } from './bentTestkit'
import { cancelHandleDrag } from './drag'
import { startEndDrag } from './edgeDrags'
import { IDLE, useHandleState } from './handleStore'

/**
 * An end of a bent connector carried to another shape while a phase is shown that draws the shape at its other
 * end elsewhere. The end lands in every phase; the file keeps every bend point for as long as the stage draws
 * the connector without them, and gives back those that would make the line loop once it draws them again.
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

function press(x: number, y: number): ThreeEvent<PointerEvent> {
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y })
  return { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', ctrlKey: false, nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>
}

function fire(type: 'pointermove' | 'pointerup', at: Vec2): void {
  window.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: at.x, clientY: at.z }))
}

const doc = (): ArchDocument => useDoc.getState().doc
const bends = (): Vec2[] | undefined => doc().edges[BENT].waypoints
const past = (): number => useDoc.getState().past.length
const toasts = (): string[] => useUI.getState().toasts.map((t) => t.message)

/** The drawing with the bent connector the other way round: from "Manual deploy" to "Review", through the same bend points. */
function turnedRound(): ArchDocument {
  const made = bentFixture()
  const line = made.edges[BENT]
  ;[line.source, line.target] = [line.target, line.source]
  line.waypoints?.reverse()
  return made
}

/** Opens that drawing with that phase shown, takes the start of the bent connector and lets it go on the middle of "Production". */
function carry(made: ArchDocument, phase: ID): ArchDocument {
  cancelHandleDrag()
  made.settings.snapToGrid = false
  useDoc.getState().setDocument(made)
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, viewMode: '3d', gesture: null, toasts: [] })
  useHandleState.setState({ ...IDLE })
  showPhase(phase)
  const before = doc()
  const from = getRoutes(before).get(BENT)!.points[0]
  const there = before.nodes.n_production.position
  expect(startEndDrag(press(from.x, from.z), BENT, 'source')).toBe(true)
  fire('pointermove', { x: (from.x + there.x) / 2, z: (from.z + there.z) / 2 })
  fire('pointermove', there)
  fire('pointerup', there)
  expect(doc().edges[BENT].source.nodeId).toBe('n_production')
  return before
}

afterEach(() => showPhase(null))

describe('an end of a bent connector carried while a phase is shown that draws its other end elsewhere', () => {
  it('lands in every phase in one undo step; the file keeps every bend point and nothing is said of one', () => {
    const before = carry(turnedRound(), PILOT)
    expect(bends()).toEqual(BENDS.toReversed())
    expect(toasts()).toEqual([])
    expect(past()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('gives back with Today shown, where the bend points are drawn, those that would make the line loop, and says so', () => {
    carry(turnedRound(), TODAY)
    const gone = BENDS.length - (bends()?.length ?? 0)
    expect(gone).toBeGreaterThan(0)
    expect(toasts()).toEqual([movedEndSays(gone)])
  })

  it('carried off the shape that stands elsewhere, the connector is drawn through its bend points again: the step gives back and says as with Today shown', () => {
    carry(bentFixture(), TODAY)
    const [left, said] = [bends(), toasts()]
    expect(said).toEqual([movedEndSays(BENDS.length - (left?.length ?? 0))])
    carry(bentFixture(), PILOT)
    expect(bends()).toEqual(left)
    expect(toasts()).toEqual(said)
  })
})
