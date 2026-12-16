// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StageOnPage } from '../../scene/bridge'
import { registerWindowSeat } from './barParts'
import { ChipSeat } from './ChipSeat'
import { FRAMES_FOR_A_STAGE, LOOKED_EVERY } from './windowFrame'
import { seatChip } from './windowKept'

/* The chip's seat on a page that has just loaded: the seat is drawn before there is a stage to measure. */

const STAGE: StageOnPage = { width: 1000, height: 600, toPage: (x, y) => ({ x, y }) }
const page: { stage: StageOnPage | null } = { stage: null }
vi.mock('../../scene/bridge', async (original) => ({ ...(await original<object>()), stageOnPage: () => page.stage }))

let host: HTMLElement
let root: Root
let take: () => void
const chip = () => host.querySelector<HTMLElement>('.ph-away')!
/** The two edges of the stage the chip is told its distance from: none until the stage is measured. */
const heldFrom = () => (['left', 'right', 'top', 'bottom'] as const).filter((edge) => /px$/.test(chip().style[edge]))

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

beforeEach(() => {
  vi.useFakeTimers()
  page.stage = null
  seatChip('topRight')
  take = registerWindowSeat({ room: () => null, away: () => <b>Pilot</b> })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ChipSeat phases={[]} />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  take()
  seatChip('bottomRight')
  vi.useRealTimers()
})

describe('the chip’s seat before there is a stage to measure', () => {
  it('names the corner this browser keeps and is told no distance; in the first frame with a stage it stands in that corner, long before its next look, and then asks for no frame more', () => {
    expect([chip().dataset.corner, heldFrom()]).toEqual(['topRight', []])
    // No stage yet: a frame goes by and nothing is measured.
    act(() => void vi.advanceTimersToNextFrame())
    expect(heldFrom()).toEqual([])

    page.stage = STAGE
    const before = Date.now()
    act(() => void vi.advanceTimersToNextFrame())
    expect([chip().dataset.corner, heldFrom()]).toEqual(['topRight', ['right', 'top']])
    expect((Date.now() - before) * 10, 'a frame, not a turn of the watch').toBeLessThan(LOOKED_EVERY)

    // Measured: the watch alone looks from here on.
    expect(vi.getTimerCount()).toBe(1)
  })

  it('where no stage ever comes the looks of every frame end after a count of frames, and the watch goes on: a stage that comes later is measured at the watch’s next turn', () => {
    // The watch is one timer; a look owed to the next frame is a second.
    let frames = 0
    while (vi.getTimerCount() > 1 && frames < FRAMES_FOR_A_STAGE * 3) {
      act(() => void vi.advanceTimersToNextFrame())
      frames++
    }
    expect([frames, vi.getTimerCount(), heldFrom()]).toEqual([FRAMES_FOR_A_STAGE, 1, []])

    page.stage = STAGE
    act(() => void vi.advanceTimersToNextFrame())
    expect(heldFrom(), 'no frame looks any more').toEqual([])
    act(() => void vi.advanceTimersByTime(LOOKED_EVERY))
    expect([chip().dataset.corner, heldFrom()]).toEqual(['topRight', ['right', 'top']])
  })

  it('is laid by the sheet in the corner its seat names until it is told its distance: at the left of the stage for a corner on the left, at its top for a corner at the top', () => {
    const sheet = readFileSync('src/ui/phases/phases.css', 'utf8')
    const rule = (selector: string): string => {
      const at = sheet.indexOf(`\n${selector} {`)
      expect(at, `the sheet has a rule for ${selector}`).toBeGreaterThan(-1)
      return sheet.slice(at, sheet.indexOf('}', at))
    }
    const distance = /right: (var\(--[a-z0-9-]+\));\s+bottom: \1;/.exec(rule('.ph-away'))?.[1]
    expect(distance, 'the first corner: the foot on the right, one distance from both edges').toBeDefined()
    expect(rule(".ph-away[data-corner$='Left']")).toMatch(new RegExp(`right: auto;\\s+left: ${distance!.replace(/[()]/g, '\\$&')};`))
    expect(rule(".ph-away[data-corner^='top']")).toMatch(new RegExp(`bottom: auto;\\s+top: ${distance!.replace(/[()]/g, '\\$&')};`))
  })
})
