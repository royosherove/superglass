import { describe, expect, it } from 'vitest'
import { END_REACH_PX, endAt } from './ends'

describe('which end of a connector the pointer is on', () => {
  const source = { x: 100, y: 100 }
  const target = { x: 400, y: 100 }

  it('is the end within reach of the pointer', () => {
    expect(endAt(source, target, { x: 104, y: 103 })).toBe('source')
    expect(endAt(source, target, { x: 400 - END_REACH_PX + 1, y: 100 })).toBe('target')
  })

  it('is neither along the rest of the connector', () => {
    expect(endAt(source, target, { x: 250, y: 100 })).toBeNull()
    expect(endAt(source, target, { x: 100 + END_REACH_PX + 2, y: 100 })).toBeNull()
  })

  it('keeps the middle third of a short connector free of both ends', () => {
    const near = { x: 118, y: 100 }
    expect(endAt(source, near, { x: 109, y: 100 })).toBeNull()
    expect(endAt(source, near, { x: 104, y: 100 })).toBe('source')
    expect(endAt(source, near, { x: 114, y: 100 })).toBe('target')
  })

  it('has no ends to take on a connector with no length', () => {
    expect(endAt(source, source, source)).toBeNull()
  })
})
