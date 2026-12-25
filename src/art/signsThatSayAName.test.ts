import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import { flattenElement } from './flatten'
import { paintedArtwork } from './painted'
import type { ArtRole, Artwork } from './parse'
import { packArtwork } from './registry'

/**
 * The tiles of Icon tiles whose sign says the product by the letter of its name or by the plain thing that its name
 * says, in strokes of our own: no logo is recalled. Each sign is the last element of its tile, one stroked path.
 */
interface NameSign {
  id: string
  /** The ink of the sign and the role it says. */
  ink: string
  role: ArtRole
  /** How many times the pen is set down. */
  strokes: number
  /** Left, top, right and bottom of the room that the sign is painted in: half of the tile each way at the most. */
  room: readonly [number, number, number, number]
  /** The roles of the elements before the sign, and the fill of the body. */
  before: readonly ArtRole[]
  body: string
}

const SIGNS: readonly NameSign[] = [
  // A capital J: a bar on top, an upright from its middle, a half round to the left that ends in a short rise.
  { id: 'jenkins', ink: '#ffffff', role: 'detail', strokes: 2, room: [20, 23.5, 78, 71.5], before: ['body'], body: '#cf3a32' },
  // A pipe with one bend: a collar, two walls that turn down by a quarter round, a second collar.
  { id: 'azure-pipelines', ink: '#ffffff', role: 'detail', strokes: 4, room: [21, 24, 79, 72], before: ['body'], body: '#0078d4' },
  // A lying eight: one closed line of two round loops whose straight runs cross in the middle.
  { id: 'azure-devops', ink: '#ffffff', role: 'detail', strokes: 1, room: [29, 30, 87, 76], before: ['body'], body: '#0078d4' },
  // Bricks: three like rectangles, two side by side and one above them over their joint.
  { id: 'databricks', ink: '#141b2d', role: 'mark', strokes: 3, room: [22, 34, 66, 86], before: ['body', 'detail'], body: '#ff3621' },
  // A home router: a low box with round corners, two upright antennas on its top edge, three lights in a row on its face.
  { id: 'openrouter', ink: '#ffffff', role: 'detail', strokes: 6, room: [27.5, 29.5, 72.5, 69.5], before: ['accent', 'body'], body: '#5865f2' },
  // The letters o and c: a ring and, right of it, a like ring that is open at its right; the two never touch.
  { id: 'opencode', ink: '#c4c6cb', role: 'detail', strokes: 2, room: [39, 26, 105, 56], before: ['body', 'accent', 'detail'], body: '#3b4252' },
  // One sheet cut into columns: an upright sheet with a folded corner and, under it, two like upright lines to the foot.
  { id: 'parquet-files', ink: '#141b2d', role: 'mark', strokes: 4, room: [28.2, 24.5, 68.8, 71.5], before: ['body', 'detail'], body: '#50acee' },
]

/** A tile that keeps the sign that came with its shape, a prompt in a square: a person paints its body and that sign as well. */
const WITH_THE_SIGN_OF_ITS_SHAPE: readonly string[] = ['strands-harness']

/** A fill and a mark colour that no tile of the app has. */
const PLUM = '#4a2545'
const STRAW = '#f2e8a0'

describe('a tile whose sign says the name of its product', () => {
  it.each(SIGNS)('$id: the sign is the last element, one stroked path of $strokes strokes with round ends, painted inside its room', ({ id, ink, role, strokes, room }) => {
    const tile = packArtwork(`tiles/${id}`) as Artwork
    const sign = tile.elements.at(-1) as Artwork['elements'][number]
    expect(sign).toMatchObject({ tag: 'path', fill: null, stroke: ink, role, lineCap: 'round', lineJoin: 'round' })
    expect(sign.strokeWidth).toBeGreaterThanOrEqual(4)
    expect(sign.geometry.d.match(/M/g)).toHaveLength(strokes)

    const [left, top, right, bottom] = room
    expect(right - left).toBeLessThanOrEqual(tile.width / 2)
    expect(bottom - top).toBeLessThanOrEqual(tile.depth / 2)
    const points = flattenElement(sign.tag, sign.geometry).flatMap((ring) => ring.points)
    const reach = sign.strokeWidth / 2
    expect(Math.min(...points.map((point) => point.x)) - reach).toBeGreaterThanOrEqual(left)
    expect(Math.min(...points.map((point) => point.y)) - reach).toBeGreaterThanOrEqual(top)
    expect(Math.max(...points.map((point) => point.x)) + reach).toBeLessThanOrEqual(right)
    expect(Math.max(...points.map((point) => point.y)) + reach).toBeLessThanOrEqual(bottom)
  })

  it.each(SIGNS)('$id: the elements before the sign are the body in its fill and the lines the tile had', ({ id, before, body }) => {
    const tile = packArtwork(`tiles/${id}`) as Artwork
    expect(tile.elements.slice(0, -1).map((element) => element.role)).toEqual(before)
    expect(tile.elements.find((element) => element.role === 'body')?.fill).toBe(body)
    expect(tile.bodyFill).toBe(body)
  })

  it.each([...SIGNS.map(({ id }) => id), ...WITH_THE_SIGN_OF_ITS_SHAPE])('%s: with a fill and a mark colour of a person the body is painted in the fill and the sign in the mark colour', (id) => {
    const painted = paintedArtwork(createNode({ concept: id, theme: 'tiles', layerId: 'a-layer', style: { fill: PLUM, markColor: STRAW } })) as Artwork
    expect(painted.bodyFill).toBe(PLUM)
    expect(painted.elements.find((element) => element.role === 'body')).toMatchObject({ fill: PLUM })
    expect(painted.elements.at(-1)).toMatchObject({ fill: null, stroke: STRAW })
  })
})
