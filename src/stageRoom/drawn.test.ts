import { describe, expect, it } from 'vitest'
import { CLEARANCE } from './bar'
import { drawnFixed, standDrawn } from './drawn'
import { givesWayOnDrawing, READ_AS_FIXED } from './ranks'
import type { ReadId } from './ranks'
import { fixed, fromWindow, seededRooms } from './testkit'
import type { FixedBox, Placed, RoomBox } from './types'

/** Build at 1280 x 720: the stage, all of it free. */
const FREE: RoomBox = { x: 0, y: 0, width: 932, height: 614 }
const HOME: RoomBox = { x: 563.7, y: 236.8, width: 123, height: 20 }

const plates = (homes: readonly RoomBox[], things: readonly FixedBox[] = [], free: RoomBox = FREE): Placed[] => [
  ...standDrawn(
    'rim-plate',
    homes.map((home, at) => ({ key: `k${at}`, home })),
    { free, fixed: things },
  ).values(),
]
const plate = (home: RoomBox, things: readonly FixedBox[] = [], free: RoomBox = FREE): Placed => plates([home], things, free)[0]

/** A read thing that lies across the home. */
const over = (id: ReadId, more: Partial<FixedBox> = {}): FixedBox => fixed(id, { x: HOME.x - 40, y: HOME.y - 9, width: 200, height: 38 }, more)

const apart = (a: RoomBox, b: RoomBox): number => Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), b.y - (a.y + a.height), a.y - (b.y + b.height))
const inside = (box: RoomBox, free: RoomBox): boolean => box.x >= free.x && box.y >= free.y && box.x + box.width <= free.x + free.width && box.y + box.height <= free.y + free.height

describe("where a link's plate stands: at its home, or the nearest clear place", () => {
  it('stands at a clear home, as said: the same object, not rounded', () => {
    const stands = plate(HOME)
    expect(stands.box).toBe(HOME)
    expect(stands).toEqual({ box: HOME, side: null, size: 0, gave: '', hidden: false, said: null, stood: null })
  })

  it("slides off the camera's row it stood under (3D, 1280 x 720, after a zoom): the second of the eight faults, by its numbers", () => {
    const stands = plate(fromWindow(827, 624, 81, 20), [fixed('view-bar', fromWindow(714, 600, 258, 38))], { x: 0, y: 0, width: 932, height: 564 })
    expect(stands).toMatchObject({ box: { x: 775, y: 494, width: 81, height: 20 }, gave: 'sent', hidden: false })
  })

  it.each(['view-bar', 'legend', 'open-card', 'layer-eyes', 'breadcrumb'] as const)('is sent off %s where it lies on its home: 6 px off it, whole inside the free part', (id) => {
    const thing = over(id)
    const stands = plate(HOME, [thing])
    expect(stands.gave).toBe('sent')
    // A place just off a thing is a whole px of the stage: 6 px off it, and under 7.
    expect(apart(stands.box, thing.box)).toBeGreaterThanOrEqual(CLEARANCE)
    expect(apart(stands.box, thing.box)).toBeLessThan(CLEARANCE + 1)
    expect(inside(stands.box, FREE)).toBe(true)
    expect({ width: stands.box.width, height: stands.box.height }).toEqual({ width: HOME.width, height: HOME.height })
  })

  it('stands at a home exactly 6 px under the breadcrumb, and is sent from one a tenth of a px nearer', () => {
    const crumbs = fixed('breadcrumb', { x: 12, y: 12, width: 253, height: 38 })
    const under = { x: 20, y: 56, width: 90, height: 20 }
    expect(plate(under, [crumbs])).toMatchObject({ box: under, gave: '' })
    expect(plate({ ...under, y: 55.9 }, [crumbs]).gave).toBe('sent')
  })

  it('gives way to nothing else: a read thing ranked after it, or one before it that the drawing passes under, lies on its home and it stands', () => {
    const passedUnder = READ_AS_FIXED.filter((row) => !givesWayOnDrawing('rim-plate', row.id) && row.id !== 'rim-plate').map((row) => row.id)
    expect(passedUnder).toEqual(['phase-plate', 'presenting-bar', 'mode-note', 'watch-window', 'picture-viewer', 'voice-sign-room', 'layer-sign', 'flag-count', 'offers', 'from-file-plate', 'agent-sign', 'line-sign', 'hover-card', 'hover-card-held', 'watch-hover'])
    for (const id of passedUnder) expect(plate(HOME, [over(id)]), id).toMatchObject({ box: HOME, gave: '' })
  })

  it('stands under a read thing that is out of sight, and on a fixed box of its own id (the book of the frame before)', () => {
    expect(plate(HOME, [over('legend', { inSight: false })]).box).toBe(HOME)
    expect(plate(HOME, [over('rim-plate')]).box).toBe(HOME)
  })

  it("brings main's two homes outside the stage inside it by the least move, and says so (row 2 of the table: 1280 x 720 after three notches)", () => {
    const crumbs = fixed('breadcrumb', { x: 12, y: 12, width: 253, height: 38 })
    const [left, right] = plates(
      [
        { x: -9.2, y: 56, width: 90, height: 20 },
        { x: 962.5, y: 380.3, width: 81, height: 20 },
      ],
      [crumbs],
    )
    expect(left).toMatchObject({ box: { x: 0, y: 56, width: 90, height: 20 }, gave: 'sent' })
    expect(right).toMatchObject({ box: { x: 851, y: 380.3, width: 81, height: 20 }, gave: 'sent' })
  })

  it('goes home in the first call in which its home is clear: it keeps no place', () => {
    expect(plate(HOME, [over('legend')]).gave).toBe('sent')
    expect(plate(HOME).box).toBe(HOME)
  })

  it('is never hidden: with no clear place it stands at its home kept inside the free part, and says "sent"', () => {
    const everywhere = fixed('legend', FREE)
    expect(plate({ ...HOME, x: 900 }, [everywhere])).toEqual({ box: { ...HOME, x: 932 - HOME.width }, side: null, size: 0, gave: 'sent', hidden: false, said: null, stood: null })
    expect(plate(HOME, [everywhere])).toMatchObject({ box: HOME, gave: 'sent', hidden: false })
  })
})

describe("the plates of one rim, in the rim's order", () => {
  it('leaves two homes 3 px apart at home: the rim stacks its homes itself', () => {
    const homes = [HOME, { ...HOME, y: HOME.y + HOME.height + 3 }]
    expect(plates(homes).map((one) => one.box)).toEqual(homes)
  })

  it('sends a plate whose home is the place the one before it was sent to: 6 px off that plate, which keeps its place', () => {
    const legend = over('legend')
    const first = plate(HOME, [legend])
    const [again, second] = plates([HOME, first.box], [legend])
    expect(again).toEqual(first)
    expect(second.gave).toBe('sent')
    expect(apart(second.box, first.box)).toBeGreaterThanOrEqual(CLEARANCE)
    expect(apart(second.box, legend.box)).toBeGreaterThanOrEqual(CLEARANCE)
  })

  it('moves a sent plate by under 1 px where its home moves by a quarter of one', () => {
    const legend = over('legend')
    const was = plate(HOME, [legend]).box
    const is = plate({ ...HOME, x: HOME.x + 0.25, y: HOME.y + 0.25 }, [legend]).box
    expect(Math.max(Math.abs(is.x - was.x), Math.abs(is.y - was.y))).toBeLessThan(1)
  })

  it('answers the same for the same page: 200 seeded pages, twice', () => {
    const stood = (): unknown[] =>
      seededRooms(200).map((room) => [
        ...standDrawn(
          'rim-plate',
          room.drawing.shapes.map((home, at) => ({ key: `k${at}`, home: { ...home, height: 20 } })),
          room,
        ),
      ])
    const once = stood()
    expect(stood()).toEqual(once)
    const all = once.flat() as [string, Placed][]
    expect(all.length).toBeGreaterThan(400)
    expect(all.some(([, place]) => place.gave === 'sent')).toBe(true)
    expect(all.every(([, place]) => !place.hidden)).toBe(true)
  })
})

describe('the plates as the fixed boxes of this frame', () => {
  it("are what the page's reader made of the book 'doors': the row's words, in sight", () => {
    const box = { x: 500, y: 20, width: 120, height: 24 }
    expect(drawnFixed('rim-plate', [plate(box)])).toEqual([{ id: 'rim-plate', box, pressable: true, inSight: true, fit: 'over', names: 'keepOff' }])
  })
})
