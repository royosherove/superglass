import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEdge } from '../model/defaults'
import { isLineAtHand, isShapeAtHand } from './selectors'
import { useUI } from './uiStore'

/** What is there to be worked on: on the stage after "show only", and not held back while other things stand out. */

const line = (id: string, source: string, target: string) => createEdge({ id, source, target })
const startUi = useUI.getState()

afterEach(() => {
  vi.restoreAllMocks()
  useUI.setState(startUi, true)
})

describe('what is at hand', () => {
  it('everything, while everything is shown and nothing stands out', () => {
    expect(isShapeAtHand('a')).toBe(true)
    expect(isLineAtHand(line('ab', 'a', 'b'))).toBe(true)
  })

  it('not what "show only" took off the stage, nor a connector to it', () => {
    useUI.getState().showOnly(['a', 'b'])
    expect([isShapeAtHand('a'), isShapeAtHand('c')]).toEqual([true, false])
    expect([isLineAtHand(line('ab', 'a', 'b')), isLineAtHand(line('bc', 'b', 'c'))]).toEqual([true, false])
  })

  it('not what stands back while other things stand out', () => {
    useUI.getState().setStandOut({ nodeIds: ['a', 'b'], edgeIds: ['ab'] })
    expect([isShapeAtHand('a'), isShapeAtHand('c')]).toEqual([true, false])
    expect([isLineAtHand(line('ab', 'a', 'b')), isLineAtHand(line('ba', 'b', 'a'))]).toEqual([true, false])
  })

  it('asks the interface once for a shape and once for a connector', () => {
    const asked = vi.spyOn(useUI, 'getState')
    isShapeAtHand('a')
    expect(asked).toHaveBeenCalledTimes(1)
    isLineAtHand(line('ab', 'a', 'b'))
    expect(asked).toHaveBeenCalledTimes(2)
  })
})
