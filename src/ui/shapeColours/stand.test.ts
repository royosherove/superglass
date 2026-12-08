import { describe, expect, it } from 'vitest'
import { boxesOverlap, place } from '../kit/placement'
import type { Box } from '../kit/placement'
import { shapesWithTexts, standing } from './stand'
import type { Stand } from './stand'

/**
 * Where the chooser stands, by the boxes alone: a window of 1280 by 720, a bar of 38 px over or under a shape,
 * the chip on the bar, and choosers of the sizes the app draws (two rows: 552 by 145; three: 552 by 201; one
 * row open at a time under the rows' words: 552 by 123).
 */

const WINDOW = { width: 1280, height: 720 }
const TWO = { width: 552, height: 145 }
const THREE = { width: 552, height: 201 }
const ONE_ROW = { width: 552, height: 123 }

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, width, height })
/** A bar of 600 by 38 at `top`, with the chip 200 px in. */
const barAt = (top: number, left = 200) => ({ bar: box(left, top, 600, 38), chip: box(left + 200, top + 5, 28, 28) })

/** The chooser's box as the kit places it for a stand. */
function placed(stand: Stand, size: { width: number; height: number }): Box {
  const at = place(stand.anchor, size, WINDOW, { side: stand.side, align: 'start', gap: 6 })
  return { left: at.left, top: at.top, ...size }
}

const whole = (b: Box) => b.left >= 0 && b.top >= 0 && b.left + b.width <= WINDOW.width && b.top + b.height <= WINDOW.height

describe('where the chooser stands', () => {
  it('beyond the bar, on its away side, where there is room: a shape in the middle of the stage', () => {
    const { bar, chip } = barAt(300)
    const shape = box(440, 360, 120, 70)
    for (const size of [TWO, THREE]) {
      const at = placed(standing(chip, [bar], [shape], 'top', size, WINDOW, false).stand, size)
      expect(at.top + at.height).toBe(bar.top - 6)
      expect(at.left).toBe(chip.left)
      expect(whole(at)).toBe(true)
    }
  })

  it('beyond the shape where the bar stands too near the top for it: never between the two, over the shape', () => {
    const { bar, chip } = barAt(100)
    const shape = box(440, 160, 120, 70)
    for (const size of [TWO, THREE]) {
      const at = placed(standing(chip, [bar], [shape], 'top', size, WINDOW, false).stand, size)
      expect(at.top).toBe(shape.top + shape.height + 6)
      expect([bar, shape].some((b) => boxesOverlap(at, b))).toBe(false)
      expect(whole(at)).toBe(true)
    }
  })

  it('under a bar that stands under its shape, and over the shape where the foot of the window is too near', () => {
    const shape = box(440, 100, 120, 70)
    const top = barAt(190)
    expect(placed(standing(top.chip, [top.bar], [shape], 'bottom', THREE, WINDOW, false).stand, THREE).top).toBe(top.bar.top + 38 + 6)
    const low = box(440, 480, 120, 70)
    const foot = barAt(570)
    const at = placed(standing(foot.chip, [foot.bar], [low], 'bottom', THREE, WINDOW, false).stand, THREE)
    expect(at.top + at.height).toBe(low.top - 6)
  })

  it('beside the bar and the shapes where they are too tall for a place above or below: on the right first', () => {
    const { bar, chip } = barAt(506, 60)
    const shapes = [box(150, 120, 160, 80), box(155, 250, 150, 150), box(180, 420, 96, 70)]
    const at = placed(standing(chip, [bar], shapes, 'bottom', THREE, WINDOW, false).stand, THREE)
    expect(at.left).toBe(bar.left + bar.width + 6)
    expect([bar, ...shapes].some((b) => boxesOverlap(at, b))).toBe(false)
    expect(whole(at)).toBe(true)
  })

  it('on the left where the right has no room either', () => {
    const { bar, chip } = barAt(506, 660)
    const shapes = [box(800, 120, 160, 80), box(800, 420, 96, 70)]
    const at = placed(standing(chip, [bar], shapes, 'bottom', THREE, WINDOW, false).stand, THREE)
    expect(at.left + at.width).toBe(bar.left - 6)
    expect([bar, ...shapes].some((b) => boxesOverlap(at, b))).toBe(false)
  })
})

describe('a chooser with no room for every row', () => {
  /** Ten shapes in two lines under their bar, as a marquee caught them: 160 px over the bar, 139 under the shapes. */
  const { bar, chip } = barAt(174, 309)
  const shapes = [82, 257, 432, 607, 782].flatMap((left) => [box(left, 220, 173, 120), box(left, 441, 173, 140)])

  it('is asked to show one row at a time, and then stands clear of the bar and of every selected shape', () => {
    const asked = standing(chip, [bar], shapes, 'top', THREE, WINDOW, false)
    expect(asked.oneRow).toBe(true)
    const small = standing(chip, [bar], shapes, 'top', ONE_ROW, WINDOW, true)
    expect(small.oneRow).toBe(true)
    const at = placed(small.stand, ONE_ROW)
    expect([bar, ...shapes].some((b) => boxesOverlap(at, b))).toBe(false)
    expect(whole(at)).toBe(true)
  })

  it('keeps every row where they find a clear place', () => {
    const one = barAt(300)
    expect(standing(one.chip, [one.bar], [box(440, 360, 120, 70)], 'top', THREE, WINDOW, false).oneRow).toBe(false)
  })

  it('stays at one row while it is open, also where every row would find room again', () => {
    const one = barAt(300)
    expect(standing(one.chip, [one.bar], [box(440, 360, 120, 70)], 'top', ONE_ROW, WINDOW, true).oneRow).toBe(true)
  })

  it('keeps clear of the bar where one row finds no place clear of the shapes either: the chip is seen', () => {
    const wide = box(100, 20, 1080, 38)
    const zone = box(40, 70, 1200, 620)
    const { stand, oneRow } = standing(box(300, 25, 28, 28), [wide], [zone], 'top', ONE_ROW, WINDOW, true)
    const at = placed(stand, ONE_ROW)
    expect(oneRow).toBe(true)
    expect(boxesOverlap(at, wide)).toBe(false)
    expect(whole(at)).toBe(true)
  })

  it('stands as the bar asks before it is drawn and has a size', () => {
    const drawn = standing(chip, [bar], shapes, 'top', { width: 0, height: 0 }, WINDOW, false)
    expect(drawn).toEqual({ stand: { anchor: { left: chip.left, width: chip.width, top: bar.top, height: 581 - bar.top }, side: 'top' }, oneRow: false })
  })
})

describe('what of the selected shapes the chooser keeps clear of', () => {
  // As the card drew them at 1280 by 720 in 3D: a shape, its readable name 5 px into the chooser's place, and the line under the name.
  const shape = box(452, 347, 94, 68)
  const name = box(475, 410, 56, 16)
  const line = box(428, 447, 92, 18)

  it('is the shapes alone where the scene writes nothing at them', () => {
    expect(shapesWithTexts([shape], [], [])).toEqual([shape])
  })

  it('holds the readable name of a shape in hand and the line that hangs under that name', () => {
    expect(shapesWithTexts([shape], [name], [line])).toEqual([shape, name, line])
  })

  it('holds a line that hangs under the shape itself', () => {
    const under = box(430, 424, 92, 18)
    expect(shapesWithTexts([shape], [], [under])).toEqual([shape, under])
  })

  it('leaves out the line under another shape', () => {
    expect(shapesWithTexts([shape], [name], [box(729, 460, 92, 18)])).toEqual([shape, name])
  })

  it('moves the chooser off the name it lay on while the shape alone was counted, in the form that finds room', () => {
    // The bar stands over the shape's body, too near the window's top for the chooser to stand over it.
    const { bar, chip } = barAt(240)
    const size = { width: 552, height: 252 }
    const before = standing(chip, [bar], [shape], 'top', size, WINDOW, false)
    expect(boxesOverlap(placed(before.stand, size), name)).toBe(true)
    const clear = shapesWithTexts([shape], [name], [line])
    const asked = standing(chip, [bar], clear, 'top', size, WINDOW, false)
    // As the chip does: a chooser that is asked to show one row at a time is drawn smaller and asks again.
    const drawn = asked.oneRow ? ONE_ROW : size
    const now = asked.oneRow ? standing(chip, [bar], clear, 'top', drawn, WINDOW, true) : asked
    for (const kept of [bar, ...clear]) expect(boxesOverlap(placed(now.stand, drawn), kept)).toBe(false)
    expect(whole(placed(now.stand, drawn))).toBe(true)
  })
})
