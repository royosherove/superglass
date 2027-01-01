import { describe, expect, it } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { boxesMeet, boxMeetsQuad, layOutNames, namePlaces, placesRound, TITLE_OFF, TITLE_OFF_NAMES } from './nameRules'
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

  it('takes a place clear of the shapes of its own zone before one at such a shape, or at one that stands on it', () => {
    const oven = beside(place('corner'), 1)
    expect(laid(among([oven], ['oven'])).get('floor')?.place).toBe('above')
    const under = box(500, 380, 20, 20)
    const stacked = among([{ ...oven, box: under, body: cornersOf(under) }, solid('tray', oven.box)], ['oven'], { standsIn: (id, other) => (id === 'oven' && other === 'floor') || (id === 'tray' && other === 'oven') })
    expect(laid(stacked).get('floor')?.place).toBe('above')
    // With all four taken so it stands round its zone, clear of them.
    const put = laid(among(onAll, onAll.map(({ id }) => id))).get('floor')!
    expect(put.out).toBeGreaterThan(0)
    for (const { body } of onAll) expect(boxMeetsQuad(put.box, body, TITLE_OFF)).toBe(false)
  })

  it('stands on no other zone while a place beside it is free, but for the zone that its own stands in', () => {
    const oven = beside(place('corner'), 1)
    const north = box(300, 200, 400, 98)
    const YARD: NameAsk = { id: 'yard', width: 50, height: 16, lies: 'corner', shape: north, corners: cornersOf(north) }
    const on = among([oven], ['oven'])
    expect(laid(on, [YARD, TITLE]).get('floor')?.place).toBe('north-east')
    const around = box(300, 200, 400, 300)
    const HALL = { ...YARD, shape: around, corners: cornersOf(around) }
    expect(laid({ ...on, standsIn: (id, other) => on.standsIn!(id, other) || (id === 'floor' && other === 'yard') }, [HALL, TITLE]).get('floor')?.place).toBe('above')
  })

  it('stands at a shape of its zone where no other place is free, and is never left out for it', () => {
    const oven = beside(place('corner'), 1)
    // A frame that ends at the zone leaves its corner alone.
    const kitchen = among([oven], ['oven'], { before: [box(0, 0, 1000, 298), box(0, 298, 396, 600), box(396, 340, 600, 400), box(560, 298, 400, 60)] })
    expect(laid(kitchen).get('floor')?.box).toEqual(place('corner'))
    expect(laid(kitchen, [{ ...TITLE, was: 'corner' }]).get('floor')?.box).toEqual(place('corner'))
  })

  it('keeps the place that it chose while the view turns, and chooses again as it rests', () => {
    const oven = beside(place('corner'), 1)
    const inside = among([oven], ['oven'])
    const placed = (ask: NameAsk, opts = {}) => layOutNames([ask], inside, opts).names.get('floor')?.place
    expect(placed({ ...TITLE, was: 'corner' }, { moving: true })).toBe('corner')
    expect(placed({ ...TITLE, was: 'corner' })).toBe('above')
    expect(placed({ ...TITLE, was: 'above' })).toBe('above')
    expect(placed({ ...TITLE, was: 'south-west' })).toBe('south-west')
    expect(placed({ ...TITLE, was: 'corner', home: 'corner' }, { goHome: true })).toBe('corner')
    // Back in its corner once no shape is there.
    expect(layOutNames([{ ...TITLE, was: 'above' }], among([solid('oven', box(500, 370, 20, 20))], ['oven'])).names.get('floor')?.place).toBe('corner')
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

  it('goes back to the very place round its zone that a name in hand took from it', () => {
    const put = laid(among(onAll)).get('floor')!
    const [away] = placesRound(TITLE).filter(({ out, box: at }) => out > put.out! && !boxesMeet(at, put.box, 20) && onAll.every(({ body }) => !boxMeetsQuad(at, body, TITLE_OFF)))
    const stands: NameAsk = { ...TITLE, was: 'above', wasOut: away.out, home: 'above', homeOut: put.out }
    expect(layOutNames([stands], among(onAll), { goHome: true }).names.get('floor')?.box).toEqual(put.box)
    const taken = among(onAll, [], { before: [put.box] })
    expect(layOutNames([stands], taken, { goHome: true }).names.get('floor')?.box).toEqual(away.box)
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

describe('the title of a zone out of its corner', () => {
  // The mill hangs its name a word's space beside the place over the north-west corner, and the oven has the corner.
  const over = place('above')
  const OVEN = beside(place('corner'), 1)
  const MILL = solid('mill', box(over.x + over.width + 4, over.y - 57, 20, 50))
  const NAME: NameAsk = { id: 'mill', width: 20, height: 16, lies: 'under', shape: MILL.box }
  /** Whether a name keeps from the title what is asked beside it, and over and under it. */
  const clear = ({ box: { x, y, width, height } }: { box: Box }, name = namePlaces(NAME)[0].box) => {
    const { across, down } = TITLE_OFF_NAMES
    return !boxesMeet(box(x - across, y - down, width + across * 2, height + down * 2), name)
  }

  it('keeps clear of the name of a shape outside its zone, whichever of the two comes first', () => {
    expect(laid(among([OVEN])).get('floor')?.box).toEqual(over)
    for (const asks of [[TITLE, NAME], [NAME, TITLE]]) {
      const names = laid(among([OVEN, MILL]), asks)
      expect(names.get('mill')?.box).toEqual(namePlaces(NAME)[0].box)
      expect(clear(names.get('floor')!)).toBe(true)
    }
    // It has moved there, and stays as the view rests.
    const names = laid(among([OVEN, MILL]), [TITLE, NAME])
    const stands = [TITLE, NAME].map((ask) => ({ ...ask, was: names.get(ask.id)!.place, wasOut: names.get(ask.id)!.out }))
    expect(laid(among([OVEN, MILL]), stands).get('floor')?.box).toEqual(names.get('floor')!.box)
  })

  it('stands beside the name of a shape of its zone where nothing else is free, and in its corner beside any name', () => {
    const walls = [box(0, 278, 366, 60), box(500, 278, 500, 300), box(0, 330, 1000, 400)]
    const names = laid(among([OVEN, MILL], ['mill'], { before: walls }), [NAME, TITLE])
    expect(names.get('floor')?.box).toEqual(over)
    expect(laid(among([OVEN, MILL], ['mill']), [TITLE, NAME]).get('floor')?.place).toBe('north-east')
    const inCorner = place('corner')
    const near = solid('mill', box(inCorner.x + inCorner.width + 12, inCorner.y - 63, 20, 60))
    expect(laid(among([near]), [{ ...NAME, shape: near.box, width: 16 }, TITLE]).get('floor')?.box).toEqual(inCorner)
  })

  it('keeps clear of the title of another zone beside it', () => {
    const yard = box(over.x + over.width + 2, over.y - 10, 90, 60)
    const YARD: NameAsk = { id: 'yard', width: 50, height: 16, lies: 'corner', shape: yard, corners: cornersOf(yard) }
    const names = laid(among([OVEN]), [YARD, TITLE])
    expect(names.get('yard')?.place).toBe('corner')
    expect(clear(names.get('floor')!, names.get('yard')!.box)).toBe(true)
  })

  it('stays where it stands as a name comes beside it with the pointer', () => {
    const stands: NameAsk = { ...TITLE, was: 'above', home: 'above' }
    expect(layOutNames([{ ...NAME, hand: true }, stands], among([OVEN, MILL]), { goHome: true }).names.get('floor')?.box).toEqual(over)
  })

  it('lies over the sheet of no other layer, but for one that lies over its zone too', () => {
    const sheets = (at: (x: number, y: number) => string | null): Partial<NameStage> => ({ sheets: { at, of: () => 'shop' } })
    const north = laid(among([OVEN], [], sheets((_, y) => (y < 300 ? 'yard' : 'shop')))).get('floor')!
    expect(north.box.y).toBeGreaterThanOrEqual(300)
    expect(laid(among([OVEN], [], sheets((_, y) => (y < 300 ? null : 'shop')))).get('floor')?.box).toEqual(over)
    expect(laid(among([OVEN], [], sheets(() => 'yard'))).get('floor')?.box).toEqual(over)
    // With no other place it is left out; in its corner it stands on any sheet.
    const round = sheets((x, y) => (x === 500 && y === 360 ? 'shop' : 'yard'))
    const { names, why } = layOutNames([TITLE], among([OVEN], [], round))
    expect(names.has('floor')).toBe(false)
    expect(why.get('floor')).toContain('on the sheet of another layer')
    expect(laid(among([], [], round)).get('floor')?.place).toBe('corner')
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
