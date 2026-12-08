import { describe, expect, it, vi } from 'vitest'
import { barPlacedAnew, onBarPlacedAnew } from './barPlaced'

describe('the bar over a selection says that it has been placed anew', () => {
  it('is heard once for each placing by everyone who listens', () => {
    const first = vi.fn()
    const second = vi.fn()
    const stops = [onBarPlacedAnew(first), onBarPlacedAnew(second)]
    barPlacedAnew()
    barPlacedAnew()
    expect(first).toHaveBeenCalledTimes(2)
    expect(second).toHaveBeenCalledTimes(2)
    for (const stop of stops) stop()
  })

  it('is no longer heard by one who stopped listening', () => {
    const heard = vi.fn()
    const stop = onBarPlacedAnew(heard)
    stop()
    barPlacedAnew()
    expect(heard).not.toHaveBeenCalled()
  })

  it('is heard by the others when one stops listening while it is said', () => {
    const later = vi.fn()
    const stopFirst = onBarPlacedAnew(() => stopFirst())
    const stopLater = onBarPlacedAnew(later)
    barPlacedAnew()
    expect(later).toHaveBeenCalledTimes(1)
    stopLater()
  })
})
