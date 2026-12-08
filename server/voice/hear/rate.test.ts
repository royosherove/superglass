import { describe, expect, it } from 'vitest'
import { pageRate } from './rate'

describe('how many stretches a page may hand over in a minute', () => {
  it('refuses the one past the bound and takes the next when the oldest is a minute old', () => {
    const rate = pageRate(2)
    expect(rate.over('a', 0)).toBe(false)
    expect(rate.over('a', 1000)).toBe(false)
    expect(rate.over('a', 2000)).toBe(true)
    expect(rate.over('b', 2000)).toBe(false)
    expect(rate.over('a', 60_000)).toBe(false)
  })

  it('keeps no row of a page that handed nothing over for a minute, however many names it has seen', () => {
    const rate = pageRate(2)
    for (let load = 0; load < 500; load++) rate.over(`page-${load}`, load * 1000)
    expect(rate.pages()).toBe(60)
    rate.over('the last', 600_000)
    expect(rate.pages()).toBe(1)
  })
})
