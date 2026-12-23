import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import * as sankeyFile from '../model/sankey'
import { isSankey } from '../model/sankey'
import { budget, withSankeyOf } from '../model/testing/sankeys'
import type { ArchDocument, ID, SankeyHand, Vec2 } from '../model/types'
import { sankeyLaid } from './sankeyLaid'
import * as layoutFile from './sankeyLayout'
import { withBarsInHand, withSankeysSettled } from './sankeySettle'
import { moved, opened, wide } from './testing/sankeys'
import { TANK_ROWS } from './testing/sankeysAsked'

/**
 * A bar of a Sankey that a hand moved: a drag that is held asks at every step what the record says of it
 * (`withBarsInHand`), and its release and an arrow key settle the drawing with the word `byHand`.
 */

vi.mock('./sankeyLayout', async (original) => {
  const file = await original<typeof layoutFile>()
  return { ...file, sankeyLayout: vi.fn(file.sankeyLayout) }
})
const layouts = vi.mocked(layoutFile.sankeyLayout)

vi.mock('../model/sankey', async (original) => {
  const file = await original<typeof sankeyFile>()
  return { ...file, readSankeys: vi.fn(file.readSankeys) }
})
const readings = vi.mocked(sankeyFile.readSankeys)

/** The six bars of the last column of the budget, from the top. */
const COLUMN = ['Rent', 'Food', 'Travel', 'Savings', 'Fun', 'Spending']
const byPlace = (doc: ArchDocument): ID[] => [...COLUMN].sort((one, other) => doc.nodes[one].position.z - doc.nodes[other].position.z)
const said = (doc: ArchDocument): Record<ID, SankeyHand> | undefined => doc.sankeys!.sk1.hand
const at = (doc: ArchDocument, id: ID): Vec2 => doc.nodes[id].position
const plus = (place: Vec2, step: Vec2): Vec2 => ({ x: place.x + step.x, z: place.z + step.z })
const withGrid = (doc: ArchDocument, settings: Partial<ArchDocument['settings']>): ArchDocument => ({ ...doc, settings: { ...doc.settings, ...settings } })

/** The budget as it lies once it is opened: the grid at 20. */
let was: ArchDocument
/** The drawing once the hand that held it from `start` lets go. */
const letGo = (held: ArchDocument, start = was): ArchDocument => withSankeysSettled(start, held, true)
/** How far Rent is moved across the flow to stand past the middle of every other bar of its column. */
const pastAll = (): number => at(was, 'Spending').z - at(was, 'Rent').z + 10

beforeEach(() => {
  was = opened(budget())
})

describe('a bar that a hand moved', () => {
  it('stays where it was put: the record says how far that is from its laid place, and its bands end at it', () => {
    const after = letGo(moved(was, ['Rent'], { x: -100, z: 60 }))
    expect(said(after)).toEqual({ Rent: { x: -100, z: 60 } })
    expect(at(after, 'Rent')).toEqual(plus(at(was, 'Rent'), { x: -100, z: 60 }))
    // Every other bar stands where its Sankey lays it about Rent.
    const { sankey, layout } = sankeyLaid(after, 'sk1')!
    for (const id of Object.keys(was.nodes).filter((bar) => bar !== 'Rent')) expect(at(after, id)).toEqual({ x: sankey.at.x + layout.bars.get(id)!.x, z: sankey.at.z + layout.bars.get(id)!.z })
    const end = (doc: ArchDocument): Vec2 => sankeyLaid(doc, 'sk1')!.layout.bands.get('e-Budget-Rent')!.to
    expect(end(after)).toEqual(plus(end(was), { x: -100, z: 60 }))
    expect(end(after).x).toBe(at(after, 'Rent').x - after.nodes.Rent.size.width / 2)
  })

  it('writes the record alone while the hand holds, and the bands follow at that step', () => {
    const held = moved(was, ['Rent'], { x: -100, z: 60 })
    const step = withBarsInHand(was, held)
    expect(said(step)).toEqual({ Rent: { x: -100, z: 60 } })
    expect(step.nodes).toBe(held.nodes)
    expect(step.edges).toBe(held.edges)
    expect(sankeyLaid(step, 'sk1')!.layout.bars.get('Rent')).toMatchObject(at(held, 'Rent'))
  })

  it('answers the same when it is asked twice, with its own answer and at release', () => {
    const held = moved(was, ['Rent'], { x: -100, z: 60 })
    const step = withBarsInHand(was, held)
    expect(withBarsInHand(was, step)).toBe(step)
    expect(withBarsInHand(was, held).sankeys).toEqual(step.sankeys)
    const later = withBarsInHand(was, moved(step, ['Rent'], { x: -20, z: 0 }))
    expect(said(later)).toEqual({ Rent: { x: -120, z: 60 } })
    const after = letGo(later)
    expect(said(after)).toEqual(said(later))
    expect(letGo(after, after)).toBe(after)
  })

  it.each([
    { grid: 'at 20', settings: { snapToGrid: true, gridSize: 20 }, lane: 10 },
    { grid: 'at 40', settings: { snapToGrid: true, gridSize: 40 }, lane: 20 },
    { grid: 'at 4', settings: { snapToGrid: true, gridSize: 4 }, lane: 8 },
    { grid: 'off', settings: { snapToGrid: false }, lane: 8 },
  ])('changes places with its neighbours in the lane of its column and stands by hand beside it, the grid $grid', ({ settings, lane }) => {
    const start = withGrid(was, settings)
    const inLane = letGo(moved(start, ['Rent'], { x: lane, z: pastAll() }), start)
    expect(byPlace(inLane)).toEqual(['Food', 'Travel', 'Savings', 'Fun', 'Spending', 'Rent'])
    expect(at(inLane, 'Rent').x).toBe(at(was, 'Rent').x)
    expect(inLane.sankeys).toBe(start.sankeys)

    // One unit out of the lane and clear of the last bar of the column, it stands by hand.
    const clear = pastAll() + 200
    const beside = letGo(moved(start, ['Rent'], { x: lane + 1, z: clear }), start)
    expect(said(beside)).toEqual({ Rent: { x: lane + 1, z: clear } })
    for (const id of COLUMN.slice(1)) expect(beside.nodes[id]).toBe(was.nodes[id])
  })

  it('goes back where it was put out of the lane and over another bar', () => {
    const over = letGo(moved(was, ['Rent'], { x: 11, z: pastAll() }))
    expect(said(over)).toBeUndefined()
    expect(at(over, 'Rent')).toEqual(at(was, 'Rent'))
  })

  it('stays in its place in the lane where it is put past no neighbour', () => {
    const after = letGo(moved(was, ['Rent'], { x: 0, z: -40 }))
    expect(said(after)).toEqual({ Rent: { z: -40 } })
    expect(byPlace(after)).toEqual(COLUMN)
  })

  it('is laid again within half a grid step of its laid place, and the record says it no longer', () => {
    const byHand = letGo(moved(was, ['Rent'], { x: -100, z: 60 }))
    const near = letGo(moved(byHand, ['Rent'], { x: 90, z: -50 }), byHand)
    expect('hand' in near.sankeys!.sk1).toBe(false)
    expect(near.nodes).toEqual(was.nodes)
    expect(said(letGo(moved(byHand, ['Rent'], { x: 89, z: -60 }), byHand))).toEqual({ Rent: { x: -11 } })
  })

  it('stays one unit from its laid place where nothing snaps to the grid', () => {
    const start = withGrid(was, { snapToGrid: false })
    expect(said(letGo(moved(start, ['Rent'], { x: -1, z: 0 }), start))).toEqual({ Rent: { x: -1 } })
    expect(said(letGo(moved(start, ['Rent'], { x: -0.5, z: 0.5 }), start))).toBeUndefined()
  })

  it('keeps a height by hand as it is said, also where the bar changes places', () => {
    const tall = opened({ ...budget(), sankeys: { sk1: { ...budget().sankeys!.sk1, hand: { Rent: { height: 60 } } } } })
    expect(said(letGo(moved(tall, ['Rent'], { x: -100, z: 0 }), tall))).toEqual({ Rent: { x: -100, height: 60 } })
    const placed = letGo(moved(tall, ['Rent'], { x: 0, z: pastAll() }), tall)
    expect(said(placed)).toEqual({ Rent: { height: 60 } })
    expect(byPlace(placed).at(-1)).toBe('Rent')
  })

  it('stands each of several bars by hand that were moved together', () => {
    const after = letGo(moved(was, ['Rent', 'Food'], { x: -40, z: pastAll() }))
    expect(said(after)).toEqual({ Rent: { x: -40, z: pastAll() }, Food: { x: -40, z: pastAll() } })
    expect(at(after, 'Food')).toEqual(plus(at(was, 'Food'), { x: -40, z: pastAll() }))
  })

  it('carries the Sankey where every bar was moved by one step, at every step from the corner of the start', () => {
    const bars = Object.keys(was.nodes)
    const first = withBarsInHand(was, moved(was, bars, { x: 30, z: 10 }))
    expect(first.sankeys!.sk1).toEqual({ ...was.sankeys!.sk1, at: { x: 30, z: 10 } })
    const second = withBarsInHand(was, moved(first, bars, { x: 10, z: 0 }))
    expect(second.sankeys!.sk1.at).toEqual({ x: 40, z: 10 })
    expect(letGo(second).sankeys).toBe(second.sankeys)
  })
})

describe('a hold that brings bars back', () => {
  const twoSankeys = (): ArchDocument => opened(withSankeyOf(withSankeyOf(createDocument('Two'), [['a', 'b', 10], ['a', 'c', 5]], 'one'), [['d', 'e', 10], ['d', 'f', 5]], 'two'))

  it.each([
    { what: 'one bar', ids: ['Rent'] },
    { what: 'two bars by two steps', ids: ['Rent', 'Fun'] },
    { what: 'every bar', ids: undefined },
  ])('says what the record said at the start once $what stands where it stood, and its release changes nothing', ({ ids }) => {
    const bars = ids ?? Object.keys(was.nodes)
    let held = withBarsInHand(was, moved(was, bars, { x: 60, z: 40 }))
    expect(held.sankeys!.sk1).not.toEqual(was.sankeys!.sk1)
    for (const bar of bars.slice(0, 2)) held = withBarsInHand(was, moved(held, [bar], { x: -60, z: -40 }))
    held = withBarsInHand(was, moved(held, bars.slice(2), { x: -60, z: -40 }))
    expect(held.sankeys!.sk1).toEqual(was.sankeys!.sk1)
    expect(letGo(held)).toEqual(was)
  })

  it('says the same record for a hold that ends at the same places by one step and by several', () => {
    const byOne = withBarsInHand(was, moved(was, ['Rent'], { x: -100, z: 0 }))
    let bySeveral = withBarsInHand(was, moved(was, ['Rent', 'Fun'], { x: -40, z: 20 }))
    bySeveral = withBarsInHand(was, moved(bySeveral, ['Fun'], { x: 40, z: -20 }))
    bySeveral = withBarsInHand(was, moved(bySeveral, ['Rent'], { x: -60, z: -20 }))
    expect(bySeveral.sankeys).toEqual(byOne.sankeys)
    expect(letGo(bySeveral)).toEqual(letGo(byOne))
  })

  it('gives one Sankey its record back and leaves the other in hand, and asks no layout for the one that is back', () => {
    const start = twoSankeys()
    const out = withBarsInHand(start, moved(start, ['b', 'e'], { x: -60, z: 0 }))
    expect([out.sankeys!.one.hand, out.sankeys!.two.hand]).toEqual([{ b: { x: -60 } }, { e: { x: -60 } }])
    layouts.mockClear()
    const back = withBarsInHand(start, moved(out, ['b'], { x: 60, z: 0 }))
    expect(back.sankeys!.one).toEqual(start.sankeys!.one)
    expect(back.sankeys!.two.hand).toEqual({ e: { x: -60 } })
    expect(layouts).toHaveBeenCalledTimes(1)
  })

  it('leaves what the record under the hand says beside its corner and its bars by hand', () => {
    const out = withBarsInHand(was, moved(was, ['Rent'], { x: 60, z: 0 }))
    const named = { ...out, sankeys: { sk1: { ...out.sankeys!.sk1, unit: 'kg' } } }
    const back = withBarsInHand(was, moved(named, ['Rent'], { x: -60, z: 0 }))
    expect(back.sankeys!.sk1).toEqual({ ...was.sankeys!.sk1, unit: 'kg' })
  })
})

describe('a bar that cannot be kept where a hand put it', () => {
  const back = (held: ArchDocument, start = was): void => {
    expect(withBarsInHand(start, held)).toBe(held)
    expect(letGo(held, start)).toEqual(start)
  }

  it('goes back where it would stand nearer to a bar that feeds it than a band keeps clear', () => {
    back(moved(was, ['Rent'], { x: -270, z: 0 }))
  })

  it('goes back where it would stand further from its laid place than a bar may', () => {
    back(moved(was, ['Rent'], { x: 40_010, z: 0 }))
  })

  it('goes back where it would end the place by hand of another bar', () => {
    const start = letGo(moved(was, ['Budget'], { x: 200, z: 0 }))
    // Budget stood 6 from its place in the even stack, where the pull laid it: it stays there, and the record says so.
    expect(said(start)).toEqual({ Budget: { x: 200, z: -6 } })
    back(moved(start, ['Rent'], { x: -60, z: 0 }), start)
  })

  it('goes back with every bar that was moved with it', () => {
    back(moved(was, ['Rent', 'Food'], { x: -270, z: 0 }))
  })
})

describe('what the writer lays into a record', () => {
  /** Steps along the flow and across it: nought, less than a hundredth, within reach, far, at the bound and past it. */
  const STEPS = [0, 0.004, -0.004, 9, -11, 60, -100, 39_000, -39_990, 40_010, -40_010]

  it('is a Sankey at every step and at release: no empty record, no empty entry, no nought and nothing past the bound', () => {
    const start = withGrid(was, { snapToGrid: false })
    for (const x of STEPS) {
      for (const z of STEPS) {
        const held = withBarsInHand(start, moved(start, ['Rent'], { x, z }))
        for (const doc of [held, letGo(held, start)]) {
          const record = doc.sankeys!.sk1
          expect(isSankey(record), `${x}, ${z}`).toBe(true)
          expect(record.hand === undefined || Object.keys(record.hand).length > 0).toBe(true)
          for (const entry of Object.values(record.hand ?? {})) {
            const said = Object.values(entry)
            expect(said.length).toBeGreaterThan(0)
            for (const value of said) expect(value !== 0 && Math.abs(value) <= 40_000).toBe(true)
          }
        }
      }
    }
  })

  it('takes the last entry out with the key, and leaves the entries of the other bars as they are said', () => {
    const one = letGo(moved(was, ['Rent'], { x: -100, z: 60 }))
    const two = letGo(moved(one, ['Food'], { x: -60, z: 0 }), one)
    expect(said(two)).toEqual({ Rent: { x: -100, z: 60 }, Food: { x: -60 } })
    const back = letGo(moved(two, ['Food'], { x: 60, z: 0 }), two)
    expect(said(back)).toEqual({ Rent: { x: -100, z: 60 } })
    expect(Object.keys(letGo(moved(back, ['Rent'], { x: 100, z: -60 }), back).sankeys!.sk1)).not.toContain('hand')
  })

  it('writes the corner and the bars by hand alone: what else the record says under the hand stays', () => {
    const held = moved(was, ['Rent'], { x: -100, z: 0 })
    const restyled = { ...held, sankeys: { sk1: { ...held.sankeys!.sk1, unit: 'kg' } } }
    expect(withBarsInHand(was, restyled).sankeys!.sk1).toEqual({ ...was.sankeys!.sk1, unit: 'kg', hand: { Rent: { x: -100 } } })
  })
})

describe('a bar by hand that is no bar any more', () => {
  const without = (doc: ArchDocument, shapes: readonly ID[], bands: readonly ID[]): ArchDocument => ({
    ...doc,
    nodes: Object.fromEntries(Object.entries(doc.nodes).filter(([id]) => !shapes.includes(id))),
    edges: Object.fromEntries(Object.entries(doc.edges).filter(([id, edge]) => !bands.includes(id) && !shapes.includes(edge.source.nodeId) && !shapes.includes(edge.target.nodeId))),
  })
  let byHand: ArchDocument
  beforeEach(() => {
    byHand = letGo(moved(letGo(moved(was, ['Rent'], { x: -100, z: 60 })), ['Fun'], { x: -40, z: 0 }), letGo(moved(was, ['Rent'], { x: -100, z: 60 })))
    expect(said(byHand)).toEqual({ Rent: { x: -100, z: 60 }, Fun: { x: -40 } })
  })

  it('leaves no entry where the shape is removed, and the other entry stays', () => {
    expect(said(withSankeysSettled(byHand, without(byHand, ['Rent'], [])))).toEqual({ Fun: { x: -40 } })
  })

  it('leaves no entry where its last band is removed: the shape stays where it stood', () => {
    const after = withSankeysSettled(byHand, without(byHand, [], ['e-Budget-Fun']))
    expect(said(after)).toEqual({ Rent: { x: -100, z: 60 } })
    expect(after.nodes.Fun.position).toEqual(byHand.nodes.Fun.position)
  })

  it('leaves no column of a shape that is removed: the column of another bar stays, and the last one takes the key along', () => {
    const set = (columns: Record<ID, number>): ArchDocument => ({ ...byHand, sankeys: { sk1: { ...byHand.sankeys!.sk1, columns } } })
    expect(withSankeysSettled(byHand, without(set({ Rent: 2, Fun: 2 }), ['Rent'], [])).sankeys!.sk1.columns).toEqual({ Fun: 2 })
    expect(Object.keys(withSankeysSettled(byHand, without(set({ Rent: 2 }), ['Rent'], [])).sankeys!.sk1)).not.toContain('columns')
  })

  it('leaves no key where the last bar by hand is removed', () => {
    expect(Object.keys(withSankeysSettled(byHand, without(byHand, ['Rent', 'Fun'], [])).sankeys!.sk1)).not.toContain('hand')
  })
})

describe('a bar that an edit moved which is no hand\'s', () => {
  it('is laid again where the record says it: at its place by hand, or in its column', () => {
    const byHand = letGo(moved(was, ['Rent'], { x: -100, z: 60 }))
    expect(withSankeysSettled(byHand, moved(byHand, ['Rent'], { x: 40, z: 0 }))).toEqual(byHand)
    expect(withSankeysSettled(byHand, moved(byHand, ['Food'], { x: 40, z: 0 }))).toEqual(byHand)
  })
})

describe('what a hand costs', () => {
  it('lays no Sankey for a gesture that moves no bar', () => {
    const drawing = budget()
    drawing.nodes.plain = createNode({ id: 'plain', layerId: drawing.layers[0].id, x: 900, z: 0, label: 'Plain' })
    const start = opened(drawing)
    layouts.mockClear()
    const held = moved(start, ['plain'], { x: 20, z: 0 })
    expect(withBarsInHand(start, held)).toBe(held)
    expect(layouts).toHaveBeenCalledTimes(0)
  })

  it('lays of 200 Sankeys only the one in hand, as it lay at the start once for all the steps', () => {
    const drawing = createDocument('Many')
    for (let made = 0; made < 200; made++) withSankeyOf(drawing, [[`a${made}`, `b${made}`, 10], [`a${made}`, `c${made}`, 5]], `sk${made}`)
    const start = opened(drawing)
    layouts.mockClear()
    const first = withBarsInHand(start, moved(start, ['b7'], { x: -40, z: 0 }))
    expect(first.sankeys!.sk7.hand).toEqual({ b7: { x: -40 } })
    expect(layouts).toHaveBeenCalledTimes(2)
    const second = withBarsInHand(start, moved(first, ['b7'], { x: -20, z: 0 }))
    expect(second.sankeys!.sk7.hand).toEqual({ b7: { x: -60 } })
    expect(layouts).toHaveBeenCalledTimes(3)
  })

  it.each([
    { what: 'carried whole: no layout', bars: (all: ID[]) => all, layouts: 0, readings: 1, says: (corner: Vec2) => ({ at: plus(corner, { x: -120, z: 0 }) }) },
    { what: 'held by one bar each: one layout each, asked with one table', bars: (all: ID[]) => all.filter((id) => id.startsWith('b')), layouts: 50, readings: 2, says: (corner: Vec2) => ({ at: corner, hand: { b7: { x: -120 } } }) },
  ])('asks for 50 Sankeys in one hand, at each step after the first two, $what', ({ bars, layouts: asked, readings: read, says }) => {
    const drawing = createDocument('Many')
    for (let made = 0; made < 50; made++) withSankeyOf(drawing, [[`a${made}`, `b${made}`, 10], [`a${made}`, `c${made}`, 5]], `sk${made}`)
    const start = opened(drawing)
    const inHand = bars(Object.keys(start.nodes))
    let held = withBarsInHand(start, moved(start, inHand, { x: -40, z: 0 }))
    held = withBarsInHand(start, moved(held, inHand, { x: -20, z: 0 }))
    layouts.mockClear()
    readings.mockClear()
    for (let step = 0; step < 3; step++) held = withBarsInHand(start, moved(held, inHand, { x: -20, z: 0 }))
    expect(layouts).toHaveBeenCalledTimes(3 * asked)
    expect(readings).toHaveBeenCalledTimes(3 * read)
    expect(held.sankeys!.sk7).toEqual({ ...start.sankeys!.sk7, ...says(start.sankeys!.sk7.at) })
    expect(letGo(held, start).sankeys).toBe(held.sankeys)
  })

  it('lays the start once also while the record under the hand is the very one of the start', () => {
    layouts.mockClear()
    let held = was
    for (let step = 0; step < 3; step++) {
      held = withBarsInHand(was, moved(held, ['Rent'], { x: 0, z: pastAll() }))
      expect(held.sankeys).toBe(was.sankeys)
    }
    expect(layouts).toHaveBeenCalledTimes(1 + 3)
  })

  it('lays a Sankey of 2,000 bands once at each step of a drag, and once more at release', () => {
    const start = opened(wide(2000))
    layouts.mockClear()
    let held = withBarsInHand(start, moved(start, ['t3'], { x: -40, z: 0 }))
    for (let step = 0; step < 5; step++) held = withBarsInHand(start, moved(held, ['t3'], { x: -20, z: 0 }))
    expect(held.sankeys!.sk1.hand).toEqual({ t3: { x: -140 } })
    expect(layouts).toHaveBeenCalledTimes(1 + 6)
    letGo(held, start)
    expect(layouts).toHaveBeenCalledTimes(1 + 6 + 1)
  })

  it('lays a Sankey once more at a step where a bar by hand would be laid again out of reach of where it was put, and at no other step', () => {
    const tank = opened(withSankeyOf(createDocument('Tank'), TANK_ROWS))
    const start = letGo(moved(tank, ['Spring'], { x: 30, z: 120 }), tank)
    // Six beside its place in the even stack, which lies far from where the Sankey would lay the bar.
    const near = moved(start, ['Spring'], { x: -30, z: 6 - said(start)!.Spring.z! })
    layouts.mockClear()
    const held = withBarsInHand(start, near)
    expect(said(held)).toEqual({ Spring: { z: 6 } })
    expect(layouts).toHaveBeenCalledTimes(1 + 2)
    expect(said(withBarsInHand(start, moved(held, ['Spring'], { x: 0, z: 60 })))).toEqual({ Spring: { z: 66 } })
    expect(layouts).toHaveBeenCalledTimes(1 + 2 + 1)
  })
})
