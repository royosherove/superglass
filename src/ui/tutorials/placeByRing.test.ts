import { describe, expect, it } from 'vitest'
import type { Box, WelcomePlace } from '../factory/welcomeOnce'
import { placeCard } from './place'
import { FILM_ROOM, placeByRing, RING_CLEAR } from './placeByRing'
import type { BesideWhat, Ringed } from './placeByRing'

/*
 * Where the tutorial's card stands, on the stage as it was measured in the app at 1280 x 720 (the stage 932 x 614,
 * its corner at 52, 80 of the window; the card 520 wide): beside a ring round a control, on its own row for a
 * ring round a shape and with no ring, and on nothing it must keep off.
 */

const STAGE = { width: 932, height: 614 }
/** As the card measures with a clip in it: 158 tall at its full width, taller when it is narrower. */
const heightAt = (width: number): number => (width >= 440 ? 158 : 200)
const HALO = 17
const ringed = (left: number, top: number, right: number, bottom: number): Ringed => ({ box: { left, top, right, bottom }, halo: HALO })
const roundShape = (left: number, top: number, right: number, bottom: number): Ringed => ({ ...ringed(left, top, right, bottom), onStage: true })
/** The bars along the foot of the stage, and the open view's card at the top left. */
const BARS: Box = { left: 12, top: 564, right: 920, bottom: 602 }
const VIEW_CARD: Box = { left: 12, top: 12, right: 352, bottom: 440 }
/** The Edit menu, open under the menu bar: it hangs over the top left of the stage. */
const EDIT_MENU: Box = { left: 29, top: -40, right: 247, bottom: 498 }
/** The card's row with nothing else at the top of the stage, and what it keeps from the stage's sides off that row. */
const ROW = 12
const SIDE = 20

const beside = (ring: Ringed | null, more: Partial<BesideWhat> = {}): BesideWhat => ({ ring, over: [], stands: null, ...more })
const place = (others: readonly Box[], what: BesideWhat, stage = STAGE): WelcomePlace => placeByRing(stage, others, heightAt, false, what)
const boxOf = ({ left, top, width }: WelcomePlace): Box => ({ left, top, right: left + width, bottom: top + heightAt(width) })
const meet = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
const reach = ({ box, halo }: Ringed): Box => ({ left: box.left - halo - RING_CLEAR, top: box.top - halo - RING_CLEAR, right: box.right + halo + RING_CLEAR, bottom: box.bottom + halo + RING_CLEAR })

/** The rings of the tasks that were measured, each in the stage's own pixels: what it is round, and where the card is due. */
const CASES: Array<{ round: string; ring: Ringed; others: Box[]; over?: Box[]; left: number; top: number }> = [
  // The controls above and beside the stage: the card's row is beside them, and it goes along it.
  { round: '“Edit” on the menu bar, above the stage’s left', ring: ringed(26, -75, 71, -41), others: [BARS], left: 20, top: ROW },
  { round: '“Undo” in the open Edit menu, which hangs over the stage', ring: ringed(32, -36, 244, -10), others: [BARS], over: [EDIT_MENU], left: 259, top: ROW },
  { round: 'the 2D and 3D switch of the top bar, above the stage’s right', ring: ringed(733, -75, 858, -41), others: [BARS], left: 392, top: ROW },
  { round: 'the switch “One piece of work | All the work” in the side panel, right of the stage and level with the row', ring: ringed(1058, 71, 1219, 101), others: [BARS], left: 392, top: ROW },
  { round: 'the button “Add layer above” in the side panel', ring: ringed(1170, 6, 1194, 30), others: [BARS], left: 392, top: ROW },
  // The controls at the stage's foot: the row is far, so the card leaves it and stands against the ring's reach.
  { round: '“Zoom in” on the bar at the stage’s foot, at its right: right over it', ring: ringed(884, 566, 918, 600), others: [BARS], left: 392, top: 387 },
  { round: '“Play” on the bar at the stage’s foot, left of its middle: right over it', ring: ringed(395, 566, 429, 600), others: [BARS], left: 152, top: 387 },
  { round: 'the tile of the rail that opens the list of commands, left of the stage’s foot: level with it, over the bars', ring: ringed(-47, 529, -5, 571), others: [BARS], left: SIDE, top: 394 },
  // The stage itself: the card keeps its row and stands right over the shape.
  { round: 'a shape in the middle of the drawing', ring: roundShape(563, 275, 935, 481), others: [BARS], left: 392, top: ROW },
  { round: 'the open view’s own card, at the top left: the halo’s reach is kept off the card', ring: ringed(9, 9, 355, 443), others: [VIEW_CARD, BARS], left: 376, top: ROW },
]

describe('placeByRing', () => {
  it.each(CASES)('round $round: the card stands at $left, $top', ({ ring, others, over = [], left, top }) => {
    expect(place(others, beside(ring, { over }))).toEqual({ left, top, width: placeCard(STAGE, others, heightAt, false).width })
  })

  it.each(CASES)('round $round: never on the ring, its halo or 4 px beside it, on nothing that floats, under no open menu, and whole on the stage', ({ ring, others, over = [] }) => {
    const card = boxOf(place(others, beside(ring, { over })))

    expect([reach(ring), ...others, ...over].filter((box) => meet(card, box))).toEqual([])
    expect([card.left >= 12, card.right <= STAGE.width - 12, card.top >= 12, card.bottom <= STAGE.height - 12]).toEqual([true, true, true, true])
  })

  it.each(CASES)('round $round: on its row, or where it touches no edge of the stage, so the stage frames the drawing as it did', ({ ring, others, over = [] }) => {
    const row = placeCard(STAGE, others, heightAt, false)
    const stands = place(others, beside(ring, { over }))
    const card = boxOf(stands)
    const touchesNoEdge = card.left >= SIDE && card.top >= SIDE && card.right <= STAGE.width - SIDE && card.bottom <= STAGE.height - SIDE

    expect(stands.width).toBe(row.width)
    expect(stands.top === row.top || touchesNoEdge).toBe(true)
  })

  it('stands flush over a button at the stage’s foot also where the card is a part of a pixel taller than a whole number', () => {
    // As it was measured in "Scenarios": a card of two lines is 101.19 px tall, and a place rounded into the ring's reach was no place.
    const tall = (): number => 101.19
    const stands = placeByRing(STAGE, [BARS], tall, false, beside(ringed(395, 566, 429, 600)))

    expect(stands).toEqual({ left: 152, top: 566 - HALO - RING_CLEAR - 102, width: 520 })
  })

  it('is made narrower where an open menu leaves no place of its width, and stands beside the row that is ringed in that menu', () => {
    // As it was measured in Basic with the Layers menu open: the menu hangs over the stage from 182 to 495, nearly
    // to its foot, and 405 px are left on its right: the card of 520 px lay under the menu.
    const BASIC = { width: 932, height: 650 }
    const LAYERS_MENU: Box = { left: 182, top: -4, right: 495, bottom: 621 }
    const ROW_OF_MENU = ringed(183, 501, 494, 533)
    const stands = placeByRing(BASIC, [{ left: 662, top: 600, right: 920, bottom: 638 }], heightAt, false, beside(ROW_OF_MENU, { over: [LAYERS_MENU] }))
    const card = boxOf(stands)

    expect(stands.width).toBe(320)
    expect([meet(card, LAYERS_MENU), meet(card, reach(ROW_OF_MENU))]).toEqual([false, false])
    // Right of the row, level with it.
    expect([card.left - ROW_OF_MENU.box.right, card.top < ROW_OF_MENU.box.bottom && card.bottom > ROW_OF_MENU.box.top]).toEqual([HALO + RING_CLEAR, true])
  })

  it('stands on the open view’s card, narrower, where two open menus and that card leave no clear place: never under a menu', () => {
    // As it was measured in Simulate with the Factory menu and its submenu open: they hang over the stage from 281
    // to 814, and the view's card stands at its left.
    const FACTORY_MENU: Box = { left: 281, top: -40, right: 518, bottom: 576 }
    const SUBMENU: Box = { left: 516, top: 163, right: 814, bottom: 632 }
    const SIMULATE_CARD: Box = { left: 12, top: 12, right: 352, bottom: 438 }
    const ROW_OF_SUBMENU = ringed(517, 268, 813, 300)
    const stands = place([SIMULATE_CARD, BARS], beside(ROW_OF_SUBMENU, { over: [FACTORY_MENU, SUBMENU] }))
    const card = boxOf(stands)

    expect([meet(card, FACTORY_MENU), meet(card, SUBMENU), meet(card, reach(ROW_OF_SUBMENU))]).toEqual([false, false, false])
    expect([stands.width, meet(card, SIMULATE_CARD)]).toEqual([240, true])
  })

  it('takes its own width again once a place of that width is clear: the menu is closed', () => {
    const narrow = { left: 515, top: 380, width: 320 }

    expect(place([BARS], beside(ringed(26, -75, 71, -41), { stands: narrow })).width).toBe(520)
  })

  it('keeps off the legend where it leaves its row, though the legend gives way to it on the row', () => {
    // After Play the bar's buttons stand at the stage's left, and the legend in the corner over them.
    const LEGEND: Box = { left: 12, top: 522, right: 122, bottom: 556 }
    const NEXT_STEP = ringed(104, 566, 138, 600)
    const without = boxOf(place([BARS], beside(NEXT_STEP)))
    const card = boxOf(place([BARS], beside(NEXT_STEP, { yields: [LEGEND] })))

    expect([meet(without, LEGEND), meet(card, LEGEND), meet(card, reach(NEXT_STEP))]).toEqual([true, false, false])
    // On its row the card stands where it did: the legend narrows nothing there.
    expect(place([BARS], beside(null, { yields: [LEGEND] }))).toEqual(placeCard(STAGE, [BARS], heightAt, false))
  })

  it('stands where placeCard puts it with no ring to stand beside: a ring round a whole part of the window narrows nothing', () => {
    for (const others of [[BARS], [VIEW_CARD, BARS]]) expect(place(others, beside(null))).toEqual(placeCard(STAGE, others, heightAt, false))
  })

  it('goes along its row, out from under a menu that opens over it, with no ring as well', () => {
    expect(place([BARS], beside(null, { over: [EDIT_MENU] }))).toEqual({ left: EDIT_MENU.right + 12, top: ROW, width: 520 })
  })

  it('stays where it stands while that place holds: a ring that is still there moves it no second time', () => {
    const onRow = { left: 300, top: ROW, width: 520 }
    const overPlay = { left: 300, top: 380, width: 520 }

    expect(place([BARS], beside(ringed(26, -75, 71, -41), { stands: onRow }))).toBe(onRow)
    expect(place([BARS], beside(ringed(395, 566, 429, 600), { stands: overPlay }))).toBe(overPlay)
  })

  it('comes back to where it stood though what gives way to it took that place meanwhile; a card that stands there keeps off it', () => {
    const overPlay = { left: 300, top: 380, width: 520 }
    const PLAY = ringed(395, 566, 429, 600)
    // The bar over the shape in hand, which stood under the shape while the card stood here.
    const BAR_OVER_SHAPE: Box = { left: 273, top: 400, right: 911, bottom: 438 }
    const standing = place([BARS], beside(PLAY, { yields: [BAR_OVER_SHAPE], stands: overPlay }))

    expect(place([BARS], beside(PLAY, { yields: [BAR_OVER_SHAPE], stands: overPlay, comesBack: true }))).toBe(overPlay)
    expect(meet(boxOf(standing), BAR_OVER_SHAPE)).toBe(false)
  })

  it('moves once more when a menu opens over the place it stands in, and stands beside that menu', () => {
    const stands = place([BARS], beside(ringed(26, -75, 71, -41)))
    const moved = place([BARS], beside(ringed(26, -75, 71, -41), { over: [EDIT_MENU], stands }))

    expect([stands.left, moved.left]).toEqual([20, EDIT_MENU.right + 12])
  })

  it('goes back to its row for a ring round a shape, and with no ring: the place it had beside a button is not kept', () => {
    const overPlay = { left: 152, top: 387, width: 520 }

    expect(place([BARS], beside(roundShape(563, 275, 935, 481), { stands: overPlay }))).toEqual({ left: 392, top: ROW, width: 520 })
    expect(place([BARS], beside(null, { stands: overPlay }))).toEqual(placeCard(STAGE, [BARS], heightAt, false))
  })

  it('is placed anew when the stage has given it another row: the place it stood in is not kept', () => {
    const stands = { left: 20, top: 200, width: 520 }

    expect(place([BARS], beside(roundShape(563, 275, 935, 481), { stands }))).toEqual({ left: 392, top: ROW, width: 520 })
  })

  it('leaves its row where a ring round a shape lies across it, and stands under that ring', () => {
    // A ring as wide as the stage, across the card's row.
    const across = roundShape(0, 40, 932, 80)

    expect(place([BARS], beside(across))).toEqual({ left: 206, top: 80 + HALO + RING_CLEAR, width: 520 })
  })

  describe('over the drawing', () => {
    const ZOOM_IN = ringed(884, 566, 918, 600)
    /** The card's usual place right over "Zoom in", and a shape whose lower half lies there. */
    const USUAL = { left: 392, top: 387, width: 520 }
    const PACK: Box = { left: 600, top: 300, right: 800, bottom: 430 }
    /** A drawing that fills the stage under the card's row. */
    const WHOLE_DRAWING: Box = { left: 100, top: 180, right: 900, bottom: 540 }

    /** How far a card stands from a ring, as the crow flies; 0 where they share a point. */
    const gapTo = ({ box }: Ringed, card: Box): number => Math.hypot(Math.max(0, box.left - card.right, card.left - box.right), Math.max(0, box.top - card.bottom, card.top - box.bottom))
    /** How much of some shapes lies under a card there, in square pixels. */
    const underCard = (at: WelcomePlace, shapes: readonly Box[]): number => {
      const card = boxOf(at)
      return shapes.reduce((sum, shape) => sum + Math.max(0, Math.min(card.right, shape.right) - Math.max(card.left, shape.left)) * Math.max(0, Math.min(card.bottom, shape.bottom) - Math.max(card.top, shape.top)), 0)
    }

    it('is made narrower for a place beside the ring that lies on no shape', () => {
      // A shape under the left of the card's usual place: no card of the row's width stands beside the ring and off it.
      const UNDER_ITS_LEFT: Box = { left: 400, top: 380, right: 480, bottom: 500 }
      expect(place([BARS], beside(ZOOM_IN))).toEqual(USUAL)
      const stands = place([BARS], beside(ZOOM_IN, { shapes: [UNDER_ITS_LEFT] }))
      const card = boxOf(stands)

      expect([stands.width, meet(card, UNDER_ITS_LEFT), meet(card, reach(ZOOM_IN)), meet(card, BARS)]).toEqual([320, false, false, false])
      expect(gapTo(ZOOM_IN, card)).toBe(HALO + RING_CLEAR)
    })

    it('stays beside the ring, on a shape whose lower half lies there, where no place within two reaches of the ring lies on no shape', () => {
      // Right over the shape the card would stand 270 px from the ring, left of it 289 px: neither is one glance from the ring.
      const stands = place([BARS], beside(ZOOM_IN, { shapes: [PACK] }))

      // At the ring's left, level with its reach and flush over the bars: 7 px lower than right over the ring, so less of the shape lies under it.
      expect(stands).toEqual({ left: ZOOM_IN.box.left - HALO - RING_CLEAR - 520, top: 394, width: 520 })
      expect(underCard(stands, [PACK])).toBeLessThan(underCard(USUAL, [PACK]))
    })

    it('takes the place beside the ring that covers the least of the drawing, at its own width: it is not made narrower only to cover less', () => {
      const stands = place([BARS], beside(ZOOM_IN, { shapes: [WHOLE_DRAWING] }))

      expect(stands.width).toBe(520)
      expect(gapTo(ZOOM_IN, boxOf(stands))).toBeLessThanOrEqual(120)
      expect(underCard(stands, [WHOLE_DRAWING])).toBeLessThan(underCard(USUAL, [WHOLE_DRAWING]))
    })

    describe('as it was measured at 1280 x 720', () => {
      /** The card with one line of words, as tall as the app lays it at each of its widths. */
      const measured = (heights: Record<number, number>) => (width: number) => heights[width]
      const FOOT_BARS: Box[] = [
        { left: 662, top: 564, right: 920, bottom: 602 },
        { left: 393, top: 564, right: 539, bottom: 602 },
      ]
      const LEGEND: Box = { left: 12, top: 522, right: 122, bottom: 556 }
      const PLAY = ringed(395, 566, 429, 600)
      /** The thirteen shapes of “Agent platform 2027” as “Scenarios” opens on them: three rows, the lowest 67 px over the bars. */
      const PLATFORM: Box[] = [
        [63, 192, 116, 245], [699, 189, 750, 248], [63, 322, 115, 370], [189, 316, 244, 374], [309, 325, 377, 366], [417, 326, 523, 364], [570, 316, 625, 374],
        [821, 321, 882, 370], [50, 449, 128, 496], [179, 451, 253, 493], [308, 450, 378, 494], [444, 446, 497, 499], [568, 449, 626, 497],
      ].map(([left, top, right, bottom]) => ({ left, top, right, bottom }))
      /** “First steps” as it opens: Order and Pack, 120 px over the bars. */
      const ORDER_AND_PACK: Box[] = [
        { left: 66, top: 284, right: 386, bottom: 444 },
        { left: 546, top: 284, right: 866, bottom: 444 },
      ]

      it('“Scenarios” 1, Play: on no shape, two reaches from the ring at the most, before right over the ring on four shapes', () => {
        const heightOf = measured({ 520: 101.08, 320: 133.08, 240: 151.27 })
        const stands = placeByRing(STAGE, FOOT_BARS, heightOf, false, beside(PLAY, { yields: [LEGEND], shapes: PLATFORM }))
        const card: Box = { left: stands.left, top: stands.top, right: stands.left + stands.width, bottom: stands.top + heightOf(stands.width) }

        expect(PLATFORM.filter((shape) => meet(card, shape))).toEqual([])
        expect(gapTo(PLAY, card)).toBeLessThanOrEqual(2 * 120)
        expect([...FOOT_BARS, LEGEND, reach(PLAY)].filter((box) => meet(card, box))).toEqual([])
      })

      it('“First steps” 1, Zoom in: no place on no shape is within two reaches, so it stands beside the ring on one shape, Pack, not on two', () => {
        const heightOf = measured({ 520: 158, 320: 133.08, 240: 151.27 })
        const stands = placeByRing(STAGE, FOOT_BARS, heightOf, false, beside(ZOOM_IN, { yields: [LEGEND], shapes: ORDER_AND_PACK }))
        const under = (at: WelcomePlace): number => {
          const card: Box = { left: at.left, top: at.top, right: at.left + at.width, bottom: at.top + heightOf(at.width) }
          return ORDER_AND_PACK.reduce((sum, shape) => sum + Math.max(0, Math.min(card.right, shape.right) - Math.max(card.left, shape.left)) * Math.max(0, Math.min(card.bottom, shape.bottom) - Math.max(card.top, shape.top)), 0)
        }

        // Right over the ring. At the ring's left a few pixels fewer would lie under it, of Order as well as of Pack.
        expect(stands).toEqual(USUAL)
        expect(under({ left: ZOOM_IN.box.left - HALO - RING_CLEAR - 520, top: 394, width: 520 })).toBeLessThan(under(USUAL))
      })
    })

    it('keeps the width its film needs where a narrower card would stand beside the ring: with a film in it the card is not made narrower for a better place', () => {
      // The same shape under the left of the card's usual place: without a film the card is 320 px wide beside the ring.
      const UNDER_ITS_LEFT: Box = { left: 400, top: 380, right: 480, bottom: 500 }
      const stands = place([BARS], beside(ZOOM_IN, { shapes: [UNDER_ITS_LEFT], filmed: true }))

      expect(place([BARS], beside(ZOOM_IN, { shapes: [UNDER_ITS_LEFT] })).width).toBe(320)
      expect([stands.width, meet(boxOf(stands), UNDER_ITS_LEFT), meet(boxOf(stands), BARS)]).toEqual([520, false, false])
    })

    it('is made narrower with a film in it too, where its own width has no clear place at all', () => {
      const stands = place([BARS], beside(ringed(183, 501, 494, 533), { over: [{ left: 182, top: -4, right: 700, bottom: 621 }], filmed: true }))

      expect(stands.width).toBeLessThan(520)
    })

    it('with a film in it stands at its own width on no shape, further from the ring, before it stands beside the ring on a shape', () => {
      const stands = place([BARS], beside(ZOOM_IN, { shapes: [PACK], filmed: true }))

      // Without a film it stands beside the ring on the shape, at the same width.
      expect(meet(boxOf(place([BARS], beside(ZOOM_IN, { shapes: [PACK] }))), PACK)).toBe(true)
      expect([stands.width, meet(boxOf(stands), PACK), meet(boxOf(stands), BARS), meet(boxOf(stands), reach(ZOOM_IN))]).toEqual([520, false, false, false])
    })

    describe('with a film in it, where its own width has no place on no shape', () => {
      /** Two columns of the drawing, from the top of the stage down to the bars: between them and beside them a card of 520 px has no room, one of 320 px has. */
      const COLUMNS: Box[] = [
        { left: 360, top: 0, right: 380, bottom: 560 },
        { left: 740, top: 0, right: 760, bottom: 560 },
      ]

      it('is the card without a film: narrower, on no shape, where that card stands', () => {
        const stands = place([BARS], beside(ZOOM_IN, { shapes: COLUMNS, filmed: true }))

        expect(stands).toEqual(place([BARS], beside(ZOOM_IN, { shapes: COLUMNS })))
        expect([stands.width, COLUMNS.filter((shape) => meet(boxOf(stands), shape))]).toEqual([320, []])
      })

      it('lies on a shape only at a width with no room for the film', () => {
        // The drawing fills the stage: the card without a film keeps its width beside the ring; with one it is the widest that has no room for it.
        const stands = place([BARS], beside(ZOOM_IN, { shapes: [WHOLE_DRAWING, ...COLUMNS], filmed: true }))

        expect(place([BARS], beside(ZOOM_IN, { shapes: [WHOLE_DRAWING, ...COLUMNS] })).width).toBe(520)
        expect(stands.width).toBeLessThan(FILM_ROOM)
      })

      it('stays where it stands, narrower, while that place holds', () => {
        const stands = place([BARS], beside(ZOOM_IN, { shapes: COLUMNS, filmed: true }))

        expect(place([BARS], beside(ZOOM_IN, { shapes: COLUMNS, filmed: true, stands }))).toBe(stands)
      })
    })

    it('with a film in it stands on the open view’s card at its own width, on no shape, where the shape in hand leaves no other place of that width', () => {
      // “Bottleneck” with a list open under the drawing, as it was measured: the stage is 384 px tall, the view’s card at its top left.
      const lower = { width: 932, height: 384 }
      const VIEW: Box = { left: 12, top: 12, right: 352, bottom: 258 }
      const FOOT: Box[] = [
        { left: 662, top: 334, right: 920, bottom: 372 },
        { left: 12, top: 334, right: 654, bottom: 372 },
      ]
      const SHAPE: Box = { left: 546, top: 116, right: 738, bottom: 384 }
      const stands = place([VIEW, ...FOOT], beside(ringed(618, 336, 652, 370), { shapes: [SHAPE], own: [SHAPE], viewCards: [VIEW], filmed: true }), lower)

      expect([stands.width, meet(boxOf(stands), SHAPE), meet(boxOf(stands), VIEW)]).toEqual([520, false, true])
    })

    it('is placed as the card without a film on a stage whose row has no room for the film', () => {
      const narrow = { width: 470, height: 614 }
      const shapes: Box[] = [{ left: 150, top: 300, right: 470, bottom: 540 }]
      const ring = ringed(400, 566, 434, 600)

      expect(placeCard(narrow, [], heightAt, false).width).toBeLessThan(FILM_ROOM)
      expect(place([], beside(ring, { shapes, filmed: true }), narrow)).toEqual(place([], beside(ring, { shapes }), narrow))
    })

    it('goes further out on no shape before it goes further out on a shape, where nothing beside the ring is free', () => {
      // The legend at its largest takes every place beside the ring; right over it lies a shape, two reaches from the ring.
      const LEGEND: Box = { left: 300, top: 300, right: 932, bottom: 560 }
      const OVER_IT: Box = { left: 350, top: 100, right: 932, bottom: 280 }
      const card = boxOf(place([BARS], beside(ZOOM_IN, { yields: [LEGEND], shapes: [OVER_IT] })))

      expect([meet(card, OVER_IT), meet(card, LEGEND), meet(card, BARS)]).toEqual([false, false, false])
    })

    it('leaves the ring for the nearest place off the shape in hand, where every place beside the ring lies on that shape', () => {
      const stands = place([BARS], beside(ZOOM_IN, { shapes: [PACK], own: [PACK] }))

      // Right over the shape, 4 px off it: nearer the ring than its row and than any place beside the shape.
      expect(stands).toEqual({ left: USUAL.left, top: PACK.top - 4 - 158, width: 520 })
    })

    it('keeps off the shape the task is about before any other: where every place lies on a shape, it stands on one that is not in hand', () => {
      // Two shapes fill the stage from its top to the bars: the one in hand at the left, another beside it.
      const IN_HAND: Box = { left: 0, top: 0, right: 300, bottom: 560 }
      const OTHER: Box = { left: 310, top: 0, right: 932, bottom: 560 }
      const card = boxOf(place([BARS], beside(ZOOM_IN, { shapes: [IN_HAND, OTHER], own: [IN_HAND] })))

      expect([meet(card, IN_HAND), meet(card, OTHER), meet(card, BARS)]).toEqual([false, true, false])
    })

    it('is made narrower where only a narrower card finds a place on no shape', () => {
      // The view's card takes the stage's left, the shape in hand its right from the top down: 250 px are free between.
      const IN_HAND: Box = { left: 640, top: 0, right: 932, bottom: 560 }
      const stands = place([VIEW_CARD, BARS], beside(ringed(26, -75, 71, -41), { shapes: [IN_HAND], own: [IN_HAND] }))

      expect([stands.width, meet(boxOf(stands), IN_HAND), meet(boxOf(stands), VIEW_CARD)]).toEqual([240, false, false])
    })

    it('moves off a shape in hand that has come to lie under it: the drawing was framed anew', () => {
      const moved = place([BARS], beside(ZOOM_IN, { shapes: [PACK], own: [PACK], stands: USUAL }))

      expect(moved).not.toEqual(USUAL)
      expect(meet(boxOf(moved), PACK)).toBe(false)
    })
  })

  describe('where every clear place lies on the shape in hand (“Bottleneck” 4 at 1280 x 720: the stage 414 px high, the view on one shape)', () => {
    const LOW = { width: 932, height: 414 }
    const heightOf = (width: number): number => ({ 520: 119.27, 320: 151.27, 240: 169.45 })[width] ?? 119.27
    const cardAt = ({ left, top, width }: WelcomePlace): Box => ({ left, top, right: left + width, bottom: top + heightOf(width) })
    const FOOT: Box[] = [
      { left: 662, top: 364, right: 920, bottom: 402 },
      { left: 12, top: 364, right: 654, bottom: 402 },
    ]
    const CARD_OF_VIEW: Box = { left: 12, top: 12, right: 352, bottom: 258 }
    const TOOLBAR: Box = { left: 300, top: 265, right: 924, bottom: 303 }
    const LEGEND: Box = { left: 12, top: 282, right: 252, bottom: 356 }
    const REVIEWERS: Box = { left: 546, top: 94, right: 738, bottom: 318 }
    const KEEP = ringed(618, 366, 652, 400)
    const at = (ring: Ringed, viewCards: Box[]): Box =>
      cardAt(placeByRing(LOW, [...FOOT, CARD_OF_VIEW], heightOf, false, beside(ring, { yields: [TOOLBAR, LEGEND], shapes: [REVIEWERS], own: [REVIEWERS], viewCards })))

    it('stands on the open view’s card before it stands on that shape: on no bar, and off what is ringed', () => {
      const card = at(KEEP, [CARD_OF_VIEW])

      expect(meet(at(KEEP, []), REVIEWERS)).toBe(true)
      expect([meet(card, REVIEWERS), meet(card, CARD_OF_VIEW)]).toEqual([false, true])
      expect([...FOOT, TOOLBAR, LEGEND, reach(KEEP)].filter((box) => meet(card, box))).toEqual([])
    })

    it('never stands on the view’s card where the ring is on that card: what is ringed there must be seen', () => {
      const ON_THE_CARD = ringed(100, 200, 220, 230)

      expect(meet(at(ON_THE_CARD, [CARD_OF_VIEW]), CARD_OF_VIEW)).toBe(false)
    })
  })

  describe('beside a dialog that takes the stage nearly from side to side', () => {
    /** The Export dialog at 1280 x 720, in the stage's own pixels: 204 px of the stage are left of it, nothing under it. */
    const DIALOG: Box = { left: 204, top: -53, right: 972, bottom: 613 }
    /** The part of a card's width that lies under the dialog, which is taller than the stage. */
    const hiddenPart = (card: Box): number => Math.max(0, Math.min(card.right, DIALOG.right) - Math.max(card.left, DIALOG.left)) / (card.right - card.left)

    it('stands at the stage’s edge where the most of it shows, the narrowest it can be: never in the middle of its row, wholly under the dialog', () => {
      const stands = place([BARS], beside(null, { over: [DIALOG] }))

      expect(stands).toEqual({ left: SIDE, top: ROW, width: 240 })
      expect(hiddenPart(boxOf(stands))).toBeLessThan(0.25)
      expect(hiddenPart(boxOf(placeCard(STAGE, [BARS], heightAt, false)))).toBe(1)
    })
  })

  describe('under a pointer that rests on it', () => {
    const PLAY = ringed(395, 566, 429, 600)
    const overPlay = { left: 152, top: 387, width: 520 }
    const underPointer = { stands: overPlay, held: true, underPointer: true }

    it('does not leave though another task began and its ring is elsewhere: no other button of the card comes under the pointer', () => {
      expect(place([BARS], beside(ringed(26, -75, 71, -41), underPointer))).toBe(overPlay)
    })

    it('does not leave where a list opened under the drawing and the stage now ends above its foot: the next press lands on the card, not on that list', () => {
      const lower = { width: 932, height: 480 }

      expect(boxOf(overPlay).bottom).toBeGreaterThan(lower.height)
      expect(placeByRing(lower, [], heightAt, false, beside(PLAY, underPointer))).toBe(overPlay)
    })

    it('does not leave where it hides what is ringed: it goes to its place once the pointer has left it', () => {
      const underIt = ringed(300, 420, 334, 454)

      expect(place([BARS], beside(underIt, underPointer))).toBe(overPlay)
      expect(meet(boxOf(place([BARS], beside(underIt))), reach(underIt))).toBe(false)
    })

    it('does not leave a shape that came under it, nor what opened over it', () => {
      expect(place([BARS], beside(PLAY, { ...underPointer, shapes: [{ left: 200, top: 300, right: 400, bottom: 430 }], over: [{ left: 100, top: 300, right: 300, bottom: 500 }] }))).toBe(overPlay)
    })
  })

  describe('while the ring it goes to next is on its way, with no pointer on it', () => {
    const PLAY = ringed(395, 566, 429, 600)
    const overPlay = { left: 152, top: 387, width: 520 }

    it('stays where it stands though the ring of the task before is elsewhere: it goes once, to the ring that comes', () => {
      const elsewhere = ringed(26, -75, 71, -41)

      expect(place([BARS], beside(elsewhere, { stands: null }))).not.toEqual(overPlay)
      expect(place([BARS], beside(elsewhere, { stands: overPlay, held: true }))).toBe(overPlay)
    })

    it('stays on a shape that came under it, too', () => {
      expect(place([BARS], beside(PLAY, { stands: overPlay, held: true, shapes: [{ left: 200, top: 300, right: 400, bottom: 430 }] }))).toBe(overPlay)
    })

    it('stays where only the halo or an edge of what is ringed comes under it: the thing can still be seen and pressed', () => {
      const edgeUnderIt = ringed(600, 520, 800, 640)

      expect(meet(boxOf(overPlay), edgeUnderIt.box)).toBe(true)
      expect(place([BARS], beside(edgeUnderIt, { stands: overPlay, held: true }))).toBe(overPlay)
    })

    it('stays under what opens over it: what “Do it for me” opens is gone at once', () => {
      expect(place([BARS], beside(PLAY, { stands: overPlay, held: true, over: [{ left: 100, top: 300, right: 300, bottom: 500 }] }))).toBe(overPlay)
    })

    it('leaves a place the stage no longer holds whole: a list opened under the drawing and the stage is lower', () => {
      const lower = { width: 932, height: 480 }
      const moved = placeByRing(lower, [], heightAt, false, beside(PLAY, { stands: overPlay, held: true }))

      expect(boxOf(moved).bottom).toBeLessThanOrEqual(lower.height)
    })

    it('leaves all the same where it would hide what is ringed', () => {
      const underIt = ringed(300, 420, 334, 454)
      const moved = place([BARS], beside(underIt, { stands: overPlay, held: true }))

      expect(meet(boxOf(moved), reach(underIt))).toBe(false)
    })
  })

  describe('in a narrow window, where the side panel floats over the stage’s right and the open view’s card stands at its left', () => {
    const NARROW = { width: 848, height: 414 }
    const CARD_OF_VIEW: Box = { left: 9, top: 9, right: 375, bottom: 300 }
    const FOOT: Box = { left: 561, top: 369, right: 649, bottom: 397 }
    const SIDE_PANEL: Box = { left: 552, top: 0, right: 848, bottom: 594 }
    /** The switch “One piece of work | All the work”, in the floating panel. */
    const SWITCH = ringed(678, 71, 839, 101)

    it('never stands under the panel, nor on the switch that is ringed in it', () => {
      const card = boxOf(place([CARD_OF_VIEW, FOOT], beside(SWITCH, { over: [SIDE_PANEL] }), NARROW))

      expect([meet(card, SIDE_PANEL), meet(card, reach(SWITCH))]).toEqual([false, false])
      expect([card.left >= 12, card.right <= SIDE_PANEL.left - 12]).toEqual([true, true])
    })

    it('stands on the open view’s card there, for want of any other place: its own words and buttons stay in reach', () => {
      const stands = place([CARD_OF_VIEW, FOOT], beside(SWITCH, { over: [SIDE_PANEL] }), NARROW)

      expect(meet(boxOf(stands), CARD_OF_VIEW)).toBe(true)
      expect(stands).toEqual({ left: SIDE_PANEL.left - 12 - stands.width, top: ROW, width: stands.width })
    })

    it('goes out from under the panel with no ring as well', () => {
      const card = boxOf(place([CARD_OF_VIEW, FOOT], beside(null, { over: [SIDE_PANEL] }), NARROW))

      expect(meet(card, SIDE_PANEL)).toBe(false)
    })
  })
})
