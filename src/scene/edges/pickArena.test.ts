import { describe, expect, it } from 'vitest'
import type { PickRay } from './hitTest'
import { createPickArena } from './pickArena'
import type { Candidate, Contender } from './pickArena'

const RAY: PickRay = { origin: { x: 0, y: 100, z: 0 }, direction: { x: 0, y: -1, z: 0 } }
const OTHER_RAY: PickRay = { origin: { x: 5, y: 100, z: 0 }, direction: { x: 0, y: -1, z: 0 } }

function contender(result: Candidate | null, calls: { count: number } = { count: 0 }): Contender<string> {
  return {
    test: () => {
      calls.count++
      return result
    },
  }
}

const hit = (miss: number, distance = 88): Candidate => ({ distance, point: { x: 0, y: 12, z: 0 }, miss })

function arena() {
  return createPickArena<string>((a, b) => a === b)
}

describe('pick arena', () => {
  it('answers the only contender within reach', () => {
    const a = arena()
    const near = contender(hit(0.4))
    const far = contender(null)
    a.enter(near)
    a.enter(far)
    expect(a.ask(near, RAY, 'view')).toEqual(hit(0.4))
    expect(a.ask(far, RAY, 'view')).toBeNull()
  })

  it('lets only the contender the pointer is nearest to answer', () => {
    const a = arena()
    const close = contender(hit(0.2))
    const closer = contender(hit(0.1))
    a.enter(close)
    a.enter(closer)
    expect(a.ask(close, RAY, 'view')).toBeNull()
    expect(a.ask(closer, RAY, 'view')).toEqual(hit(0.1))
  })

  it('prefers the one in front when the aim is the same', () => {
    const a = arena()
    const behind = contender(hit(0, 90))
    const front = contender(hit(0, 80))
    a.enter(behind)
    a.enter(front)
    expect(a.ask(behind, RAY, 'view')).toBeNull()
    expect(a.ask(front, RAY, 'view')).toEqual(hit(0, 80))
  })

  it('tests everyone once per ray, however many ask', () => {
    const a = arena()
    const calls = { count: 0 }
    const one = contender(hit(0.5), calls)
    const two = contender(hit(0.6), calls)
    a.enter(one)
    a.enter(two)
    a.ask(one, RAY, 'view')
    a.ask(two, RAY, 'view')
    a.ask(one, RAY, 'view')
    expect(calls.count).toBe(2)
    a.ask(one, OTHER_RAY, 'view')
    expect(calls.count).toBe(4)
    a.ask(one, OTHER_RAY, 'another view')
    expect(calls.count).toBe(6)
  })

  it('forgets a round once the ray cast is over', async () => {
    const a = arena()
    const calls = { count: 0 }
    const one = contender(hit(0.5), calls)
    a.enter(one)
    a.ask(one, RAY, 'view')
    await Promise.resolve()
    a.ask(one, RAY, 'view')
    expect(calls.count).toBe(2)
  })

  it('starts afresh when a contender comes or goes', () => {
    const a = arena()
    const one = contender(hit(0.5))
    const leave = a.enter(one)
    expect(a.ask(one, RAY, 'view')).not.toBeNull()
    const better = contender(hit(0.1))
    const leaveBetter = a.enter(better)
    expect(a.ask(one, RAY, 'view')).toBeNull()
    leaveBetter()
    expect(a.ask(one, RAY, 'view')).not.toBeNull()
    leave()
    expect(a.ask(one, RAY, 'view')).toBeNull()
  })
})
