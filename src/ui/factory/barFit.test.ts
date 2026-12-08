import { describe, expect, it } from 'vitest'
import { ALL_OF_IT, BAREST, barLeasts, fitBar, fitFewButtons } from './barFit'
import type { BarParts } from './barFit'

/** The view controls with their margin and a gap, and the bar's own margin, as factory.css has them. */
const CLEAR = 278
const MARGIN = 12

/**
 * The bar as it measures in the app. Its second toolbar is speed, follow, compare and Present (158 px), and after
 * them the open view's own buttons: three in Story (99 px more), none in Build.
 */
const STORY: BarParts = { frame: 10, gap: 8, transport: 157, sendOne: 39, rest: 257, folded: 30, speed: 61, track: 72, words: 89.5 }
const BUILD: BarParts = { ...STORY, rest: 158 }

const fit = (stage: number, parts: BarParts = STORY) => fitBar(stage, barLeasts(parts), CLEAR, MARGIN)

describe('barLeasts', () => {
  it('says how narrow the bar can be as each part gives way', () => {
    // All of it; without its words; with Send one, Follow and Compare in the menu; the speeds too; no scrubber.
    expect(barLeasts(STORY)).toEqual([601.5, 512, 443, 382, 302])
    expect(barLeasts(BUILD)).toEqual([502.5, 413, 344, 283, 203])
  })

  it('never has a barer bar that is wider than a fuller one', () => {
    const least = barLeasts(STORY)
    for (let level = 1; level <= BAREST; level++) expect(least[level]).toBeLessThan(least[level - 1])
  })
})

describe('fitBar', () => {
  it('stands at the centre with all of it on a stage wide enough', () => {
    // 1920 px wide with the side panel open.
    expect(fit(1572)).toEqual({ level: 0, centred: true })
    expect(fit(601.5 + 2 * CLEAR)).toEqual({ level: 0, centred: true })
  })

  it('gives up its words to stay at the centre', () => {
    // 1440 px wide with the side panel open: Build keeps its words there, Story's three buttons leave no room for them.
    expect(fit(1092, BUILD)).toEqual({ level: 0, centred: true })
    expect(fit(1092)).toEqual({ level: 1, centred: true })
    expect(fit(512 + 2 * CLEAR)).toEqual({ level: 1, centred: true })
  })

  it('gives up no control to stay at the centre: it stands beside the view controls with all of it', () => {
    // One px too narrow for the centre without the words; and 1280 px wide with the side panel open.
    expect(fit(512 + 2 * CLEAR - 1)).toEqual({ level: 0, centred: false })
    expect(fit(932)).toEqual({ level: 0, centred: false })
    expect(fit(932, BUILD)).toEqual({ level: 0, centred: false })
  })

  it('beside the view controls, lets go of one part after another as the stage narrows', () => {
    const room = (width: number) => width + CLEAR + MARGIN
    expect(fit(room(601.5))).toEqual({ level: 0, centred: false })
    expect(fit(room(601))).toEqual({ level: 1, centred: false })
    expect(fit(room(512))).toEqual({ level: 1, centred: false })
    expect(fit(room(511))).toEqual({ level: 2, centred: false })
    expect(fit(room(443))).toEqual({ level: 2, centred: false })
    expect(fit(room(442))).toEqual({ level: 3, centred: false })
    expect(fit(room(382))).toEqual({ level: 3, centred: false })
    expect(fit(room(381))).toEqual({ level: 4, centred: false })
    expect(fit(room(302))).toEqual({ level: 4, centred: false })
  })

  it('is as the checker found it wanting: 1024 px wide with the side panel open', () => {
    // A stage of 676 px has 386 px beside the view controls: Story's bar needed 458 and lay over itself. With
    // Present in it, the speeds go into the menu there and it is 382 px.
    expect(fit(676)).toEqual({ level: 3, centred: false })
    expect(fit(676, BUILD)).toEqual({ level: 2, centred: false })
  })

  it('keeps the barest bar on a stage narrower than that', () => {
    expect(fit(400)).toEqual({ level: BAREST, centred: false })
  })

  it('never takes a bar that the room cannot hold, and never a barer one than it must', () => {
    for (const parts of [STORY, BUILD]) {
      const least = barLeasts(parts)
      for (let stage = least[BAREST] + CLEAR + MARGIN; stage <= 2000; stage += 0.5) {
        const { level, centred } = fitBar(stage, least, CLEAR, MARGIN)
        const room = centred ? stage - 2 * CLEAR : stage - CLEAR - MARGIN
        expect(least[level]).toBeLessThanOrEqual(room)
        // A fuller bar would not have fitted where this one stands, and the centre is given up only for a control.
        if (level > 0 && !centred) expect(least[level - 1]).toBeGreaterThan(room)
        if (!centred) expect(least[1]).toBeGreaterThan(stage - 2 * CLEAR)
        if (centred) expect(level).toBeLessThanOrEqual(1)
      }
    }
  })

  it('leaves the bar as it is while nothing is measured', () => {
    expect(fitBar(0, barLeasts(STORY), CLEAR, MARGIN)).toBe(ALL_OF_IT)
    expect(fitBar(Number.NaN, barLeasts(STORY), CLEAR, MARGIN)).toBe(ALL_OF_IT)
    expect(fitBar(1000, [], CLEAR, MARGIN)).toBe(ALL_OF_IT)
  })
})

describe('fitFewButtons', () => {
  /** Play, Next step, Send one and Present, as they measure in the app. */
  const FEW = 146

  it('stands at the centre of the stage wherever the few buttons clear the view controls there', () => {
    // 1280 px wide with the side panel open, where all of the bar cannot stand at the centre.
    expect(fitFewButtons(932, FEW, CLEAR)).toEqual({ level: 0, centred: true })
    expect(fitFewButtons(FEW + 2 * CLEAR, FEW, CLEAR)).toEqual({ level: 0, centred: true })
  })

  it('stands beside the view controls on a stage narrower than that, with nothing given up', () => {
    expect(fitFewButtons(FEW + 2 * CLEAR - 1, FEW, CLEAR)).toEqual({ level: 0, centred: false })
    expect(fitFewButtons(300, FEW, CLEAR)).toEqual({ level: 0, centred: false })
  })

  it('leaves the bar as it is while nothing is measured', () => {
    expect(fitFewButtons(0, FEW, CLEAR)).toBe(ALL_OF_IT)
    expect(fitFewButtons(932, 0, CLEAR)).toBe(ALL_OF_IT)
    expect(fitFewButtons(Number.NaN, FEW, CLEAR)).toBe(ALL_OF_IT)
  })
})
