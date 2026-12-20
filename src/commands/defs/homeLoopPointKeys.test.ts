// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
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
import { StageStatus } from '../../ui/chrome/StageStatus'
import { commandUnavailable } from '../meta'
import { commandsForChord, getCommand, installHotkeys, isEnabled } from '../registry'
import type { Command } from '../registry'
import { registerAllCommands } from './index'
import { doc, press, resetApp, ui } from './testkit'

/**
 * The keys of a point of a picked loop in hand (./homeLoopPointKeys.ts, ./tools.ts): Delete, Backspace, the arrow
 * keys and Escape are the point's while one is in hand, and do what they did otherwise. And Tab and Shift+Tab go
 * from point to point of the picked loop while the stage draws one.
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
    expect(commandsForChord('Delete').map((command) => command.id).slice(0, 4)).toEqual(['sankey.bend.remove', 'edge.bend.remove', 'edit.homeLoop.point.remove', 'edit.delete'])
    expect(commandsForChord('ArrowLeft').map((command) => command.id)).toEqual(['run.stepBack.present', 'sankey.bend.nudge.left', 'edit.homeLoop.point.nudge.left', 'view.panPressed.left', 'edit.nudge.left', 'view.pan.left'])
    expect(commandsForChord('Shift+ArrowLeft').map((command) => command.id).slice(0, 4)).toEqual(['sankey.bend.nudgeBig.left', 'edit.homeLoop.point.nudgeBig.left', 'view.panPressed.shift', 'edit.nudgeBig.left'])
    take('out', 0)
    ui().setPresenting(true)
    const still = doc()
    for (const key of ['Delete', 'Backspace', 'ArrowLeft', 'Shift+ArrowDown']) press(key)
    expect(doc()).toBe(still)
  })
})

describe('Tab and Shift+Tab with a loop picked', () => {
  const POINTS = [{ loopId: LOOP, trip: 'out', place: 0 }, { loopId: LOOP, trip: 'out', place: 1 }, { loopId: LOOP, trip: 'back', place: 0 }]
  const selected = (): number => ui().selection.nodeIds.length
  const NEXT = 'edit.homeLoop.point.next'
  const PREVIOUS = 'edit.homeLoop.point.previous'
  const runs = (id: string): boolean => isEnabled(getCommand(id) as Command)

  it('Tab takes the first point in hand and goes on from point to point, along the way out and then the way back, after the last the first; Shift+Tab goes back, and with none in hand it takes the last; the drawing, its steps of Undo and the picked loop are as they were', () => {
    const still = doc()
    const before = steps()
    const reached = ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab'].map((key) => [press(key).defaultPrevented, inHand()])
    expect(reached).toEqual([POINTS[0], POINTS[1], POINTS[2], POINTS[0], POINTS[2], POINTS[1]].map((point) => [true, point]))
    press('Escape')
    press('Shift+Tab')
    expect([inHand(), doc() === still, steps() - before, ui().pickedHomeLoopId, selected()]).toEqual([POINTS[2], true, 0, LOOP, 0])
  })

  it('the point that Tab reached is the one that the arrow keys move and that Delete removes, and no other', () => {
    press('Tab')
    press('Tab')
    const stood = standsAt('out', 1)
    press('ArrowDown')
    expect([standsAt('out', 1).z - stood.z > 0, points('out')[0], points('back')]).toEqual([true, OUT[0], BACK])
    press('Delete')
    expect([points('out'), points('back'), inHand()]).toEqual([[OUT[0]], BACK, POINTS[0]])
  })

  it('with one point alone Tab takes it in hand and keeps it there', () => {
    resetApp(drawing())
    useDoc.getState().updateHomeLoop(LOOP, { outBends: null })
    ui().pickHomeLoop(LOOP)
    for (const key of ['Tab', 'Tab', 'Shift+Tab']) {
      press(key)
      expect(inHand(), key).toEqual(POINTS[2])
    }
  })

  it('after Escape the loop is picked with no point in hand and the next Tab takes the first point again; after a second Escape Tab selects a shape', () => {
    press('Tab')
    press('Tab')
    press('Escape')
    expect([inHand(), ui().pickedHomeLoopId]).toEqual([null, LOOP])
    press('Tab')
    expect(inHand()).toEqual(POINTS[0])
    press('Escape')
    press('Escape')
    press('Tab')
    expect([inHand(), ui().pickedHomeLoopId, selected()]).toEqual([null, null, 1])
  })

  it('Tab walks the shapes as it did on a loop without a point, in the 3D view and where the handles of the loop do not stand (another tool than Select, a text that is typed), and each command says why it rests', () => {
    const rests = (): Array<string | undefined> => [NEXT, PREVIOUS].map((id) => (runs(id) ? 'runs' : commandUnavailable(id)))
    expect(rests()).toEqual(['runs', 'runs'])
    useDoc.getState().updateHomeLoop(LOOP, { outBends: null, backBends: null })
    expect(rests()).toEqual(['This loop shows no point to go to', 'This loop shows no point to go to'])
    press('Tab')
    expect([inHand(), ui().pickedHomeLoopId, selected()]).toEqual([null, null, 1])
    expect(rests()).toEqual(['Click a loop first', 'Click a loop first'])

    resetApp(drawing())
    ui().pickHomeLoop(LOOP)
    ui().setViewMode('3d')
    expect(rests()).toEqual(['Bend a loop in the 2D view', 'Bend a loop in the 2D view'])
    press('Shift+Tab')
    expect([inHand(), selected()]).toEqual([null, 1])

    resetApp(drawing())
    ui().pickHomeLoop(LOOP)
    stopWatch()
    expect(rests()).toEqual(['This loop shows no point to go to', 'This loop shows no point to go to'])
    press('Tab')
    expect([inHand(), selected()]).toEqual([null, 1])
  })

  it('while a handle is dragged Tab takes no point in hand, and while presenting it is left to the page', () => {
    useHandleState.setState({ dragging: true })
    expect([runs(NEXT), runs(PREVIOUS)]).toEqual([false, false])
    useHandleState.setState({ dragging: false })
    ui().setPresenting(true)
    const still = doc()
    expect([press('Tab').defaultPrevented, press('Shift+Tab').defaultPrevented, inHand(), selected(), doc() === still]).toEqual([false, false, null, 0, true])
  })

  it('a screen reader hears each point that comes in hand, once, and that none is in hand when Escape lets the point go and the loop stays picked', () => {
    vi.useFakeTimers()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    act(() => root.render(createElement(StageStatus)))
    /** What the region says once a key was pressed and a second has passed: longer than it waits for the changes of one action. */
    const heardAfter = (key: string): string | null => {
      act(() => void press(key))
      act(() => void vi.advanceTimersByTime(1000))
      return host.querySelector('[data-testid="stage-status"]')?.textContent ?? null
    }
    try {
      // The arrow key moves the point and leaves it in hand: nothing is said a second time.
      expect(['Tab', 'Tab', 'ArrowDown', 'Shift+Tab', 'Escape'].map(heardAfter)).toEqual(['Point 1 of 3 of the loop, in hand', 'Point 2 of 3 of the loop, in hand', 'Point 2 of 3 of the loop, in hand', 'Point 1 of 3 of the loop, in hand', 'No point in hand'])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.useRealTimers()
    }
  })

  it('the keys are the loop’s before they are the walk of the shapes, and neither command is in a list', () => {
    expect(commandsForChord('Tab').map((command) => [command.id, command.hidden === true])).toEqual([[NEXT, true], ['select.next', false]])
    expect(commandsForChord('Shift+Tab').map((command) => [command.id, command.hidden === true])).toEqual([[PREVIOUS, true], ['select.previous', false]])
  })
})
