import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { conceptById, createNode } from '../model/defaults'
import { flattenElement, type Point } from './flatten'
import { paintedArtwork } from './painted'
import { parseArtwork, type ArtElement, type Artwork } from './parse'
import { CLASSIC_THEME, packArtwork, shapeThemes } from './registry'
import { fallbackTile } from './tile'

/**
 * The tiles of Icon tiles whose mark is a drawing of our own that recalls a logo and that stand on the tile the app
 * made for their shape: everything but the mark is that tile, and the mark is a few plain strokes in its one ink.
 */
interface DrawnMark {
  id: string
  /** The fill of the body, from the file of the shape. */
  body: string
  /** How many plain forms the mark is. */
  forms: number
}

const MARKS: readonly DrawnMark[] = [
  // A ring and one slanted stroke from the lower left to the upper right, through the ring and past it at both ends.
  { id: 'grok-bot', body: '#646d83', forms: 2 },
  // A lying eight of two closed loops that meet in one point, the left loop plainly larger than the right.
  { id: 'meta-muse', body: '#0668e1', forms: 2 },
]

/** The square of the sign of a cloud tile: 44 units about the point 55, 49. */
const ROOM = { left: 33, top: 27, right: 77, bottom: 71 }
/** The thinnest line that a mark may have, in the units of the tile. */
const THINNEST = 4

/** A fill and a mark colour that no tile of the app has. */
const MOSS = '#3d5a34'
const PEACH = '#ffd3b0'

const fileOf = (id: string): string => readFileSync(new URL(`../../builtin/tiles/iconSet/${id}.svg`, import.meta.url), 'utf8')
const madeTile = (id: string): string => fallbackTile(conceptById(id)!) as string
const read = (text: string): Artwork => parseArtwork(text).artwork as Artwork
const marksOf = (artwork: Artwork): ArtElement[] => artwork.elements.filter((element) => element.role === 'mark')
const withoutMark = (text: string): string => text.split('\n').filter((line) => !line.includes('data-role="mark"')).join('\n')
const pointsOf = (element: ArtElement): Point[] => flattenElement(element.tag, element.geometry).flatMap((ring) => ring.points)
const boxOf = (points: readonly Point[]) => {
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
}
const far = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

describe('a tile whose mark recalls a logo, on the tile the app made for its shape', () => {
  it.each(MARKS)('$id: the file is read with nothing wrong, and before its mark stand the body in its fill and the inner line of the made tile', ({ id, body }) => {
    const { artwork, problems } = parseArtwork(fileOf(id))
    expect(problems).toEqual([])
    const made = read(madeTile(id))
    const before = (artwork as Artwork).elements.filter((element) => element.role !== 'mark')
    expect(before).toEqual(made.elements.filter((element) => element.role !== 'mark'))
    expect(before.map((element) => element.role)).toEqual(['body', 'detail'])
    expect((artwork as Artwork).elements.slice(0, before.length)).toEqual(before)
    expect(before[0].fill).toBe(body)
    expect((artwork as Artwork).bodyFill).toBe(body)
  })

  it.each(MARKS)('$id: the mark is $forms plain forms in the one ink of the made sign, none thinner than 4 units, painted inside the square of the sign', ({ id, forms }) => {
    const marks = marksOf(read(fileOf(id)))
    const [madeSign] = marksOf(read(madeTile(id)))
    expect(marks).toHaveLength(forms)
    expect(forms).toBeGreaterThanOrEqual(1)
    expect(forms).toBeLessThanOrEqual(6)
    for (const mark of marks) {
      expect(mark).toMatchObject({ fill: null, stroke: madeSign.stroke, lineCap: 'round', lineJoin: 'round', opacity: 1 })
      expect(mark.strokeWidth).toBeGreaterThanOrEqual(THINNEST)
      const box = boxOf(pointsOf(mark))
      const reach = mark.strokeWidth / 2
      expect(box.left - reach).toBeGreaterThanOrEqual(ROOM.left)
      expect(box.top - reach).toBeGreaterThanOrEqual(ROOM.top)
      expect(box.right + reach).toBeLessThanOrEqual(ROOM.right)
      expect(box.bottom + reach).toBeLessThanOrEqual(ROOM.bottom)
    }
  })

  it.each(MARKS)('$id: the tile has the size of the made tile, so a laid shape keeps its size', ({ id }) => {
    const drawn = read(fileOf(id))
    const made = read(madeTile(id))
    expect([drawn.width, drawn.depth, drawn.height]).toEqual([made.width, made.depth, made.height])
  })

  it.each(MARKS)('$id: with a fill and a mark colour of a person the body is painted in the fill and every form of the mark in the mark colour', ({ id, forms }) => {
    const painted = paintedArtwork(createNode({ concept: id, theme: 'tiles', layerId: 'a-layer', style: { fill: MOSS, markColor: PEACH } })) as Artwork
    expect(painted.bodyFill).toBe(MOSS)
    expect(painted.elements.find((element) => element.role === 'body')).toMatchObject({ fill: MOSS })
    expect(marksOf(painted).map((mark) => mark.stroke)).toEqual(Array.from({ length: forms }, () => PEACH))
  })

  it.each(MARKS)('$id: but for the lines of its mark the file is the text of the made tile', ({ id }) => {
    expect(withoutMark(fileOf(id))).toBe(withoutMark(madeTile(id)))
    expect(fileOf(id)).not.toBe(madeTile(id))
  })

  it.each(MARKS)('$id: every icon set but Classic shapes shows a picture that holds the mark', ({ id, forms }) => {
    const sets = shapeThemes().filter((set) => set.id !== CLASSIC_THEME)
    expect(sets.length).toBeGreaterThan(1)
    const ofIconTiles = marksOf(read(fileOf(id))).map((mark) => mark.geometry)
    for (const set of sets) {
      const marks = marksOf(packArtwork(`${set.id}/${id}`) as Artwork)
      expect(marks, set.id).toHaveLength(forms)
      expect(marks.map((mark) => mark.geometry), set.id).toEqual(ofIconTiles)
    }
  })
})

describe('what makes each mark the drawing that it is', () => {
  it('Grok Bot: one ring and one straight stroke whose two ends lie outside the ring and whose middle lies inside it', () => {
    const [ring, stroke] = marksOf(read(fileOf('grok-bot')))
    expect(ring.tag).toBe('circle')
    const middle = { x: Number(ring.geometry.cx), y: Number(ring.geometry.cy) }
    const outer = Number(ring.geometry.r) + ring.strokeWidth / 2
    const inner = Number(ring.geometry.r) - ring.strokeWidth / 2
    const [line] = flattenElement(stroke.tag, stroke.geometry)
    expect(flattenElement(stroke.tag, stroke.geometry)).toHaveLength(1)
    expect(line.closed).toBe(false)
    expect(line.points).toHaveLength(2)
    const [from, to] = line.points
    // From the lower left to the upper right.
    expect(from.x).toBeLessThan(to.x)
    expect(from.y).toBeGreaterThan(to.y)
    expect(far(from, middle) - stroke.strokeWidth / 2).toBeGreaterThan(outer)
    expect(far(to, middle) - stroke.strokeWidth / 2).toBeGreaterThan(outer)
    expect(far({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, middle)).toBeLessThan(inner)
  })

  it('Meta Muse: two closed loops that share one point, the left loop at least a third wider and a third taller than the right', () => {
    const loops = marksOf(read(fileOf('meta-muse'))).map((mark) => flattenElement(mark.tag, mark.geometry))
    expect(loops.map((rings) => rings.length)).toEqual([1, 1])
    const [left, right] = loops.map(([ring]) => ring)
    expect([left.closed, right.closed]).toEqual([true, true])
    const shared = left.points[0]
    expect(right.points[0]).toEqual(shared)
    const [leftBox, rightBox] = [boxOf(left.points), boxOf(right.points)]
    expect(leftBox.right).toBeCloseTo(shared.x, 5)
    expect(rightBox.left).toBeCloseTo(shared.x, 5)
    expect(leftBox.width).toBeGreaterThanOrEqual((rightBox.width * 4) / 3)
    expect(leftBox.height).toBeGreaterThanOrEqual((rightBox.height * 4) / 3)
  })
})
