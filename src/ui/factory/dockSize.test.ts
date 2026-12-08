import { describe, expect, it } from 'vitest'
import { clampDock, DOCK_MIN, DOCK_STANDARD, DOCK_START_LOW, DOCK_STEP, dockKey, dockLimits, dockStart, LOW_WINDOW, viewsWithKeptDock } from './dockSize'

describe('dockLimits', () => {
  it('goes from 120 px to 60% of the room the stage and the dock share', () => {
    expect(dockLimits(794)).toEqual({ min: 120, max: 476 })
    expect(dockLimits(1000)).toEqual({ min: 120, max: 600 })
  })

  it('lets the least win in a window too low for both', () => {
    expect(dockLimits(150)).toEqual({ min: 120, max: 120 })
  })

  it('has no upper limit until the room is known', () => {
    expect(dockLimits(0).max).toBe(Number.POSITIVE_INFINITY)
    expect(dockLimits(Number.NaN).max).toBe(Number.POSITIVE_INFINITY)
  })
})

describe('clampDock', () => {
  it('keeps a height inside the limits, in whole px', () => {
    expect(clampDock(240, 794)).toBe(240)
    expect(clampDock(240.6, 794)).toBe(241)
    expect(clampDock(20, 794)).toBe(DOCK_MIN)
    expect(clampDock(9000, 794)).toBe(476)
  })

  it('takes the standard height for a height that is no number', () => {
    expect(clampDock(Number.NaN, 794)).toBe(DOCK_STANDARD)
    expect(clampDock(Number.NaN, 250)).toBe(150)
  })
})

describe('dockKey', () => {
  it('makes the dock taller with Arrow up and lower with Arrow down, a step at a time', () => {
    expect(dockKey('ArrowUp', 240, 794)).toBe(240 + DOCK_STEP)
    expect(dockKey('ArrowDown', 240, 794)).toBe(240 - DOCK_STEP)
  })

  it('stops at the limits', () => {
    expect(dockKey('ArrowUp', 470, 794)).toBe(476)
    expect(dockKey('ArrowDown', 125, 794)).toBe(DOCK_MIN)
  })

  it('goes to the least with Home and to the most with End', () => {
    expect(dockKey('Home', 240, 794)).toBe(DOCK_MIN)
    expect(dockKey('End', 240, 794)).toBe(476)
    // Before the room is known there is no most to go to.
    expect(dockKey('End', 240, 0)).toBe(240)
  })

  it('leaves every other key alone', () => {
    expect(dockKey('ArrowLeft', 240, 794)).toBeNull()
    expect(dockKey('Enter', 240, 794)).toBeNull()
    expect(dockKey('y', 240, 794)).toBeNull()
  })
})

describe('dockStart: how a dock starts in a browser that has not chosen for it', () => {
  it('starts as its view registered it', () => {
    expect(dockStart({ open: true, height: 280 }, 1000)).toEqual({ open: true, height: 280 })
    expect(dockStart({ open: false, height: 132 }, 1000)).toEqual({ open: false, height: 132 })
  })

  it('starts closed at the standard height for a view that registered none', () => {
    expect(dockStart(undefined, 1000)).toEqual({ open: false, height: DOCK_STANDARD })
  })

  it('starts 200 px tall at the most in a window under 800 px high', () => {
    expect(LOW_WINDOW).toBe(800)
    expect(DOCK_START_LOW).toBe(200)
    expect(dockStart({ open: true, height: 280 }, 720)).toEqual({ open: true, height: 200 })
    expect(dockStart({ open: false, height: 240 }, 799)).toEqual({ open: false, height: 200 })
    expect(dockStart(undefined, 720)).toEqual({ open: false, height: 200 })
    // A dock that starts lower than that keeps its height, and a window of 800 px is not a low one.
    expect(dockStart({ open: true, height: 132 }, 720)).toEqual({ open: true, height: 132 })
    expect(dockStart({ open: true, height: 280 }, 800)).toEqual({ open: true, height: 280 })
  })

  it('never starts lower than a dock can be, in whole px, and takes the standard height for one that is no number', () => {
    expect(dockStart({ open: true, height: 40 }, 1000)).toEqual({ open: true, height: DOCK_MIN })
    expect(dockStart({ open: true, height: 180.6 }, 1000)).toEqual({ open: true, height: 181 })
    expect(dockStart({ open: true, height: Number.NaN }, 1000)).toEqual({ open: true, height: DOCK_STANDARD })
  })

  it('reads the height when it is asked, so a view may work it out from the window', () => {
    let windowHeight = 1000
    const worked = {
      open: false,
      get height(): number {
        return windowHeight < 800 ? 160 : 240
      },
    }
    expect(dockStart(worked, windowHeight).height).toBe(240)
    windowHeight = 700
    expect(dockStart(worked, windowHeight).height).toBe(160)
  })
})

describe('viewsWithKeptDock: the views this browser keeps a dock for', () => {
  const views = ['build', 'story', 'simulate', 'observe'] as const

  it('finds the views that have an entry of their own', () => {
    const kept = JSON.stringify({ build: { open: true, height: 300 }, observe: { open: false, height: 240 } })
    expect([...viewsWithKeptDock(kept, views)]).toEqual(['build', 'observe'])
  })

  it('finds none where nothing is kept', () => {
    expect(viewsWithKeptDock(null, views).size).toBe(0)
    expect(viewsWithKeptDock(undefined, views).size).toBe(0)
    expect(viewsWithKeptDock('', views).size).toBe(0)
  })

  it('finds none in what is not what the store writes', () => {
    expect(viewsWithKeptDock('not json', views).size).toBe(0)
    expect(viewsWithKeptDock('null', views).size).toBe(0)
    expect(viewsWithKeptDock('[1, 2]', views).size).toBe(0)
    expect([...viewsWithKeptDock(JSON.stringify({ build: null, story: 240, simulate: {} }), views)]).toEqual(['simulate'])
  })
})
