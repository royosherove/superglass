import { describe, expect, it } from 'vitest'
import { NAME_ON_BODY, shareInside } from '../../geometry/onOtherBody'
import type { Box } from '../factory/plateLayout'
import { boxesMeet, layOutNames, NAME_FAR, NAME_FAR_STEP, namePlaces, nameTie, tieOutOf } from './nameRules'
import type { NameAsk, NameStage, Pt } from './nameRules'

/** Names of a bakery in the 3D view: the bench, and what stands round it. */
const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height })
const corners = ({ x, y, width, height }: Box): Pt[] => [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }]
const BENCH = box(400, 300, 120, 90)
const solid = (id: string, at: Box, body: readonly Pt[] = corners(at)) => ({ id, box: at, body })
const ask = (over: Partial<NameAsk> = {}): NameAsk => ({ id: 'bench', width: 60, height: 20, lies: 'under', shape: BENCH, ...over })
const among = (shapes: NameStage['shapes'], over: Partial<NameStage> = {}): NameStage => ({ frame: { width: 1000, height: 800 }, before: [], signs: [], tabs: [], lines: [], shapes: [solid('bench', BENCH), ...shapes], ...over })
const at = (asks: NameAsk[], on: NameStage, opts = {}) => layOutNames(asks, on, opts)
/** Where each place of the name is, and something that takes it: a plate that no name lies on. */
const place = (of: string) => namePlaces(ask()).find((one) => one.place === of)!.box
/** Large shapes under, over and to both sides, with their middles further from the name than the bench's. */
const oven = solid('oven', box(300, 392, 320, 200))
const shelf = solid('shelf', box(300, 80, 320, 218))
const wall = solid('wall', box(522, 200, 300, 290))
const door = solid('door', box(98, 200, 300, 290))

describe('the share of a name on a body', () => {
  it('is by the outline as it is seen: a name in the empty corner of the box round it is on nothing', () => {
    const diamond = [{ x: 50, y: 0 }, { x: 100, y: 50 }, { x: 50, y: 100 }, { x: 0, y: 50 }]
    expect(shareInside(box(40, 40, 20, 20), diamond)).toBeCloseTo(1)
    expect(shareInside(box(0, 0, 20, 20), diamond)).toBe(0)
    expect(shareInside(box(0, 0, 100, 100), diamond)).toBeCloseTo(0.5)
    expect(shareInside(box(0, 0, 100, 100), [...diamond].reverse())).toBeCloseTo(0.5)
    expect(shareInside(box(-10, 40, 20, 20), corners(box(0, 0, 100, 100)))).toBeCloseTo(0.5)
    expect(shareInside(box(0, 0, 10, 10), [])).toBe(0)
  })
})

describe('a name and the body of another shape', () => {
  it('takes the next of its places where the first is mostly on the body of another', () => {
    const on = among([oven])
    expect([...at([ask()], on).names.values()].map((put) => [put.place, put.out])).toEqual([['over', undefined]])
    // The flat view hands in no bodies: there a name stands as it stood.
    const flat = { ...on, shapes: on.shapes.map(({ id, box }) => ({ id, box })) }
    expect([...at([ask()], flat).names.values()].map((put) => put.place)).toEqual(['under'])
  })

  it('looks for a place on no other shape first, further out too, and then stands where less than half of it is on one', () => {
    const under = place('under')
    const low = solid('oven', { ...oven.box, y: under.y + under.height * (1 - NAME_ON_BODY) + 1 })
    expect(at([ask()], among([low])).names.get('bench')).toMatchObject({ place: 'over' })
    const put = at([ask()], among([low, shelf, wall, door])).names.get('bench')!
    expect([put.place, put.out]).toEqual(['under', undefined])
  })

  it('begins at the edge of its shape on no other, also with the middle of another shape nearer', () => {
    const near = solid('near', box(540, 380, 60, 60))
    expect(at([ask({ width: 170 })], among([oven, shelf, door, near])).names.get('bench')).toMatchObject({ place: 'right', near: false })
  })

  it('takes a place that touches no other body before one that touches some, also where the middle of another shape is nearer', () => {
    // The next shape of a row that steps down to the left: its upper right corner is under the name.
    const under = place('under')
    const next = solid('next', box(under.x - 60, under.y + 6, 60 + under.width * 0.4, 80))
    const near = solid('near', box(522, 230, 60, 60))
    const over = { before: [place('over')] }
    for (const more of [{}, { behind: true }, { hand: true }]) {
      expect(at([ask(more)], among([next])).names.get('bench')).toMatchObject({ place: 'over' })
      expect(at([ask(more)], among([next, near], over)).names.get('bench')).toMatchObject({ place: 'right' })
    }
    // One that touches it with no more than its very edge gives way to one that touches nothing.
    const edge = solid('edge', box(under.x - 60, under.y + 6, 62, 80))
    expect(at([ask()], among([edge])).names.get('bench')).toMatchObject({ place: 'over' })
    // On the face of its own shape a name is that shape's.
    const face = ask({ lies: 'face', width: 116 })
    const beside = solid('beside', box(518 - 1, 300, 90, 90))
    expect(at([face], among([beside])).names.get('bench')).toMatchObject({ place: 'face' })
  })

  it('has its small line up to its shape where it stands under it and touches another, and none where it touches none', () => {
    const under = place('under')
    const next = solid('next', box(under.x - 60, under.y + 6, 60 + under.width * 0.4, 160))
    const full = among([next], { before: [box(0, 0, 1000, 298), box(521, 298, 400, 200), box(0, 298, 399, 200)] })
    for (const top of [undefined, under.y + 9]) {
      const put = at([ask({ top })], full).names.get('bench')!
      expect(put).toMatchObject({ place: 'under' })
      expect(nameTie(put)).toBe('up')
      // It runs all the way: from the top of the name to where the clear of its shape ends.
      expect(tieOutOf(put)).toBe(top === undefined ? 0 : 9)
      expect(nameTie(put, true)).toBeNull()
    }
    expect(nameTie(at([ask()], among([])).names.get('bench')!)).toBeNull()
    // The flat view hands in no bodies, and has no such line.
    const flat = { ...full, shapes: full.shapes.map(({ id, box }) => ({ id, box })) }
    expect(nameTie(at([ask()], flat).names.get('bench')!)).toBeNull()
  })

  it('stands further out, on no shape, with its hairline all the way, before it is left out', () => {
    // A bar that nothing may lie on takes the places at the right and its first pixels; the rest are on bodies.
    const right = place('right')
    const on = among([oven, shelf, door], { before: [box(right.x, right.y - 10, 6, 14)] })
    const put = at([ask()], on).names.get('bench')!
    expect(put).toMatchObject({ place: 'right', hand: false, forced: false })
    expect(put.out! % NAME_FAR_STEP).toBe(0)
    expect(put.out).toBeGreaterThan(0)
    expect(put.out).toBeLessThanOrEqual(NAME_FAR)
    for (const shape of on.shapes) expect(boxesMeet(put.box, shape.box)).toBe(false)
    expect(nameTie(put)).toBe('left')
    expect(nameTie({ ...put, place: 'under' })).toBe('up')
    // The next drawing of the stage at rest, and one of a stage that turns, leave it there.
    const stood = ask({ was: put.place, wasOut: put.out })
    expect(at([stood], on).names.get('bench')).toEqual(put)
    expect(at([stood], on, { moving: true }).names.get('bench')).toEqual(put)
  })

  it('is left out where nothing is free, and the layout says which shape keeps it away', () => {
    const { names, keptOff, why } = at([ask()], among([oven, shelf, wall, door]))
    expect(names.size).toBe(0)
    expect(['oven', 'shelf', 'wall', 'door']).toContain(keptOff.get('bench'))
    expect(why.get('bench')).toContain('on another shape')
    // What keeps it away is no shape where all its places are under a bar.
    const barred = at([ask()], among([], { before: [box(200, 100, 600, 600)] }))
    expect([barred.names.size, barred.keptOff.size]).toEqual([0, 0])
  })

  it('goes no further out over the body of a shape between', () => {
    const rail = solid('rail', box(300, 290, 320, 9))
    const { names } = at([ask()], among([oven, wall, door, rail], { before: [place('over')] }))
    expect(names.get('bench')).toBeUndefined()
  })

  it('shows all the same while its shape is in hand, and not on another shape while a place is free', () => {
    expect(at([ask({ hand: true })], among([oven, shelf, wall, door])).names.get('bench')).toMatchObject({ hand: true })
    expect(at([ask({ hand: true })], among([oven, shelf, door])).names.get('bench')).toMatchObject({ place: 'right' })
  })

  it('in the flat view too: in hand it stands on no other shape while a place is free, and on one where none is', () => {
    const flat = (...others: Array<{ id: string; box: Box }>) => at([ask({ hand: true })], among([], { shapes: [{ id: 'bench', box: BENCH }, ...others] })).names.get('bench')
    const pictures = [oven, shelf, wall, door].map(({ id, box: on }) => ({ id, box: on }))
    expect(flat()).toMatchObject({ place: 'under' })
    expect(flat(pictures[0])).toMatchObject({ place: 'over' })
    expect(flat(...pictures)).toMatchObject({ place: 'under', hand: true })
  })

  it('stays on the body of a shape that its own stands on: that is its ground', () => {
    const table = solid('table', box(100, 0, 800, 600))
    expect(at([ask()], among([table])).names.size).toBe(0)
    expect(at([ask()], among([table], { standsIn: (id, other) => id === 'bench' && other === 'table' })).names.get('bench')).toMatchObject({ place: 'under' })
  })

  it('a view that turns, and a picture of it, keep no name on the body of another shape', () => {
    const [mine, other] = [solid('mine', box(200, 200, 60, 40)), solid('other', box(180, 243, 120, 60))]
    const ask: NameAsk = { id: 'mine', width: 50, height: 16, lies: 'under', shape: mine.box, was: 'under' }
    const turning = (shapes: ReturnType<typeof solid>[]) => layOutNames([ask], among(shapes), { moving: true, refresh: false }).names.get('mine')?.place
    expect(turning([mine])).toBe('under')
    expect(turning([mine, other])).toBeUndefined()
  })

  it('comes to rest: laid out again from where they stand, the names of a crowded street stand where they stood', () => {
    // Shapes in rows that overlap as they are seen, each with a name wider than itself.
    const street = Array.from({ length: 60 }, (_, i) => solid(`s${i}`, box(60 + (i % 10) * 84 + (i % 3) * 7, 60 + Math.floor(i / 10) * 62 + (i % 4) * 5, 70, 58)))
    const asks = street.map(({ id, box: shape }, i): NameAsk => ({ id, width: 60 + (i % 5) * 9, height: 16, lies: 'under', shape, behind: i % 4 === 0 }))
    const on = among(street.concat([]), { frame: { width: 1000, height: 500 } })
    const places = (names: ReadonlyMap<string, { id: string; place: string; out?: number }>) => [...names.values()].map(({ id, place, out }) => `${id} ${place} ${out ?? 0}`).sort()
    const first = layOutNames(asks, on)
    const again = layOutNames(asks.map((one) => ({ ...one, was: first.names.get(one.id)?.place ?? null, wasOut: first.names.get(one.id)?.out ?? 0 })), on)
    expect(first.names.size).toBeGreaterThan(20)
    expect(places(again.names)).toEqual(places(first.names))
  })

  it('goes from the words it stands on to a free place, and never to one that another name stands at', () => {
    const [mine, other] = [solid('mine', box(300, 200, 40, 40)), solid('other', box(300, 266, 40, 40))]
    const on: NameStage = { ...among([]), frame: { width: 1000, height: 500 }, shapes: [mine, other], before: [box(280, 170, 80, 28), box(200, 200, 98, 40)], words: [box(345, 205, 60, 30)] }
    const asks = [mine, other].map(({ id, box: shape }): NameAsk => ({ id, width: 50, height: 16, lies: 'under', shape }))
    const places = (was: Array<NameAsk['was']>, home?: typeof was, still = false) => [...layOutNames(asks.map((one, i) => ({ ...one, was: was[i], home: home?.[i] })), on, { goHome: home !== undefined, still }).names.values()].map(({ id, place }) => [id, place]).sort()
    expect(places(['right', 'over'])).toEqual([['mine', 'right'], ['other', 'over']])
    expect(places(['right', 'under'])).toEqual([['mine', 'under'], ['other', 'under']])
    // With the camera as it stood it goes nowhere: what is free for a moment, as a bar goes, moves no name.
    expect(places(['right', 'under'], ['right', 'under'])).toEqual([['mine', 'right'], ['other', 'under']])
    expect(places(['right', 'under'], undefined, true)).toEqual([['mine', 'right'], ['other', 'under']])
  })

  it('comes to rest in crowds of every kind, among words of connectors too', () => {
    let seed = 7
    const next = (most: number): number => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * most
    const said = (names: ReadonlyMap<string, { id: string; place: string; out?: number }>) => [...names.values()].map(({ id, place, out }) => `${id} ${place} ${out ?? 0}`).sort()
    for (let crowd = 0; crowd < 40; crowd++) {
      const shapes = Array.from({ length: 50 }, (_, i) => solid(`s${i}`, box(next(900), next(440), 30 + next(50), 25 + next(40))))
      const words = Array.from({ length: crowd % 2 ? 12 : 0 }, () => box(next(900), next(450), 40 + next(80), 18))
      const on: NameStage = { ...among([]), frame: { width: 1000, height: 500 }, shapes, words }
      const asks = shapes.map(({ id, box: shape }, i): NameAsk => ({ id, width: 60 + (i % 5) * 9, height: 16, lies: 'under', shape, behind: i % 4 === 0 }))
      const first = layOutNames(asks, on).names
      const stood = asks.map((one) => ({ ...one, was: first.get(one.id)?.place ?? null, wasOut: first.get(one.id)?.out ?? 0, home: first.get(one.id)?.place ?? null }))
      expect(said(layOutNames(stood, on).names)).toEqual(said(first))
      expect(said(layOutNames(stood, on, { goHome: true }).names)).toEqual(said(first))
    }
  })
})
