import { describe, expect, it } from 'vitest'
import { atOnce } from './inSteps'
import type { InSteps } from './inSteps'

function* counted(steps: number, done: number[]): InSteps<string> {
  for (let at = 0; at < steps; at++) {
    done.push(at)
    yield
  }
  return `${steps} steps`
}

describe('work in steps, done at once', () => {
  it('runs every step in order and hands what the work made', () => {
    const done: number[] = []
    expect(atOnce(counted(3, done))).toBe('3 steps')
    expect(done).toEqual([0, 1, 2])
  })

  it('hands what work with no step made', () => {
    expect(atOnce(counted(0, []))).toBe('0 steps')
  })
})
