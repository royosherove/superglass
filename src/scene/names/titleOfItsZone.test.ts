import { describe, expect, it } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { boxesMeet, boxMeetsQuad, layOutNames, namePlaces, placesRound, TITLE_OFF, TITLE_OFF_NAMES, TITLE_ON_SHEET } from './nameRules'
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

  it('takes a place where its own zone is the nearest before one that is as near to the zone beside it', () => {
    const oven = beside(place('corner'), 1)
    const west = box(200, 300, 200, 120)
    const YARD: NameAsk = { id: 'yard', width: 50, height: 16, lies: 'corner', shape: west, corners: cornersOf(west) }
    const on = among([oven], ['oven'])
    expect(laid(on).get('floor')?.place).toBe('above')
    expect(laid(on, [YARD, TITLE]).get('floor')?.place).toBe('north-east')
    // With no other place it stands there all the same.
    const narrow = among([oven], [], { before: [box(434, 0, 566, 800), box(0, 300, 1000, 500)] })
    expect(laid(narrow, [YARD, TITLE]).get('floor')?.place).toBe('above')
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

  it('takes no room that the name of a shape wants, though it comes before it in the order', () => {
    const shelf = box(over.x + over.width + 16, over.y - 2, 20, 20)
    const name: NameAsk = { id: 'shelf', width: 50, height: 16, lies: 'under', shape: shelf }
    // To its left is the one place of that name.
    const others = namePlaces(name).filter(({ place: of }) => of !== 'left').map(({ box: at }) => at)
    const on = among([OVEN, solid('shelf', shelf)], [], { before: others })
    expect(laid(on).get('floor')?.box).toEqual(over)
    const names = laid(on, [TITLE, name])
    expect([names.get('shelf')?.place, names.has('floor')]).toEqual(['left', true])
    expect(boxesMeet(names.get('floor')!.box, names.get('shelf')!.box)).toBe(false)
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

describe('the title of a zone that no place takes by every rule', () => {
  const sheets = (at: (x: number, y: number) => string | null): Partial<NameStage> => ({ sheets: { at, of: () => 'shop' } })
  const OVEN = beside(place('corner'), 1)
  const OVER = place('above')
  /** What leaves nothing free but the place over the corner of the zone, and so much beside it. */
  const allBut = (beside = 0): Box[] => {
    const [west, east] = [OVER.x - 4 - beside, OVER.x + OVER.width + 4 + beside]
    return [box(0, 0, west, 800), box(east, 0, 1000 - east, 800), box(0, 300, 1000, 500), box(west, 0, east - west, OVER.y - 70)]
  }

  it('lies with its edge over the sheet of another layer, and with no more of itself', () => {
    const on = (share: number) => laid(among([OVEN], [], { before: allBut(), ...sheets((x) => (x < OVER.x + OVER.width * share ? 'yard' : 'shop')) })).get('floor')
    expect(on(0)?.place).toBe('above')
    expect(on(TITLE_ON_SHEET)?.place).toBe('above')
    expect(on(TITLE_ON_SHEET * 2)).toBeUndefined()
  })

  it('lies on a shape of its zone only where no other place is free, one right beside such a shape too', () => {
    // A tray lies on the nearest of its places, and a rail runs over the whole row of them.
    const tray = solid('tray', box(OVER.x + 10, OVER.y + 8, 20, 30))
    const rail = solid('rail', box(OVER.x - 4, OVER.y - 13, 200, 10))
    const on = (wide: number) => laid(among([OVEN, tray, rail], ['oven', 'tray', 'rail'], { before: [box(0, 0, OVER.x - 4, 800), box(OVER.x + wide, 0, 1000, 800), box(0, 300, 1000, 500), box(0, 0, 1000, OVER.y - 14)] })).get('floor')!
    expect(boxesMeet(on(170).box, tray.box)).toBe(false)
    expect(boxesMeet(on(TITLE.width + 4).box, tray.box)).toBe(true)
  })

  it('lies over the sheet that hides its zone only where no shape outside the zone is nearer to it', () => {
    // The one free place is a line away from the zone, and a till stands over it.
    const far = placesRound(TITLE).reduce((a, b) => (b.box.y < a.box.y ? b : a)).box
    const till = solid('till', box(far.x, far.y - 50, far.width, 42))
    const before = [box(0, 0, far.x - 4, 800), box(far.x + far.width + 4, 0, 1000, 800), box(0, far.y + far.height + 4, 1000, 800), box(0, 0, 1000, far.y - 8)]
    const on = (shapes: NameStage['shapes'], sheet: string, inside: string[] = []) => laid(among([OVEN, ...shapes], inside, { before, ...sheets(() => sheet) })).get('floor')?.box
    expect([on([till], 'shop'), on([], 'yard'), on([till], 'yard', ['till'])]).toEqual([far, far, far])
    expect(on([till], 'yard')).toBeUndefined()
  })

  it('stands close to the name of a shape outside its zone, and never on it', () => {
    /** A shape over the place, with its name so far beside it. */
    const named = (id: string, x: number) => ({ id, width: 20, height: 16, lies: 'under' as const, shape: box(x, OVER.y - 60, 20, 57) })
    const asks: NameAsk[] = [named('mill', OVER.x - 27), named('till', OVER.x + OVER.width + 7), TITLE]
    const on = among([OVEN, ...asks.slice(0, 2).map(({ id, shape }) => solid(id, shape))], [], { before: allBut(30) })
    const names = laid(on, asks)
    expect([...names.keys()].sort()).toEqual(['floor', 'mill', 'till'])
    const title = names.get('floor')!
    for (const id of ['mill', 'till']) expect(boxesMeet(title.box, names.get(id)!.box)).toBe(false)
    // And there it stays as the next drawing is laid out.
    const again = laid(on, asks.map((ask) => ({ ...ask, was: names.get(ask.id)!.place, wasOut: names.get(ask.id)!.out })))
    expect(again.get('floor')).toEqual(title)
  })

  it('covers the fewest of the words of connectors where they lie on each of the free places round its zone', () => {
    const east = box(OVER.x + OVER.width + 4, OVER.y - 60, 200, 76)
    const open = [box(0, 0, east.x, 800), box(east.x + east.width, 0, 600, 800), box(0, 300, 1000, 500), box(0, 0, 1000, 222)]
    // The words of one connector lie over all of it, those of a second over its west half.
    const words = [box(0, 200, 1000, 97), box(0, 200, east.x + 120, 97)]
    const title = laid(among([OVEN], [], { before: open, words })).get('floor')
    expect(title?.box.x).toBeGreaterThanOrEqual(east.x + 120)
  })

  it('has the place of the title of another zone where that one finds another', () => {
    // The corner of the yard is the one free place of the floor; over its corner the yard has one more.
    const yard = box(OVER.x - 4, OVER.y - 3, 90, 20)
    const YARD: NameAsk = { id: 'yard', width: OVER.width, height: 16, lies: 'corner', shape: yard, corners: cornersOf(yard) }
    const before = [box(0, 0, OVER.x - 40, 800), box(OVER.x + OVER.width + 4, 0, 1000, 800), box(0, 300, 1000, 500), box(0, 0, 1000, OVER.y - 26)]
    const on = among([OVEN], [], { before })
    expect(laid(on, [YARD]).get('yard')?.box).toEqual(OVER)
    const both = laid(on, [YARD, TITLE])
    expect([...both.keys()].sort()).toEqual(['floor', 'yard'])
    expect(boxesMeet(both.get('yard')!.box, both.get('floor')!.box)).toBe(false)
    // While a shape is pointed at, no title moves for another.
    const held = layOutNames([{ ...YARD, was: 'corner', home: 'corner' }, TITLE], on, { goHome: true }).names
    expect(held.get('yard')?.box).toEqual(OVER)
  })

  describe('beside a shape that is drawn without its name', () => {
    // The oven stands at the south edge of the floor, and its name has room under it alone: there the title stands.
    const oven = box(470, 376, 60, 40)
    const NAME: NameAsk = { id: 'oven', width: 60, height: 16, lies: 'under', shape: oven }
    const south = placesRound(TITLE).find(({ box: at }) => at.y > 420 && Math.abs(at.x - 470) < 12)!
    const stood: NameAsk = { ...TITLE, was: south.place, wasOut: south.out }
    /** What leaves free the room under the oven, and, with `corner`, the corner of the floor, where a tray of its own stands. */
    const on = (corner: boolean) => {
      const around = [box(0, 0, 1000, 290), box(0, 290, 398, 510), box(602, 290, 398, 510), box(398, 450, 204, 350), box(398, 324, 64, 126), box(538, 324, 64, 126), box(462, 324, 76, 50), box(470, 290, 132, 34), ...(corner ? [] : [box(398, 290, 204, 34)])]
      return among([solid('oven', oven), solid('tray', box(464, 304, 20, 16))], ['oven', 'tray'], { before: around })
    }

    it('makes room for that name and stands elsewhere at its zone, at one of its shapes too', () => {
      const names = laid(on(true), [stood, NAME])
      expect(names.get('oven')?.place).toBe('under')
      expect(names.get('floor')?.box).toEqual(place('corner'))
    })

    it('moves for it as the view first rests, and not while something is in a hand', () => {
      const held = (title: NameAsk) => layOutNames([title, NAME], on(true), { goHome: true }).names
      expect(held(stood).has('oven')).toBe(true)
      const kept = held({ ...stood, home: south.place, homeOut: south.out })
      expect(kept.has('oven')).toBe(false)
      expect(kept.get('floor')?.box).toEqual(south.box)
    })

    it('goes from there where that name has no room all the same', () => {
      const wide = { ...NAME, width: 90 }
      const names = laid(on(true), [stood, wide])
      expect(names.has('oven')).toBe(false)
      expect(names.get('floor')?.box).toEqual(place('corner'))
    })

    it('stays where its zone has no other place for it', () => {
      const names = laid(on(false), [stood, NAME])
      expect(names.has('oven')).toBe(false)
      expect(names.get('floor')?.box).toEqual(south.box)
      // A shape with no name of its own does not ask for the place.
      expect(laid(on(true), [stood]).get('floor')?.box).toEqual(south.box)
    })
  })

  it('stands a line further out where its own zone is the nearest, and nowhere near another', () => {
    const [north, far] = [box(0, 284, 1000, 516), OVER.y - OVER.height]
    const on = among([OVEN], [], { before: [north, box(0, 0, OVER.x - 16, 800), box(OVER.x + OVER.width + 16, 0, 1000, 800), box(0, 0, 1000, far - 40)] })
    const title = laid(on).get('floor')!
    expect(title.out).toBeGreaterThan(0)
    expect(title.box.y + title.box.height).toBeLessThan(284)
    const beyond = box(OVER.x - 40, far - 60, 200, 50)
    expect(laid(on, [TITLE, { id: 'yard', width: 60, height: 16, lies: 'corner', shape: beyond, corners: cornersOf(beyond) }]).has('floor')).toBe(false)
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
