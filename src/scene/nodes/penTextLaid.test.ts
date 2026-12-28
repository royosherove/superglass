import { describe, expect, it, vi } from 'vitest'

/** What the ribbon was asked with last: its strokes and the width of its pen. */
const ribbon = vi.hoisted(() => ({ strokes: [] as readonly Float64Array[], width: 0 }))
vi.mock('../../geometry/strokeRibbon', async (original) => {
  const real = await original<typeof import('../../geometry/strokeRibbon')>()
  return {
    ...real,
    strokeRibbon: (...call: Parameters<typeof real.strokeRibbon>) => {
      ;[ribbon.strokes, ribbon.width] = call
      return real.strokeRibbon(...call)
    },
  }
})

import { FREEHAND } from '../../freehand/line'
import { PEN_LETTERS, penWidth } from '../../freehand/penSigns'
import { RIBBON_PIECES } from '../../geometry/strokeRibbon'
import { PEN_BASE_LINE, penTextLaid } from './penTextLaid'
import type { PenTextAsked, PenTextLaid } from './penTextLaid'
import { layoutText, LINE_HEIGHT } from './textFit'
import { tableTexts } from './textTable.testkit'

/**
 * The name of a shape as the pen lays it, as numbers: the block that it reports held against the block that the
 * layout of a text reckons, and the corners of its ribbon held against the place of its lines.
 */

type Anchors = Pick<PenTextAsked, 'anchorX' | 'anchorY'>
/** The anchors that the names of the stage are set by: on a face, under a shape, in the corner of a zone. */
const ANCHORS: readonly Anchors[] = [
  { anchorX: 'center', anchorY: 'middle' },
  { anchorX: 'center', anchorY: 'top' },
  { anchorX: 'left', anchorY: 'top' },
]

/** The heights that the table of the pen keeps from the base line of a line, as shares of the size: under it and over it. */
const HEIGHTS = { under: 0.25, over: 0.8 }
/** The most that the hand moves a point of a sign, as shares of the size, by the entries of the look: across and up. */
const WOBBLE = { across: FREEHAND.penPush + FREEHAND.penLean * HEIGHTS.over, up: FREEHAND.penOff + FREEHAND.penPush }
/** How far a corner of a ribbon lies from the middle of its stroke at the most, in widths of its pen: at the point of a sharp bend (strokeRibbon.ts). */
const CORNER_REACH = 2

const NAME: PenTextAsked = { text: 'Proof box', fontSize: 15, bold: false, italic: false, maxWidth: 200, anchorX: 'center', anchorY: 'middle', shapeId: 'shape-1' }
const lay = (asked: Partial<PenTextAsked> = {}): PenTextLaid | null => penTextLaid({ ...NAME, ...asked })
const sign = (code: number): string => String.fromCharCode(code)

/** The corners of a ribbon in the plane of the text: x to the right, y up. */
function corners({ ribbon: laid }: PenTextLaid): { x: number; y: number }[] {
  const all: { x: number; y: number }[] = []
  const numbers = laid?.positions ?? new Float32Array(0)
  for (let at = 0; at < numbers.length; at += 3) all.push({ x: numbers[at], y: -numbers[at + 2] })
  return all
}

/** The texts of the table that the pen lays, each at the three anchors. */
function laidOfTable(): { asked: PenTextAsked; laid: PenTextLaid }[] {
  return tableTexts().flatMap(({ text, size, room, cut }, index) =>
    ANCHORS.flatMap((anchors) => {
      const asked: PenTextAsked = { text, fontSize: size, maxWidth: room, bold: cut === 'bold' || cut === 'boldItalic', italic: cut === 'italic' || cut === 'boldItalic', shapeId: `shape-${index}`, ...anchors }
      const laid = penTextLaid(asked)
      return laid ? [{ asked, laid }] : []
    }),
  )
}

describe('the name of a shape as the pen lays it', () => {
  const TABLE = laidOfTable()

  it('lays 523 texts of the table, each at three anchors', () => {
    expect(TABLE.length).toBe(523 * ANCHORS.length)
  })

  it('reports the block that the layout of the text reckons, to a millionth, by its two anchors', () => {
    const apart: string[] = []
    for (const { asked, laid } of TABLE) {
      const { text, fontSize, maxWidth, bold, italic, anchorX, anchorY } = asked
      const reckoned = layoutText(text, fontSize, maxWidth, bold ? (italic ? 'boldItalic' : 'bold') : italic ? 'italic' : 'regular')
      const left = anchorX === 'left' ? 0 : -reckoned.width / 2
      const bottom = anchorY === 'top' ? -reckoned.height : -reckoned.height / 2
      const block = [left, bottom, left + reckoned.width, bottom + reckoned.height]
      if (laid.block.some((edge, at) => !(Math.abs(edge - block[at]) < 1e-6))) apart.push(text)
    }
    expect(apart).toEqual([])
  })

  it('keeps every corner of its ribbon across inside the block, widened by the reach of a corner, the lean of a slanted cut and the wobble', () => {
    const outside: string[] = []
    for (const { asked, laid } of TABLE) {
      const { fontSize, bold, italic } = asked
      const wide = CORNER_REACH * penWidth(fontSize, bold) + WOBBLE.across * fontSize + 1e-3 * fontSize
      const lean = italic ? PEN_LETTERS.lean * fontSize : 0
      const [left, , right] = laid.block
      if (corners(laid).some(({ x }) => x < left - wide - lean * (HEIGHTS.under + WOBBLE.up) || x > right + wide + lean * (HEIGHTS.over + WOBBLE.up))) outside.push(asked.text)
    }
    expect(outside).toEqual([])
  })

  it('keeps every corner up and down within the heights of the pen from the base line of a line, widened likewise', () => {
    const outside: string[] = []
    for (const { asked, laid } of TABLE) {
      const { fontSize, bold } = asked
      const wide = CORNER_REACH * penWidth(fontSize, bold) + WOBBLE.up * fontSize + 1e-3 * fontSize
      const top = laid.block[3]
      const lines = Math.round((top - laid.block[1]) / (LINE_HEIGHT * fontSize))
      const baseLines = Array.from({ length: lines }, (_, line) => top - (line * LINE_HEIGHT + PEN_BASE_LINE) * fontSize)
      const onALine = ({ y }: { y: number }): boolean => baseLines.some((base) => y >= base - HEIGHTS.under * fontSize - wide && y <= base + HEIGHTS.over * fontSize + wide)
      if (!corners(laid).every(onALine)) outside.push(asked.text)
    }
    expect(outside).toEqual([])
  })

  it('sets a second line 1.2 sizes under the first, and each line from the left under a left anchor', () => {
    // One capital on the first line, the same capital after eight spaces on the second: the two are told apart across.
    const laid = lay({ text: 'H\n        H', anchorX: 'left', anchorY: 'top' })!
    const gap = 15 * 1.5
    const first = corners(laid).filter(({ x }) => x < gap)
    const second = corners(laid).filter(({ x }) => x >= gap)
    const middle = (of: { y: number }[]): number => (Math.min(...of.map(({ y }) => y)) + Math.max(...of.map(({ y }) => y))) / 2
    expect(first.length).toBeGreaterThan(0)
    expect(second.length).toBe(first.length)
    expect(Math.abs(middle(first) - middle(second) - LINE_HEIGHT * 15)).toBeLessThan(2 * WOBBLE.up * 15)
    expect(Math.min(...first.map(({ x }) => x))).toBeGreaterThan(-(CORNER_REACH * penWidth(15, false) + WOBBLE.across * 15))
  })

  it('lays a name whose accents come after their letters as the name of one sign a letter, in the same lines', () => {
    const whole = `Caf${sign(233)} M${sign(252)}ller am Hof`
    expect(lay({ text: whole.normalize('NFD'), maxWidth: 60 })).toEqual(lay({ text: whole, maxWidth: 60 }))
    const most = sign(233).repeat(PEN_LETTERS.signs)
    expect(lay({ text: most.normalize('NFD') })?.block).toEqual(lay({ text: most })?.block)
  })

  it('centres each line by its own inked width under a centre anchor', () => {
    const laid = lay({ text: 'HHHHHH\nH', anchorX: 'center', anchorY: 'top' })!
    const second = corners(laid).filter(({ y }) => y < -LINE_HEIGHT * 15)
    const across = second.map(({ x }) => x)
    expect(second.length).toBeGreaterThan(0)
    expect(Math.abs(Math.min(...across) + Math.max(...across))).toBeLessThan(2 * WOBBLE.across * 15 + penWidth(15, false))
  })

  it('lays the same ribbon for the same name of the same shape, to the bit, and another for another shape', () => {
    const once = lay()!.ribbon!
    const again = lay()!.ribbon!
    expect(again.positions).toEqual(once.positions)
    expect(again.indices).toEqual(once.indices)
    expect(lay({ shapeId: 'shape-2' })!.ribbon!.positions).not.toEqual(once.positions)
  })

  it('lays a bold name with the bold pen and a regular one with the regular pen', () => {
    lay({ bold: true })
    expect(ribbon.width).toBe(penWidth(15, true))
    lay({ italic: true })
    expect(ribbon.width).toBe(penWidth(15, false))
    expect(penWidth(15, true)).toBeGreaterThan(penWidth(15, false))
  })

  it('leans a slanted name: the top of an upright stroke stands to the right of its foot', () => {
    /** How far the highest point of the strokes of one small l stands to the right of the lowest. */
    const leans = (italic: boolean): number => {
      lay({ text: 'l', italic, anchorX: 'left' })
      const points = ribbon.strokes.flatMap((stroke) => Array.from({ length: stroke.length / 2 }, (_, at) => ({ x: stroke[at * 2], z: stroke[at * 2 + 1] })))
      const highest = points.reduce((a, b) => (b.z < a.z ? b : a))
      const lowest = points.reduce((a, b) => (b.z > a.z ? b : a))
      return highest.x - lowest.x
    }
    expect(Math.abs(leans(false))).toBeLessThan(2 * WOBBLE.across * 15)
    expect(leans(true)).toBeGreaterThan(PEN_LETTERS.lean * 15 * 0.5)
  })

  it('lays a name of 200 inked signs of the heaviest sign whole, with nothing left over, and no name of 201', () => {
    const heaviest = sign(0x40)
    const whole = lay({ text: heaviest.repeat(PEN_LETTERS.signs), maxWidth: Infinity })!
    expect(whole.ribbon!.left).toBe(0)
    expect(whole.ribbon!.indices.length / 6).toBe(12_000)
    expect(12_000).toBeLessThan(RIBBON_PIECES)
    expect(lay({ text: heaviest.repeat(PEN_LETTERS.signs + 1), maxWidth: Infinity })).toBeNull()
  })

  it('reports the block of words without an inked sign and lays no ribbon for them', () => {
    expect(lay({ text: '  \n ', anchorY: 'top' })).toEqual({ block: [-0, -2 * LINE_HEIGHT * 15, 0, 0], ribbon: null })
  })

  it('lays nothing for words that the pen does not write whole, for a size that is no size and for a ribbon that cannot be made', () => {
    expect(lay({ text: `Caf${sign(1488)} 12` })).toBeNull()
    expect(lay({ fontSize: Number.NaN })).toBeNull()
    expect(lay({ fontSize: 0 })).toBeNull()
    expect(lay({ fontSize: Infinity })).toBeNull()
  })
})
