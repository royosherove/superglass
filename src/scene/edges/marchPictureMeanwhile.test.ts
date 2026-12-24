// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { TURN_RESTS_MS } from '../miniature/measures'
import { MARCH_SLOW_FRAME_MS, MARCH_TRY_MS, marchedMs, marchStands, marchStepsTaken } from './march'
import { madeSteps } from './marchTestkit'

/**
 * What a picture or a film that is made while the lines move, stand as slow or rest leaves as it was: its frames
 * are stepped by hand and are no steps of the march. Every row by counts, on a clock and timers of its own.
 */

const SLOW = MARCH_SLOW_FRAME_MS + 1
const SMALL = { edges: { one: {} } }
const said = () => marchStands('demand', SMALL)

beforeEach(() => {
  useUI.setState({ appMode: 'basic', exporting: false })
})

/** A stage that was touched once and has moved since. */
function touchedOnce(says: Parameters<typeof madeSteps>[0] = {}) {
  const kit = madeSteps(says)
  kit.steps.heard()
  kit.steps.touched()
  const touched = kit.stage.at
  /** One more step, whose timer comes due `ms` after that touch. */
  const stepAt = (ms: number) => {
    kit.frame(4)
    kit.due(touched + ms)
  }
  return { ...kit, stepAt }
}

describe('a picture or a film that is made meanwhile', () => {
  /** Thirty frames that a capture steps by hand, each slow, over two minutes of the clock. */
  function captured(kit: ReturnType<typeof touchedOnce>) {
    kit.stage.moves = false
    kit.steps.heard()
    for (let shot = 0; shot < 30; shot++) {
      kit.stage.at += 4000
      kit.frame(SLOW * 10)
    }
    kit.stage.moves = true
    kit.steps.heard()
  }

  it('asks no frame, sets no timer, takes no step and leaves the sum; lines that moved move on after it', () => {
    const kit = touchedOnce()
    const { stage, steps, frame } = kit
    frame(4)
    stage.timers.clear()
    const before = [stage.asked, stage.made, marchStepsTaken(), marchedMs()]
    kit.stage.moves = false
    steps.heard()
    for (let shot = 0; shot < 30; shot++) frame(SLOW * 10)
    expect([stage.asked, stage.made, marchStepsTaken(), marchedMs(), stage.timers.size]).toEqual([...before, 0])
    stage.moves = true
    steps.heard()
    expect([stage.asked, said()]).toEqual([before[0] + 1, null])
    // Its slow frames were no steps: the next slow step is the first.
    frame(SLOW)
    expect(said()).toBeNull()
  })

  it('leaves lines that rested at rest until the next touch', () => {
    const kit = touchedOnce()
    kit.stepAt(TURN_RESTS_MS)
    const asked = kit.stage.asked
    captured(kit)
    expect([kit.stage.asked, said(), kit.stage.timers.size]).toEqual([asked, 'resting', 0])
    kit.steps.touched()
    expect([kit.stage.asked, said()]).toEqual([asked + 1, null])
  })

  it('leaves lines that stood as slow standing until their wait runs out, by the timer that was set', () => {
    const kit = touchedOnce({ presents: () => true })
    kit.frame(SLOW)
    kit.due()
    kit.frame(SLOW)
    const [asked, made] = [kit.stage.asked, kit.stage.made]
    captured(kit)
    expect([kit.stage.asked, kit.stage.made, said(), kit.stage.timers.size]).toEqual([asked, made, 'slow', 1])
    expect(kit.due()).toBe(MARCH_TRY_MS)
    expect([kit.stage.asked, said()]).toEqual([asked + 1, null])
  })
})
