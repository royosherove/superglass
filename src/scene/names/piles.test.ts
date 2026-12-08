import { describe, expect, it } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { boxesMeet, boxMeetsDisc, coveredArea, forcedNames, layOutNames, NAME_AIR, NAME_FAR, NAME_FAR_STEP, NAME_GONE, NAME_ON_PILE, nameFades, stepName } from './nameRules'
import type { NameAsk, NamePut, NameSign, NameSpot, NameStage } from './nameRules'
import { walledIn } from './testkit'

/**
 * The pile of work at a shape is one more thing the names keep off, and a name in hand
 * that finds none of its places free stands further out before it is drawn on anything.
 *
 * The first block is "Review becomes the bottleneck" in Simulate with the lens Numbers at the moment most work
 * waits (432,000 s; a window of 1280 x 720, flat), boxes as the app hands them to the names' layout: Reviewers
 * holds up 403 and Coding agents 185.
 */

const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height })
const FRAME = { width: 932, height: 614 }
const SHAPES: Array<{ id: string; box: Box }> = [
  { id: 'Reviewers', box: box(719.4, 162, 26.9, 31.4) },
  { id: 'New ticket', box: box(383.1, 243.5, 27.4, 25.2) },
  { id: 'Coding agents', box: box(449.4, 240.7, 29.1, 30.8) },
  { id: 'Pull request', box: box(513.3, 245.2, 35.8, 21.8) },
  { id: 'CI pipeline', box: box(570.4, 246, 56, 20.2) },
  { id: 'Risk router', box: box(648.9, 239.3, 33.6, 33.6) },
  { id: 'Merge queue', box: box(775.5, 245.2, 49.3, 21.8) },
  { id: 'Main branch', box: box(851.1, 243.2, 32.5, 25.8) },
]
/** The two signs: the beating disc at Reviewers' south-east corner with its two lines of words over the shape; Coding agents' with its words to the left. */
const SIGNS: NameSign[] = [
  { x: 746, y: 193, reach: 19.8, text: box(694, 136, 105, 36) },
  { x: 475, y: 268, reach: 11.5, text: box(348, 259, 115, 18) },
]
/** The lines of the lens under the shapes. */
const LINES: Array<{ id: string | null; box: Box }> = [
  { id: 'Reviewers', box: box(692, 207, 82, 18) },
  { id: 'Coding agents', box: box(423, 285, 82, 18) },
  { id: 'Risk router', box: box(637, 287, 58, 18) },
  { id: 'Merge queue', box: box(753, 292, 95, 18) },
]
/** The piles, tile by tile, each 9 px across: twelve in line at Reviewers' door in two rows; at Coding agents six in line and six worked on. */
const PILES: Box[] = [
  ...[712.1, 706.3, 700.4, 694.5, 688.6, 682.7].flatMap((x) => [box(x, 169.3, 9, 9), box(x, 163.4, 9, 9)]),
  ...[441.4, 435.5, 429.6, 423.7, 417.9].map((x) => box(x, 247.7, 9, 9)),
  box(441.4, 241.8, 9, 9),
  ...[447.7, 453.6, 459.5, 465.4, 471.3].map((x) => box(x, 237, 9, 9)),
  box(459.5, 231.2, 9, 9),
]
/** The plates and bars of the interface that stand on the stage. */
const BEFORE: Box[] = [box(662, 564, 258, 38), box(12, 564, 642, 38), box(12, 12, 340, 443.7), box(12, 482.4, 240, 73.6)]

const hand = (id: string, width: number): NameAsk => ({ id, width, height: 16, lies: 'under', shape: SHAPES.find((shape) => shape.id === id)!.box, sign: true, line: { width: 82, height: 18 }, hand: true })
const ASKS = [hand('Reviewers', 47), hand('Coding agents', 62)]
/** The plates of the stage with no room further out for either name: what is asked is where each lies at its places alone. */
const WALLED: Box[] = [...BEFORE, ...ASKS.flatMap(walledIn)]
const stage = (more: Partial<NameStage> = {}): NameStage => ({ frame: FRAME, before: BEFORE, signs: SIGNS, tabs: [], lines: LINES, shapes: SHAPES, ...more })
const onASign = (put: NamePut): boolean => SIGNS.some((sign) => boxMeetsDisc(put.box, sign.x, sign.y, sign.reach, NAME_AIR) || (sign.text !== null && boxesMeet(put.box, sign.text, NAME_AIR)))
const onAPile = (put: NamePut): boolean => PILES.some((tile) => boxesMeet(put.box, tile, NAME_AIR))

describe('the pile of work at a shape, at the moment most work waits on "Review becomes the bottleneck"', () => {
  it('was not known to the names: Reviewers’ name was drawn left of its shape under the pile at its door, Coding agents’ under the work on it', () => {
    const blind = layOutNames(ASKS, stage({ before: WALLED }))
    const reviewers = blind.names.get('Reviewers')!
    expect(reviewers).toMatchObject({ place: 'left', forced: true, box: box(669, 170, 47, 16) })
    // More than a third of the name is under tiles, the rest between the pile and the sign's words.
    expect(coveredArea(reviewers.box, PILES)).toBeGreaterThan((47 * 16) / 3)
    const coding = blind.names.get('Coding agents')!
    expect(coding).toMatchObject({ place: 'over', forced: false, box: box(433, 222, 62, 16) })
    // The tiles of the work done on the shape lie on the lower edge of its name.
    expect(coveredArea(coding.box, PILES)).toBeGreaterThan(80)
  })

  it('keeps both names off the piles: each stands over its shape, further out, on no tile, no sign and no other name', () => {
    const layout = layOutNames(ASKS, stage({ piles: PILES }))
    expect(forcedNames(layout)).toBe(0)
    // Over the two lines of its sign's words, which stand over the shape: "Reviewers / closed · holds up 403 / sets the pace".
    expect(layout.names.get('Reviewers')).toMatchObject({ place: 'over', hand: true, forced: false, near: true, out: 28, box: box(709, 115, 47, 16) })
    // Over the work that is done on the shape.
    expect(layout.names.get('Coding agents')).toMatchObject({ place: 'over', hand: true, forced: false, near: true, out: 12, box: box(433, 210, 62, 16) })
    for (const put of layout.names.values()) {
      expect(onAPile(put), put.id).toBe(false)
      expect(onASign(put), put.id).toBe(false)
      for (const before of BEFORE) expect(boxesMeet(put.box, before, NAME_AIR), put.id).toBe(false)
    }
  })

  it('finds none of Reviewers’ four places free: with those alone the name is still drawn on something, so it stands further out first', () => {
    // Over: the sign's words. Right: the disc. Left: the pile. Under: the disc, and the shape's line hangs there.
    const four = layOutNames(ASKS, stage({ piles: PILES, before: WALLED }))
    const reviewers = four.names.get('Reviewers')!
    expect(reviewers.forced).toBe(true)
    expect(onAPile(reviewers) || onASign(reviewers)).toBe(true)
    // Coding agents' name goes to the place at its right, across its neighbour's picture: no place of its own is left.
    expect(four.names.get('Coding agents')).toMatchObject({ place: 'right', near: false })
  })

  it('stands the names against the lines as drawn too: the second layout leaves both where they are', () => {
    const first = layOutNames(ASKS, stage({ piles: PILES }), { phase: 'first', stack: true })
    const second = layOutNames(ASKS, stage({ piles: PILES }), { phase: 'second', from: first, stack: true })
    expect(second.names.get('Reviewers')).toMatchObject({ place: 'over', out: 28, forced: false })
    expect(second.names.get('Coding agents')).toMatchObject({ place: 'over', out: 12, forced: false })
    for (const put of second.names.values()) for (const line of LINES) expect(boxesMeet(put.box, line.box, NAME_AIR), put.id).toBe(false)
  })
})

describe('an ordinary name and a pile', () => {
  const shape = box(100, 100, 24, 24)
  const ask: NameAsk = { id: 'a', width: 48, height: 19, lies: 'under', shape }
  const on = (more: Partial<NameStage> = {}): NameStage => ({ frame: { width: 400, height: 300 }, before: [], signs: [], tabs: [], lines: [], shapes: [{ id: 'a', box: shape }], ...more })

  it('takes its next free place where a tile stands on its first, and keeps 2 px from every tile', () => {
    // Under: 88, 127. A tile of work stands there.
    expect(layOutNames([ask], on()).names.get('a')).toMatchObject({ place: 'under' })
    const moved = layOutNames([ask], on({ piles: [box(107.5, 145.5, 9, 9)] }))
    expect(moved.names.get('a')).toMatchObject({ place: 'over', forced: false })
    // A tile 1 px from the place is as good as on it; 2 px away it is clear.
    expect(layOutNames([ask], on({ piles: [box(88, 147, 9, 9)] })).names.get('a')?.place).toBe('over')
    expect(layOutNames([ask], on({ piles: [box(88, 148, 9, 9)] })).names.get('a')?.place).toBe('under')
  })

  it('does not show where tiles stand on every place, and never stands further out: that is a name in hand’s', () => {
    const piles = [box(100, 80, 9, 9), box(100, 130, 9, 9), box(130, 108, 9, 9), box(80, 108, 9, 9)]
    const layout = layOutNames([ask], on({ piles }))
    expect(layout.names.size).toBe(0)
    expect(layout.why.get('a')).toBe('under: a plate, a bar, a sign or a tab; over: a plate, a bar, a sign or a tab; right: a plate, a bar, a sign or a tab; left: a plate, a bar, a sign or a tab')
    // In hand it is named, further out, the nearest place first: 4 px at a time.
    const named = layOutNames([{ ...ask, hand: true }], on({ piles })).names.get('a')!
    expect(named).toMatchObject({ hand: true, forced: false })
    expect(named.out).toBeGreaterThanOrEqual(NAME_FAR_STEP)
    expect(named.out! % NAME_FAR_STEP).toBe(0)
    for (const tile of piles) expect(boxesMeet(named.box, tile, NAME_AIR)).toBe(false)
  })

  it('counts the ground under two tiles that lie on each other once', () => {
    const name = box(0, 0, 40, 16)
    expect(coveredArea(name, [box(0, 0, 9, 9)])).toBe(81)
    expect(coveredArea(name, [box(0, 0, 9, 9), box(6, 0, 9, 9)])).toBe(15 * 9)
    expect(coveredArea(name, [box(0, 0, 9, 9), box(6, 0, 9, 9), box(100, 100, 9, 9)])).toBe(15 * 9)
    expect(coveredArea(name, [box(-4, -4, 9, 9)])).toBe(25)
    expect(coveredArea(name, [])).toBe(0)
  })
})

describe('a name in hand that has no free place at all', () => {
  const shape = box(100, 100, 24, 24)
  const ask: NameAsk = { id: 'a', width: 48, height: 19, lies: 'under', shape, hand: true }
  const on = (more: Partial<NameStage> = {}): NameStage => ({ frame: { width: 400, height: 300 }, before: [], signs: [], tabs: [], lines: [], shapes: [{ id: 'a', box: shape }], ...more })

  it('is drawn on a plate rather than under a pile: the work is drawn over a name, and weighs four times a plate', () => {
    expect(NAME_ON_PILE).toBe(4)
    // Plates over three places, each wholly; tiles on the fourth, under less than a third of the name.
    const before = [box(60, 60, 110, 37), box(125, 99, 60, 26), box(30, 99, 69, 26)]
    const piles = [box(90, 130, 9, 9), box(96, 130, 9, 9), box(102, 130, 9, 9), box(108, 130, 9, 9), box(114, 130, 9, 9), box(120, 130, 9, 9)]
    const tight = { width: 220, height: 150 }
    const walls = walledIn(ask)
    const put = layOutNames([ask], { ...on({ before: [...before, ...walls], piles }), frame: tight }).names.get('a')!
    expect(put.forced).toBe(true)
    expect(put.place).not.toBe('under')
    // The same tiles as one plate: the name lies under its shape, where it lies on least.
    expect(layOutNames([ask], { ...on({ before: [...before, box(90, 130, 39, 9), ...walls] }), frame: tight }).names.get('a')).toMatchObject({ place: 'under', forced: true })
  })

  it('is not drawn across the middle of a sign’s disc where another place is only under a floor', () => {
    // "A thousand agents…" with the layer Agents solid: Cloud computers is seen past the floor's edge; the places
    // over it and at its right are under the floor, and its own sign's disc stands at its left.
    const cloud = box(544.2, 376.2, 24.1, 17.4)
    const name: NameAsk = { id: 'cloud', width: 73, height: 16, lies: 'under', shape: cloud, sign: true, hand: true }
    const disc: NameSign = { x: 536, y: 382, reach: 13.8, text: null }
    const floored: NameStage = { frame: FRAME, before: [], signs: [disc], tabs: [], lines: [], shapes: [{ id: 'cloud', box: cloud }], covered: (_id, place) => place.y < 374 || place.x > 565 }
    const four = layOutNames([name], { ...floored, before: walledIn(name) }).names.get('cloud')!
    expect(four.forced).toBe(true)
    expect(four.place).not.toBe('left')
    expect(disc.x > four.box.x && disc.x < four.box.x + four.box.width && disc.y > four.box.y && disc.y < four.box.y + four.box.height).toBe(false)
    // And further out it has a place that lies on nothing: clear of the disc, under no floor.
    const put = layOutNames([name], floored).names.get('cloud')!
    expect(put.forced).toBe(false)
    expect(put.out).toBeGreaterThan(0)
    expect(put.out).toBeLessThanOrEqual(NAME_FAR)
    expect(boxMeetsDisc(put.box, disc.x, disc.y, disc.reach, NAME_AIR)).toBe(false)
    expect(floored.covered!('cloud', put.box)).toBe(false)
  })

  it('goes from its place to further out as to another place, softly, and stays through one step of it', () => {
    const at = (out: number | undefined): NamePut => ({ id: 'a', place: 'over', box: box(88, 78 - (out ?? 0), 48, 19), hand: true, near: true, line: null, forced: false, ...(out ? { out } : {}) })
    const whole = { put: at(undefined), shown: 1 }
    // From its place to 28 px out: it fades where it stood, then comes there.
    const going = stepName(whole, at(28), 0.05)
    expect(going.put).toBe(whole.put)
    expect(going.shown).toBeLessThan(1)
    expect(nameFades(whole, at(28))).toBe(true)
    // One step further out is where it stands: its box is this drawing's.
    const far = { put: at(28), shown: 1 }
    expect(stepName(far, at(32), 0.05)).toEqual({ put: at(32), shown: 1 })
    expect(nameFades(far, at(32))).toBe(false)
    expect(stepName(NAME_GONE, at(28), 0.05).put).toEqual(at(28))
  })
})

describe('a name in hand that stands further out is not read as a neighbour’s (3.2 c)', () => {
  // The shape at 200, 200 (24 x 24); its name is 48 x 16. Under: 188, 227. Over: 188, 181. Right: 227, 204. Left: 149, 204.
  const shape = box(200, 200, 24, 24)
  const ask = (more: Partial<NameAsk> = {}): NameAsk => ({ id: 'a', width: 48, height: 16, lies: 'under', shape, hand: true, ...more })
  const on = (more: Partial<NameStage> = {}): NameStage => ({ frame: { width: 600, height: 500 }, before: [], signs: [], tabs: [], lines: [], shapes: [{ id: 'a', box: shape }], ...more })
  /** A tile of work on each of its four places. */
  const piles = [box(207, 229, 9, 9), box(207, 190, 9, 9), box(228, 207, 9, 9), box(187, 207, 9, 9)]

  it('takes the nearest of all its sides: not the side it stood on as far out as that has to go', () => {
    // A plate keeps it off the ground under its shape for 30 px; over its shape it is clear of the tile 12 px out.
    const before = [box(180, 240, 70, 14)]
    expect(layOutNames([ask({ was: 'under' })], on({ piles, before })).names.get('a')).toMatchObject({ place: 'over', out: 12, forced: false })
    // Equally near on two sides, it stays on the side it stands on.
    expect(layOutNames([ask({ was: 'right' })], on({ piles })).names.get('a')).toMatchObject({ place: 'right', forced: false })
    expect(layOutNames([ask({ was: 'left' })], on({ piles })).names.get('a')).toMatchObject({ place: 'left', forced: false })
  })

  it('keeps its side while the camera moves, as far out as that has to go', () => {
    // A second tile at its right: there it is clear of the work 24 px out, over its shape 12 px out.
    const stage = on({ piles: [...piles, box(240, 207, 9, 9)] })
    expect(layOutNames([ask({ was: 'right' })], stage, { moving: true }).names.get('a')).toMatchObject({ place: 'right', out: 24, forced: false })
    // At rest the same stage has it at the nearest of its sides.
    expect(layOutNames([ask({ was: 'right' })], stage).names.get('a')).toMatchObject({ place: 'over', out: 12, forced: false })
  })

  describe('where it would read as a second line of another shape’s name', () => {
    // Walled in at its left, work over it as far as it may stand; a neighbour at its right, nearer the place
    // there than its own shape is. Under its shape it is clear of the work 24 px out: at 188, 251.
    const [, , , left] = walledIn(ask())
    const beside = box(262, 200, 24, 24)
    const hemmed = on({
      piles: [box(207, 229, 9, 20), box(207, 150, 9, 49), box(187, 207, 9, 9)],
      before: [left],
      shapes: [
        { id: 'a', box: shape },
        { id: 'b', box: beside },
        { id: 'c', box: box(150, 300, 24, 24) },
      ],
    })

    it('stands further out where no name is near', () => {
      expect(layOutNames([ask()], hemmed).names.get('a')).toMatchObject({ place: 'under', out: 24, near: true, forced: false, box: box(188, 251, 48, 16) })
    })

    it('is drawn at its shape instead where a name in hand that is laid out before it stands a line over that place', () => {
      // The name of a third shape, in hand and first in the order, stands over its shape, 14 px under the place
      // 24 px out: more than a line apart, and the name in hand stands there.
      const third: NameAsk = { id: 'c', width: 40, height: 16, lies: 'under', shape: box(150, 300, 24, 24), hand: true, was: 'over' }
      const layout = layOutNames([third, ask()], hemmed)
      expect(layout.names.get('c')).toMatchObject({ place: 'over', box: box(142, 281, 40, 16) })
      expect(layout.names.get('a')).toMatchObject({ place: 'under', out: 24 })
      // The third shape nearer: its name 4 px under that place. Read together they are two lines of one name:
      // the name in hand stands at its shape, though a neighbour is nearer there, as on main.
      const near: NameAsk = { ...third, shape: box(170, 290, 24, 24) }
      const stage: NameStage = { ...hemmed, shapes: [hemmed.shapes[0], hemmed.shapes[1], { id: 'c', box: near.shape }] }
      const again = layOutNames([near, ask()], stage)
      expect(again.names.get('c')).toMatchObject({ place: 'over', box: box(162, 271, 40, 16) })
      expect(again.names.get('a')).toMatchObject({ place: 'right', near: false, forced: false, box: box(227, 204, 48, 16) })
    })

    it('is drawn at its shape instead where an ordinary name stands a line under that place, and does not stand past it', () => {
      // A long name over a shape to the lower left: 3 px under the place 24 px out. The place 28 px out would lie
      // on it and push it aside, nearest its own shape as it is: but there the side has ended.
      const lesser: NameAsk = { id: 'c', width: 80, height: 16, lies: 'under', shape: box(150, 289, 24, 24), was: 'over' }
      const stage: NameStage = { ...hemmed, shapes: [hemmed.shapes[0], hemmed.shapes[1], { id: 'c', box: lesser.shape }] }
      const layout = layOutNames([ask(), lesser], stage)
      expect(layout.names.get('a')).toMatchObject({ place: 'right', forced: false, box: box(227, 204, 48, 16) })
      expect(layout.names.get('c')).toMatchObject({ place: 'over', box: box(122, 270, 80, 16) })
      // A name that does not show holds no place.
      expect(layOutNames([ask(), { ...lesser, was: null }], stage).names.get('a')).toMatchObject({ place: 'under', out: 24 })
    })

    it('is tried once more where a name in hand that is laid out after it comes to stand a line under it', () => {
      const later: NameAsk = { id: 'c', width: 40, height: 16, lies: 'under', shape: box(170, 290, 24, 24), hand: true, was: 'over' }
      const stage: NameStage = { ...hemmed, shapes: [hemmed.shapes[0], hemmed.shapes[1], { id: 'c', box: later.shape }] }
      const layout = layOutNames([ask(), later], stage)
      expect(layout.names.get('c')).toMatchObject({ place: 'over', box: box(162, 271, 40, 16) })
      expect(layout.names.get('a')).toMatchObject({ place: 'right', forced: false, box: box(227, 204, 48, 16) })
      // With a tile on the place at its right too, the place 24 px out is its only one: alone it stands there;
      // with the other name under it, it is drawn at its shape all the same, never left as a line of that name.
      const walled: NameStage = { ...stage, piles: [...(stage.piles ?? []), box(228, 207, 9, 9)] }
      expect(layOutNames([ask()], walled).names.get('a')).toMatchObject({ place: 'under', out: 24, forced: false })
      const drawn = layOutNames([ask(), later], walled).names.get('a')!
      expect(drawn.forced).toBe(true)
      expect(drawn.out).toBeUndefined()
    })
  })

  it('does not try a place again that it is barred from, at its shape or further out', () => {
    const first = layOutNames([ask({ was: 'right' })], on({ piles })).names.get('a')!
    expect(first).toMatchObject({ place: 'right', forced: false })
    const next = layOutNames([ask({ was: 'right', barred: [{ place: 'right', out: first.out! }] })], on({ piles })).names.get('a')!
    expect(next.forced).toBe(false)
    expect([next.place, next.out]).not.toEqual(['right', first.out])
    // At its shape: barred from the place under it, a name with every place free stands over it.
    expect(layOutNames([ask()], on()).names.get('a')?.place).toBe('under')
    expect(layOutNames([ask({ barred: [{ place: 'under', out: 0 }] })], on()).names.get('a')).toMatchObject({ place: 'over', forced: false })
  })

  it('is not drawn all the same at a place it is barred from; barred from all, it stays at the side it stands on', () => {
    // No room further out, a tile on each of its places and a plate across the place at its left.
    const stage = on({ before: [...walledIn(ask()), box(149, 204, 48, 16)], piles })
    const least = layOutNames([ask({ was: 'left' })], stage).names.get('a')!
    expect(least.forced).toBe(true)
    expect(least.place).not.toBe('left')
    const next = layOutNames([ask({ was: 'left', barred: [{ place: least.place, out: 0 }] })], stage).names.get('a')!
    expect(next.forced).toBe(true)
    expect(next.place).not.toBe(least.place)
    const all: NameSpot[] = (['under', 'over', 'right', 'left'] as const).map((place) => ({ place, out: 0 }))
    expect(layOutNames([ask({ was: 'left', barred: all })], stage).names.get('a')).toMatchObject({ place: 'left', forced: true })
  })

  it('is tried once more where a name that is drawn all the same has come to lie on it', () => {
    // A second shape at its left, wide and in hand too, with a sign's words on three of its places and no room
    // further out: its name is drawn all the same at its right, where the first name stands 12 px out at its left.
    const beside = box(56, 200, 80, 24)
    const second: NameAsk = { id: 'b', width: 48, height: 16, lies: 'under', shape: beside, hand: true }
    const words = (text: Box): NameSign => ({ x: -50, y: -50, reach: 1, text })
    const stage = on({
      piles,
      before: walledIn(second),
      signs: [words(box(70, 225, 52, 20)), words(box(70, 179, 52, 20)), words(box(3, 202, 52, 20))],
      shapes: [
        { id: 'a', box: shape },
        { id: 'b', box: beside },
      ],
    })
    expect(layOutNames([ask({ was: 'left' })], stage).names.get('a')).toMatchObject({ place: 'left', out: 12 })
    const layout = layOutNames([ask({ was: 'left' }), second], stage)
    const far = layout.names.get('a')!
    const drawn = layout.names.get('b')!
    expect(drawn).toMatchObject({ place: 'right', forced: true })
    expect(far).toMatchObject({ place: 'over', out: 12, forced: false })
    expect(boxesMeet(far.box, drawn.box, NAME_AIR)).toBe(false)
  })

  it('never stands further out than the bound: past it the name is drawn all the same, at one of its places', () => {
    expect(NAME_FAR).toBe(28)
    const walled = layOutNames([ask()], on({ before: walledIn(ask()), piles })).names.get('a')!
    expect(walled.forced).toBe(true)
    expect(walled.out).toBeUndefined()
  })

  it('nearest its own shape it pushes a lesser name aside, as at its place (3.3)', () => {
    // Walled in at its right and its left; under its shape it is clear of the tile 16 px out, over it 24 px out.
    const [, , right, left] = walledIn(ask())
    const beside = box(260, 236, 24, 24)
    const stage = on({
      piles: [box(207, 229, 9, 9), box(207, 178, 9, 21), box(228, 207, 9, 9), box(187, 207, 9, 9)],
      before: [right, left],
      shapes: [
        { id: 'a', box: shape },
        { id: 'b', box: beside },
      ],
    })
    // A neighbour to the lower right whose name stands at its left: on the ground under the shape in hand.
    const neighbour: NameAsk = { id: 'b', width: 40, height: 16, lies: 'under', shape: beside, was: 'left' }
    const layout = layOutNames([ask({ was: 'under' }), neighbour], stage)
    expect(layout.names.get('a')).toMatchObject({ place: 'under', out: 16, near: true, forced: false })
    expect(layout.names.get('b')?.place).not.toBe('left')
  })

  describe('where it is not nearest its own shape, so that nothing says whose it is', () => {
    // Walled in at its right and its left, a pile over it as far as it may stand: only the ground under its shape
    // is left, from 16 px out, and that is nearer the shape below.
    const [, , right, left] = walledIn(ask())
    const hemmed = (below: Box): NameStage =>
      on({
        piles: [box(207, 229, 9, 9), box(190, 229, 9, 9), box(207, 168, 9, 31), box(228, 207, 9, 9), box(187, 207, 9, 9)],
        before: [right, left],
        shapes: [
          { id: 'a', box: shape },
          { id: 'b', box: below },
        ],
      })
    const below = box(200, 262, 24, 24)

    it('stands there while it lies on little of the shape below and no name stands there', () => {
      expect(layOutNames([ask({ was: 'under' })], hemmed(below)).names.get('a')).toMatchObject({ place: 'under', out: 16, near: false, forced: false })
    })

    it('does not take the place where another shape’s name stands: that name stays, and the name in hand is drawn at one of its places', () => {
      // The name of the shape below stands over it: where the name in hand would stand 16 px under its own shape.
      const neighbour: NameAsk = { id: 'b', width: 40, height: 16, lies: 'under', shape: below, was: 'over' }
      const stood = box(192, 243, 40, 16)
      const layout = layOutNames([ask({ was: 'under' }), neighbour], hemmed(below))
      expect(layout.names.get('b')).toMatchObject({ place: 'over', box: stood })
      const put = layout.names.get('a')!
      expect(put.forced).toBe(true)
      expect(put.out).toBeUndefined()
      expect(boxesMeet(put.box, stood, NAME_AIR)).toBe(false)
      // A neighbour whose name does not show holds no place.
      expect(layOutNames([ask({ was: 'under' }), { ...neighbour, was: null }], hemmed(below)).names.get('a')).toMatchObject({ place: 'under', out: 16, forced: false })
    })

    it('does not lie on more than a third of another shape’s picture', () => {
      // A shape right under the place under its own: every place further out would lie on more than half of it.
      const put = layOutNames([ask({ was: 'under' })], hemmed(box(196, 246, 32, 24))).names.get('a')!
      expect(put.forced).toBe(true)
      expect(put.out).toBeUndefined()
    })
  })
})
