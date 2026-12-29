import { afterEach, describe, expect, it, vi } from 'vitest'
import { flowingPlace } from './flowing'
import { hoverNow, hoverRunsBy } from './clock'

describe('the clock of the dots', () => {
  afterEach(() => {
    hoverRunsBy(null)
    vi.restoreAllMocks()
  })

  it('answers the moment that was set, nought too, and the time of the page before it and once it is freed', () => {
    vi.spyOn(performance, 'now').mockReturnValue(7300)
    expect(hoverNow()).toBe(7300)
    hoverRunsBy(420)
    expect(hoverNow()).toBe(420)
    hoverRunsBy(0)
    expect(hoverNow()).toBe(0)
    hoverRunsBy(null)
    expect(hoverNow()).toBe(7300)
  })

  it('gives a place that is made with it the moment that was set as the moment since which its answer stands', () => {
    const place = flowingPlace(hoverNow)
    hoverRunsBy(260)
    place.tellShown({ shape: 'kiln' })
    hoverRunsBy(900)
    expect(place.flowingNow()?.since).toBe(260)
  })
})
