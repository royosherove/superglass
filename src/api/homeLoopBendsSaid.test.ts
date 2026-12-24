import { describe, expect, it } from 'vitest'
import { HOME_LOOP_BENDS, homeLoopBends } from '../model/homeLoop'
import type { ArchDocument, HomeLoopBendPoint } from '../model/types'
import { describeDocument } from './outline'
import { byAt, mill, millAfter, millLoop, pointsThatStand, sameEveryRun, stands } from './testing/millLoop'

/** The points that bend a side of a loop, as the outline says them back, and what an agent moves that sends them back. */

/** The line of the one loop of the drawing in its outline. */
const loopLine = (doc: ArchDocument): string => describeDocument(doc).split('\n').find((line) => line.includes('(h_mill)'))?.trim() ?? ''
const PLAIN = 'loop to loom "Loom" and back (h_mill), colour #3ddc97'

/** The points that a line says under the name of a field, read as an agent reads them. */
function saidUnder(line: string, field: 'outBends' | 'backBends'): HomeLoopBendPoint[] {
  const list = new RegExp(`, ${field} (\\[[^\\]]*\\])`).exec(line)?.[1]
  return list === undefined ? [] : (JSON.parse(list) as HomeLoopBendPoint[])
}

/** How far a number that is said to four places lies from the number at the most. */
const HALF_OF_THE_LAST_PLACE = 0.00005

describe('the points of a loop in the outline', () => {
  it('a plain loop reads as before', () => {
    expect(loopLine(mill())).toBe(PLAIN)
  })

  it('each side that has a point says its points once, under the name of its field, after the width and before the hidden trip', () => {
    const { doc } = millAfter(mill(), { wide: 0.5, hidden: 'back', outLabel: 'ask', outBends: [{ at: 0.6, by: 3 }, { at: 0.3, by: 1.5 }], backBends: [{ at: 0.5, by: 0.25 }] })
    expect(loopLine(doc)).toBe(`${PLAIN}, text out "ask", wide 0.5, outBends [{"at":0.3,"by":1.5},{"at":0.6,"by":3}], backBends [{"at":0.5,"by":0.25}], the trip back hidden`)
    const outline = describeDocument(doc)
    expect(outline.split('outBends')).toHaveLength(2)
    expect(outline.split('backBends')).toHaveLength(2)
  })

  it('a side made plain again says nothing', () => {
    const bent = millAfter(mill(), { outBends: [{ at: 0.3, by: 1.5 }] }).doc
    expect(loopLine(millAfter(bent, { outBends: null }).doc)).toBe(PLAIN)
  })

  it('numbers of sixteen places are said to four', () => {
    const { doc } = millAfter(mill(), { outBends: [{ at: 0.3141592653589793, by: 1.4142135623730951 }, { at: 0.6180339887498949, by: 2.718281828459045 }] })
    expect(loopLine(doc)).toBe(`${PLAIN}, outBends [{"at":0.3142,"by":1.4142},{"at":0.618,"by":2.7183}]`)
  })

  it('a list that would not stand when its short numbers came back is said in full', () => {
    const { least, apart } = HOME_LOOP_BENDS
    const atAngle = (angle: number): number => (1 - Math.cos(angle)) / 2
    // Two points as near as a hand may leave them, at the first place along the side where their four places lie nearer.
    const asNear = (angle: number): HomeLoopBendPoint[] => [{ at: atAngle(angle), by: 1 }, { at: atAngle(angle + apart * (1 + 1e-12)), by: 1 }]
    const fourPlaces = (points: HomeLoopBendPoint[]): HomeLoopBendPoint[] => points.map(({ at, by }) => ({ at: Number(at.toFixed(4)), by }))
    const nearer = Array.from({ length: 400 }, (_, step) => asNear(0.9 + step * 0.001)).find((points) => stands(points) && !stands(fourPlaces(points)))
    expect(nearer).toBeDefined()
    const lists: HomeLoopBendPoint[][] = [[{ at: least, by: 2 }], [{ at: 0.5, by: 0.00001 }], nearer as HomeLoopBendPoint[]]
    for (const points of lists) {
      const said = saidUnder(loopLine(millAfter(mill(), { outBends: points }).doc), 'outBends')
      expect(said).toEqual(points)
    }
  })

  it('300 lists from a seed: the numbers of the outline, sent back, are taken and move no point further than half of the last place', () => {
    const random = sameEveryRun(278)
    let furthest = 0
    let short = 0
    for (let row = 0; row < 300; row++) {
      const points = byAt(pointsThatStand(random))
      const said = saidUnder(loopLine(millAfter(mill(), { backBends: points }).doc), 'backBends')
      const back = homeLoopBends(millLoop(millAfter(mill(), { backBends: said }).doc), 'back')
      expect(back).toHaveLength(points.length)
      back.forEach((point, place) => {
        furthest = Math.max(furthest, Math.abs(point.at - points[place].at), Math.abs(point.by - points[place].by))
      })
      if (JSON.stringify(said) !== JSON.stringify(points)) short++
    }
    expect(furthest).toBeLessThanOrEqual(HALF_OF_THE_LAST_PLACE + 1e-12)
    expect(short).toBeGreaterThan(250)
  })

  it('twelve points of the longest numbers add 703 letters to the line of a loop', () => {
    // No number is written in more letters than these: an "at" under a half in 19 and from a half on in 18, and a "by" so small that it is said in full in 24.
    const written = (near: number, letters: number): number => {
      let at = near
      for (let step = 0; step < 1000 && String(at).length !== letters; step++) at += 1e-9
      return at
    }
    const longest = [0.15, 0.29, 0.43, 0.57, 0.71, 0.85].map((near) => ({ at: written(near, near < 0.5 ? 19 : 18), by: 1.2345678901234567e-6 }))
    expect(longest.map((point) => String(point.at).length + String(point.by).length)).toEqual([43, 43, 43, 42, 42, 42])
    const { doc } = millAfter(mill(), { outBends: longest, backBends: longest })
    expect(saidUnder(loopLine(doc), 'outBends')).toEqual(longest)
    expect(loopLine(doc).length - PLAIN.length).toBe(703)
  })
})
