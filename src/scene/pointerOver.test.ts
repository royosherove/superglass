import { afterEach, describe, expect, it, vi } from 'vitest'
import { bridge } from './bridge'
import { onPointerCrossesStage, pointerIsOverStage } from './pointerOver'

afterEach(() => {
  bridge.pointer.overStage = false
})

describe('whether the pointer is over the stage', () => {
  it('tells who asked when the pointer comes onto the stage or leaves it, once at each turn and never at a move that turns nothing, and no more once the asking ended', () => {
    const tell = vi.fn()
    const end = onPointerCrossesStage(tell)
    pointerIsOverStage(true)
    pointerIsOverStage(true)
    expect([bridge.pointer.overStage, tell.mock.calls.length]).toEqual([true, 1])
    pointerIsOverStage(false)
    expect([bridge.pointer.overStage, tell.mock.calls.length]).toEqual([false, 2])
    end()
    pointerIsOverStage(true)
    expect([bridge.pointer.overStage, tell.mock.calls.length]).toEqual([true, 2])
  })
})
