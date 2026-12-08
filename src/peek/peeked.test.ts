import { afterEach, describe, expect, it, vi } from 'vitest'
import { onPeeked, peekedNow, sayPeeked, sayViewOut, viewIsOut } from './peeked'

afterEach(() => {
  sayPeeked(null)
  sayViewOut(false)
})

describe('what is peeked at now', () => {
  it('is nothing, with the view at home, until the small map says otherwise', () => {
    expect(peekedNow()).toBeNull()
    expect(viewIsOut()).toBe(false)
  })

  it('tells its listeners when the shape or its connectors change, and not when the same is said again', () => {
    const told = vi.fn()
    const stop = onPeeked(told)
    sayPeeked({ shape: 'gateway', connectors: ['e1'] })
    sayPeeked({ shape: 'gateway', connectors: ['e1'] })
    expect(told).toHaveBeenCalledTimes(1)
    sayPeeked({ shape: 'gateway', connectors: ['e1', 'e2'] })
    sayPeeked(null)
    expect(told).toHaveBeenCalledTimes(3)
    stop()
    sayPeeked({ shape: 'batch', connectors: [] })

    expect(told).toHaveBeenCalledTimes(3)
    expect(peekedNow()).toEqual({ shape: 'batch', connectors: [] })
  })

  it('answers the same object for as long as nothing changes', () => {
    sayPeeked({ shape: 'gateway', connectors: ['e1'] })
    const first = peekedNow()
    sayPeeked({ shape: 'gateway', connectors: ['e1'] })

    expect(peekedNow()).toBe(first)
  })

  it('says the view is out for as long as it was said so', () => {
    sayViewOut(true)
    expect(viewIsOut()).toBe(true)
    sayViewOut(false)

    expect(viewIsOut()).toBe(false)
  })
})
