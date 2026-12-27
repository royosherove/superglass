import { describe, expect, it } from 'vitest'
import { homeLoopBends, homeLoopWide, homeLoopsOf } from '../model/homeLoop'
import type { ArchDocument, HomeLoop, HomeLoopBendPoint } from '../model/types'
import { homeLoops } from '../samples/testing'
import { applyOps } from './ops'

/** The points that bend a side of a loop, through the operations of a loop: updateLoop and addLoop take the points of each side. */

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

describe('updateLoop takes the points of a side, and so does addLoop', () => {
  it.each([['outBends', 'out', 'back'], ['backBends', 'back', 'out']] as const)('"%s" as a list stands in the place of the points of that side, as null it makes the side plain; addLoop lays it on the new loop', (field, trip, other) => {
    const stood = homeLoopBends(east(bent()), other)
    const laid = applyOps(bent(), [{ op: 'updateLoop', loop: 'h_east', [field]: [{ at: 0.6, by: 3 }, { at: 0.25, by: 0.75 }] }])
    expect(homeLoopBends(east(laid.doc), trip)).toEqual([{ at: 0.25, by: 0.75 }, { at: 0.6, by: 3 }])
    expect(homeLoopBends(east(laid.doc), other)).toEqual(stood)
    const plain = applyOps(bent(), [{ op: 'updateLoop', loop: 'h_east', [field]: null }])
    expect(homeLoopBends(east(plain.doc), trip)).toEqual([])
    expect(homeLoopBends(east(plain.doc), other)).toEqual(stood)
    expect(homeLoopBends(east(applyOps(bent(), [{ op: 'updateLoop', loop: 'h_east', [field]: [] }]).doc), trip)).toEqual([])
    const added = applyOps(bent(), [{ op: 'addLoop', id: 'h_new', home: 'n_east', end: 'n_north', [field]: OUT }]).doc
    const made = homeLoopsOf(added).find((loop) => loop.id === 'h_new') as HomeLoop
    expect([homeLoopBends(made, trip), homeLoopBends(made, other)]).toEqual([OUT, []])
  })

  it('beside reverse the points are of the trips as the turned loop has them', () => {
    const { doc, results } = applyOps(bent(), [{ op: 'updateLoop', loop: 'h_east', reverse: true, outBends: [{ at: 0.4, by: 3 }] }])
    expect(east(doc)).toMatchObject({ home: 'n_east', end: 'n_home' })
    expect(points(east(doc))).toEqual([[{ at: 0.4, by: 3 }], OUT])
    expect(results[0].say).toContain('outBends [{"at":0.4,"by":3}]')
  })

  it('the points that stand, sent back, are taken and change nothing', () => {
    const before = bent()
    const { doc, results } = applyOps(before, [{ op: 'updateLoop', loop: 'h_east', outBends: OUT, backBends: [...BACK].reverse() }])
    expect(JSON.stringify(doc)).toBe(JSON.stringify(before))
    expect(results[0].say).toBe('Updated the loop (h_east): outBends [{"at":0.3,"by":1.5}], backBends [{"at":0.5,"by":2},{"at":0.7,"by":0.5}].')
  })

  it('points beside another end are refused, and the same pair as two operations of one batch stands', () => {
    const free = [{ op: 'removeLoop', loop: 'h_southwest' }]
    expect(refusal(bent(), [...free, { op: 'updateLoop', loop: 'h_east', end: 'n_southwest', backBends: OUT }])).toBe(
      'ops[1] (updateLoop): "backBends" cannot be said together with another "home" or "end": the points of a loop go when one of its two shapes becomes another. Change the shapes first, and send "backBends" in the next operation of the batch.',
    )
    const { doc } = applyOps(bent(), [...free, { op: 'updateLoop', loop: 'h_east', end: 'n_southwest' }, { op: 'updateLoop', loop: 'h_east', backBends: OUT }])
    expect(east(doc).end).toBe('n_southwest')
    expect(points(east(doc))).toEqual([[], OUT])
  })

  it('the same home and end, named again beside points, are no other end', () => {
    const { doc } = applyOps(bent(), [{ op: 'updateLoop', loop: 'h_east', home: 'n_home', end: 'n_east', outBends: null }])
    expect(points(east(doc))).toEqual([[], BACK])
  })

  it('an answer says that the points went where a new end took them away', () => {
    const { results } = applyOps(bent(), [{ op: 'removeLoop', loop: 'h_southwest' }, { op: 'updateLoop', loop: 'h_east', end: 'n_southwest' }])
    expect(results[1].say).toMatch(/^Updated the loop \(h_east\): now from .+, the points that bent it are gone\.$/)
    const plain = applyOps(homeLoops(), [{ op: 'removeLoop', loop: 'h_southwest' }, { op: 'updateLoop', loop: 'h_east', end: 'n_southwest' }])
    expect(plain.results[1].say).not.toContain('points')
  })
})
