// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GIVE_MOST_PX, GIVE_USED_UP_PX, givePx } from './give'

afterEach(() => vi.unstubAllGlobals())

/** Every whole pull from 1 px to where the give is used up. */
const PULLS = Array.from({ length: GIVE_USED_UP_PX }, (_, at) => at + 1)

describe('how far the sheet of a layer gives where the layer is pulled lower than it can go', () => {
  it('gives nothing at the stop and over it', () => {
    expect([0, -1, -500, Number.NaN].map((under) => givePx(under))).toEqual([0, 0, 0, 0])
  })

  it('gives more for a longer pull', () => {
    const given = [0, ...PULLS].map((under) => givePx(under))
    for (const at of PULLS) expect(given[at], `${at} px`).toBeGreaterThan(given[at - 1])
  })

  it('adds less with each further px', () => {
    const added = PULLS.map((under) => givePx(under) - givePx(under - 1))
    for (let at = 1; at < added.length; at++) expect(added[at], `the px after ${at}`).toBeLessThan(added[at - 1])
  })

  it('never gives more than its most, for a pull of any length', () => {
    expect(GIVE_MOST_PX).toBe(6)
    for (const under of [...PULLS, GIVE_USED_UP_PX + 1, 500, 1e9, Number.POSITIVE_INFINITY]) expect(givePx(under), `${under} px`).toBeLessThanOrEqual(GIVE_MOST_PX)
    expect(givePx(1e9)).toBe(GIVE_MOST_PX)
  })

  it('gives nothing anywhere where less motion is asked, asked at each call', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    expect([1, 40, GIVE_USED_UP_PX, 1e9].map((under) => givePx(under))).toEqual([0, 0, 0, 0])
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    expect(givePx(40)).toBeGreaterThan(0)
  })
})
