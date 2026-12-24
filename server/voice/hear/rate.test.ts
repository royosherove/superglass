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

  it('says how long until a page is taken again: until its oldest time is a minute old, and nought where it is taken now', () => {
    const rate = pageRate(2)
    expect(rate.wait('a', 0)).toBe(0)
    rate.over('a', 0)
    rate.over('a', 1000)
    expect([rate.wait('a', 2000), rate.wait('b', 2000), rate.wait('a', 59_999), rate.wait('a', 60_000)]).toEqual([58_000, 0, 1, 0])
    expect(rate.over('a', 60_000)).toBe(false)
    expect(rate.wait('a', 60_500)).toBe(500)
  })

  it('keeps at most as many times as its bound under one name, however often it is asked', () => {
    const rate = pageRate(30)
    let taken = 0
    for (let asking = 0; asking < 10_000; asking++) if (!rate.over('every page', asking * 7)) taken++
    expect([rate.pages(), rate.times(), taken]).toEqual([1, 30, 60])
  })
})
