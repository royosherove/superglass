import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../model/types'
import { fromPathEnd, headInSight, standing, standsBefore } from './lineOfSight'
import { measurePath } from './path'

/** A plate 120 wide and 80 deep about the middle of the ground, 40 high. */
const PLATE = standing([{ x: -60, z: -40 }, { x: 60, z: -40 }, { x: 60, z: 40 }, { x: -60, z: 40 }], 0, 40)
/** An eye far to the south, looking down at 35 degrees. */
const south = (): Vec3 => ({ x: 0, y: 1e6 * Math.tan((35 * Math.PI) / 180), z: 1e6 })
const HEAD = 15
const to = (x: number, z: number, from: Vec3) => measurePath([from, { x, y: 12, z }])

describe('a body between a place and the eye', () => {
  it('hides what lies right behind it, and nothing before it, beside it or high over it', () => {
    const hides = (x: number, y: number, z: number): boolean => standsBefore(PLATE, { x, y, z }, south())
    expect(hides(0, 12, -45)).toBe(true)
    expect(hides(0, 12, 45)).toBe(false)
    expect(hides(70, 12, -45)).toBe(false)
    expect(hides(0, 60, -45)).toBe(false)
    expect(hides(0, 12, -120)).toBe(false)
  })
})

describe('where the head of a line stands in sight', () => {
  it('stays at the end that the eye sees', () => {
    expect(headInSight(to(0, 40, { x: 0, y: 12, z: 300 }), 'end', HEAD, PLATE, south)).toBe(0)
    expect(headInSight(to(60, 0, { x: 300, y: 12, z: 0 }), 'end', HEAD, PLATE, south)).toBe(0)
  })

  it('steps back from the far side until the shape hides none of it, and no further', () => {
    const path = to(0, -40, { x: 0, y: 12, z: -300 })
    const back = headInSight(path, 'end', HEAD, PLATE, south)
    // From 12 up to the top of the plate at 40, at 35 degrees: 40 units of ground.
    expect(back).toBeGreaterThan(34)
    expect(back).toBeLessThan(41)
    const tip = fromPathEnd(path, 'end', back + HEAD * 0.2)
    expect(standsBefore(PLATE, tip, south())).toBe(false)
    expect(standsBefore(PLATE, fromPathEnd(path, 'end', back - HEAD * 0.2), south())).toBe(true)
  })

  it('does the same at the start of a line', () => {
    const there = to(0, -40, { x: 0, y: 12, z: -300 })
    const back = measurePath([...there.samples].reverse())
    expect(headInSight(back, 'start', HEAD, PLATE, south)).toBeCloseTo(headInSight(there, 'end', HEAD, PLATE, south), 6)
  })

  it('stays where it was on a line of which the shape hides the whole', () => {
    expect(headInSight(to(0, -40, { x: 0, y: 12, z: -90 }), 'end', HEAD, PLATE, south)).toBe(0)
  })

  it('stands far back where only the last of its line is in sight', () => {
    const back = headInSight(to(0, -40, { x: 0, y: 12, z: -115 }), 'end', HEAD, PLATE, south)
    expect(back).toBeGreaterThan(34)
    expect(back).toBeLessThan(41)
  })
})
