// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const KEY = 'superglass.phasesWindow.v1'

/** The store as a page that has just loaded reads it. */
async function loaded() {
  vi.resetModules()
  return import('./windowKept')
}

beforeEach(() => localStorage.clear())

describe('the phases’ window as a person left it, kept in this browser', () => {
  it('is in sight where nothing is kept', async () => {
    expect((await loaded()).usePhasesWindow.getState().away).toBe(false)
  })

  it('is away after the x, also for a page loaded later; shown again it is in sight for the next page', async () => {
    const first = await loaded()
    first.putWindowAway()
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ away: true, at: null })
    const second = await loaded()
    expect(second.usePhasesWindow.getState().away).toBe(true)
    second.showWindow()
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ away: false, at: null })
    expect((await loaded()).usePhasesWindow.getState().away).toBe(false)
  })

  it('reads anything else in the key as in sight', async () => {
    for (const kept of ['not json', '[true]', '"away"', '{"away":"yes"}', '{"at":{"x":1,"y":2}}', 'null']) {
      localStorage.setItem(KEY, kept)
      expect((await loaded()).usePhasesWindow.getState().away, kept).toBe(false)
    }
  })

  it('writes nothing where nothing changes', async () => {
    const { placeWindow, showWindow } = await loaded()
    showWindow()
    placeWindow(null)
    expect(localStorage.getItem(KEY)).toBeNull()
    placeWindow({ x: 268, y: 290 })
    const written = vi.spyOn(Storage.prototype, 'setItem')
    placeWindow({ x: 268, y: 290 })
    expect(written).not.toHaveBeenCalled()
    written.mockRestore()
  })

  it('keeps where a person moved the window, also through “put away” and for a page loaded later; its first place is null', async () => {
    const first = await loaded()
    first.placeWindow({ x: 268, y: 290 })
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ away: false, at: { x: 268, y: 290 } })
    first.putWindowAway()
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ away: true, at: { x: 268, y: 290 } })
    const second = await loaded()
    expect(second.usePhasesWindow.getState()).toMatchObject({ away: true, at: { x: 268, y: 290 } })
    second.showWindow()
    second.placeWindow(null)
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ away: false, at: null })
    expect((await loaded()).usePhasesWindow.getState().at).toBeNull()
  })

  it('keeps the chip’s corner beside the rest only while it is not the first one: back in the first corner the key is as it was', async () => {
    const first = await loaded()
    expect(first.usePhasesWindow.getState().corner).toBe('bottomRight')
    first.putWindowAway()
    first.seatChip('topLeft')
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ away: true, at: null, corner: 'topLeft' })
    const second = await loaded()
    expect(second.usePhasesWindow.getState()).toEqual({ away: true, at: null, corner: 'topLeft' })
    // The window shown and put away again: the chip comes again in its corner.
    second.showWindow()
    second.putWindowAway()
    expect((await loaded()).usePhasesWindow.getState().corner).toBe('topLeft')
    second.seatChip('bottomRight')
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ away: true, at: null })
  })

  it('reads anything that is not one of the four corners as the first corner', async () => {
    for (const kept of ['{"corner":"middle"}', '{"corner":3}', '{"corner":null}', '{"corner":["topLeft"]}', '{"corner":"TOPLEFT"}']) {
      localStorage.setItem(KEY, kept)
      expect((await loaded()).usePhasesWindow.getState().corner, kept).toBe('bottomRight')
    }
  })

  it('reads a place that is not two numbers as the first place', async () => {
    for (const kept of ['{"at":"here"}', '{"at":{"x":"1","y":2}}', '{"at":{"x":1}}', '{"at":[1,2]}', '{"at":{"x":null,"y":0}}']) {
      localStorage.setItem(KEY, kept)
      expect((await loaded()).usePhasesWindow.getState().at, kept).toBeNull()
    }
  })
})
