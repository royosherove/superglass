import { describe, expect, it } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { boxesMeet, layOutNames, namePlaces } from './nameRules'
import type { NameAsk, NameStage, Pt } from './nameRules'

/** The stalls of a market at the head of a small frame, and the bar that comes over it with the pointer. */
const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height })
const cornersOf = ({ x, y, width, height }: Box): Pt[] => [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }]
const BAR = box(100, 8, 200, 40)
const stall = (id: string, shape: Box, more: Partial<NameAsk> = {}): NameAsk => ({ id, width: 60, height: 14, lies: 'under', shape, ...more })
/** `walls`: what stands before every name, at any time. */
const among = (asks: readonly NameAsk[], walls: readonly Box[] = [], more: Partial<NameStage> = {}): NameStage => ({ frame: { width: 400, height: 240 }, before: [...walls, BAR], avoided: [BAR], signs: [], tabs: [], lines: [], shapes: asks.map(({ id, shape }) => ({ id, box: shape })), ...more })
const placeOf = (ask: NameAsk, of: string): Box => namePlaces(ask).find(({ place }) => place === of)!.box
const wallsOn = (ask: NameAsk, ...places: string[]): Box[] => places.map((of) => placeOf(ask, of))
/** The next drawing: each name asks from where it stands. */
const again = (asks: readonly NameAsk[], stage: NameStage, opts = {}) => {
  const { names } = layOutNames(asks, stage)
  return layOutNames(asks.map((ask) => ({ ...ask, was: names.get(ask.id)?.place ?? null, wasOut: names.get(ask.id)?.out ?? 0 })), stage, opts).names
}

describe('a name and the boxes that it avoids', () => {
  /** Over it is the bar, and its first place, under it, is free. */
  const BREAD = stall('bread', box(170, 52, 60, 30))
  /** Under it is the bar, and to its right a place clear of it. */
  const HONEY = stall('honey', box(240, 4, 60, 10))

  it('takes a place clear of them, also where one under them comes before it', () => {
    expect(boxesMeet(placeOf(HONEY, 'under'), BAR)).toBe(true)
    expect(layOutNames([HONEY], among([HONEY])).names.get('honey')?.place).toBe('right')
    expect(again([HONEY], among([HONEY])).get('honey')?.place).toBe('right')
    expect(layOutNames([HONEY], among([HONEY], [], { before: [], avoided: [] })).names.get('honey')?.place).toBe('under')
  })

  it('stands under one where it has no other place, and there takes the first of its places', () => {
    const walls = wallsOn(BREAD, 'under', 'right', 'left')
    expect(layOutNames([BREAD], among([BREAD], walls)).names.get('bread')?.place).toBe('over')
    expect(again([BREAD], among([BREAD], walls)).get('bread')?.place).toBe('over')
    // It goes to a clear place as soon as one is free.
    const { names } = layOutNames([{ ...BREAD, was: 'over' }], among([BREAD]))
    expect(names.get('bread')?.place).toBe('under')
  })

  it('on two lines clear of them stands before it stands on one line under them', () => {
    const walls = [box(0, 84, 140, 156), box(260, 84, 140, 156), ...wallsOn(BREAD, 'right', 'left')]
    const two = { ...BREAD, width: 130, onTwoLines: { lines: ['Bread and', 'rolls'] as [string, string], width: 70, height: 28 } } as NameAsk
    const put = layOutNames([two], among([two], walls)).names.get('bread')!
    expect([put.twoLines, boxesMeet(put.box, BAR)]).toEqual([true, false])
  })

  it('under them takes no place from a name that stands clear of them, though it comes before it in the order', () => {
    const walls = wallsOn(BREAD, 'under', 'right', 'left')
    const OLIVES = stall('olives', box(170, 100, 60, 30))
    const alone = layOutNames([OLIVES], { ...among([OLIVES], walls), shapes: among([BREAD, OLIVES]).shapes }).names.get('olives')
    const { names } = layOutNames([BREAD, OLIVES], among([BREAD, OLIVES], walls))
    expect(names.get('olives')).toEqual(alone)
    expect(names.size).toBe(2)
  })

  it('stays where it stands under one while the view turns, and while its shape is pointed at', () => {
    const walls = wallsOn(BREAD, 'under', 'right', 'left')
    const stands = { ...BREAD, was: 'over' as const }
    // A place beside it comes free in the turn: it is taken once the view rests.
    expect(layOutNames([stands], among([BREAD]), { moving: true }).names.get('bread')?.place).toBe('over')
    expect(layOutNames([{ ...stands, hand: true }], among([BREAD], walls), { goHome: true }).names.get('bread')).toMatchObject({ place: 'over', forced: false })
  })

  it('in hand takes a place clear of them, and one under them before it is drawn on anything else', () => {
    const held = { ...BREAD, hand: true }
    expect(layOutNames([held], among([held])).names.get('bread')?.place).toBe('under')
    const put = layOutNames([held], among([held], [box(0, 50, 400, 190)])).names.get('bread')!
    expect([put.place, put.forced]).toEqual(['over', false])
  })
})

describe('the title of a zone and the boxes that it avoids', () => {
  const FLOOR = box(150, 30, 200, 120)
  const HALL: NameAsk = { id: 'hall', width: 60, height: 14, lies: 'corner', shape: FLOOR, corners: cornersOf(FLOOR) }
  const oven = (at: Box) => ({ id: 'oven', box: at, body: cornersOf(at) })
  const inHall = { standsIn: (id: string, other: string) => id !== 'hall' && other === 'hall' }

  it('stands clear of them where it has such a place, in the flat view and in 3D, and else under one', () => {
    for (const shapes of [[], [oven(box(250, 90, 30, 30))]]) {
      const put = layOutNames([HALL], among([], [], { ...inHall, shapes })).names.get('hall')!
      expect(boxesMeet(put.box, BAR)).toBe(false)
      const hemmed = layOutNames([HALL], among([], [box(0, 50, 400, 190), box(0, 0, 98, 50), box(302, 0, 98, 50)], { ...inHall, shapes })).names.get('hall')!
      expect(boxesMeet(hemmed.box, BAR)).toBe(true)
    }
  })

  it('leaves a place under one to the name of a shape that has no other', () => {
    const EGGS = stall('eggs', box(150, 52, 60, 30))
    const walls = [box(0, 52, 400, 188), box(0, 0, 148, 52), box(212, 0, 188, 52)]
    const { names } = layOutNames([HALL, EGGS], among([EGGS], walls, { ...inHall, shapes: [{ id: 'eggs', box: EGGS.shape, body: cornersOf(EGGS.shape) }] }))
    expect([...names.keys()]).toEqual(['eggs'])
  })
})
