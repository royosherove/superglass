// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { layoutHomeLoops, ringPoint } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { drawingOf } from '../../geometry/testing/homeLoops'
import { homeLoopBendAngle, homeLoopBends, homeLoopsOf, patchedHomeLoop, putHomeLoop } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ArchDocument, HomeLoop, HomeLoopBendPoint, Vec2 } from '../../model/types'
import { IDLE, useHandleState } from '../../scene/handles/handleStore'
import type { LoopPointInHand } from '../../scene/handles/handleStore'
import { watchLoopPointInHand } from '../../scene/handles/loopPoints'
import { useDoc } from '../../store/docStore'
import { commandsForChord, installHotkeys } from '../registry'
import { registerAllCommands } from './index'
import { doc, press, resetApp, ui } from './testkit'

/**
 * The keys of a point of a picked loop in hand (./homeLoopPointKeys.ts, ./tools.ts): Delete, Backspace, the arrow
 * keys and Escape are the point's while one is in hand, and do what they did otherwise.
 */

let uninstall = (): void => {}
beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

const OUT: HomeLoopBendPoint[] = [{ at: 0.3, by: 1.6 }, { at: 0.6, by: 0.7 }]
const BACK: HomeLoopBendPoint[] = [{ at: 0.5, by: 2 }]
const LOOP = 'h>e'
const TIP: Record<HomeLoopTrip, number> = { out: Math.PI, back: 2 * Math.PI }

/** A drawing of a loop whose sides points bend, on a grid of 20 that shapes snap to. */
function drawing(): ArchDocument {
  const plain = drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x: 536, z: 0 }], [['h', 'e']])
  const after = { ...plain, settings: { ...plain.settings, snapToGrid: true, gridSize: 20 } }
  putHomeLoop(after, patchedHomeLoop(plain, LOOP, { outBends: OUT, backBends: BACK }) as HomeLoop)
  return after
}
const loop = (): HomeLoop | undefined => homeLoopsOf(doc()).find((one) => one.id === LOOP)
const points = (trip: HomeLoopTrip): readonly HomeLoopBendPoint[] => homeLoopBends(loop() as HomeLoop, trip)
const steps = (): number => useDoc.getState().past.length
const inHand = (): LoopPointInHand | null => useHandleState.getState().loopPointInHand
const take = (trip: HomeLoopTrip, place: number): void => useHandleState.setState({ loopPointInHand: { loopId: LOOP, trip, place } })
/** Where the point of a trip stands on the plan. */
function standsAt(trip: HomeLoopTrip, place: number): Vec2 {
  const laid = layoutHomeLoops(doc()).get(LOOP) as LaidHomeLoop
  return ringPoint(laid, TIP[trip] + homeLoopBendAngle(points(trip)[place].at))
}

/** The watch that the handles of a picked loop keep on its point in hand. */
let stopWatch = (): void => {}
beforeEach(() => {
  resetApp(drawing())
  useHandleState.setState({ ...IDLE })
  ui().pickHomeLoop(LOOP)
  stopWatch = watchLoopPointInHand(LOOP)
})
afterEach(() => stopWatch())

describe('the keys of a point of a picked loop in hand', () => {
  it('Delete and Backspace take the point in hand off and leave the loop, in one step of Undo, with the nearest point that is left in hand; with none in hand the key removes the picked loop, as it did', () => {
    for (const key of ['Delete', 'Backspace']) {
      resetApp(drawing())
      ui().pickHomeLoop(LOOP)
      const before = steps()
      take('out', 1)
      press(key)
      expect([points('out'), points('back'), steps() - before, inHand(), ui().pickedHomeLoopId], key).toEqual([[OUT[0]], BACK, 1, { loopId: LOOP, trip: 'out', place: 0 }, LOOP])
      press(key)
      press(key)
      expect([points('out'), points('back'), inHand(), loop() !== undefined], key).toEqual([[], [], null, true])
      press(key)
      expect([loop(), steps() - before], key).toEqual([undefined, 4])
    }
  })

  it('the arrow keys move the point in hand one grid step the way the arrow points, with Shift five; presses in quick succession are one step of Undo; with none in hand the arrows write nothing', () => {
    const before = steps()
    take('back', 0)
    const stood = standsAt('back', 0)
    press('ArrowRight')
    press('ArrowDown')
    const moved = standsAt('back', 0)
    expect([moved.x - stood.x, moved.z - stood.z].map((by) => Math.round(by * 1e6) / 1e6)).toEqual([20, 20])
    press('Shift+ArrowLeft')
    expect(Math.round((standsAt('back', 0).x - stood.x) * 1e6) / 1e6).toBe(-80)
    expect([steps() - before, inHand(), points('out')]).toEqual([1, { loopId: LOOP, trip: 'back', place: 0 }, OUT])
    useDoc.getState().undo()
    expect([points('back'), inHand()]).toEqual([BACK, null])
    const still = doc()
    for (const key of ['ArrowLeft', 'ArrowUp', 'Shift+ArrowRight']) press(key)
    expect(doc()).toBe(still)
  })

  it('Escape lets the point in hand go and leaves the loop picked and the drawing as it was; pressed again it lets the loop go', () => {
    const still = doc()
    take('out', 0)
    press('Escape')
    expect([inHand(), ui().pickedHomeLoopId, doc() === still]).toEqual([null, LOOP, true])
    press('Escape')
    expect(ui().pickedHomeLoopId).toBeNull()
  })

  it('the keys are the point’s before they are the selection’s, and while presenting none of them changes the drawing', () => {
    expect(commandsForChord('Delete').map((command) => command.id).slice(0, 3)).toEqual(['edge.bend.remove', 'edit.homeLoop.point.remove', 'edit.delete'])
    expect(commandsForChord('ArrowLeft').map((command) => command.id)).toEqual(['run.stepBack.present', 'edit.homeLoop.point.nudge.left', 'view.panPressed.left', 'edit.nudge.left', 'view.pan.left'])
    expect(commandsForChord('Shift+ArrowLeft').map((command) => command.id).slice(0, 3)).toEqual(['edit.homeLoop.point.nudgeBig.left', 'view.panPressed.shift', 'edit.nudgeBig.left'])
    take('out', 0)
    ui().setPresenting(true)
    const still = doc()
    for (const key of ['Delete', 'Backspace', 'ArrowLeft', 'Shift+ArrowDown']) press(key)
    expect(doc()).toBe(still)
  })
})
