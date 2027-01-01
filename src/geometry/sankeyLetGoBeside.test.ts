import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, Vec2 } from '../model/types'
import { hundredth } from './sankeyLaid'
import * as layoutFile from './sankeyLayout'
import { reachOf, withBarsInHand } from './sankeySettle'
import { at, evenly, letGo, letGoAt, notAsLaid, putAt, said, sandPlaced } from './testing/kilnSankey'
import { moved, opened } from './testing/sankeys'

/**
 * A bar that stands by hand and is let go beside where its Sankey would lay it goes back to its Sankey: the
 * record says no place of it. Past the reach of that place it stays by hand where it was put.
 */

vi.mock('./sankeyLayout', async (original) => {
  const file = await original<typeof layoutFile>()
  return { ...file, sankeyLayout: vi.fn(file.sankeyLayout) }
})
const layouts = vi.mocked(layoutFile.sankeyLayout)

const withGrid = (doc: ArchDocument, snapToGrid: boolean): ArchDocument => ({ ...doc, settings: { ...doc.settings, snapToGrid } })
const beside = (place: Vec2, step: Vec2): Vec2 => ({ x: place.x + step.x, z: place.z + step.z })

/** The kiln as it lay before Sand was placed, with Sand placed by hand, and where the kiln lays Sand while its record says no place of it. */
let start: ArchDocument
let placed: ArchDocument
let lies: Vec2

beforeEach(() => {
  ;({ start, placed } = sandPlaced())
  lies = at(start, 'Sand')
})

describe('a placed bar that is let go on the line of its column', () => {
  it('is a small bar that lies far from its place in the even stack, and stands by hand once it is placed', () => {
    expect(Math.abs(evenly(start, 'Sand') - lies.z)).toBeGreaterThan(50)
    expect(said(placed)).toHaveProperty('Sand')
    expect(notAsLaid(placed)).toEqual([])
  })

  it.each([
    { step: { x: 0, z: 4 } },
    { step: { x: 3, z: -4 } },
    { step: { x: -5, z: 9 } },
    { step: { x: 10, z: -10 } },
  ])('is laid again within the reach of where its Sankey lays it, $step beside: the record says no place and every bar stands as before it was placed', ({ step }) => {
    const back = letGoAt(placed, 'Sand', beside(lies, step))
    expect(said(back)).toBeUndefined()
    for (const id of Object.keys(start.nodes)) expect([id, at(back, id)]).toEqual([id, at(start, id)])
    expect(letGo(back, back)).toBe(back)
    expect(opened(back)).toBe(back)
  })

  it.each([
    { grid: true, step: { x: 0, z: 11 } },
    { grid: true, step: { x: 11, z: 0 } },
    { grid: false, step: { x: 0, z: 1.5 } },
    { grid: false, step: { x: -1.5, z: 0 } },
  ])('stays by hand where it was put one unit past the reach, $step beside with the grid $grid', ({ grid, step }) => {
    const from = withGrid(placed, grid)
    expect(Math.max(Math.abs(step.x), Math.abs(step.z))).toBe(reachOf(from.settings).laid + 1)
    const put = beside(lies, step)
    const back = letGoAt(from, 'Sand', put)
    expect(at(back, 'Sand')).toEqual(put)
    expect(said(back)).toHaveProperty('Sand')
    expect(notAsLaid(back)).toEqual([])
    expect(letGo(back, back)).toBe(back)
    expect(opened(back)).toBe(back)
  })

  it('writes at a step under the hand how far the bar stands from its place in the even stack, and asks one layout for the start and one for the step', () => {
    const put = beside(lies, { x: 0, z: 4 })
    layouts.mockClear()
    const held = withBarsInHand(placed, putAt(placed, 'Sand', put))
    expect(said(held)).toEqual({ Sand: { z: hundredth(put.z - evenly(placed, 'Sand')) } })
    expect(held.nodes.Sand.position).toEqual(put)
    expect(layouts).toHaveBeenCalledTimes(STEP_LAYOUTS)
    expect(withBarsInHand(placed, held)).toBe(held)
    expect(layouts).toHaveBeenCalledTimes(STEP_LAYOUTS)
  })
})

/** The calls of the layout that the start of a gesture and one step under the hand cost in the kiln with Sand placed. */
const STEP_LAYOUTS = 2
/** The calls of the layout at a release of Sand in the kiln, after one step under the hand: put off the line of its column, on it where it stays, and on it where it is laid again. */
const RELEASE_LAYOUTS = { offTheLine: 1, staysOnTheLine: 1 + 1, laidAgain: 1 + 1 }

describe('what a release costs in calls of the layout', () => {
  const released = (step: Vec2): { back: ArchDocument; calls: number } => {
    const held = withBarsInHand(placed, putAt(placed, 'Sand', beside(lies, step)))
    layouts.mockClear()
    return { back: letGo(placed, held), calls: layouts.mock.calls.length }
  }

  it('asks nothing more for a bar that is put off the line of its column', () => {
    const { back, calls } = released({ x: 40, z: 4 })
    expect(said(back)).toHaveProperty('Sand')
    expect(calls).toBe(RELEASE_LAYOUTS.offTheLine)
  })

  it('lays the Sankey once more for a bar on the line of its column that stays by hand', () => {
    const { back, calls } = released({ x: 0, z: -20 })
    expect(at(back, 'Sand')).toEqual(beside(lies, { x: 0, z: -20 }))
    expect(calls).toBe(RELEASE_LAYOUTS.staysOnTheLine)
  })

  it('lays the Sankey once more for a bar on the line of its column that is laid again', () => {
    const { back, calls } = released({ x: 0, z: 4 })
    expect(said(back)).toBeUndefined()
    expect(calls).toBe(RELEASE_LAYOUTS.laidAgain)
  })

  /** Forty small bars feed one long bar that gives out far more than they bring: each is placed by hand, then all are brought back onto the line of their column in one hand, each a step beside where it lay. */
  const fortyLetGo = (beside: (source: number) => number): { put: ArchDocument; back: ArchDocument; calls: number; sources: string[] } => {
    const links = [...Array.from({ length: 40 }, (_, source): Link => [`s${source}`, 'hub', 1 + (source % 3)]), ...Array.from({ length: 8 }, (_, out): Link => ['hub', `o${out}`, 30])]
    const drawing = withGrid(opened(withSankeyOf(createDocument('Forty'), links)), false)
    const sources = Array.from({ length: 40 }, (_, source) => `s${source}`)
    const all = letGo(drawing, withBarsInHand(drawing, moved(drawing, sources, { x: -60, z: 0 })))
    expect(Object.keys(said(all)!)).toHaveLength(40)
    let put = all
    sources.forEach((bar, source) => (put = putAt(put, bar, { x: at(drawing, bar).x, z: hundredth(at(drawing, bar).z + beside(source)) })))
    const held = withBarsInHand(all, put)
    layouts.mockClear()
    return { put, back: letGo(all, held), calls: layouts.mock.calls.length, sources }
  }

  it('lays a Sankey once more where forty bars of it are let go from one hand, each within the reach of where it lay: all are laid again', () => {
    const { back, calls } = fortyLetGo(() => 0.3)
    expect(said(back)).toBeUndefined()
    expect(calls).toBe(1 + 1)
    expect(notAsLaid(back)).toEqual([])
    expect(opened(back)).toBe(back)
  })

  it('lays a Sankey three times more at the most where forty bars of it are let go from one hand, every other one past the reach, and no bar travels', () => {
    const { put, back, calls, sources } = fortyLetGo((source) => (source % 2 === 0 ? 0.3 : 1.5))
    // Each laying is one call of the layout here: the first, the asking, a round, and the last, in which every bar that is left stays.
    expect(calls).toBe(1 + 3)
    const reach = reachOf(back.settings).laid
    const byHand = said(back) ?? {}
    for (const bar of sources) {
      const [stands, was] = [at(back, bar), at(put, bar)]
      if (Object.hasOwn(byHand, bar)) expect([bar, stands]).toEqual([bar, was])
      else expect([bar, Math.abs(stands.x - was.x) <= reach && Math.abs(stands.z - was.z) <= reach]).toEqual([bar, true])
    }
    expect(notAsLaid(back)).toEqual([])
    expect(opened(back)).toBe(back)
  })
})
