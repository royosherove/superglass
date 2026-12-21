import { describe, expect, it } from 'vitest'
import { flattenPath } from './flatten'

describe('path data with a number after a close', () => {
  it('ends there and answers the ring that was closed', () => {
    const rings = flattenPath('M0 0h9v9z1')
    expect(rings).toHaveLength(1)
    expect(rings[0].closed).toBe(true)
    expect(rings[0].points.length).toBeGreaterThanOrEqual(3)
  })

  it('keeps the rings before the number and reads nothing after it', () => {
    const rings = flattenPath('M0 0h9v9zm20 0h9v9z1 1L5 5')
    expect(rings).toHaveLength(2)
    expect(rings.every((ring) => ring.closed)).toBe(true)
  })

  it('ends there for a capital close and for many numbers too', () => {
    expect(flattenPath('M0 0h9v9Z7')).toEqual(flattenPath('M0 0h9v9Z'))
    expect(flattenPath('M0 0h9v9z' + ' 1'.repeat(1000))).toEqual(flattenPath('M0 0h9v9z'))
  })

  it('reads a sound path as before', () => {
    expect(flattenPath('M0 0h9v9zM20 0h9v9z')).toHaveLength(2)
    expect(flattenPath('M0 0h9v9zm20 0h9v9z')).toHaveLength(2)
    expect(flattenPath('M0 0L9 0L9 9')).toHaveLength(1)
  })
})
