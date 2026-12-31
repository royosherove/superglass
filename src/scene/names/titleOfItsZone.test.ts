import { describe, expect, it } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { boxesMeet, boxMeetsQuad, layOutNames, namePlaces, placesRound, TITLE_OFF } from './nameRules'
import type { NameAsk, NameStage, Pt } from './nameRules'

/** The title of a zone in the 3D view, "Shop floor", and the shapes of a bakery in the zone and beside it. */
const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height })
const cornersOf = ({ x, y, width, height }: Box): Pt[] => [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }]
const FLOOR = box(400, 300, 200, 120)
const TITLE: NameAsk = { id: 'floor', width: 60, height: 16, lies: 'corner', shape: FLOOR, corners: cornersOf(FLOOR) }
const solid = (id: string, at: Box) => ({ id, box: at, body: cornersOf(at) })
/** `inside`: the shapes that stand on the floor. */
const among = (shapes: NameStage['shapes'], inside: readonly string[] = [], over: Partial<NameStage> = {}): NameStage => ({ frame: { width: 1000, height: 800 }, before: [], signs: [], tabs: [], lines: [], shapes, standsIn: (id, other) => other === 'floor' && inside.includes(id), ...over })
const place = (of: string): Box => namePlaces(TITLE).find((one) => one.place === of)!.box
/** A shape that stands so far to the right of a place. */
const beside = (at: Box, far: number, id = 'oven') => solid(id, box(at.x + at.width + far, at.y - 4, 40, 40))
/** One on each of the four places. */
const onAll = namePlaces(TITLE).map(({ place: of, box: at }) => solid(of, at))
const laid = (on: NameStage, asks: readonly NameAsk[] = [TITLE]) => layOutNames(asks, on).names

describe('the title of a zone in the 3D view', () => {
  it('keeps off a shape that does not stand in its zone, and takes the next of its places', () => {
    expect(laid(among([beside(place('corner'), TITLE_OFF + 1)])).get('floor')?.place).toBe('corner')
    expect(laid(among([beside(place('corner'), TITLE_OFF - 1)])).get('floor')?.place).toBe('above')
  })

  it('stands at a shape of its own zone, and at one that stands on such a shape', () => {
    const oven = beside(place('corner'), 1)
    expect(laid(among([oven], ['oven'])).get('floor')?.place).toBe('corner')
    const tray = solid('tray', oven.box)
    const stacked = among([{ ...oven, box: box(500, 380, 20, 20), body: cornersOf(box(500, 380, 20, 20)) }, tray], ['oven'], { standsIn: (id, other) => (id === 'oven' && other === 'floor') || (id === 'tray' && other === 'oven') })
    expect(laid(stacked).get('floor')?.place).toBe('corner')
  })

  it('stands as it stood in the flat view, where no shape stands before a zone', () => {
    const { id, box: at } = beside(place('corner'), 1)
    expect(laid(among([{ id, box: at }])).get('floor')?.place).toBe('corner')
  })

  it('stands round its zone where such shapes have all of its four places', () => {
    const put = laid(among(onAll)).get('floor')!
    expect(put.out).toBeGreaterThan(0)
    expect(placesRound(TITLE)).toContainEqual({ place: put.place, box: put.box, out: put.out })
    for (const { body } of onAll) expect(boxMeetsQuad(put.box, body, TITLE_OFF)).toBe(false)
    expect(boxMeetsQuad(put.box, TITLE.corners!, 4)).toBe(true)
    // It keeps that place while the view turns, at rest and in hand.
    const stands: NameAsk = { ...TITLE, was: put.place, wasOut: put.out }
    for (const [ask, opts] of [[stands, {}], [stands, { moving: true }], [{ ...stands, hand: true }, {}]] as const) {
      expect(layOutNames([ask], among(onAll), opts).names.get('floor')).toMatchObject({ box: put.box, out: put.out })
    }
  })

  it('goes back to its corner once that is free, when the view rests', () => {
    const away: NameAsk = { ...TITLE, was: 'south-west' }
    const placed = (on: NameStage, opts = {}) => layOutNames([away], on, opts).names.get('floor')?.place
    expect(placed(among([solid('oven', box(700, 500, 40, 40))]))).toBe('corner')
    // Not while the view moves, and not while the shape is still there.
    expect(placed(among([solid('oven', box(700, 500, 40, 40))]), { moving: true })).toBe('south-west')
    expect(placed(among([beside(place('corner'), 1)]))).toBe('south-west')
    // Pointing at a shape and leaving it moves no title: it goes back to where it stood.
    expect(layOutNames([{ ...away, home: 'south-west' }], among([solid('oven', box(700, 500, 40, 40))]), { goHome: true }).names.get('floor')?.place).toBe('south-west')
  })

  it('takes no place there that the name of a shape has', () => {
    const [first] = placesRound(TITLE).filter(({ box: at }) => onAll.every(({ body }) => !boxMeetsQuad(at, body, TITLE_OFF)))
    const shelf = box(first.box.x + 20, first.box.y - 60, 20, 57)
    const name: NameAsk = { id: 'shelf', width: 50, height: 16, lies: 'under', shape: shelf }
    const names = laid(among([...onAll, solid('shelf', shelf)], ['shelf']), [TITLE, name])
    expect(names.get('shelf')?.place).toBe('under')
    expect(names.has('floor')).toBe(true)
    expect(boxesMeet(names.get('floor')!.box, names.get('shelf')!.box)).toBe(false)
  })

  it('is left out where every place is at such a shape, and in hand it is drawn all the same', () => {
    const hall = among([solid('hall', box(250, 200, 500, 400))])
    const { names, why } = layOutNames([TITLE], hall)
    expect(names.has('floor')).toBe(false)
    expect(why.get('floor')).toContain('at a shape outside its zone')
    expect(laid(hall, [{ ...TITLE, hand: true }]).has('floor')).toBe(true)
  })
})

describe('the places round a zone', () => {
  it('go all the way round, each with a distance of its own, and none on the mark of a zone that opens a diagram', () => {
    const places = placesRound(TITLE)
    expect(new Set(places.map(({ out }) => out)).size).toBe(places.length)
    for (const side of [(at: Box) => at.y + 16 <= 300, (at: Box) => at.y >= 420, (at: Box) => at.x + 60 <= 400, (at: Box) => at.x >= 600]) expect(places.some(({ box: at }) => side(at))).toBe(true)
    const mark = { box: box(570, 290, 40, 20), drawn: { width: 60, height: 16 } }
    const clear = placesRound({ ...TITLE, mark })
    expect(clear.length).toBeLessThan(places.length)
    expect(clear.some(({ box: at }) => boxesMeet(at, mark.box))).toBe(false)
    expect(placesRound({ ...TITLE, corners: undefined })).toEqual([])
  })
})
