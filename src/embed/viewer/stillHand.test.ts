import { PerspectiveCamera } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { bridge } from '../../scene/bridge'
import { viewMovedSinceHand } from '../../scene/interaction/viewAtHand'
import { trackPointer } from './stillHand'

afterEach(() => {
  bridge.store = null
})

describe('the pointer over the still stage', () => {
  it('a move of the pointer says that the hand points in the view as it stands: the view has not moved since', () => {
    const camera = new PerspectiveCamera(35, 1, 1, 100000)
    camera.position.set(520, 640, 860)
    bridge.store = { getState: () => ({ camera }) } as never
    expect(viewMovedSinceHand()).toBe(true)
    trackPointer({ clientX: 120, clientY: 80 }, true)
    expect(viewMovedSinceHand()).toBe(false)
    expect([bridge.pointer.clientX, bridge.pointer.clientY, bridge.pointer.overStage]).toEqual([120, 80, true])
    camera.position.x += 10
    expect(viewMovedSinceHand()).toBe(true)
  })
})
