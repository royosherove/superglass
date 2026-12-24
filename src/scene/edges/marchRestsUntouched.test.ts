// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { TURN_RESTS_MS } from '../miniature/measures'
import { MARCH_SLOW_FRAME_MS, MARCH_TRY_MS, marchedMs, marchStands, marchStepsTaken } from './march'
import { madeSteps } from './marchTestkit'

/**
 * Lines that rest once nobody has touched the page for a minute: every row by counts, on a clock and timers of
 * its own.
 */

const SLOW = MARCH_SLOW_FRAME_MS + 1
const SMALL = { edges: { one: {} } }
const said = () => marchStands('demand', SMALL)

beforeEach(() => {
  useUI.setState({ appMode: 'basic', exporting: false })
})

/** A stage that was touched at `touched` on its clock and has moved since. */
function touchedOnce(says: Parameters<typeof madeSteps>[0] = {}) {
  const kit = madeSteps(says)
  kit.steps.heard()
  kit.steps.touched()
  const touched = kit.stage.at
  /** One more step, whose timer comes due `ms` after the last touch. */
  const stepAt = (ms: number, from = touched) => {
    kit.frame(4)
    kit.due(from + ms)
  }
  return { ...kit, touched, stepAt }
}

describe('lines that nobody touches', () => {
  it('move one millisecond short of a minute after the last touch and rest at the minute: nothing asked, no timer', () => {
    const { stage, steps, frame, stepAt } = touchedOnce()
    let asked = stage.asked
    stepAt(TURN_RESTS_MS - 1)
    expect([stage.asked, said(), stage.timers.size]).toEqual([++asked, null, 0])
    stepAt(TURN_RESTS_MS)
    expect([stage.asked, said(), stage.timers.size]).toEqual([asked, 'resting', 0])
    const before = [marchedMs(), marchStepsTaken(), stage.made]
    for (let turn = 0; turn < 100; turn++) {
      stage.at += 5000
      steps.heard()
      frame(SLOW)
    }
    expect([stage.asked, said(), stage.timers.size]).toEqual([asked, 'resting', 0])
    expect([marchedMs(), marchStepsTaken(), stage.made]).toEqual(before)
  })

  it('move on at the next touch with one frame asked and the sum where it was', () => {
    const { stage, steps, frame, stepAt } = touchedOnce()
    stepAt(TURN_RESTS_MS)
    const [asked, sum] = [stage.asked, marchedMs()]
    steps.touched()
    steps.touched()
    expect([stage.asked, said(), marchedMs(), stage.timers.size]).toEqual([asked + 1, null, sum, 0])
    frame(4)
    expect([marchedMs(), stage.timers.size]).toEqual([sum, 1])
    // The minute counts anew from that touch.
    stage.timers.clear()
    stepAt(TURN_RESTS_MS - 1, stage.at - 4)
    expect(said()).toBeNull()
  })

  it('pay a thousand touches while they move with no frame and no timer', () => {
    const { stage, steps, frame } = touchedOnce()
    frame(4)
    const before = [stage.asked, stage.made, stage.timers.size, marchedMs()]
    for (let touch = 0; touch < 1000; touch++) steps.touched()
    expect([stage.asked, stage.made, stage.timers.size, marchedMs()]).toEqual(before)
  })

  it('rest when a wait that was begun runs out after the minute, and ask nothing', () => {
    const { stage, steps, frame, due } = touchedOnce()
    frame(SLOW)
    due()
    frame(SLOW)
    expect(said()).toBe('slow')
    const asked = stage.asked
    expect(due(stage.at + TURN_RESTS_MS)).toBe(MARCH_TRY_MS)
    expect([stage.asked, said(), stage.timers.size]).toEqual([asked, 'resting', 0])
    steps.touched()
    expect([stage.asked, said()]).toEqual([asked + 1, null])
  })
})

describe('lines on a stage that is presented', () => {
  it('do not rest in ten minutes that nobody touches', () => {
    const { stage, stepAt } = touchedOnce({ presents: () => true })
    const asked = stage.asked
    for (let step = 1; step <= 120; step++) {
      stepAt(step * 5000)
      expect([stage.asked, said()]).toEqual([asked + step, null])
    }
  })

  it('move on where the presenting begins while they rest', () => {
    let presenting = false
    const { stage, steps, stepAt } = touchedOnce({ presents: () => presenting })
    stepAt(TURN_RESTS_MS)
    expect(said()).toBe('resting')
    const asked = stage.asked
    presenting = true
    steps.heard()
    expect([stage.asked, said()]).toEqual([asked + 1, null])
  })

  it('rest a minute after the presenting ended and no sooner', () => {
    let presenting = true
    const { stage, steps, touched, stepAt } = touchedOnce({ presents: () => presenting })
    stepAt(10 * TURN_RESTS_MS)
    // The presenting ends seven seconds after the last step, with a frame of its own.
    stage.at += 7000
    presenting = false
    steps.heard()
    const ended = stage.at
    expect(ended).toBe(touched + 10 * TURN_RESTS_MS + 7000)
    stepAt(TURN_RESTS_MS - 1, ended)
    expect(said()).toBeNull()
    stepAt(TURN_RESTS_MS, ended)
    expect([said(), stage.timers.size]).toEqual(['resting', 0])
  })
})
