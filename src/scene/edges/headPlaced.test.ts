import { describe, expect, it } from 'vitest'
import { slideHead } from './headPlaced'

const FRAME = 1 / 60

describe('a head whose place on its line turns', () => {
  it('follows a slow turn of the view at once', () => {
    expect(slideHead(40, 42, 15, FRAME)).toBe(42)
    expect(slideHead(2, 0, 15, FRAME)).toBe(0)
  })

  it('slides to a place far away, in steps that never go past it, and is there within a second', () => {
    for (const [from, to] of [[13, 80], [330, 0]] as const) {
      let at: number = from
      const steps: number[] = []
      while (at !== to && steps.length < 60) {
        const next = slideHead(at, to, 15, FRAME)
        steps.push(Math.abs(next - at))
        expect(Math.sign(to - next) * Math.sign(to - from)).toBeGreaterThanOrEqual(0)
        at = next
      }
      expect(at).toBe(to)
      expect(steps.length).toBeGreaterThan(5)
      expect(Math.max(...steps)).toBeLessThan(Math.abs(to - from) / 3)
    }
  })

  it('makes no leap in the first frame after a rest', () => {
    expect(slideHead(0, 300, 15, 40)).toBeLessThan(110)
  })
})
