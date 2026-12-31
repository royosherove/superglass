import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import type { Box } from '../factory/plateLayout'
import {
  boxesMeet,
  boxMeetsDisc,
  boxMeetsQuad,
  choiceSeen,
  flatPixels,
  forcedNames,
  isSmall,
  layOutNames,
  lensPixels,
  lineWidth,
  NAME_AIR,
  NAME_CLEAR,
  NAME_FLOOR,
  NAME_MEASURE,
  NAME_STACK,
  NO_CHOICE,
  nameBlock,
  nameFloor,
  nameOrder,
  rankAtRest,
  rankedBy,
  namePlaces,
  NAMES_MOST,
  namesInHand,
  overlapArea,
  ownSize,
  readableSize,
  seenAcross,
  whoseLine,
  wordsOnTwoLines,
} from './nameRules'
import type { ChoiceKept, NameAsk, NameLayout, NamePlace, NameRank, NameSpot, NameStage, PlacesKept } from './nameRules'
import { walledIn } from './testkit'

const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height })
const FRAME = { width: 932, height: 614 }
const stage = (given: Partial<NameStage> = {}): NameStage => ({ frame: FRAME, before: [], signs: [], tabs: [], lines: [], shapes: [], ...given })
/** A name of 48 x 19 px for a shape of 24 x 24 px at (x, y). */
const ask = (id: string, x: number, y: number, more: Partial<NameAsk> = {}): NameAsk => ({ id, width: 48, height: 19, lies: 'under', shape: box(x, y, 24, 24), ...more })
const shapesOf = (asks: readonly NameAsk[]): Array<{ id: string; box: Box }> => asks.map((entry) => ({ id: entry.id, box: entry.shape }))

describe('the size of a name on screen', () => {
  it('is the size it is drawn at times the pixels a unit, under a parallel camera', () => {
    // What the readers measured on main: 17 at 21.18% is 3.60 px, 15 at 134.22% is 20.13.
    expect(ownSize(17, { facing: flatPixels(0.2118), seen: flatPixels(0.2118) })).toBeCloseTo(3.6, 2)
    expect(ownSize(15, { facing: flatPixels(1.3422), seen: flatPixels(1.3422) })).toBeCloseTo(20.13, 2)
    // The stage's content is scaled while a diagram opens: the name with it.
    expect(flatPixels(0.5, 0.5)).toBe(0.25)
  })

  it('is the stage’s height over twice the depth times the tangent of half the angle, under a lens', () => {
    // A lens of 35 degrees at 6,648 units on a stage 614 px tall: 0.1465 px a unit.
    expect(lensPixels(614, 6648, 35)).toBeCloseTo(0.1465, 4)
    expect(17 * lensPixels(614, 6648, 35)).toBeCloseTo(2.49, 2)
  })

  it('measures a lying line across itself as it is seen: flat it is the zoom, at an angle it is squashed', () => {
    expect(seenAcross({ x: 0.2118, y: 0 }, { x: 0, y: -0.2118 })).toBeCloseTo(0.2118, 10)
    // Seen from 45 degrees round and 41 degrees up, one unit east and one unit north land slanted on screen.
    const sin = Math.sin((41 * Math.PI) / 180)
    const across = seenAcross({ x: Math.SQRT1_2, y: Math.SQRT1_2 * sin }, { x: Math.SQRT1_2, y: -Math.SQRT1_2 * sin })
    expect(across).toBeLessThan(1)
    expect(across).toBeCloseTo(sin / Math.hypot(Math.SQRT1_2, Math.SQRT1_2 * sin), 10)
    expect(seenAcross({ x: 0, y: 0 }, { x: 1, y: 1 })).toBe(0)
  })

  it('takes the floor of the height that is seen, and either measure by the one constant', () => {
    expect(NAME_MEASURE).toBe('seen')
    // Basic's small example as it opens in 3D at 1280 x 720 (90.14%): its three names of 15, as the readers
    // measured them facing the screen and across their lines.
    const tiny = [
      { facing: 12.15, seen: 7.26 },
      { facing: 13.33, seen: 7.96 },
      { facing: 15.29, seen: 8.52 },
    ]
    for (const name of tiny) {
      const scale = { facing: name.facing / 15, seen: name.seen / 15 }
      expect(isSmall(ownSize(15, scale, 'facing'), 15)).toBe(false)
      expect(isSmall(ownSize(15, scale, 'seen'), 15)).toBe(true)
      expect(isSmall(ownSize(15, scale), 15)).toBe(true)
    }
  })
})

describe('the floor of a name', () => {
  it('is 11 px, or the size the name is drawn at when that is smaller', () => {
    expect(NAME_FLOOR).toBe(11)
    for (const size of [13, 15, 17, 20, 25.5]) expect(nameFloor(size)).toBe(11)
    expect(nameFloor(8)).toBe(8)
    // A name of 15 shrunk to 0.6 on its face is drawn at 9.
    expect(nameFloor(15 * 0.6)).toBe(9)
    expect(readableSize(9)).toBe(9)
    expect(readableSize(17)).toBe(11)
  })

  it('is reached flat at 64.7% for a font of 17, 73.3% for 15, 84.6% for 13 and 55% for 20', () => {
    const cases: Array<[number, number]> = [
      [17, 0.647],
      [15, 0.7333],
      [13, 0.8462],
      [20, 0.55],
    ]
    for (const [font, zoom] of cases) {
      const at = (z: number): boolean => isSmall(ownSize(font, { facing: z, seen: z }), font)
      expect(at(zoom - 0.002)).toBe(true)
      expect(at(zoom + 0.002)).toBe(false)
    }
  })

  it('leaves every name alone from 100% up: a name set to 8 and a face name shrunk to 0.6 are not small there', () => {
    for (const drawnAt of [8, 9, 11, 15, 17]) {
      for (const zoom of [1, 0.9999999, 1.0000001, 1.34, 4]) expect(isSmall(ownSize(drawnAt, { facing: zoom, seen: zoom }), drawnAt)).toBe(false)
    }
    // Under 100% the shrunk name is small, and its readable name is 9 px, never larger.
    expect(isSmall(ownSize(9, { facing: 0.9, seen: 0.9 }), 9)).toBe(true)
    expect(readableSize(9)).toBe(9)
  })

  it('does not flutter at the edge while the camera moves: small only a quarter under, back only a quarter over', () => {
    expect(isSmall(10.9, 17)).toBe(true)
    expect(isSmall(10.9, 17, { was: false })).toBe(false)
    expect(isSmall(10.7, 17, { was: false })).toBe(true)
    expect(isSmall(11.1, 17)).toBe(false)
    expect(isSmall(11.1, 17, { was: true })).toBe(true)
    expect(isSmall(11.3, 17, { was: true })).toBe(false)
  })

  it('measures a name’s lines by the label font’s own advances, and a block with its rim on whole pixels', () => {
    const wide = lineWidth('Lead agent', 11, 'regular')
    expect(wide).toBeGreaterThan(30)
    expect(wide).toBeLessThan(60)
    expect(lineWidth('Lead agent', 22, 'regular')).toBeCloseTo(wide * 2, 8)
    expect(nameBlock([wide], 11)).toEqual({ width: Math.ceil(wide + 2), height: Math.ceil(11 * 1.2 + 2) })
    expect(nameBlock([10, 40.2], 11)).toEqual({ width: 43, height: Math.ceil(2 * 11 * 1.2 + 2) })
  })
})

describe('the order of the names', () => {
  const plain = (id: string, more: Partial<NameRank> = {}): NameRank => ({ id, pointed: false, selected: false, lit: false, sign: null, ends: false, zone: false, degree: 1, area: 100, index: 0, ...more })
  const ids = (shapes: readonly NameRank[], beats: string | null = null): string[] => nameOrder(shapes, beats).map((shape) => shape.id)

  it('puts the shape pointed at first, then the selected, then the lit', () => {
    expect(ids([plain('a'), plain('lit', { lit: true }), plain('selected', { selected: true }), plain('pointed', { pointed: true })])).toEqual(['pointed', 'selected', 'lit', 'a'])
  })

  it('puts a sign before the ends of the line: the one that beats, then holds work up, then waits, each by its count', () => {
    const shapes = [
      plain('end', { ends: true }),
      plain('waits-9', { sign: { holds: false, count: 9 } }),
      plain('holds-2', { sign: { holds: true, count: 2 } }),
      plain('holds-7', { sign: { holds: true, count: 7 } }),
      plain('beats', { sign: { holds: true, count: 1 } }),
      plain('waits-30', { sign: { holds: false, count: 30 } }),
    ]
    expect(ids(shapes, 'beats')).toEqual(['beats', 'holds-7', 'holds-2', 'waits-30', 'waits-9', 'end'])
  })

  it('puts where work comes in or goes out before the busy shapes, those before the zones, those before the rest', () => {
    const shapes = [
      plain('rest', { degree: 4, area: 900 }),
      plain('zone-small', { zone: true, degree: 0, area: 5000 }),
      plain('zone-large', { zone: true, degree: 0, area: 90000 }),
      plain('busy-5', { degree: 5 }),
      plain('busy-8', { degree: 8 }),
      plain('end', { ends: true, degree: 1 }),
    ]
    expect(ids(shapes)).toEqual(['end', 'busy-8', 'busy-5', 'zone-large', 'zone-small', 'rest'])
  })

  it('orders the rest by connectors, then by footprint, then by their place in the document', () => {
    const shapes = [
      plain('late', { degree: 2, area: 100, index: 7 }),
      plain('early', { degree: 2, area: 100, index: 3 }),
      plain('large', { degree: 2, area: 400, index: 9 }),
      plain('tied', { degree: 4, area: 50, index: 8 }),
    ]
    expect(ids(shapes)).toEqual(['tied', 'large', 'early', 'late'])
  })

  it('has six selected shapes in hand, and none of seven', () => {
    const six = Array.from({ length: 6 }, (_, index) => plain(`s${index}`, { selected: true }))
    expect([...namesInHand([...six, plain('other')])].sort()).toEqual(['s0', 's1', 's2', 's3', 's4', 's5'])
    const seven = [...six, plain('s6', { selected: true })]
    expect(namesInHand([...seven, plain('other')]).size).toBe(0)
    // Past six they go first in the order all the same.
    expect(ids([plain('other'), ...seven]).slice(0, 7)).toEqual(['s0', 's1', 's2', 's3', 's4', 's5', 's6'])
  })

  it('has six lit shapes in hand and none of seven; the shape pointed at and the one whose sign beats always', () => {
    const lit = Array.from({ length: 7 }, (_, index) => plain(`l${index}`, { lit: true }))
    expect(namesInHand(lit.slice(0, 6)).size).toBe(6)
    expect(namesInHand(lit).size).toBe(0)
    // Seven shapes wear a sign: past six they are not in hand, but the one whose sign beats is.
    const signed = Array.from({ length: 6 }, (_, index) => plain(`holds${index}`, { sign: { holds: true, count: 9 + index } }))
    const hand = namesInHand([...lit, plain('pointed', { pointed: true }), plain('beats', { sign: { holds: true, count: 3 } }), ...signed], 'beats')
    expect([...hand].sort()).toEqual(['beats', 'pointed'])
  })
})

describe('the places of a name', () => {
  it('tries under, over, right and left for a name that lies under its shape, each 3 px clear of the shape', () => {
    const places = namePlaces(ask('a', 100, 100))
    expect(places.map((entry) => entry.place)).toEqual(['under', 'over', 'right', 'left'])
    expect(places[0].box).toEqual(box(88, 124 + NAME_CLEAR, 48, 19))
    expect(places[1].box).toEqual(box(88, 100 - NAME_CLEAR - 19, 48, 19))
    expect(places[2].box).toEqual(box(124 + NAME_CLEAR, 103, 48, 19))
    expect(places[3].box).toEqual(box(100 - NAME_CLEAR - 48, 103, 48, 19))
  })

  it('has its top where today’s name has its top, and never nearer its shape than 3 px', () => {
    expect(namePlaces(ask('a', 100, 100, { top: 131 }))[0].box.y).toBe(131)
    expect(namePlaces(ask('a', 100, 100, { top: 120 }))[0].box.y).toBe(127)
  })

  it('begins outside the ring round a lit shape at every place beside the shape, and where it always did with no ring', () => {
    const lit = namePlaces(ask('a', 100, 100, { clear: 15.6 }))
    expect(lit.map((entry) => entry.place)).toEqual(['under', 'over', 'right', 'left'])
    expect(lit[0].box).toEqual(box(88, 140, 48, 19))
    expect(lit[1].box).toEqual(box(88, 65, 48, 19))
    expect(lit[2].box).toEqual(box(140, 103, 48, 19))
    expect(lit[3].box).toEqual(box(36, 103, 48, 19))
    // Today’s name stands further out than the ring already: there.
    expect(namePlaces(ask('a', 100, 100, { top: 150, clear: 15.6 }))[0].box.y).toBe(150)
    // No ring, or one that is only beginning: the 3 px every name keeps, to the pixel.
    for (const clear of [undefined, 0, 2]) expect(namePlaces(ask('a', 100, 100, { clear })), String(clear)).toEqual(namePlaces(ask('a', 100, 100)))
    // On its shape’s face a name is inside the ring: it stays.
    const face = ask('a', 100, 100, { lies: 'face', shape: box(100, 100, 80, 40) })
    expect(namePlaces({ ...face, clear: 15.6 })[0]).toEqual(namePlaces(face)[0])
  })

  it('tries the face first for a name on a face, while it fits inside its shape’s box', () => {
    const wide = ask('a', 100, 100, { lies: 'face', shape: box(100, 100, 80, 40) })
    expect(namePlaces(wide).map((entry) => entry.place)).toEqual(['face', 'under', 'over', 'right', 'left'])
    expect(namePlaces(wide)[0].box).toEqual(box(116, 111, 48, 19))
    expect(namePlaces(ask('a', 100, 100, { lies: 'face' })).map((entry) => entry.place)).toEqual(['under', 'over', 'right', 'left'])
  })

  it('tries a zone’s own corner, just above it, inside the north-east corner and just under the south-west corner', () => {
    const corners = [
      { x: 200, y: 100 },
      { x: 500, y: 100 },
      { x: 500, y: 300 },
      { x: 200, y: 300 },
    ]
    const places = namePlaces(ask('z', 200, 100, { lies: 'corner', shape: box(200, 100, 300, 200), corners }))
    expect(places.map((entry) => entry.place)).toEqual(['corner', 'above', 'north-east', 'south-west'])
    expect(places[0].box).toEqual(box(204, 103, 48, 19))
    expect(places[1].box).toEqual(box(176, 78, 48, 19))
    expect(places[2].box).toEqual(box(448, 103, 48, 19))
    expect(places[3].box).toEqual(box(204, 303, 48, 19))
  })

  it('tries over first where today’s name stands up over its shape', () => {
    expect(namePlaces(ask('a', 100, 100, { upright: true })).map((entry) => entry.place)).toEqual(['over', 'under', 'right', 'left'])
  })

  it('leaves the south to a sign: over, right, left, under', () => {
    expect(namePlaces(ask('a', 100, 100, { sign: true })).map((entry) => entry.place)).toEqual(['over', 'right', 'left', 'under'])
  })

  it('never stands under a shape that wears a line, unless the stack is tried', () => {
    const wearer = ask('a', 100, 100, { line: { width: 70, height: 18 } })
    expect(namePlaces(wearer).map((entry) => entry.place)).toEqual(['over', 'right', 'left'])
    expect(namePlaces(wearer, true).map((entry) => entry.place)).toEqual(['under', 'over', 'right', 'left'])
  })

  it('stands on whole pixels', () => {
    for (const entry of namePlaces(ask('a', 100.4, 99.7, { shape: box(100.4, 99.7, 23.3, 24.9) }))) {
      expect(Number.isInteger(entry.box.x)).toBe(true)
      expect(Number.isInteger(entry.box.y)).toBe(true)
    }
  })
})

describe('boxes, discs and tabs', () => {
  it('knows when two boxes are nearer than the air between them', () => {
    expect(boxesMeet(box(0, 0, 10, 10), box(11, 0, 10, 10))).toBe(false)
    expect(boxesMeet(box(0, 0, 10, 10), box(11, 0, 10, 10), NAME_AIR)).toBe(true)
    expect(boxesMeet(box(0, 0, 10, 10), box(12, 0, 10, 10), NAME_AIR)).toBe(false)
    expect(overlapArea(box(0, 0, 10, 10), box(5, 5, 10, 10))).toBe(25)
    expect(overlapArea(box(0, 0, 10, 10), box(10, 0, 10, 10))).toBe(0)
  })

  it('keeps a box off a disc by its rim, not by the square round it', () => {
    // The corner of the square round the disc is free; the disc itself is not.
    expect(boxMeetsDisc(box(8, 8, 10, 10), 0, 0, 10)).toBe(false)
    expect(boxMeetsDisc(box(6, 6, 10, 10), 0, 0, 10)).toBe(true)
    expect(boxMeetsDisc(box(11, -5, 10, 10), 0, 0, 10)).toBe(false)
    expect(boxMeetsDisc(box(11, -5, 10, 10), 0, 0, 10, NAME_AIR)).toBe(true)
  })

  it('keeps a box off a slanted tab, and not off the box round the tab', () => {
    // A long thin tab from (0, 0) to (100, 50), 10 px thick.
    const tab = [
      { x: 0, y: 0 },
      { x: 100, y: 50 },
      { x: 96, y: 59 },
      { x: -4, y: 9 },
    ]
    expect(boxMeetsQuad(box(40, 20, 20, 10), tab)).toBe(true)
    expect(boxMeetsQuad(box(60, 0, 20, 10), tab)).toBe(false)
    expect(boxMeetsQuad(box(0, 40, 20, 10), tab)).toBe(false)
    expect(boxMeetsQuad(box(200, 200, 20, 10), tab)).toBe(false)
  })
})

describe('who shows and where', () => {
  it('gives a lone name its first place', () => {
    const asks = [ask('a', 100, 100)]
    const layout = layOutNames(asks, stage({ shapes: shapesOf(asks) }))
    expect(layout.names.get('a')).toMatchObject({ place: 'under', hand: false, near: true, forced: false, line: null })
  })

  it('keeps a name whole inside the frame', () => {
    const asks = [ask('a', 2, 590)]
    const layout = layOutNames(asks, stage({ shapes: shapesOf(asks) }))
    // Under is out of the frame at the bottom, left at the left: over is cut at the left too, right is free.
    expect(layout.names.get('a')?.place).toBe('right')
  })

  it('lets no name lie on a name placed before it, with 2 px of air', () => {
    const asks = [ask('a', 100, 100), ask('b', 130, 100)]
    const layout = layOutNames(asks, stage({ shapes: shapesOf(asks) }))
    const a = layout.names.get('a')
    const b = layout.names.get('b')
    expect(a?.place).toBe('under')
    expect(b).toBeDefined()
    expect(boxesMeet(a!.box, b!.box, NAME_AIR)).toBe(false)
  })

  it('shows a name only where its middle is nearest its own shape', () => {
    // Under "a" stands another shape, nearer to that place than "a" is; so does one over it. Right is free.
    const asks = [ask('a', 100, 100)]
    const shapes = [...shapesOf(asks), { id: 'below', box: box(100, 132, 24, 24) }, { id: 'above', box: box(100, 68, 24, 24) }]
    const layout = layOutNames(asks, stage({ shapes }))
    expect(layout.names.get('a')?.place).toBe('right')
    expect(layout.names.get('a')?.near).toBe(true)
    // With neighbours on every side the name does not show: a name that reads as its neighbour's says the wrong thing.
    const crowded = [...shapes, { id: 'east', box: box(140, 100, 24, 24) }, { id: 'west', box: box(60, 100, 24, 24) }]
    expect(layOutNames(asks, stage({ shapes: crowded })).names.has('a')).toBe(false)
  })

  it('does not ask a zone’s title whose shape it is nearest, and does not count a zone among the shapes', () => {
    const corners = [
      { x: 200, y: 100 },
      { x: 500, y: 100 },
      { x: 500, y: 300 },
      { x: 200, y: 300 },
    ]
    const asks = [ask('z', 200, 100, { lies: 'corner', shape: box(200, 100, 300, 200), corners })]
    // A shape far from the corner, inside the zone: the title is nearer its own corner than the zone's middle.
    const layout = layOutNames(asks, stage({ shapes: [{ id: 'inside', box: box(300, 110, 24, 24) }] }))
    expect(layout.names.get('z')).toMatchObject({ place: 'corner', near: true })
  })

  it('lets one name cover no more than a third of another shape’s picture', () => {
    // The neighbour to the right is 30 x 19: a name beside "a" would cover most of it; under is taken by the frame.
    const asks = [ask('a', 100, 590, { width: 30 })]
    const neighbour = { id: 'n', box: box(128, 592, 30, 19) }
    const layout = layOutNames(asks, stage({ shapes: [...shapesOf(asks), neighbour] }))
    const put = layout.names.get('a')
    expect(put?.place).not.toBe('right')
    if (put) expect(overlapArea(put.box, neighbour.box) / (30 * 19)).toBeLessThanOrEqual(1 / 3)
  })

  it('leaves no shape with more than a third of its picture under names that are not its own, all together', () => {
    // "big" is 60 x 60 (3600 px²). Two names would each cover a quarter of it: the second gives way.
    const big = { id: 'big', box: box(200, 200, 60, 60) }
    const first = ask('a', 166, 176, { width: 44, height: 44, shape: box(166, 176, 24, 24) })
    const second = ask('b', 270, 176, { width: 44, height: 44, shape: box(270, 176, 24, 24) })
    const alone = layOutNames([second], stage({ shapes: [big, ...shapesOf([second])] }))
    const both = layOutNames([first, second], stage({ shapes: [big, ...shapesOf([first, second])] }))
    const share = (layout: ReturnType<typeof layOutNames>): number => (layout.cover.get('big') ?? 0) / 3600
    expect(share(both)).toBeLessThanOrEqual(1 / 3)
    // What "b" may do alone it may not do after "a" has taken its share of the same shape.
    const putAlone = alone.names.get('b')
    const putBoth = both.names.get('b')
    if (putAlone && overlapArea(putAlone.box, big.box) > 0 && (both.cover.get('big') ?? 0) > 0) expect(putBoth?.place).not.toBe(putAlone.place)
  })

  /** This many shapes in rows of 25, on a stage that has room for the name of each. */
  const namesInRows = (count: number): { asks: NameAsk[]; on: ReturnType<typeof stage> } => {
    const asks: NameAsk[] = []
    for (let at = 0; at < count; at++) asks.push(ask(`n${at}`, 20 + (at % 25) * 60, 20 + Math.floor(at / 25) * 58))
    return { asks, on: stage({ frame: { width: 1600, height: 40 + Math.ceil(count / 25) * 58 }, shapes: shapesOf(asks) }) }
  }

  it('shows no more names than its bound, the last of the order going first, and every name in hand', () => {
    const count = 401
    const bound = NAMES_MOST
    const { asks, on } = namesInRows(count)
    const last = `n${count - 1}`
    const layout = layOutNames(asks, on)
    expect(layout.names.size).toBe(bound)
    expect(layout.names.has('n0')).toBe(true)
    expect(layout.names.has(last)).toBe(false)
    expect(layout.why.get(last)).toBe(`more than ${bound} names`)
    const withHand = asks.map((entry, index) => (index === asks.length - 1 ? { ...entry, hand: true } : entry))
    const second = layOutNames(withHand, on)
    expect(second.names.get(last)?.hand).toBe(true)
    expect(second.names.size).toBe(bound + 1)
  })

  it('names every shape of a drawing of 150 shapes where each name has room: none waits for a zoom', () => {
    const asks: NameAsk[] = []
    for (let row = 0; row < 10; row++) for (let column = 0; column < 15; column++) asks.push(ask(`n${row}-${column}`, 20 + column * 60, 20 + row * 58))
    const layout = layOutNames(asks, stage({ shapes: shapesOf(asks) }))
    expect([...layout.why.values()]).toEqual([])
    expect(layout.names.size).toBe(150)
  })

  it('keeps a name off a sign’s disc and off its text, its own shape’s and its neighbour’s', () => {
    const asks = [ask('a', 100, 100, { sign: true })]
    // The sign of "a" stands at its south corner with its text east of it; a neighbour's sign stands over "a".
    const signs = [
      { x: 112, y: 128, reach: 9, text: box(124, 122, 30, 13) },
      { x: 112, y: 86, reach: 9, text: null },
    ]
    const layout = layOutNames(asks, stage({ shapes: shapesOf(asks), signs }))
    const put = layout.names.get('a')
    // Over is the neighbour's disc, right is within 2 px of the text, under is the sign's own corner.
    expect(put?.place).toBe('left')
    for (const sign of signs) {
      expect(boxMeetsDisc(put!.box, sign.x, sign.y, sign.reach, NAME_AIR)).toBe(false)
      if (sign.text) expect(boxesMeet(put!.box, sign.text, NAME_AIR)).toBe(false)
    }
  })

  it('keeps a name off the caption, a plate, the bars and a layer’s tab', () => {
    const asks = [ask('a', 100, 100)]
    const under = namePlaces(asks[0])[0].box
    expect(layOutNames(asks, stage({ shapes: shapesOf(asks), before: [box(under.x + 10, under.y + 5, 200, 40)] })).names.get('a')?.place).toBe('over')
    const tab = [
      { x: under.x - 10, y: under.y + 4 },
      { x: under.x + 80, y: under.y + 4 },
      { x: under.x + 80, y: under.y + 16 },
      { x: under.x - 10, y: under.y + 16 },
    ]
    expect(layOutNames(asks, stage({ shapes: shapesOf(asks), tabs: [tab] })).names.get('a')?.place).toBe('over')
  })

  it('keeps an ordinary name off every line under a shape; a line gives way to no ordinary name', () => {
    const asks = [ask('a', 100, 100)]
    const under = namePlaces(asks[0])[0].box
    const layout = layOutNames(asks, stage({ shapes: shapesOf(asks), lines: [{ id: 'other', box: box(under.x, under.y + 2, 70, 18) }] }))
    expect(layout.names.get('a')?.place).toBe('over')
  })

  it('keeps the place a name has while that place is free, and lets it go when it is not', () => {
    const asks = [ask('a', 100, 100, { was: 'right' })]
    expect(layOutNames(asks, stage({ shapes: shapesOf(asks) })).names.get('a')?.place).toBe('right')
    const taken = namePlaces(asks[0]).find((entry) => entry.place === 'right')!.box
    expect(layOutNames(asks, stage({ shapes: shapesOf(asks), before: [taken] })).names.get('a')?.place).toBe('under')
  })

  it('lets a name that shows keep its place before a name that does not show takes it, whatever the order', () => {
    // "b" comes first in the order and would take the place between the two; "a" shows there already.
    const a = ask('a', 100, 100, { was: 'right' })
    const b = ask('b', 180, 100, { width: 50 })
    const fresh = layOutNames([b, { ...a, was: null }], stage({ shapes: shapesOf([a, b]) }))
    expect(fresh.names.get('b')?.place).toBe('under')
    const kept = layOutNames([b, a], stage({ shapes: shapesOf([a, b]) }))
    expect(kept.names.get('a')?.place).toBe('right')
  })
})

describe('a name that a name in hand pushed aside', () => {
  // The camera stands as it stood at the last rest with nothing in hand: what has changed since is a hand.
  const sameView = { goHome: true }

  it('goes back to the place it had when nothing was in hand, as soon as that place is free again', () => {
    const a = ask('a', 100, 100)
    const shapes = shapesOf([a])
    // Pushed from under its shape to over it while something else was in hand: it has "over", its home is "under".
    const pushed = { ...a, was: 'over' as const, home: 'under' as const }
    expect(layOutNames([pushed], stage({ shapes }), sameView).names.get('a')?.place).toBe('under')
    // While its home is still taken it keeps the place it has.
    const under = namePlaces(a)[0].box
    expect(layOutNames([pushed], stage({ shapes, before: [under] }), sameView).names.get('a')?.place).toBe('over')
    // While the camera moves no name changes place, not even to go back.
    expect(layOutNames([pushed], stage({ shapes }), { moving: true, goHome: true }).names.get('a')?.place).toBe('over')
  })

  it('does not come back while the camera moves when it does not show, and comes back at rest', () => {
    const a = ask('a', 100, 100, { was: null, home: 'under' })
    const shapes = shapesOf([a])
    expect(layOutNames([a], stage({ shapes }), { moving: true, goHome: true }).names.has('a')).toBe(false)
    expect(layOutNames([a], stage({ shapes }), sameView).names.get('a')?.place).toBe('under')
  })

  it('stands where it stood before the pointer came when its own shape is then pointed at', () => {
    // The pointer pushed it from under to over on its way; now its own shape is pointed at: under again.
    const a = ask('a', 100, 100, { hand: true, was: 'over', home: 'under' })
    expect(layOutNames([a], stage({ shapes: shapesOf([a]) }), sameView).names.get('a')?.place).toBe('under')
    // With no home (it did not show at rest) it stays where it is.
    expect(layOutNames([{ ...a, home: null }], stage({ shapes: shapesOf([a]) }), sameView).names.get('a')?.place).toBe('over')
  })
})

describe('at the rest after a camera move (section 5)', () => {
  it('a name that shows keeps the place it has while that place is free, whatever place it had at an earlier rest', () => {
    // It stood under its shape at the last rest with nothing in hand; the camera turned, it went and came again
    // over its shape. The camera rests elsewhere now: "under" is the place of another view.
    const a = ask('a', 100, 100, { was: 'over', home: 'under' })
    const shapes = shapesOf([a])
    expect(layOutNames([a], stage({ shapes })).names.get('a')?.place).toBe('over')
    expect(layOutNames([a], stage({ shapes }), { goHome: false }).names.get('a')?.place).toBe('over')
    // In both layouts of a drawing.
    const first = layOutNames([a], stage({ shapes }), { phase: 'first' })
    expect(layOutNames([a], stage({ shapes }), { phase: 'second', from: first }).names.get('a')?.place).toBe('over')
    // Where the place it has is taken it comes by the order, as every name that does not show.
    const over = namePlaces(a).find((entry) => entry.place === 'over')!.box
    expect(layOutNames([a], stage({ shapes, before: [over] })).names.get('a')?.place).toBe('under')
  })

  it('a name in hand begins from the place it has, not from the place of an earlier rest', () => {
    const a = ask('a', 100, 100, { hand: true, was: 'over', home: 'under' })
    expect(layOutNames([a], stage({ shapes: shapesOf([a]) })).names.get('a')?.place).toBe('over')
  })

  it('a name that does not show comes by the order, not at the place of an earlier rest', () => {
    // Its first place by the order is under its shape; at the earlier rest it stood to the right.
    const a = ask('a', 100, 100, { was: null, home: 'right' })
    expect(layOutNames([a], stage({ shapes: shapesOf([a]) })).names.get('a')?.place).toBe('under')
    expect(layOutNames([a], stage({ shapes: shapesOf([a]) }), { goHome: true }).names.get('a')?.place).toBe('right')
  })
})

describe('the order that the drawing itself gives its names', () => {
  const layer = createDocument('Bakery').layers[0]
  const drawing = (): ArchDocument => {
    const doc = { ...createDocument('Bakery'), layers: [layer] }
    for (const id of ['oven', 'till', 'van', 'guest']) doc.nodes[id] = createNode({ id, kind: 'box', label: id, layerId: layer.id, x: 0, z: 0 })
    doc.edges.a = createEdge({ id: 'a', source: 'till', target: 'van' })
    doc.edges.b = createEdge({ id: 'b', source: 'van', target: 'oven' })
    doc.edges.own = createEdge({ id: 'own', source: 'till', target: 'till' })
    return doc
  }
  const inOrder = (doc: ArchDocument): string[] => {
    const rankOf = rankAtRest(doc)
    return nameOrder(Object.values(doc.nodes).map(rankOf)).map(({ id }) => id)
  }

  it('has the ends of the work first and then the shapes by their connectors, one of a shape to itself counted once', () => {
    const doc = drawing()
    expect(inOrder(doc)).toEqual(['till', 'van', 'oven', 'guest'])
    doc.nodes.guest = { ...doc.nodes.guest, sim: { role: 'sink' } }
    expect(inOrder(doc)).toEqual(['till', 'guest', 'van', 'oven'])
    expect([...rankedBy(doc).degree]).toEqual([['till', 2], ['van', 2], ['oven', 1]])
  })
})

describe('a name of the first layout that a line as drawn lies on (section 4, the order of one drawing, 4)', () => {
  // A shape that wears a line of 64 x 16: its name stands under it, the line hung 6 px under the name.
  const line = { width: 64, height: 16 }
  const a = ask('a', 400, 300, { line })
  const shapes = shapesOf([a])
  const under = namePlaces(a, true)[0].box
  /** Where the lines' own sums hang its line today: on the place its name takes under it. */
  const today = { id: 'a', box: box(380, under.y + 3, 64, 16) }
  /** Another shape's line as it is drawn: Build keeps the lines of selected shapes and hangs one under another. */
  const others = box(under.x + 20, under.y + 4, 64, 16)

  it('an ordinary name gives way to the line and is laid out again with the rest', () => {
    const first = layOutNames([a], stage({ shapes, lines: [today] }), { phase: 'first', stack: true })
    expect(first.names.get('a')?.place).toBe('under')
    expect(overlapArea(first.names.get('a')!.box, others)).toBeGreaterThan(0)
    const second = layOutNames([a], stage({ shapes, lines: [{ id: null, box: others }] }), { phase: 'second', from: first, stack: true })
    const put = second.names.get('a')
    expect(put?.place).toBe('over')
    expect(put?.hand).toBe(false)
    // Its line hangs as the stage has it, not under a name that is no longer there.
    expect(put?.line).toBeNull()
    expect(boxesMeet(put!.box, others, NAME_AIR)).toBe(false)
  })

  it('does not show where no place is free of the lines as drawn', () => {
    // Lines as drawn over the shape, under it and on both sides of it.
    const drawn = namePlaces(a, true).map((entry) => ({ id: null, box: entry.box }))
    const first = layOutNames([a], stage({ shapes, lines: [today] }), { phase: 'first', stack: true })
    const second = layOutNames([a], stage({ shapes, lines: drawn }), { phase: 'second', from: first, stack: true })
    expect(second.names.has('a')).toBe(false)
    expect(second.why.get('a')).toContain('a line')
  })

  it('stays where only the line of its own stack is drawn on its place: that line hangs under it from the next drawing', () => {
    const first = layOutNames([a], stage({ shapes, lines: [today] }), { phase: 'first', stack: true })
    // The lines' layout has not heard of the name yet: the shape's own line is drawn where it hangs today.
    const drawn = [{ id: whoseLine(today.box, [today]), box: today.box }]
    expect(drawn[0].id).toBe('a')
    expect(overlapArea(first.names.get('a')!.box, today.box)).toBeGreaterThan(0)
    const second = layOutNames([a], stage({ shapes, lines: drawn }), { phase: 'second', from: first, stack: true })
    expect(second.names.get('a')?.place).toBe('under')
    expect(second.names.get('a')?.line).toEqual(box(under.x + under.width / 2 - 32, under.y + under.height + NAME_STACK, 64, 16))
    // And once it hangs there (6 px under the name, a line nobody's by its box) the name stays too.
    const hung = [{ id: null, box: second.names.get('a')!.line! }]
    const again = layOutNames([a], stage({ shapes, lines: [today] }), { phase: 'first', stack: true })
    expect(layOutNames([a], stage({ shapes, lines: hung }), { phase: 'second', from: again, stack: true }).names.get('a')?.place).toBe('under')
  })

  it('a name that keeps its place while the camera moves goes when a line as drawn comes to lie on it, and takes no other place', () => {
    const kept = { ...a, was: 'under' as const }
    const first = layOutNames([kept], stage({ shapes, lines: [today] }), { phase: 'first', stack: true, moving: true })
    expect(first.names.get('a')?.place).toBe('under')
    const second = layOutNames([kept], stage({ shapes, lines: [{ id: null, box: others }] }), { phase: 'second', from: first, stack: true, moving: true })
    expect(second.names.has('a')).toBe(false)
    // A line that only comes nearer than 2 px takes no name off the stage while the camera moves: not even where
    // the name's own line hangs under it as it is drawn, a line that is nobody's by its box.
    const near = box(under.x + under.width + 1, under.y, 64, 16)
    const again = layOutNames([kept], stage({ shapes, lines: [today] }), { phase: 'first', stack: true, moving: true })
    const hung = again.names.get('a')!.line!
    const drawn = [
      { id: null, box: near },
      { id: null, box: hung },
    ]
    expect(layOutNames([kept], stage({ shapes, lines: drawn }), { phase: 'second', from: again, stack: true, moving: true }).names.get('a')?.place).toBe('under')
  })

  it('forms the stack in the first layout only: once the lines are drawn no name goes under a shape that wears a line', () => {
    // The second layout, which sees the lines as drawn, does not try "under", whether the shape's own line is
    // known by its box (it hangs as today) or not (it hangs under the name): else the name would come and go with
    // its own line, under in one drawing and gone in the next.
    // The first layout found no room for the stack (another shape's line hangs where this one's would).
    const blocked = stage({ shapes, lines: [today, { id: 'other', box: box(under.x, under.y + under.height + NAME_STACK, 64, 16) }] })
    const first = layOutNames([a], blocked, { phase: 'first', stack: true })
    expect(first.names.get('a')?.place).toBe('over')
    const taken = { ...a, was: 'under' as const, home: 'under' as const }
    for (const own of [{ id: 'a', box: today.box }, { id: null, box: box(under.x + under.width / 2 - 32, under.y + under.height + NAME_STACK, 64, 16) }]) {
      const free = stage({ shapes, lines: [own] })
      const none = layOutNames([taken], free, { phase: 'first', stack: false })
      const second = layOutNames([taken], free, { phase: 'second', from: none, stack: true, goHome: true })
      expect(second.names.get('a')?.place).toBe('over')
    }
  })

  it('says which names the lines as drawn took and from where, and does not try a barred place again', () => {
    const first = layOutNames([a], stage({ shapes, lines: [today] }), { phase: 'first', stack: true })
    const second = layOutNames([a], stage({ shapes, lines: [{ id: null, box: others }] }), { phase: 'second', from: first, stack: true })
    expect([...(second.taken ?? [])]).toEqual([['a', 'under']])
    // The next drawing: the lines have moved off its place (its own line went back up, a kept line gave it room),
    // so "under" looks free again. Barred, the name begins from the place it has: nothing goes back and forth.
    const barred = (...places: NamePlace[]): NameSpot[] => places.map((place) => ({ place, out: 0 }))
    const next = { ...a, was: 'over' as const, home: 'under' as const, barred: barred('under') }
    const again = layOutNames([next], stage({ shapes, lines: [today] }), { phase: 'first', stack: true, goHome: true })
    expect(again.names.get('a')?.place).toBe('over')
    const rested = layOutNames([next], stage({ shapes, lines: [{ id: 'a', box: today.box }] }), { phase: 'second', from: again, stack: true, goHome: true })
    expect(rested.names.get('a')?.place).toBe('over')
    expect(rested.taken).toBeUndefined()
    // A name that does not show and is barred from its first place takes its next, and none where all are barred.
    expect(layOutNames([{ ...a, barred: barred('under') }], stage({ shapes, lines: [today] }), { stack: true }).names.get('a')?.place).toBe('over')
    const nowhere = layOutNames([{ ...a, barred: barred('under', 'over', 'right', 'left') }], stage({ shapes, lines: [today] }), { stack: true })
    expect(nowhere.names.has('a')).toBe(false)
    expect(nowhere.why.get('a')).toContain('not tried again until the stage changes')
    // Unbarred (the selection was dropped, a line went): it goes back to the place it had.
    const back = layOutNames([{ ...next, barred: undefined }], stage({ shapes, lines: [today] }), { phase: 'first', stack: true, goHome: true })
    expect(back.names.get('a')?.place).toBe('under')
    // A line as drawn bars no name in hand: it takes its first place free of every line, and with none it stays.
    const held = { ...a, hand: true }
    const handFirst = layOutNames([held], stage({ shapes, lines: [today] }), { phase: 'first', stack: true })
    expect(layOutNames([held], stage({ shapes, lines: [{ id: null, box: others }] }), { phase: 'second', from: handFirst, stack: true }).taken).toBeUndefined()
  })

  it('tells whose line a box of the book is by where the lines’ own sums hang it today, within a pixel', () => {
    const lines = [today, { id: 'b', box: box(100, 200, 70, 18) }, { id: null, box: box(300, 300, 70, 18) }]
    expect(whoseLine(box(380, under.y + 3, 64, 16), lines)).toBe('a')
    expect(whoseLine(box(101, 199, 70, 18), lines)).toBe('b')
    // Moved under another kept line, or another size: nobody's.
    expect(whoseLine(box(100, 222, 70, 18), lines)).toBeNull()
    expect(whoseLine(box(100, 200, 80, 18), lines)).toBeNull()
    expect(whoseLine(box(300, 300, 70, 18), lines)).toBeNull()
  })
})

describe('a name in hand', () => {
  it('may lie on other shapes, where an ordinary name may not', () => {
    // Shapes all round at 4 px: every place lies on a neighbour by more than a third.
    const asks = [ask('a', 100, 100)]
    const round = [
      { id: 'n', box: box(88, 60, 48, 36) },
      { id: 's', box: box(88, 128, 48, 36) },
    ]
    const shapes = [...shapesOf(asks), ...round, { id: 'e', box: box(128, 96, 48, 30) }, { id: 'w', box: box(48, 96, 48, 30) }]
    expect(layOutNames(asks, stage({ shapes })).names.has('a')).toBe(false)
    const hand = layOutNames([{ ...asks[0], hand: true }], stage({ shapes }))
    expect(hand.names.get('a')).toMatchObject({ hand: true, forced: false })
  })

  it('tries its places nearest its own shape first, then without that rule, and says so', () => {
    const asks = [ask('a', 100, 100, { hand: true })]
    const shapes = [...shapesOf(asks), { id: 'below', box: box(100, 132, 24, 24) }]
    expect(layOutNames(asks, stage({ shapes })).names.get('a')).toMatchObject({ place: 'over', near: true })
    // Every place is nearer another shape: it takes its first place all the same, and is not near.
    const crowded = [...shapes, { id: 'above', box: box(100, 68, 24, 24) }, { id: 'east', box: box(140, 100, 24, 24) }, { id: 'west', box: box(60, 100, 24, 24) }]
    expect(layOutNames(asks, stage({ shapes: crowded })).names.get('a')).toMatchObject({ place: 'under', near: false, forced: false })
  })

  it('still shows where no place is free: where it lies on least, and it is counted', () => {
    const asks = [ask('a', 100, 100, { hand: true })]
    // The caption lies over every place but covers "left" least.
    const before = [box(60, 60, 200, 100), box(40, 100, 30, 10)]
    // (Walled in: where a place further out is free it stands there first, see `piles.test.ts`.)
    const layout = layOutNames(asks, stage({ shapes: shapesOf(asks), before: [...before, ...walledIn(asks[0])] }))
    expect(layout.names.get('a')).toMatchObject({ hand: true, forced: true, place: 'left' })
    expect(forcedNames(layout)).toBe(1)
    // An ordinary name there does not show.
    expect(layOutNames([{ ...asks[0], hand: false }], stage({ shapes: shapesOf(asks), before })).names.size).toBe(0)
  })

  it('comes before every ordinary name: a lesser name gives way to it', () => {
    // "lesser" comes first in the order and alone would stand under its shape, where the name in hand stands.
    const lesser = ask('lesser', 100, 100)
    const hand = ask('hand', 130, 100, { hand: true })
    expect(layOutNames([lesser], stage({ shapes: shapesOf([lesser, hand]) })).names.get('lesser')?.place).toBe('under')
    const layout = layOutNames([lesser, hand], stage({ shapes: shapesOf([lesser, hand]) }))
    expect(layout.names.get('hand')).toMatchObject({ place: 'under', hand: true })
    const other = layout.names.get('lesser')
    expect(other?.place).not.toBe('under')
    if (other) expect(boxesMeet(other.box, layout.names.get('hand')!.box, NAME_AIR)).toBe(false)
  })

  it('is laid out before the lines, and takes a place free of every line that is drawn all the same', () => {
    const asks = [ask('a', 100, 100, { hand: true })]
    const shapes = shapesOf(asks)
    // The first layout knows no line: under.
    const first = layOutNames(asks, stage({ shapes }), { phase: 'first' })
    expect(first.names.get('a')?.place).toBe('under')
    // A kept line of another shape is drawn there all the same: the name goes over in the second layout.
    const under = first.names.get('a')!.box
    const second = layOutNames(asks, stage({ shapes, lines: [{ id: null, box: box(under.x, under.y + 4, 70, 18) }] }), { phase: 'second', from: first })
    expect(second.names.get('a')).toMatchObject({ place: 'over', hand: true })
  })

  it('stays where it is when no place is free of the lines', () => {
    const asks = [ask('a', 100, 100, { hand: true })]
    const shapes = shapesOf(asks)
    const first = layOutNames(asks, stage({ shapes }), { phase: 'first' })
    const lines = namePlaces(asks[0]).map((entry) => ({ id: null, box: entry.box }))
    const second = layOutNames(asks, stage({ shapes, lines }), { phase: 'second', from: first })
    expect(second.names.get('a')).toMatchObject({ place: 'under', hand: true, forced: false })
  })

  it('leaves the ordinary names to the second layout', () => {
    const asks = [ask('hand', 100, 100, { hand: true }), ask('other', 300, 100)]
    const shapes = shapesOf(asks)
    const first = layOutNames(asks, stage({ shapes }), { phase: 'first' })
    expect([...first.names.keys()]).toEqual(['hand'])
    const second = layOutNames(asks, stage({ shapes }), { phase: 'second', from: first })
    expect([...second.names.keys()].sort()).toEqual(['hand', 'other'])
  })
})

describe('the stack: picture, name, line', () => {
  const line = { width: 70, height: 18 }

  it('is not tried until it is asked for: a shape that wears a line has its name over, right or left', () => {
    const asks = [ask('a', 100, 100, { line })]
    const layout = layOutNames(asks, stage({ shapes: shapesOf(asks), lines: [{ id: 'a', box: box(77, 130, 70, 18) }] }))
    expect(layout.names.get('a')).toMatchObject({ place: 'over', line: null })
  })

  it('stands the name under its shape and hangs the line 6 px under the name where both have room', () => {
    const asks = [ask('a', 100, 100, { line })]
    const layout = layOutNames(asks, stage({ shapes: shapesOf(asks), lines: [{ id: 'a', box: box(77, 130, 70, 18) }] }), { stack: true })
    const put = layout.names.get('a')
    expect(put?.place).toBe('under')
    expect(put?.line).toEqual(box(77, put!.box.y + put!.box.height + NAME_STACK, 70, 18))
  })

  it('takes over, right or left where the line has no room under the name, and the line hangs as today', () => {
    const asks = [ask('a', 100, 100, { line })]
    const under = namePlaces(asks[0], true)[0].box
    // Another shape's line hangs where this one would.
    const lines = [
      { id: 'a', box: box(77, 130, 70, 18) },
      { id: 'other', box: box(60, under.y + under.height + NAME_STACK + 2, 70, 18) },
    ]
    const layout = layOutNames(asks, stage({ shapes: shapesOf(asks), lines }), { stack: true })
    expect(layout.names.get('a')).toMatchObject({ place: 'over', line: null })
    // Nor at the foot of the frame.
    const low = [ask('b', 100, 560, { line })]
    expect(layOutNames(low, stage({ shapes: shapesOf(low) }), { stack: true }).names.get('b')).toMatchObject({ place: 'over', line: null })
  })

  it('lays the shapes that wear a line out in the first layout, before the lines, and the rest after', () => {
    const asks = [ask('wearer', 100, 100, { line }), ask('other', 300, 100)]
    const shapes = shapesOf(asks)
    const first = layOutNames(asks, stage({ shapes, lines: [{ id: 'wearer', box: box(77, 130, 70, 18) }] }), { phase: 'first', stack: true })
    expect([...first.names.keys()]).toEqual(['wearer'])
    expect(first.names.get('wearer')?.line).not.toBeNull()
    // Without the stack the first layout places no ordinary name at all.
    expect(layOutNames(asks, stage({ shapes }), { phase: 'first' }).names.size).toBe(0)
  })

  it('keeps a later name off a line that hangs under a stacked name', () => {
    const wearer = ask('wearer', 100, 100, { line })
    const hung = layOutNames([wearer], stage({ shapes: shapesOf([wearer]), lines: [{ id: 'wearer', box: box(77, 130, 70, 18) }] }), { stack: true }).names.get('wearer')!.line!
    // A shape whose name would stand on that line.
    const other = ask('other', 100, hung.y - 30, { shape: box(150, hung.y - 28, 24, 24) })
    const layout = layOutNames([wearer, other], stage({ shapes: shapesOf([wearer, other]), lines: [{ id: 'wearer', box: box(77, 130, 70, 18) }] }), { stack: true })
    const put = layout.names.get('other')
    if (put) expect(boxesMeet(put.box, hung, NAME_AIR)).toBe(false)
  })
})

describe('with nothing chosen a line its shape wears is the names\' business', () => {
  /** A name that stands under its shape, as the page hands it over once it has rested there, with the size of its shape's line. */
  const under = (id: string, shape: Box, width: number, lineWide: number): NameAsk => ({ id, width, height: 16, lies: 'under', shape, top: shape.y + shape.height + NAME_CLEAR, line: { width: lineWide, height: 18 }, was: 'under', home: 'under' })
  const placesOf = (layout: NameLayout): Record<string, NamePlace> => Object.fromEntries([...layout.names.values()].map((put) => [put.id, put.place]))

  // The readers' three shapes in one row at 54 per cent (flat, 1280 x 720), as the page laid them out, each line where the lines' own sums put it.
  const row = [under('agent', box(540, 303, 57, 60), 27, 78), under('person', box(477, 303, 52, 61), 32, 92), under('step', box(611, 311, 65, 44), 54, 22)]
  const today = [
    { id: 'agent', box: box(529, 383, 78, 18) },
    { id: 'step', box: box(633, 375, 22, 18) },
    { id: 'person', box: box(457, 384, 92, 18) },
  ]

  it('is always drawn, and the name stands where the line has room: the rule a choice of "Shapes show" no longer reaches (`linesAfter.ts`)', () => {
    const layout = layOutNames(row, stage({ shapes: shapesOf(row), lines: today }), { phase: 'first', stack: true, goHome: true })
    expect(placesOf(layout)).toEqual({ agent: 'over', person: 'over', step: 'under' })
  })

  it('is not asked of a line the names are not handed: every name of the row stays under its shape', () => {
    const bare = row.map((ask) => ({ ...ask, line: null }))
    const first = layOutNames(bare, stage({ shapes: shapesOf(row) }), { phase: 'first', stack: true, goHome: true })
    const layout = layOutNames(bare, stage({ shapes: shapesOf(row) }), { phase: 'second', from: first, stack: true, goHome: true })
    expect(placesOf(layout)).toEqual({ agent: 'under', person: 'under', step: 'under' })
  })
})

describe('the stage goes back to its very names and places when "Shapes show" is Nothing again and the camera stands as it stood, and opens anew where it does not', () => {
  const camera = [1, 0, 0, 0.5, 932, 614]
  const home: PlacesKept = { camera, places: new Map<string, NamePlace | null>([['agent', 'under'], ['person', 'over'], ['step', null]]) }
  const seen = (kept: ChoiceKept, choice: string, more: { stage?: string; camera?: number[]; home?: PlacesKept | null } = {}) =>
    choiceSeen(kept, { choice, stage: more.stage ?? 'd1 build', camera: more.camera ?? camera }, () => (more.home === undefined ? home : more.home))
  const atNothing = seen(NO_CHOICE, 'none').kept

  it('keeps the names\' places with their camera as the choice leaves Nothing, through every other choice', () => {
    expect(atNothing).toEqual({ choice: 'none', stage: 'd1 build', plain: null })
    const numbers = seen(atNothing, 'setup')
    expect(numbers).toEqual({ kept: { choice: 'setup', stage: 'd1 build', plain: home }, back: null, anew: false })
    const busy = seen(numbers.kept, 'load', { home: null })
    expect(busy).toEqual({ kept: { choice: 'load', stage: 'd1 build', plain: home }, back: null, anew: false })
    // A drawing that finds the choice as it was keeps what it has.
    expect(seen(busy.kept, 'load').kept).toBe(busy.kept)
  })

  it('goes back to them at Nothing again, once', () => {
    const numbers = seen(atNothing, 'setup').kept
    const again = seen(numbers, 'none')
    expect(again.back).toBe(home)
    expect(again.anew).toBe(false)
    expect(again.kept).toEqual({ choice: 'none', stage: 'd1 build', plain: null })
    expect(seen(again.kept, 'none')).toEqual({ kept: again.kept, back: null, anew: false })
  })

  it('opens anew at Nothing again where it has no places to go back to: the camera has moved meanwhile, or had moved before the choice', () => {
    const numbers = seen(atNothing, 'setup').kept
    const nothing = { choice: 'none', stage: 'd1 build', plain: null }
    expect(seen(numbers, 'none', { camera: [1, 0, 0, 0.6, 932, 614] })).toEqual({ kept: nothing, back: null, anew: true })
    expect(seen(numbers, 'none', { camera: [1, 0, 0, 0.5, 1018, 544] })).toEqual({ kept: nothing, back: null, anew: true })
    // The camera had moved since the rest the places are of: nothing was kept.
    expect(seen(seen(atNothing, 'setup', { home: null }).kept, 'none')).toEqual({ kept: nothing, back: null, anew: true })
  })

  it('opens anew at Nothing again after a visit to another view with the choice on: what was kept went with the stage it was kept on', () => {
    const numbers = seen(atNothing, 'setup').kept
    // Another view, another diagram: nothing is kept there, and the view's own way of coming lays its names out.
    const elsewhere = seen(numbers, 'time', { stage: 'd1 observe' })
    expect(elsewhere).toEqual({ kept: { choice: 'time', stage: 'd1 observe', plain: null }, back: null, anew: false })
    const backInBuild = seen(elsewhere.kept, 'setup', { stage: 'd1 build' })
    expect(backInBuild).toEqual({ kept: { choice: 'setup', stage: 'd1 build', plain: null }, back: null, anew: false })
    expect(seen(backInBuild.kept, 'load').anew).toBe(false)
    expect(seen(backInBuild.kept, 'none')).toEqual({ kept: { choice: 'none', stage: 'd1 build', plain: null }, back: null, anew: true })
  })
})

describe('a name with no place on one line tries two', () => {
  // "AWS Bedrock" at the floor's size: 58 x 16 px on one line, 37 x 29 px on two.
  const ONE = { width: 58, height: 16 }
  const TWO = { width: 37, height: 29 }
  // Three shapes in a row, their middles 50 px apart: under the middle one the names of the outer two leave
  // 46 px, room for the name on two lines with its air and none for it on one.
  const west = ask('west', 250, 300, { width: 54, height: 16 })
  const east = ask('east', 350, 300, { width: 54, height: 16 })
  const middle = (more: Partial<NameAsk> = {}): NameAsk => ask('middle', 300, 300, { ...ONE, onTwoLines: TWO, ...more })
  // A bar over the row: no name stands over its shape. Beside its shape a name would be nearer a neighbour's.
  const bar = box(220, 262, 184, 34)
  const row = (more: Partial<NameStage> = {}): NameStage => stage({ before: [bar], shapes: shapesOf([west, east, middle()]), ...more })
  const boxesOf = (layout: NameLayout): Record<string, Box> => Object.fromEntries([...layout.names.values()].map((put) => [put.id, put.box]))

  it('stands on two lines between two neighbours whose names leave it no room on one', () => {
    const asks = [west, east, middle()]
    const layout = layOutNames(asks, row())
    expect(layout.names.get('middle')).toMatchObject({ place: 'under', box: box(294, 327, 37, 29), twoLines: true, hand: false, forced: false })
    expect(layout.why.has('middle')).toBe(false)
    // Its neighbours stand where they stand without it.
    expect(boxesOf(layout)).toMatchObject(boxesOf(layOutNames([west, east], row())))
  })

  it('stands on one line where it stood, with room for one', () => {
    const asks = [middle(), west, east]
    const layout = layOutNames(asks, row())
    expect(layout.names.get('middle')).toMatchObject({ place: 'under', box: box(283, 327, 58, 16) })
    expect(layout.names.get('middle')?.twoLines).toBeUndefined()
    // The whole layout is the one of a name that has no second block.
    expect(layout.names).toEqual(layOutNames([middle({ onTwoLines: undefined }), west, east], row()).names)
  })

  it('gives way as before where it is one word: it has no second block', () => {
    const asks = [west, east, middle({ onTwoLines: undefined })]
    const layout = layOutNames(asks, row())
    expect(layout.names.has('middle')).toBe(false)
    expect(layout.why.get('middle')).toBe('under: a name before it; over: a plate, a bar, a sign or a tab; right: nearer another shape; left: nearer another shape')
  })

  it('gives way where two lines find no place either, and says what kept it from both', () => {
    // A plate under the middle shape, where its two lines would stand.
    const asks = [west, east, middle()]
    const layout = layOutNames(asks, row({ before: [bar, box(300, 345, 24, 20)] }))
    expect(layout.names.has('middle')).toBe(false)
    expect(layout.why.get('middle')).toBe(
      'under: a name before it; over: a plate, a bar, a sign or a tab; right: nearer another shape; left: nearer another shape; on two lines: under: a plate, a bar, a sign or a tab; over: a plate, a bar, a sign or a tab; right: a name before it; left: a name before it',
    )
  })

  it('is tried after every name has had its turn on one line: no name that stands on one line gives way to it', () => {
    // The name comes FIRST in the order and a plate keeps it from standing under its shape on one line. On two
    // lines it would stand there, where the name of a later shape, down to its right, stands on one.
    const first = middle()
    const later = ask('later', 340, 310)
    const asks = [first, later]
    const on = stage({ before: [bar, box(274, 327, 16, 16)], shapes: [...shapesOf(asks), { id: 'west', box: west.shape }] })
    const without = layOutNames([{ ...first, onTwoLines: undefined }, later], on)
    expect(without.names.get('later')).toMatchObject({ place: 'under', box: box(328, 337, 48, 19) })
    expect(without.names.has('middle')).toBe(false)
    // On two lines, in its own turn, it would have been free there: the later name is what it meets.
    expect(layOutNames([first], on).names.get('middle')).toMatchObject({ place: 'under', box: box(294, 327, 37, 29), twoLines: true })
    const layout = layOutNames(asks, on)
    expect(layout.names).toEqual(without.names)
    expect(layout.why.get('middle')).toContain('on two lines: under: a name before it')
  })

  it('never stands a name in hand on two lines', () => {
    const asks = [middle({ hand: true }), west, east]
    const layout = layOutNames(asks, row())
    expect(layout.names.get('middle')).toMatchObject({ hand: true, box: box(283, 327, 58, 16) })
    expect(layout.names.get('middle')?.twoLines).toBeUndefined()
  })

  it('keeps its two lines and its place while the camera moves, and comes on neither line in a drawing in which it lost them', () => {
    const stands = middle({ onTwoLines: { ...TWO, stands: 'under' } })
    const asks = [{ ...west, was: 'under' as const }, { ...east, was: 'under' as const }, stands]
    const moving = layOutNames(asks, row(), { moving: true })
    expect(moving.names.get('middle')).toMatchObject({ place: 'under', box: box(294, 327, 37, 29), twoLines: true })
    // A plate has come to lie where it stands: it goes, and the fresh layout of that move does not bring it back.
    const lost = layOutNames(asks, row({ before: [bar, box(300, 345, 24, 20)] }), { moving: true, refresh: true })
    expect(lost.names.has('middle')).toBe(false)
    expect(lost.why.get('middle')).toBe('lost its place a moment ago')
  })

  it('keeps the place it has on two lines at rest, before a name that comes on two lines, though that one is earlier in the order', () => {
    // Two shapes 6 px apart, each kept from standing on one line: on two lines their names would stand under them on each other.
    const comes = ask('comes', 330, 300, { ...ONE, onTwoLines: TWO })
    const stands = middle({ onTwoLines: { ...TWO, stands: 'under' } })
    const on = stage({ before: [bar, box(274, 327, 16, 16), box(365, 327, 16, 16)], shapes: [...shapesOf([comes, stands]), { id: 'west', box: west.shape }, { id: 'east', box: box(380, 300, 24, 24) }] })
    // From the order alone the earlier name takes the room.
    expect(layOutNames([comes, middle()], on).names.get('comes')).toMatchObject({ place: 'under', box: box(324, 327, 37, 29), twoLines: true })
    const layout = layOutNames([comes, stands], on)
    expect(layout.names.get('middle')).toMatchObject({ place: 'under', box: box(294, 327, 37, 29), twoLines: true })
    expect(layout.names.has('comes')).toBe(false)
  })

  it('goes back on two lines to the place it had with nothing in hand, once the camera stands as it stood then', () => {
    // Plates keep it from standing on one line under or over its shape; on two lines both places are free.
    const aside = middle({ onTwoLines: { ...TWO, stands: 'over', home: 'under' } })
    const on = stage({ before: [box(274, 327, 16, 16), box(274, 281, 16, 16)], shapes: shapesOf([west, east, aside]) })
    expect(layOutNames([middle()], on).names.get('middle')).toMatchObject({ place: 'under', twoLines: true })
    expect(layOutNames([aside], on).names.get('middle')).toMatchObject({ place: 'over', box: box(294, 268, 37, 29), twoLines: true })
    expect(layOutNames([aside], on, { goHome: true }).names.get('middle')).toMatchObject({ place: 'under', box: box(294, 327, 37, 29), twoLines: true })
  })

  it('keeps the place it has on two lines while that is free, though one line has room by now, as every name keeps its place', () => {
    const stands = middle({ onTwoLines: { ...TWO, stands: 'under' } })
    expect(layOutNames([stands], row()).names.get('middle')).toMatchObject({ place: 'under', box: box(294, 327, 37, 29), twoLines: true })
    // Laid from the order alone it stands on one line.
    expect(layOutNames([middle()], row()).names.get('middle')).toMatchObject({ place: 'under', box: box(283, 327, 58, 16) })
  })

  it('is asked on one line again once it has lost the place it had on two lines', () => {
    // A plate has come under the second line of the name; the first line's room is clear of it.
    const stands = middle({ onTwoLines: { ...TWO, stands: 'under' } })
    const layout = layOutNames([stands], row({ before: [bar, box(300, 347, 24, 10)] }))
    expect(layout.names.get('middle')).toMatchObject({ place: 'under', box: box(283, 327, 58, 16) })
    expect(layout.names.get('middle')?.twoLines).toBeUndefined()
  })

  // Words of 5 px a letter at the floor's size, 11 px.
  const onTwo = (lines: readonly string[], lies: NameAsk['lies'] = 'under') => wordsOnTwoLines(lines, lies, NAME_FLOOR, (line) => line.length * 5)

  it('breaks a name of one line at the space nearest its middle, the earlier of two that are as near, and says the block of the two lines', () => {
    expect(onTwo(['AWS Bedrock'])).toEqual({ lines: ['AWS', 'Bedrock'], ...TWO })
    expect(onTwo(['Ask a person'])?.lines).toEqual(['Ask a', 'person'])
    expect(onTwo(['Mail agent runtime'])?.lines).toEqual(['Mail agent', 'runtime'])
    expect(onTwo(['a b c'])?.lines).toEqual(['a', 'b c'])
    expect(onTwo(['Acme’s files'], 'face')?.lines).toEqual(['Acme’s', 'files'])
  })

  it('breaks no name of one word, keeps the break of a name that is on several lines already, and leaves a zone’s title as it is', () => {
    expect(onTwo(['Bedrock'])).toBeNull()
    expect(onTwo(['AWS', 'Bedrock'])).toBeNull()
    expect(onTwo(['Wait for', 'documents'])).toBeNull()
    expect(onTwo([])).toBeNull()
    expect(onTwo(['Month-end close'], 'corner')).toBeNull()
  })
})
