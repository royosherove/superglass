import { describe, expect, it } from 'vitest'
import { homeLoopBends, homeLoopWide, homeLoopsOf } from '../model/homeLoop'
import type { ArchDocument, HomeLoop, HomeLoopBendPoint } from '../model/types'
import { homeLoops } from '../samples/testing'
import { applyOps } from './ops'

/** The points that bend a side of a loop, through the operations that change a loop: none of them takes a point. */

const OUT: HomeLoopBendPoint[] = [{ at: 0.3, by: 1.5 }]
const BACK: HomeLoopBendPoint[] = [{ at: 0.5, by: 2 }, { at: 0.7, by: 0.5 }]

/** The drawing of three loops whose loop `h_east` is half as wide as long and has points on both sides. */
function bent(): ArchDocument {
  const doc = homeLoops()
  doc.loops = { ...doc.loops, h_east: { ...(doc.loops?.h_east as HomeLoop), wide: 0.5, outBends: OUT, backBends: BACK } }
  return doc
}
const east = (doc: ArchDocument): HomeLoop => homeLoopsOf(doc).find((loop) => loop.id === 'h_east') as HomeLoop
const points = (loop: HomeLoop) => [homeLoopBends(loop, 'out'), homeLoopBends(loop, 'back')]

function refusal(doc: ArchDocument, ops: unknown[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    return (error as Error).message
  }
  return 'applied'
}

describe('the points of a loop through updateLoop', () => {
  it('reverse: the two lists change places, so that each point stays on its side', () => {
    const { doc } = applyOps(bent(), [{ op: 'updateLoop', loop: 'h_east', reverse: true }])
    expect(east(doc)).toMatchObject({ home: 'n_east', end: 'n_home' })
    expect(points(east(doc))).toEqual([BACK, OUT])
  })

  it('a new end: the points go and the width stays', () => {
    const { doc } = applyOps(bent(), [{ op: 'removeLoop', loop: 'h_southwest' }, { op: 'updateLoop', loop: 'h_east', end: 'n_southwest' }])
    expect(points(east(doc))).toEqual([[], []])
    expect(homeLoopWide(east(doc))).toBe(0.5)
  })

  it('another colour: the points stay', () => {
    const { doc } = applyOps(bent(), [{ op: 'updateLoop', loop: 'h_east', color: '#ff8fb1' }])
    expect(points(east(doc))).toEqual([OUT, BACK])
  })
})

describe('no operation takes a point', () => {
  it.each(['outBends', 'backBends'])('updateLoop and addLoop refuse "%s" as a field that they do not know', (field) => {
    expect(refusal(bent(), [{ op: 'updateLoop', loop: 'h_east', [field]: OUT }])).toContain(`unknown field "${field}"`)
    expect(refusal(bent(), [{ op: 'updateLoop', loop: 'h_east', [field]: null }])).toContain(`unknown field "${field}"`)
    expect(refusal(bent(), [{ op: 'addLoop', home: 'n_east', end: 'n_north', [field]: OUT }])).toContain(`unknown field "${field}"`)
  })
})
