import { describe, expect, it } from 'vitest'
import { HOME_LOOP_BENDS, homeLoopBends } from '../model/homeLoop'
import type { HomeLoopBendPoint } from '../model/types'
import { MILL_LOOP, byAt, mill, millAfter, millLoop, pointsThatStand, sameEveryRun, stands } from './testing/millLoop'
import { refusal } from './testing/refusal'

/** Lists of points made from a seed, through updateLoop: what the one rule lets stand is written, what it does not is refused. */

const LISTS = 300

/** A list that stood, with one thing that the rule does not take: chosen by `kind`. */
function spoiled(points: HomeLoopBendPoint[], kind: number, random: () => number): unknown[] {
  const place = Math.floor(random() * points.length)
  const one = points[place]
  const instead = (entry: unknown): unknown[] => points.map((point, at) => (at === place ? entry : point))
  switch (kind % 6) {
    case 0:
      return instead({ at: random() * HOME_LOOP_BENDS.least * 0.999, by: one.by })
    case 1:
      return instead({ at: HOME_LOOP_BENDS.last + 0.0001 + random() * 0.1, by: one.by })
    case 2:
      return instead({ at: one.at, by: -random() })
    case 3:
      return instead([one.at, one.by])
    case 4:
      return [...points, { at: one.at + (random() - 0.5) * 0.01, by: 1 }]
    default:
      return [...points, ...points, ...points, ...points, ...points, ...points, ...points]
  }
}

describe(`${LISTS} lists of points from a seed`, () => {
  it('each that the rule lets stand is written and read back as the same points in the order of "at"', () => {
    const random = sameEveryRun(2780)
    let written = 0
    for (let row = 0; row < LISTS; row++) {
      const points = pointsThatStand(random)
      expect(stands(points)).toBe(true)
      const trip = row % 2 === 0 ? 'out' : 'back'
      const { doc } = millAfter(mill(), trip === 'out' ? { outBends: points } : { backBends: points })
      expect(homeLoopBends(millLoop(doc), trip)).toEqual(byAt(points))
      expect(homeLoopBends(millLoop(doc), trip === 'out' ? 'back' : 'out')).toEqual([])
      written++
    }
    expect(written).toBe(LISTS)
  })

  it('each that the rule does not let stand is refused, and the drawing keeps its bytes', () => {
    const random = sameEveryRun(27800)
    const doc = mill()
    const before = JSON.stringify(doc)
    let refusedLists = 0
    for (let row = 0; row < LISTS; row++) {
      const list = spoiled(pointsThatStand(random), row, random)
      expect(stands(list)).toBe(false)
      expect(refusal(doc, { op: 'updateLoop', loop: MILL_LOOP, outBends: list })).toMatch(/^ops\[0\] \(updateLoop\): "outBends/)
      refusedLists++
    }
    expect(refusedLists).toBe(LISTS)
    expect(JSON.stringify(doc)).toBe(before)
  })
})
