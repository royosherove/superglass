import { beforeEach, describe, expect, it, vi } from 'vitest'

const invalidate = vi.hoisted(() => vi.fn())
vi.mock('../bridge', () => ({ invalidate }))

import { pointOut, pointedOut } from './pointOut'

describe('the door by which another part of the app points a shape out', () => {
  beforeEach(() => {
    pointOut(null)
    invalidate.mockClear()
  })

  it('holds the shape pointed out, and asks the stage for a frame', () => {
    pointOut('bedrock')
    expect(pointedOut()).toBe('bedrock')
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('holds one shape: the one pointed out last', () => {
    pointOut('bedrock')
    pointOut('task-board')
    expect(pointedOut()).toBe('task-board')
    expect(invalidate).toHaveBeenCalledTimes(2)
  })

  it('points at none after null, and asks a frame so that the marker leaves', () => {
    pointOut('bedrock')
    invalidate.mockClear()
    pointOut(null)
    expect(pointedOut()).toBeNull()
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('asks no frame for the shape it already holds, nor for null where none is held', () => {
    pointOut(null)
    pointOut('bedrock')
    invalidate.mockClear()
    pointOut('bedrock')
    expect(invalidate).not.toHaveBeenCalled()
  })
})
