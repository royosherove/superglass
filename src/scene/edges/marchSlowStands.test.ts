// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { MARCH_SLOW_FRAME_MS, MARCH_TRY_MOST_MS, MARCH_TRY_MS, marchedMs, marchStands, marchStepsTaken, marchStepTook } from './march'
import { madeSteps } from './marchTestkit'

/**
 * Lines that stand where their steps are slow and try again by themselves: every row by counts of frames asked,
 * of timers alive and of steps, on a clock and timers of its own.
 */

const SLOW = MARCH_SLOW_FRAME_MS + 1
const SMALL = { edges: { one: {} } }
const said = () => marchStands('demand', SMALL)

beforeEach(() => {
  useUI.setState({ appMode: 'basic', exporting: false })
})

/** A stage whose lines have just come to a stand: two slow steps in a row. */
function stood(says: Parameters<typeof madeSteps>[0] = {}) {
  const kit = madeSteps(says)
  kit.steps.heard()
  kit.frame(SLOW)
  kit.due()
  kit.frame(SLOW)
  return kit
}

describe('lines whose steps are slow', () => {
  it('stand after two slow steps in a row: nothing is asked over a hundred turns short of the wait, and one timer is alive', () => {
    const { stage, steps, frame } = stood()
    expect([said(), stage.timers.size, [...stage.timers.values()][0].ms]).toEqual(['slow', 1, MARCH_TRY_MS])
    const before = [stage.asked, marchedMs(), marchStepsTaken(), stage.made]
    for (let turn = 0; turn < 100; turn++) {
      stage.at += (MARCH_TRY_MS - 100) / 100
      steps.heard()
      frame(SLOW)
    }
    expect([stage.asked, marchedMs(), marchStepsTaken(), stage.made]).toEqual(before)
    expect([said(), stage.timers.size]).toEqual(['slow', 1])
  })

  it('move while one slow step stands between fast ones, and while every step takes the figure and no more', () => {
    const { stage, steps, frame, due } = madeSteps()
    steps.heard()
    for (const took of [4, SLOW, 4, SLOW, 4, 500, 4, MARCH_SLOW_FRAME_MS, MARCH_SLOW_FRAME_MS, MARCH_SLOW_FRAME_MS, SLOW, 4]) {
      const asked = stage.asked
      frame(took)
      expect(marchStepTook()).toBe(took)
      expect(due()).toBeLessThan(MARCH_TRY_MS)
      expect([stage.asked, said()]).toEqual([asked + 1, null])
    }
  })

  it('try again after 10 seconds, then twice as long, a minute at the most, with nothing pressed and with no end', () => {
    // A stage that is presented, so that the rest of a page that nobody touches does not meet these waits.
    const { stage, frame, due } = stood({ presents: () => true })
    const waits: number[] = []
    for (let stand = 0; stand < 12; stand++) {
      expect([said(), stage.timers.size]).toEqual(['slow', 1])
      const asked = stage.asked
      waits.push(due())
      expect([said(), stage.asked, stage.timers.size]).toEqual([null, asked + 1, 0])
      frame(SLOW)
      due()
      frame(SLOW)
    }
    expect(waits).toEqual([MARCH_TRY_MS, 20_000, 40_000, ...Array.from({ length: 9 }, () => MARCH_TRY_MOST_MS)])
  })

  it.each([
    [MARCH_TRY_MS + 100, MARCH_TRY_MS],
    [MARCH_TRY_MS - 1000, 40_000],
  ])('wait 10 seconds again once the lines have moved for 10 seconds: after %i ms of moving the wait is %i', (moved, wait) => {
    const { stage, frame, due } = stood({ presents: () => true })
    expect(due()).toBe(MARCH_TRY_MS)
    frame(SLOW)
    due()
    frame(SLOW)
    expect(due()).toBe(20_000)
    const from = stage.at
    while (stage.at - from < moved) {
      frame(4)
      due()
    }
    frame(SLOW)
    due()
    frame(SLOW)
    expect([said(), [...stage.timers.values()][0].ms]).toEqual(['slow', wait])
  })

  it('move at every one of fifty slow steps that the stage does not count, and ask the stage once a step', () => {
    let asks = 0
    const { stage, steps, frame, due } = madeSteps({ counts: () => asks++ < 0 })
    steps.heard()
    for (let step = 1; step <= 50; step++) {
      frame(SLOW)
      expect(due()).toBeLessThan(MARCH_TRY_MS)
      expect([stage.asked, said(), asks]).toEqual([1 + step, null, step])
    }
    // A frame in which the march takes no step is not asked about.
    stage.moves = false
    frame(SLOW)
    expect(asks).toBe(50)
  })

  it.each([
    ['a step that is not counted between two slow ones does not part them', [true, false, true], [SLOW, 4, SLOW], 'slow'],
    ['a slow step that is not counted makes no pair with a slow one', [true, false, true], [4, SLOW, SLOW], null],
    ['a fast step that is counted parts two slow ones', [true, true, true], [SLOW, 4, SLOW], null],
  ] as const)('%s', (_, counted, took, stands) => {
    let step = 0
    const { steps, frame, due } = madeSteps({ counts: () => counted[step++] })
    steps.heard()
    frame(took[0])
    due()
    frame(took[1])
    due()
    frame(took[2])
    expect(said()).toBe(stands)
  })

  it('begin with no wait on another drawing: it moves at its first step and its first wait is 10 seconds again', () => {
    const { stage, steps, frame, due } = stood({ presents: () => true })
    due()
    frame(SLOW)
    due()
    frame(SLOW)
    expect([said(), [...stage.timers.values()][0].ms]).toEqual(['slow', 20_000])
    const asked = stage.asked
    steps.anew()
    expect([said(), stage.timers.size, stage.asked]).toEqual([null, 0, asked])
    steps.heard()
    expect(stage.asked).toBe(asked + 1)
    const before = marchStepsTaken()
    frame(4)
    expect([marchStepsTaken(), stage.timers.size]).toEqual([before + 1, 1])
    due()
    frame(SLOW)
    due()
    frame(SLOW)
    expect([said(), [...stage.timers.values()][0].ms]).toEqual(['slow', MARCH_TRY_MS])
  })

  it('leave no timer and no reason when the driver goes', () => {
    const { stage, steps } = stood()
    steps.end()
    expect([stage.timers.size, said()]).toEqual([0, null])
  })
})

describe('the clock and the timer of the march', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const source = (file: string) => readFileSync(join(here, file), 'utf8')
  const REAL = /performance\s*\.\s*now|Date\s*\.\s*now|new Date|setTimeout|setInterval|requestAnimationFrame|requestIdleCallback/

  it('are read in the driver alone, and handed to the steps', () => {
    expect(REAL.test(source('march.ts'))).toBe(false)
    const driver = source('MarchDriver.tsx')
    expect(driver.match(/performance\.now\(\)/g)).toHaveLength(1)
    expect(driver.match(/window\.setTimeout\(/g)).toHaveLength(1)
    expect(/Date\s*\.\s*now|new Date|setInterval|requestAnimationFrame/.test(driver)).toBe(false)
  })
})
