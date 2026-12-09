// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const KEY = 'superglass.watchWindow.v1'

/** The store as a page that has just loaded reads it. */
async function loaded() {
  vi.resetModules()
  return import('./windowKept')
}
const keptNow = () => JSON.parse(localStorage.getItem(KEY)!)

beforeEach(() => localStorage.clear())

describe('the watch window as a person left it, kept in this browser', () => {
  it('is AWAY, at its first place, where nothing is kept and where the key holds anything else: it comes when asked', async () => {
    for (const text of [null, 'not json', '{}', '{"away":"no"}', '[false]', 'null', '{"at":{"x":1,"y":2}}']) {
      localStorage.clear()
      if (text !== null) localStorage.setItem(KEY, text)
      expect((await loaded()).useWatchWindow.getState().away, String(text)).toBe(true)
    }
    expect((await loaded()).useWatchWindow.getState()).toMatchObject({ away: true, at: { x: 1, y: 2 } })
    localStorage.setItem(KEY, '{}')
    expect((await loaded()).useWatchWindow.getState()).toMatchObject({ away: true, at: null })
  })

  it('reads a kept answer as it says', async () => {
    localStorage.setItem(KEY, JSON.stringify({ away: false, at: { x: 40, y: 60 } }))
    expect((await loaded()).useWatchWindow.getState()).toMatchObject({ away: false, at: { x: 40, y: 60 } })
  })

  it('reads a place that is no pair of numbers as the first place', async () => {
    for (const at of [{ x: 40 }, { x: '40', y: 60 }, [40, 60], 'here', { x: Number.NaN, y: 1 }]) {
      localStorage.setItem(KEY, JSON.stringify({ away: false, at }))
      expect((await loaded()).useWatchWindow.getState(), JSON.stringify(at)).toMatchObject({ away: false, at: null })
    }
  })

  it('is wanted after it was asked for, also for a page loaded later, and away after its x', async () => {
    const first = await loaded()
    first.showWatch()
    expect(keptNow()).toEqual({ away: false, at: null })
    const second = await loaded()
    expect(second.useWatchWindow.getState().away).toBe(false)
    second.putWatchAway()
    expect(keptNow()).toEqual({ away: true, at: null })
    expect((await loaded()).useWatchWindow.getState().away).toBe(true)
  })

  it('keeps its place when it is shown and when it is put away: it comes back where it stood', async () => {
    const { placeWatch, putWatchAway, showWatch, useWatchWindow } = await loaded()
    showWatch()
    placeWatch({ x: 268, y: 290 })
    putWatchAway()
    expect(keptNow()).toEqual({ away: true, at: { x: 268, y: 290 } })
    showWatch()
    expect(useWatchWindow.getState()).toMatchObject({ away: false, at: { x: 268, y: 290 } })
    placeWatch(null)
    expect(keptNow()).toEqual({ away: false, at: null })
  })

  it('reads `"folded":true` as folded, and anything else there as whole', async () => {
    localStorage.setItem(KEY, JSON.stringify({ away: false, at: null, folded: true }))
    expect((await loaded()).useWatchWindow.getState()).toEqual({ away: false, at: null, folded: true })
    for (const folded of [false, 'true', 1, null, {}]) {
      localStorage.setItem(KEY, JSON.stringify({ away: false, at: null, folded }))
      expect((await loaded()).useWatchWindow.getState().folded, JSON.stringify(folded)).toBe(false)
    }
    localStorage.setItem(KEY, JSON.stringify({ away: false, at: null }))
    expect((await loaded()).useWatchWindow.getState().folded).toBe(false)
  })

  it('folding writes the word beside the two; unfolding writes the key without it, as it stood before there was a fold', async () => {
    const { foldWatch, placeWatch, showWatch, useWatchWindow } = await loaded()
    showWatch()
    placeWatch({ x: 268, y: 290 })
    const whole = localStorage.getItem(KEY)
    foldWatch(true)
    expect(keptNow()).toEqual({ away: false, at: { x: 268, y: 290 }, folded: true })
    expect((await loaded()).useWatchWindow.getState().folded).toBe(true)
    foldWatch(false)
    expect(localStorage.getItem(KEY)).toBe(whole)
    expect(whole).toBe('{"away":false,"at":{"x":268,"y":290}}')
    expect(useWatchWindow.getState()).toEqual({ away: false, at: { x: 268, y: 290 }, folded: false })
  })

  it('its x keeps the fold as it keeps the place; “Watch this stop” after it brings the window whole', async () => {
    const { foldWatch, putWatchAway, showWatch, useWatchWindow } = await loaded()
    showWatch()
    foldWatch(true)
    putWatchAway()
    expect(keptNow()).toEqual({ away: true, at: null, folded: true })
    showWatch()
    expect(useWatchWindow.getState()).toEqual({ away: false, at: null, folded: false })
    expect(keptNow()).toEqual({ away: false, at: null })
  })

  it('writes once for the same fold told twice', async () => {
    const { foldWatch, showWatch } = await loaded()
    showWatch()
    foldWatch(true)
    const written = vi.spyOn(Storage.prototype, 'setItem')
    foldWatch(true)
    expect(written).not.toHaveBeenCalled()
    foldWatch(false)
    foldWatch(false)
    expect(written).toHaveBeenCalledTimes(1)
    written.mockRestore()
  })

  it('writes once for the same answer told twice', async () => {
    const { placeWatch, putWatchAway, showWatch } = await loaded()
    putWatchAway()
    placeWatch(null)
    expect(localStorage.getItem(KEY)).toBeNull()
    showWatch()
    placeWatch({ x: 268, y: 290 })
    const written = vi.spyOn(Storage.prototype, 'setItem')
    showWatch()
    placeWatch({ x: 268, y: 290 })
    expect(written).not.toHaveBeenCalled()
    written.mockRestore()
  })
})
