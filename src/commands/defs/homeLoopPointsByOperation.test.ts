// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { MILL_LOOP, mill, millLoop } from '../../api/testing/millLoop'
import { homeLoopBends } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ArchDocument } from '../../model/types'
import { IDLE, useHandleState } from '../../scene/handles/handleStore'
import { watchLoopPointInHand } from '../../scene/handles/loopPoints'
import { useUI } from '../../store/uiStore'
import { runCommand } from '../registry'
import { ADD_POINT } from './homeLoopShape'
import { registerAllCommands } from './index'
import { doc, resetApp, ui } from './testkit'

/**
 * The ten commands that lay, move and take off a point of a picked loop, each against the operation that changes
 * a loop: one updateLoop that sends the list of the side as the hand left it, laid on the drawing as it stood
 * before the command, leaves the same drawing.
 */

beforeAll(() => registerAllCommands())

let stopWatch = (): void => {}
beforeEach(() => {
  resetApp(mill())
  useHandleState.setState({ ...IDLE })
  useUI.setState({ viewMode: '2d' })
  ui().pickHomeLoop(MILL_LOOP)
  stopWatch = watchLoopPointInHand(MILL_LOOP)
})
afterEach(() => stopWatch())

/** The trip of the point in hand. */
const tripInHand = (): HomeLoopTrip => (useHandleState.getState().loopPointInHand as { trip: HomeLoopTrip }).trip
const FIELD = { out: 'outBends', back: 'backBends' } as const

/** Runs a command of the hand, and holds that one operation with the list of that side leaves the drawing that the command left. */
function sameByOperation(command: string, trip: HomeLoopTrip, was: ArchDocument): void {
  runCommand(command)
  const now = doc()
  expect(JSON.stringify(now), `${command} changes the drawing`).not.toBe(JSON.stringify(was))
  const { doc: byOperation } = applyOps(was, [{ op: 'updateLoop', loop: MILL_LOOP, [FIELD[trip]]: homeLoopBends(millLoop(now), trip) }])
  expect(JSON.stringify(byOperation), `${command} against updateLoop`).toBe(JSON.stringify(now))
}

/** A point laid by the command of the hand, in hand; the trip that it bends. */
function withPointInHand(): HomeLoopTrip {
  runCommand(ADD_POINT)
  return tripInHand()
}

describe('a command of a point of a loop against the operation updateLoop', () => {
  it('edit.homeLoop.addPoint: the list with one point more', () => {
    const was = doc()
    runCommand(ADD_POINT)
    const trip = tripInHand()
    resetApp(was)
    useUI.setState({ viewMode: '2d' })
    ui().pickHomeLoop(MILL_LOOP)
    sameByOperation(ADD_POINT, trip, was)
    expect(homeLoopBends(millLoop(doc()), trip)).toHaveLength(1)
  })

  it.each(['nudge', 'nudgeBig'].flatMap((step) => ['left', 'right', 'up', 'down'].map((way) => `edit.homeLoop.point.${step}.${way}`)))('%s: the list with other numbers', (command) => {
    const trip = withPointInHand()
    sameByOperation(command, trip, doc())
    expect(homeLoopBends(millLoop(doc()), trip)).toHaveLength(1)
  })

  it('edit.homeLoop.point.remove: the list without the point', () => {
    const trip = withPointInHand()
    sameByOperation('edit.homeLoop.point.remove', trip, doc())
    expect(homeLoopBends(millLoop(doc()), trip)).toEqual([])
  })
})
