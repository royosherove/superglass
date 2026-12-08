import { OrthographicCamera, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { setBreakpoints, useRunDebug } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { markBox, markFoot } from '../breakpoints/breakRules'
import { markRooms } from '../breakpoints/markRooms'
import type { Box } from '../factory/plateLayout'
import { besideSign, boxesMeet, layOutNames, NAME_AIR, NAME_SIGN_COVERS, nameGround, namePlaces, nameTie } from './nameRules'
import type { NameAsk, NameLayout, NameOptions, NamePlace, NameStage } from './nameRules'
import { walledIn } from './testkit'

/**
 * The readable names with a breakpoint's sign on the stage: a sign has ONE seat, over
 * the north-west corner of its shape, and the names keep off its room where they have another place. The
 * room is one more box of what stands before every name (`before`, ./ShapeNames.tsx), asked of `markRooms`
 * in the drawing that is laid out, and told apart (`rooms`): A SIGN NEVER COSTS A NAME:
 * a name with no place clear of a sign keeps the place it would have with no sign, the sign drawn
 * over that part of it, and a name that keeps its place while the view moves stays under a sign that comes
 * over it. And the name of a sign's own shape, the stopped shape's at a stop too, takes its turn before the
 * other names, and a name in hand is not pushed out for a sign (the look's finding 9). Held here on the rule itself, with the rooms the real reckoning gives for a drawing with
 * breakpoints; that the stage then sleeps is held in the browser (e2e/run-debug-breakpoints.spec.ts).
 */

/** A page 932 by 614 px that shows the diagram flat, 0.3 px a unit, the diagram's middle in its middle. */
const FRAME = { width: 932, height: 614 }
const ZOOM = 0.3
const flat = (point: Vector3): { x: number; y: number } => ({ x: FRAME.width / 2 + point.x * ZOOM, y: FRAME.height / 2 + point.z * ZOOM })
const DRAWN = { exporting: false, diagramTransition: null } as const

/** Shapes of 80 by 80 units (24 px on the page): `a` in the middle, `above` north of its corner, `beside` north-east of it (the place under it meets the place over `a`, clear of `a`'s sign), `far` well away. */
function diagram(): ArchDocument {
  const doc = createDocument('names and signs')
  const layer = doc.layers[0].id
  for (const [id, x, z] of [
    ['a', 0, 0],
    ['above', -20, -200],
    ['beside', 100, -150],
    ['far', 900, 600],
  ] as const) {
    const node = createNode({ id, kind: 'box', x, z, layerId: layer })
    node.size.width = 80
    node.size.depth = 80
    doc.nodes[id] = node
  }
  return doc
}

const doc = (): ArchDocument => useDoc.getState().doc
/** The box of a shape on that page. */
function shapeBox(id: ID): Box {
  const { position, size } = doc().nodes[id]
  const corner = flat(new Vector3(position.x - size.width / 2, 0, position.z - size.depth / 2))
  return { x: corner.x, y: corner.y, width: size.width * ZOOM, height: size.depth * ZOOM }
}
/** A readable name of 48 by 19 px for a shape. */
const ask = (id: ID, more: Partial<NameAsk> = {}): NameAsk => ({ id, width: 48, height: 19, lies: 'under', shape: shapeBox(id), ...more })
const rooms = (): NonNullable<NameStage['rooms']> => markRooms(doc(), DRAWN, flat)
/** What a case may say of the stage: the signs' rooms (as the drawing has them where none is given; none: `[]`), and `plates`, what else stands before every name. */
type Given = Partial<NameStage> & { plates?: readonly Box[] }
/** The stage of a drawing, as ./ShapeNames.tsx makes it: the signs' rooms among what stands before every name, and told apart. */
function stage(asks: readonly NameAsk[], given: Given = {}): NameStage {
  const { plates = [], ...rest } = given
  const held = rest.rooms ?? rooms()
  return { frame: FRAME, signs: [], tabs: [], lines: [], shapes: asks.map((each) => ({ id: each.id, box: each.shape })), ...rest, rooms: held, before: [...held, ...plates] }
}
const laid = (asks: readonly NameAsk[], given: Given = {}, opts: NameOptions = {}): NameLayout => layOutNames(asks, stage(asks, given), opts)
const placeOf = (layout: NameLayout, id: ID): string | null => layout.names.get(id)?.place ?? null
/** The box of one of a name's places. */
const at = (name: NameAsk, place: string): Box => namePlaces(name, true).find((entry) => entry.place === place)!.box
const clearOfRooms = (box: Box): boolean => rooms().every((room) => !boxesMeet(box, room, NAME_AIR))

beforeEach(() => {
  useUI.setState({ exporting: false, diagramTransition: null, shownNodeIds: null, focusLayerIds: [], ghostLayerIds: [] })
  useRunDebug.setState({ kept: [], stopped: null, byStop: null, flowStopped: null })
  useDoc.getState().setDocument(diagram())
})

afterEach(() => useRunDebug.setState({ kept: [], stopped: null }))

describe('with no breakpoint set', () => {
  it('there is no room: every name is laid among what it was laid among before', () => {
    expect(rooms()).toEqual([])
    expect(stage([ask('a')]).before).toEqual([])
  })
})

describe('the names at a rest, with a sign over the corner of `a`', () => {
  beforeEach(() => void setBreakpoints(doc(), ['a'], true))

  it('the room is the plain sign’s box on the corner as this page sees it', () => {
    const corner = { x: shapeBox('a').x, y: shapeBox('a').y }
    expect(rooms()).toEqual([{ ...markBox(corner, false), shape: 'a' }])
  })

  it('a name that stood over its shape (3D, a name that stands up) goes under it', () => {
    const upright = ask('a', { upright: true })
    expect(placeOf(laid([upright], { rooms: [] }), 'a')).toBe('over')
    expect(placeOf(laid([upright]), 'a')).toBe('under')
    // And it leaves the place it kept: a name that showed over its shape before the breakpoint was set.
    expect(placeOf(laid([{ ...upright, was: 'over' }]), 'a')).toBe('under')
  })

  it('goes beside its shape where the place under it is taken too', () => {
    const upright = ask('a', { upright: true })
    const layout = laid([upright], { plates: [at(upright, 'under')] })
    expect(placeOf(layout, 'a')).toBe('right')
    expect(clearOfRooms(layout.names.get('a')!.box)).toBe(true)
  })

  it('flat, with no lens’s line, the sign’s own name stands under its shape and does not move', () => {
    const without = laid([ask('a')], { rooms: [] }).names.get('a')!
    const withSign = laid([ask('a')]).names.get('a')!
    expect(without.place).toBe('under')
    expect(withSign).toEqual(without)
  })

  it('a neighbour’s name leaves the room: the name under the shape above goes to that shape’s next place', () => {
    const asks = [ask('a'), ask('above')]
    const before = laid(asks, { rooms: [] })
    expect(placeOf(before, 'above')).toBe('under')
    expect(clearOfRooms(before.names.get('above')!.box)).toBe(false)
    const after = laid(asks)
    expect(placeOf(after, 'above')).toBe('over')
    expect(clearOfRooms(after.names.get('above')!.box)).toBe(true)
    expect(after.names.get('a')).toEqual(before.names.get('a'))
  })

  it('with a lens’s line on, the name stands right or left of its shape: never under, where the line hangs, and no longer over', () => {
    const line = { width: 44, height: 14 }
    const hung: Box = { x: shapeBox('a').x - 10, y: shapeBox('a').y + shapeBox('a').height + 6, ...line }
    const lined = ask('a', { line })
    const lines = [{ id: 'a', box: hung }]
    expect(placeOf(laid([lined], { rooms: [], lines }), 'a')).toBe('over')
    expect(placeOf(laid([lined], { lines }), 'a')).toBe('right')
    // The right taken: the left.
    expect(placeOf(laid([lined], { lines, plates: [at(lined, 'right')] }), 'a')).toBe('left')
  })

  describe('where every other place of the name is taken (a sign never costs a name)', () => {
    /** A plate one pixel wide on the row of the place over the shape, the names' air right of it: it never meets that place and, for a name wider than its sign, meets every slide of the place beside the sign. */
    const besideTaken = (name: NameAsk): Box => ({ ...at(name, 'over'), x: at(name, 'over').x + at(name, 'over').width + NAME_AIR, width: 1 })
    const walls = (name: NameAsk): Box[] => [...['under', 'right', 'left'].map((place) => at(name, place)), besideTaken(name)]

    it('the name keeps the place it would have with no sign: it is shown there, the sign drawn over that part of it', () => {
      const upright = ask('a', { upright: true })
      const without = laid([upright], { rooms: [], plates: walls(upright) }).names.get('a')!
      expect(without.place).toBe('over')
      const layout = laid([upright], { plates: walls(upright) })
      expect(layout.names.get('a')).toEqual(without)
      expect(layout.why.has('a')).toBe(false)
      expect(clearOfRooms(without.box)).toBe(false)
    })

    it('it stays under the sign for a plate only where the plate leaves it no place: a plate on the place under the sign takes the name out, as with no sign', () => {
      const upright = ask('a', { upright: true })
      const everywhere = [...walls(upright), at(upright, 'over')]
      expect(laid([upright], { rooms: [], plates: everywhere }).names.has('a')).toBe(false)
      const layout = laid([upright], { plates: everywhere })
      expect(layout.names.has('a')).toBe(false)
      expect(layout.why.get('a')).toContain('over: a plate, a bar, a sign or a tab')
    })

    it('of the places under a sign it takes the one it stood at, as it would with no sign', () => {
      // Two signs: on `a` and on the shape above it, whose room lies on the place over `above`; every place of `above` but that one and the one under it is taken.
      setBreakpoints(doc(), ['above'], true)
      const name = ask('above', { was: 'under' })
      const plates = [at(name, 'right'), at(name, 'left'), besideTaken(name)]
      expect([clearOfRooms(at(name, 'over')), clearOfRooms(at(name, 'under'))]).toEqual([false, false])
      expect(placeOf(laid([name], { plates }), 'above')).toBe('under')
      expect(placeOf(laid([{ ...name, was: 'over' }], { plates }), 'above')).toBe('over')
    })

    it('in hand (pointed at, selected, lit) it is not pushed out for the sign: it keeps the place it would have with no sign, the sign drawn over that part of it', () => {
      const pointed = ask('a', { upright: true, hand: true })
      const without = laid([pointed], { rooms: [], plates: walls(pointed) }).names.get('a')!
      expect([without.place, without.out, without.forced]).toEqual(['over', undefined, false])
      const put = laid([pointed], { plates: walls(pointed) }).names.get('a')!
      expect(put).toEqual(without)
      expect(clearOfRooms(put.box)).toBe(false)
    })

    it.each([
      ['at a rest', false],
      ['where a run has stopped at the shape', true],
    ])('the name of the sign’s own shape is never lost to a name that comes before it in the order, %s: it takes its turn first and is shown where it is with no sign', (_when, stopped) => {
      if (stopped) useRunDebug.setState({ stopped: { shape: 'a' } as never })
      const own = ask('a', { upright: true, was: 'over' })
      const neighbour = ask('beside')
      // The neighbour's first place is clear of the sign and meets the one place the sign's own name has.
      expect([clearOfRooms(at(neighbour, 'under')), boxesMeet(at(neighbour, 'under'), at(own, 'over'), NAME_AIR)]).toEqual([true, true])
      const asks = [neighbour, own]
      const without = laid(asks, { rooms: [], plates: walls(own) })
      expect(placeOf(without, 'a')).toBe('over')
      const layout = laid(asks, { plates: walls(own) })
      expect(layout.names.get('a')).toEqual(without.names.get('a'))
      expect(layout.names.get('beside')).toEqual(without.names.get('beside'))
    })

    it('with a lens’s lines on (two layouts) it takes its turn in the first, before the name of a neighbour that wears a line, and keeps its place in the second', () => {
      const own = ask('a', { upright: true })
      const asks = [ask('beside', { line: { width: 44, height: 14 } }), own]
      const first = laid(asks, { plates: walls(own) }, { stack: true, phase: 'first' })
      expect(placeOf(first, 'a')).toBe('over')
      const second = layOutNames(asks, stage(asks, { plates: walls(own) }), { stack: true, phase: 'second', from: first })
      expect(placeOf(second, 'a')).toBe('over')
      expect(second.names.has('beside')).toBe(true)
    })
  })

  it('a name in hand takes its next place, as any name: a selected shape’s name stands clear of the sign', () => {
    const selected = ask('a', { upright: true, hand: true })
    expect(placeOf(laid([selected], { rooms: [] }), 'a')).toBe('over')
    const put = laid([selected]).names.get('a')!
    expect(put.place).toBe('under')
    expect(put.forced).toBe(false)
  })

  it('a run that stops at the shape moves no name: the room is the same box before and after', () => {
    const asks = [ask('a', { upright: true }), ask('above')]
    const before = laid(asks)
    useRunDebug.setState({ stopped: { shape: 'a' } as never })
    expect(rooms()).toEqual(stage(asks).before)
    expect([...laid(asks).names.values()]).toEqual([...before.names.values()])
  })

  it('a breakpoint set and one cleared are each another ground for the names, once: they are given every place again, and the next drawing’s ground is the same', () => {
    const asks = [ask('a'), ask('above')]
    const set = nameGround(asks, stage(asks))
    expect(nameGround(asks, stage(asks))).toBe(set)
    setBreakpoints(doc(), ['a'], false)
    const cleared = nameGround(asks, stage(asks))
    expect(cleared).not.toBe(set)
    expect(nameGround(asks, stage(asks))).toBe(cleared)
    expect(cleared).toBe(nameGround(asks, stage(asks, { rooms: [] })))
  })
})

describe('the place beside a sign (the longest free slide): the name of the sign’s own shape, slid east along its shape’s top edge', () => {
  beforeEach(() => void setBreakpoints(doc(), ['a'], true))

  const roomFor = (id: ID): Box => rooms().find((room) => room.shape === id)!
  /** A name’s places with the room of its own shape’s sign handed, as the layout hands it. */
  const placesBy = (name: NameAsk, stands = false): Array<{ place: NamePlace; box: Box }> => namePlaces(name, true, roomFor(name.id), stands)
  /** The whole slide: the name clear of its sign. */
  const bySign = (name: NameAsk): Box => placesBy({ ...name, was: null }).find((entry) => entry.place === 'by-sign')!.box
  const three = (name: NameAsk): Box[] => (['under', 'right', 'left'] as const).map((place) => at(name, place))
  const shapesOf = (names: readonly NameAsk[], more: ReadonlyArray<{ id: ID; box: Box }> = []): NameStage['shapes'] => [...names.map((each) => ({ id: each.id, box: each.shape })), ...more]
  /** A neighbour east of `a` whose shape begins at `x`: its name, under it, stands on slides of the place beside the sign of `a` and clear of the place over `a`. */
  const east = (x: number, more: Partial<NameAsk> = {}): NameAsk => ({ ...ask('far'), id: 'east', shape: { x, y: 250, width: 24, height: 24 }, ...more })
  /** A shape so near the row beside the sign that a name on any slide there is nearer it than `a`, and the place over `a` is not. */
  const NEAR = { id: 'near', box: { x: 485, y: 267, width: 24, height: 24 } }
  const covered = (box: Box, room: Box): number => room.x + room.width - box.x

  describe('`namePlaces` and `besideSign`', () => {
    it('GUARD: with no room `namePlaces` answers the list of before to the letter, for every kind of name', () => {
      const big = { x: 400, y: 280, width: 120, height: 60 }
      const zone = { ...ask('a'), lies: 'corner' as const, corners: [{ x: 400, y: 280 }, { x: 520, y: 280 }, { x: 520, y: 340 }, { x: 400, y: 340 }] }
      const kinds: Array<[NameAsk, boolean, string[]]> = [
        [ask('a', { upright: true }), true, ['over', 'under', 'right', 'left']],
        [ask('a'), true, ['under', 'over', 'right', 'left']],
        [ask('a', { lies: 'face', shape: big }), true, ['face', 'under', 'over', 'right', 'left']],
        [ask('a', { sign: true }), true, ['over', 'right', 'left', 'under']],
        [ask('a', { line: { width: 44, height: 14 } }), false, ['over', 'right', 'left']],
        [zone, true, ['corner', 'above', 'north-east', 'south-west']],
      ]
      for (const [name, stack, places] of kinds) {
        expect(namePlaces(name, stack).map((entry) => entry.place)).toEqual(places)
        expect(namePlaces(name, stack, null, true)).toEqual(namePlaces(name, stack))
        expect(namePlaces({ ...name, was: 'by-sign' as NamePlace, wasOut: 5 }, stack, null, true)).toEqual(namePlaces(name, stack))
      }
    })

    it('GUARD: no hairline ties a name beside its sign to its shape', () => {
      expect(nameTie({ place: 'by-sign' as NamePlace, out: 0 })).toBeNull()
      expect(nameTie({ place: 'by-sign' as NamePlace, out: 9 })).toBeNull()
    })

    it('with a room that the place over the shape meets: the list of before and ONE entry more, the last: the whole slide, on the row of that place, clear of the room by the names’ air and no more than a pixel further', () => {
      const upright = ask('a', { upright: true })
      const room = roomFor('a')
      const before = namePlaces(upright, true)
      const withRoom = placesBy(upright)
      expect(withRoom.slice(0, -1)).toEqual(before)
      const last = withRoom.at(-1)!
      const over = at(upright, 'over')
      expect(last).toEqual({ place: 'by-sign', box: { ...over, x: last.box.x } })
      expect(last.box.x).toBeGreaterThan(over.x)
      expect(Number.isInteger(last.box.x)).toBe(true)
      expect(boxesMeet(last.box, room, NAME_AIR)).toBe(false)
      expect(boxesMeet({ ...last.box, x: last.box.x - 1 }, room, NAME_AIR)).toBe(true)
      // A flat name too, where its place over the shape meets the room; never a zone’s title.
      expect(placesBy(ask('a')).at(-1)!.place).toBe('by-sign')
      const zone = { ...ask('a'), lies: 'corner' as const, corners: [{ x: 454, y: 295 }, { x: 520, y: 295 }, { x: 520, y: 340 }, { x: 454, y: 340 }] }
      expect(placesBy(zone).map((entry) => entry.place)).not.toContain('by-sign')
    })

    it('a name that stands beside its sign finds the box it stands at: so many pixels short of the whole slide', () => {
      const upright = ask('a', { upright: true })
      expect(placesBy({ ...upright, was: 'by-sign', wasOut: 9 }).at(-1)).toEqual({ place: 'by-sign', box: { ...bySign(upright), x: bySign(upright).x - 9 } })
      expect(placesBy({ ...upright, was: 'over', wasOut: 9 }).at(-1)!.box).toEqual(bySign(upright))
    })

    it('with a room the place over the shape is clear of: no such entry; but a name that STANDS beside its sign finds its box all the same where the caller says so (`keep`, while the view moves)', () => {
      const upright = ask('a', { upright: true })
      const away = { ...roomFor('a'), y: roomFor('a').y - 40 }
      expect(namePlaces(upright, true, away).map((entry) => entry.place)).not.toContain('by-sign')
      expect(namePlaces({ ...upright, was: 'by-sign' }, true, away).map((entry) => entry.place)).not.toContain('by-sign')
      expect(namePlaces({ ...upright, was: 'over' }, true, away, true).map((entry) => entry.place)).not.toContain('by-sign')
      const kept = namePlaces({ ...upright, was: 'by-sign', wasOut: 3 }, true, away, true).at(-1)!
      expect(kept).toEqual({ place: 'by-sign', box: { ...at(upright, 'over'), x: Math.ceil(away.x + away.width + NAME_AIR) - 3 } })
    })

    it('at a stop the whole slide is the same box, and the stop’s larger sign lies over 4 px of its width at the most', () => {
      const upright = ask('a', { upright: true })
      const before = bySign(upright)
      useRunDebug.setState({ stopped: { shape: 'a' } as never })
      expect(bySign(upright)).toEqual(before)
      const corner = { x: shapeBox('a').x, y: shapeBox('a').y }
      const stop = markBox(corner, true)
      expect(stop.x + stop.width - before.x).toBeGreaterThan(0)
      expect(stop.x + stop.width - before.x).toBeLessThanOrEqual(4)
    })

    it('the slides, the longest first: the whole one, then a pixel shorter at a time; a slide that would leave more than a third of the name under the sign is not offered', () => {
      const upright = ask('a', { upright: true })
      const room = roomFor('a')
      const slides = besideSign(at(upright, 'over'), room)
      expect(slides[0]).toEqual({ box: bySign(upright), out: 0 })
      slides.forEach((slide, index) => expect([slide.out, slide.box.x, slide.box.y]).toEqual([index, bySign(upright).x - index, bySign(upright).y]))
      const last = slides.at(-1)!
      expect(covered(last.box, room)).toBeLessThanOrEqual(upright.width * NAME_SIGN_COVERS)
      expect(covered(last.box, room) + 1).toBeGreaterThan(upright.width * NAME_SIGN_COVERS)
      expect(slides.length).toBeGreaterThan(10)
    })

    it('the sign covers the name’s BEGINNING alone: no slide begins left of the sign; and less of the name than at the place over its shape', () => {
      const room = roomFor('a')
      // A wide name: its place over the shape begins far left of the sign, which covers its middle there.
      const wide = at(ask('a', { upright: true, width: 120 }), 'over')
      const slides = besideSign(wide, room)
      expect(wide.x).toBeLessThan(room.x)
      expect(slides.at(-1)!.box.x).toBeGreaterThanOrEqual(room.x)
      // There the whole sign lies on the name: on its beginning it must cover less, so the last slide leaves a pixel of the sign off the name.
      expect(covered(slides.at(-1)!.box, room)).toBe(room.width - 1)
      // A name whose place over the shape has 3 px under the sign: only the slides with less under it.
      const over = at(ask('a', { upright: true }), 'over')
      const little = { ...room, x: over.x + 3 - room.width }
      const few = besideSign(over, little)
      expect(few.map((slide) => covered(slide.box, little))).toEqual([-2, -1, 0, 1, 2])
      // And where the place over the shape is only within the air of the sign: no slide under the sign at all.
      const beside = { ...room, x: over.x - 1 - room.width }
      expect(besideSign(over, beside).every((slide) => covered(slide.box, beside) <= 0)).toBe(true)
    })
  })

  describe('in the layout', () => {
    it('THE WHOLE SLIDE FREE: an upright name whose places under, right and left are taken stands beside its sign, whole and clear of it, where it stood over its shape under the sign', () => {
      const upright = ask('a', { upright: true })
      const layout = laid([upright], { plates: three(upright) })
      const put = layout.names.get('a')!
      expect([put.place, put.hand, put.forced, put.out]).toEqual(['by-sign', false, false, undefined])
      expect(put.box).toEqual(bySign(upright))
      expect(clearOfRooms(put.box)).toBe(true)
      expect(layout.why.has('a')).toBe(false)
      // It is the last of its places: with the place under it free, it goes there as before.
      expect(placeOf(laid([upright]), 'a')).toBe('under')
    })

    it.each([
      ['an ordinary name', false],
      ['a name in hand', true],
    ])('A NEIGHBOUR’S NAME AT THE WHOLE SLIDE’S PLACE, for %s: the longest slide clear of it is taken, the sign over the name’s first pixels alone; the neighbour keeps its place and its box', (_whose, hand) => {
      const own = ask('a', { upright: true })
      const stands = east(520, { was: 'under' })
      const given: Given = { plates: three(own), shapes: shapesOf([own, stands]) }
      const names = [stands, { ...own, hand }]
      expect([boxesMeet(at(stands, 'under'), bySign(own), NAME_AIR), boxesMeet(at(stands, 'under'), at(own, 'over'), NAME_AIR)]).toEqual([true, false])
      const without = laid(names, { ...given, rooms: [] })
      expect([placeOf(without, 'a'), placeOf(without, 'east')]).toEqual(['over', 'under'])
      const layout = laid(names, given)
      const put = layout.names.get('a')!
      const room = roomFor('a')
      expect([put.place, put.hand, put.forced]).toEqual(['by-sign', hand, false])
      // Clear of the neighbour by the names’ air, and a pixel further it would not be.
      expect(boxesMeet(put.box, at(stands, 'under'), NAME_AIR)).toBe(false)
      expect(boxesMeet({ ...put.box, x: put.box.x + 1 }, at(stands, 'under'), NAME_AIR)).toBe(true)
      expect(put.out).toBe(bySign(own).x - put.box.x)
      expect(put.out).toBeGreaterThan(0)
      // The sign over its first pixels alone: fewer than a third of it, and fewer than at the place over the shape.
      expect(room.x).toBeLessThanOrEqual(put.box.x)
      expect(covered(put.box, room)).toBeGreaterThan(0)
      expect(covered(put.box, room)).toBeLessThanOrEqual(own.width * NAME_SIGN_COVERS)
      expect(covered(put.box, room)).toBeLessThan(covered(at(own, 'over'), room))
      expect(layout.names.get('east')).toEqual(without.names.get('east'))
    })

    it.each([
      ['an ordinary name', false],
      ['a name in hand', true],
    ])('NO SLIDE IS TAKEN WHERE AN ORDINARY NAME STANDS (a sign never costs a name), for %s: with a neighbour’s name on every slide it stays over its shape under its sign, and the neighbour keeps its place and its box', (_whose, hand) => {
      const own = ask('a', { upright: true })
      const given = (neighbour: NameAsk): Given => ({ plates: three(own), shapes: shapesOf([own, neighbour]) })
      const names = (neighbour: NameAsk): NameAsk[] => [neighbour, { ...own, hand }]
      const stands = east(506, { was: 'under' })
      expect(besideSign(at(own, 'over'), roomFor('a')).every((slide) => boxesMeet(at(stands, 'under'), slide.box, NAME_AIR))).toBe(true)
      expect(boxesMeet(at(stands, 'under'), at(own, 'over'), NAME_AIR)).toBe(false)
      const without = laid(names(stands), { ...given(stands), rooms: [] })
      expect([placeOf(without, 'a'), placeOf(without, 'east')]).toEqual(['over', 'under'])
      const layout = laid(names(stands), given(stands))
      expect([placeOf(layout, 'a'), layout.names.get('a')!.forced]).toEqual(['over', false])
      expect(layout.names.get('a')!.box).toEqual(without.names.get('a')!.box)
      expect(layout.names.get('east')).toEqual(without.names.get('east'))
      // Where the neighbour does not stand there (a first layout), the sign’s own name takes the longest slide at which it is nearest its own shape: the whole one but a pixel.
      const first = laid(names(east(506)), given(east(506)))
      expect([placeOf(first, 'a'), first.names.get('a')!.forced, first.names.get('a')!.out]).toEqual(['by-sign', false, 1])
    })

    it.each([
      ['nearer a neighbour’s shape than its own on every slide', { shapes: [NEAR] }],
      ['on more than a third of a neighbour’s picture on every slide', { shapes: [{ id: 'sliver', box: { x: 450, y: 273, width: 140, height: 3 } }] }],
      ['on a plate on every slide', { plates: [{ x: 492, y: 276, width: 6, height: 6 }] }],
    ])('where the name beside its sign would be %s, it stays over its shape under the sign, as before, and is never “not shown”', (_what, more) => {
      const upright = ask('a', { upright: true })
      const given: Given = { plates: [...three(upright), ...((more as Given).plates ?? [])], shapes: shapesOf([upright], (more as Given).shapes ?? []) }
      const without = laid([upright], { ...given, rooms: [] }).names.get('a')!
      expect(without.place).toBe('over')
      const layout = laid([upright], given)
      expect(layout.names.get('a')).toEqual(without)
      expect(layout.why.has('a')).toBe(false)
    })

    it('a name in hand takes the place in its first round where it is nearest its own shape there (not drawn all the same, not further out), and stays over its shape under the sign where it is not', () => {
      const own = ask('a', { upright: true })
      const names = [{ ...own, hand: true }]
      const nearest = laid(names, { plates: three(own) }).names.get('a')!
      expect([nearest.place, nearest.hand, nearest.forced, nearest.out]).toEqual(['by-sign', true, false, undefined])
      const other = laid(names, { plates: three(own), shapes: shapesOf([own], [NEAR]) }).names.get('a')!
      expect([other.place, other.hand, other.forced, other.out]).toEqual(['over', true, false, undefined])
    })

    it('a name that is barred from the place beside its sign tries no slide of it', () => {
      const upright = ask('a', { upright: true, barred: [{ place: 'by-sign', out: 0 }] })
      expect(placeOf(laid([upright], { plates: three(upright) }), 'a')).toBe('over')
    })

    it('a name that stands beside its sign keeps its box at a rest, and while the view moves where shape and sign have moved together: at the whole slide and at a shorter one', () => {
      const stood = ask('a', { upright: true, was: 'by-sign' })
      expect(placeOf(laid([stood], { plates: three(stood) }), 'a')).toBe('by-sign')
      expect(placeOf(laid([stood]), 'a')).toBe('by-sign')
      const moved = (name: NameAsk): NameAsk => ({ ...name, shape: { ...name.shape, x: name.shape.x + 40 } })
      const there = rooms().map((room) => ({ ...room, x: room.x + 40 }))
      const put = laid([moved(stood)], { rooms: there }, { moving: true }).names.get('a')!
      expect([put.place, put.out]).toEqual(['by-sign', undefined])
      expect(put.box).toEqual({ ...bySign(stood), x: bySign(stood).x + 40 })
      // Nine pixels short of the whole slide, though the whole slide is free: it keeps the box it has.
      const short = { ...stood, wasOut: 9 }
      const rest = laid([short], { plates: three(short) }).names.get('a')!
      expect([rest.place, rest.out, rest.box.x]).toEqual(['by-sign', 9, bySign(stood).x - 9])
      const moving = laid([moved(short)], { rooms: there }, { moving: true }).names.get('a')!
      expect([moving.place, moving.out, moving.box.x]).toEqual(['by-sign', 9, bySign(stood).x - 9 + 40])
    })

    it('where a zoom or a turn has brought the place over its shape clear of the sign WHILE THE VIEW MOVES, the name is kept beside its sign for the length of the move, and steps once at the rest, to a place of its order', () => {
      const stood = ask('a', { upright: true, was: 'by-sign' })
      const away = rooms().map((room) => ({ ...room, y: room.y - 40 }))
      const moving = laid([stood], { rooms: away }, { moving: true }).names.get('a')!
      expect(moving.place).toBe('by-sign')
      expect(moving.box).toEqual(bySign(stood))
      const rest = laid([stood], { rooms: away })
      expect(placeOf(rest, 'a')).toBe('over')
      expect(rest.why.has('a')).toBe(false)
    })

    it('a name in hand that stands further out, not nearest its own shape, pushes no ordinary name from beside its sign: the rule finds that name’s box where it stands', () => {
      const stood = ask('a', { upright: true, was: 'by-sign' })
      // A shape east of `a` whose name in hand has every place taken, and whose place on the left, 4 px further out, meets the name beside the sign of `a`.
      const held: NameAsk = { ...ask('far'), id: 'held', shape: { x: 569, y: 270, width: 24, height: 24 }, hand: true }
      const tiny = { id: 'tiny', box: { x: 530, y: 262, width: 10, height: 10 } }
      const out4 = { ...at(held, 'left'), x: at(held, 'left').x - 4 }
      expect([boxesMeet(at(held, 'left'), bySign(stood), NAME_AIR), boxesMeet(out4, bySign(stood), NAME_AIR)]).toEqual([false, true])
      const plates = [...three(stood), ...(['over', 'under', 'right', 'left'] as const).map((place) => at(held, place)), ...walledIn(held).filter((wall) => wall.x >= at(held, 'left').x)]
      const layout = laid([held, stood], { plates, shapes: shapesOf([stood, held], [tiny]) })
      expect(layout.names.get('a')!.place).toBe('by-sign')
      expect(layout.names.get('a')!.box).toEqual(bySign(stood))
      expect(boxesMeet(layout.names.get('held')!.box, bySign(stood), NAME_AIR)).toBe(false)
    })

    it('two signs on two neighbours: each name stands beside its own sign, never beside the other’s', () => {
      setBreakpoints(doc(), ['above'], true)
      for (const id of ['a', 'above'] as const) {
        const name = ask(id, { upright: true })
        const put = laid([name], { plates: three(name) }).names.get(id)!
        const room = roomFor(id)
        expect(put.place).toBe('by-sign')
        expect([put.box.x, put.box.y]).toEqual([Math.ceil(room.x + room.width + NAME_AIR), at(name, 'over').y])
      }
    })
  })
})


describe('the names while the view moves', () => {
  beforeEach(() => void setBreakpoints(doc(), ['a'], true))

  it('a name that keeps its place stays when a zoom or a turn carries it under a sign’s room, for the length of the move, and steps once at the rest', () => {
    const asks = [ask('a', { upright: true, was: 'over' }), ask('far', { was: 'under' })]
    // The room still clear of the kept place (the sign a little further off, as before a zoom brought it there): both names keep their places.
    const clear = laid(asks, { rooms: rooms().map((room) => ({ ...room, y: room.y - 40 })) }, { moving: true })
    expect([placeOf(clear, 'a'), placeOf(clear, 'far')]).toEqual(['over', 'under'])
    const met = laid(asks, {}, { moving: true })
    expect([placeOf(met, 'a'), placeOf(met, 'far')]).toEqual(['over', 'under'])
    expect(met.names.get('a')).toEqual(clear.names.get('a'))
    expect(clearOfRooms(met.names.get('a')!.box)).toBe(false)
    // At the rest it steps once, to its next place, clear of the sign.
    const rest = laid(asks)
    expect(placeOf(rest, 'a')).toBe('under')
    expect(clearOfRooms(rest.names.get('a')!.box)).toBe(true)
  })

  it('a plate that comes to lie on a kept name still takes it out while the view moves, as before', () => {
    const name = ask('a', { upright: true, was: 'over' })
    expect(laid([name], { plates: [at(name, 'over')] }, { moving: true }).names.has('a')).toBe(false)
  })
})

describe('the room the names hold and the sign’s plate', () => {
  beforeEach(() => void setBreakpoints(doc(), ['a', 'far'], true))

  /** A camera that looks straight down on the diagram, and how it sees a point on a page of `FRAME`. */
  const camera = new OrthographicCamera(-FRAME.width / 2, FRAME.width / 2, FRAME.height / 2, -FRAME.height / 2, 0.1, 5000)
  camera.position.set(0, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  const through = (point: Vector3): { x: number; y: number } => {
    point.project(camera)
    return { x: (point.x * 0.5 + 0.5) * FRAME.width, y: (0.5 - point.y * 0.5) * FRAME.height }
  }

  it('are on one foot to a pixel in every drawing of a move of the view: both are `markFoot` seen by that drawing’s camera', () => {
    for (let drawing = 0; drawing < 12; drawing++) {
      camera.position.x += 17
      camera.zoom = 1 + drawing * 0.07
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      const signed = ['a', 'far']
      const feet = signed.map((id) => through(markFoot(doc(), doc().nodes[id])))
      const held = markRooms(doc(), DRAWN, through)
      expect(held).toEqual(feet.map((foot, index) => ({ ...markBox(foot, false), shape: signed[index] })))
      held.forEach((room, index) => {
        expect(room.x + room.width / 2).toBeCloseTo(feet[index].x, 6)
        expect(room.y + room.height).toBeCloseTo(feet[index].y, 6)
      })
    }
  })
})
