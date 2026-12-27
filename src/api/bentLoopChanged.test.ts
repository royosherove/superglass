import { describe, expect, it } from 'vitest'
import { homeLoopsOf, putHomeLoop } from '../model/homeLoop'
import type { ArchDocument, HomeLoop } from '../model/types'
import { describeChanges } from './diff'
import { MILL_LOOP, mill, millAfter } from './testing/millLoop'

/** The list of what changed between two drawings names the side of a loop whose points differ, with the points that stand there now. */

const MILL = mill()
const OUT = [{ at: 0.3, by: 2 }, { at: 0.7, by: 0.5 }]
const BACK = [{ at: 0.5, by: 3 }]
const after = (doc: ArchDocument, fields: object): ArchDocument => millAfter(doc, fields).doc
/** The drawing with its loop as `change` leaves it, as a file can write one. */
const withLoop = (doc: ArchDocument, change: (loop: HomeLoop) => HomeLoop): ArchDocument => {
  const now = structuredClone(doc)
  for (const loop of homeLoopsOf(now)) putHomeLoop(now, change(loop))
  return now
}
const line = (said: string): string[] => [`changed loop ${MILL_LOOP}: ${said}`]

describe('a loop whose points differ, in the list of what changed', () => {
  it('one side: one line with the points of that side, and no other properties', () => {
    expect(describeChanges(MILL, after(MILL, { outBends: OUT }))).toEqual(line('outBends [{"at":0.3,"by":2},{"at":0.7,"by":0.5}]'))
    expect(describeChanges(MILL, after(MILL, { backBends: BACK }))).toEqual(line('backBends [{"at":0.5,"by":3}]'))
  })

  it('both sides: the way out first', () => {
    expect(describeChanges(MILL, after(MILL, { outBends: OUT, backBends: BACK }))).toEqual(line('outBends [{"at":0.3,"by":2},{"at":0.7,"by":0.5}], backBends [{"at":0.5,"by":3}]'))
  })

  it('a point that moved on a side that stays bent names that side alone', () => {
    const bent = after(MILL, { outBends: OUT, backBends: BACK })
    expect(describeChanges(bent, after(bent, { backBends: [{ at: 0.5, by: 4 }] }))).toEqual(line('backBends [{"at":0.5,"by":4}]'))
  })

  it('a side made plain says that it has no points', () => {
    const bent = after(MILL, { outBends: OUT, backBends: BACK })
    expect(describeChanges(bent, after(bent, { outBends: null }))).toEqual(line('no outBends'))
    expect(describeChanges(bent, MILL)).toEqual(line('no outBends, no backBends'))
  })

  it('a loop turned round whose points went with the turn says the turn alone', () => {
    const bent = after(MILL, { outBends: OUT })
    expect(describeChanges(bent, after(bent, { reverse: true }))).toEqual(line('turned round, now from loom "Loom" to kiln "Kiln"'))
  })

  it('turned and bent anew says both', () => {
    const bent = after(MILL, { outBends: OUT })
    const turned = after(after(bent, { reverse: true }), { outBends: BACK })
    expect(describeChanges(bent, turned)).toEqual(line('turned round, now from loom "Loom" to kiln "Kiln", outBends [{"at":0.5,"by":3}]'))
  })

  it('points beside another change stand behind it, in the order of the answer of a change', () => {
    expect(describeChanges(MILL, after(MILL, { color: '#ff8fb1', wide: 0.5, outBends: BACK, hidden: 'back' }))).toEqual(line('colour #ff8fb1, wide 0.5, outBends [{"at":0.5,"by":3}], the trip back hidden'))
  })

  it('a loop whose points are alike and that holds a property that this build does not know still says other properties', () => {
    const bent = after(MILL, { outBends: OUT })
    expect(describeChanges(bent, withLoop(bent, (loop) => ({ ...loop, later: 1 }) as HomeLoop))).toEqual(line('other properties'))
    expect(describeChanges(MILL, withLoop(bent, (loop) => ({ ...loop, later: 1 }) as HomeLoop))).toEqual(line('outBends [{"at":0.3,"by":2},{"at":0.7,"by":0.5}], other properties'))
  })

  it('the same points written in another order, or with the keys of a point the other way round, are no change', () => {
    const bent = after(MILL, { outBends: OUT })
    expect(describeChanges(bent, withLoop(bent, (loop) => ({ ...loop, outBends: [{ by: 0.5, at: 0.7 }, { by: 2, at: 0.3 }] })))).toEqual([])
  })

  it('the longest line of a changed loop, six points a side on both sides, is 356 letters', () => {
    const six = [0.1465, 0.2906, 0.4347, 0.5788, 0.7229, 0.8535].map((at, place) => ({ at, by: 1.2345 + place }))
    const [said] = describeChanges(MILL, after(MILL, { outBends: six, backBends: six }))
    expect(said.startsWith(`changed loop ${MILL_LOOP}: outBends [{"at":0.1465,"by":1.2345},`)).toBe(true)
    expect(said).toHaveLength(356)
  })
})
