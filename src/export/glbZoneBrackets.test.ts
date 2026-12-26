import { Color, DoubleSide } from 'three'
import type * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { nodeParts } from '../geometry/shapes3d'
import { ZONE_WALLS_USUAL, zoneDashPaint, zoneDashTop } from '../geometry/zoneWall'
import { cornerHanded } from '../model/radiusWord'
import type { ArchDocument, NodeStyle } from '../model/types'
import { BRACKETS, zoneFrame } from '../model/zoneWords'
import { buildModel, GLB_SCALE } from './glb'
import { bodyOf, bodyPieces, lengthAndHash, modelFileOf, shapesInARow } from './testing/bodyInModel'
import type { Footprint, Laid, Point } from './testing/bodyInModel'
import { meshPieces, withFileReader } from './testing/glbFile'

/*
 * A zone whose style says corner brackets, saved as a 3D model file: its floor and four low kerbs, one round
 * each corner, as the stage draws it in 3D, with the floor open between them.
 */

const SIZE = { width: 220, depth: 140 }
/** How far in from the outline a place lies that the kerb of a bracket and the wall of a zone both stand over. */
const UNDER_THE_FRAME = 3
/** How far from a corner along a side a place lies that is past the corner of the kind and within the arm of a bracket. */
const ALONG_AN_ARM = 24

const garden = (shapes: Laid[]): ArchDocument => shapesInARow(shapes, SIZE)
const bracketed = (more: Partial<NodeStyle> = {}): Laid => ({ name: 'Trellis', kind: 'zone', style: { frame: BRACKETS, ...more } })

/** The parts of a piece that touch nowhere: the kerbs of a frame, each by its points. */
function apart(piece: Point[]): Point[][] {
  const triangles = Array.from({ length: piece.length / 3 }, (_, at) => [at * 3, at * 3 + 1, at * 3 + 2])
  return meshPieces({ positions: piece, triangles }) as Point[][]
}

/** Whether a triangle of the piece lies over that place of the floor, seen from above. */
function standsOver(piece: Point[], x: number, z: number): boolean {
  const side = (from: Point, to: Point): number => (to[0] - from[0]) * (z - from[2]) - (to[2] - from[2]) * (x - from[0])
  for (let at = 0; at < piece.length; at += 3) {
    const [a, b, c] = [piece[at], piece[at + 1], piece[at + 2]]
    const turns = [side(a, b), side(b, c), side(c, a)]
    const seenFromAbove = Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) > 1e-9
    if (seenFromAbove && (turns.every((turn) => turn >= 0) || turns.every((turn) => turn <= 0))) return true
  }
  return false
}

/** The middles of the four sides of a zone, a little in from its outline. */
const middles = ({ width, depth }: Footprint): Array<[x: number, z: number]> => [
  [0, -depth / 2 + UNDER_THE_FRAME],
  [0, depth / 2 - UNDER_THE_FRAME],
  [-width / 2 + UNDER_THE_FRAME, 0],
  [width / 2 - UNDER_THE_FRAME, 0],
]

/** A place on each of the eight arms of the brackets of a zone, a little in from its outline. */
const arms = ({ width, depth }: Footprint): Array<[x: number, z: number]> =>
  [-1, 1].flatMap((east) =>
    [-1, 1].flatMap((south): Array<[number, number]> => [
      [east * (width / 2 - ALONG_AN_ARM), south * (depth / 2 - UNDER_THE_FRAME)],
      [east * (width / 2 - UNDER_THE_FRAME), south * (depth / 2 - ALONG_AN_ARM)],
    ]),
  )

describe('a zone that says corner brackets, in a 3D model file', () => {
  withFileReader()

  it('is its floor and four low kerbs, one round each corner, where the zone without the word has its wall and the line on it', () => {
    const doc = garden([bracketed(), { name: 'Hedge', kind: 'zone' }])
    const { root, dispose } = buildModel(doc)
    expect(bodyPieces(root, 'Hedge').length).toBe(3)
    const pieces = bodyPieces(root, 'Trellis')
    expect(pieces.length).toBe(2)
    const [floor, frame] = pieces
    const kerbs = apart(frame)
    expect(kerbs.length).toBe(4)
    // Each kerb keeps to its own quarter of the zone.
    const quarters = kerbs.map((kerb) => {
      const signs = new Set(kerb.map(([x, , z]) => `${Math.sign(x)} ${Math.sign(z)}`))
      expect(signs.size).toBe(1)
      return [...signs][0]
    })
    expect(new Set(quarters).size).toBe(4)
    // As low as the kerb of the dashes, over the foot of the zone.
    const foot = Math.min(...floor.map(([, y]) => y))
    expect(Math.max(...frame.map(([, y]) => y)) - foot).toBeCloseTo(zoneDashTop(doc.nodes.n_0.size), 6)
    expect(zoneDashTop(doc.nodes.n_0.size)).toBeLessThan(Math.max(...bodyPieces(root, 'Hedge').flat().map(([, y]) => y)) - foot)
    dispose()
  })

  it('leaves the floor open in the middle of each side, where the wall of the zone without the word stands, and has an arm on both sides of each corner', () => {
    const { root, dispose } = buildModel(garden([bracketed(), { name: 'Hedge', kind: 'zone' }]))
    const [, kerbs] = bodyPieces(root, 'Trellis')
    const wall = bodyPieces(root, 'Hedge').slice(1).flat()
    for (const [x, z] of middles(SIZE)) {
      expect(standsOver(kerbs, x, z)).toBe(false)
      expect(standsOver(wall, x, z)).toBe(true)
    }
    for (const [x, z] of arms(SIZE)) expect(standsOver(kerbs, x, z)).toBe(true)
    dispose()
  })

  it.each<[how: string, shape: Laid]>([
    ['alone', bracketed()],
    ['with a dash', bracketed({ dash: 'dashed' })],
    ['with a larger round corner', bracketed({ radius: 36 })],
    ['with corners cut straight', bracketed({ radius: 36, corner: 'cut' })],
    ['with ends as round as they go', bracketed({ radius: SIZE.depth / 2 })],
    ['with a border of no width', bracketed({ strokeWidth: 0 })],
    ['long and thin', { ...bracketed(), size: { width: 900, depth: 120 } }],
  ])('%s, its body is point for point the floor and the four kerbs that the geometry answers for its frame', (_how, shape) => {
    const doc = garden([shape])
    const { kind, style, size } = doc.nodes.n_0
    expect(zoneFrame(kind, style)).toBe(BRACKETS)
    const parts = nodeParts(kind, size, Math.max(0, style.strokeWidth), ZONE_WALLS_USUAL, zoneFrame(kind, style), undefined, cornerHanded(kind, size, style))
    const answered = [parts.fill, parts.rim, parts.trim].flatMap((part) => (part && part.getAttribute('position').count > 0 ? Array.from(part.getAttribute('position').array) : []))

    const { root, dispose } = buildModel(doc)
    const inFile = bodyOf(root, 'Trellis').geometry.getAttribute('position').array
    expect(inFile.length).toBe(answered.length)
    let farthest = 0
    for (let at = 0; at < answered.length; at++) farthest = Math.max(farthest, Math.abs(inFile[at] - answered[at] * GLB_SCALE))
    expect(farthest).toBeLessThan(1e-6)
    const pieces = bodyPieces(root, 'Trellis')
    expect(pieces.length).toBe(2)
    expect(apart(pieces[1]).length).toBe(4)
    dispose()
  })

  it('is painted as the dashes of a zone of its colour: as strong as a line, in one colour, seen from both sides', () => {
    const doc = garden([bracketed(), { name: 'Picket', kind: 'zone', style: { dash: 'dashed' } }])
    const { root, dispose } = buildModel(doc)
    const materials = bodyOf(root, 'Trellis').material as THREE.MeshStandardMaterial[]
    const [, dashes] = bodyOf(root, 'Picket').material as THREE.MeshStandardMaterial[]
    expect(materials.length).toBe(2)
    const kerbs = materials[1]
    expect(kerbs === dashes).toBe(true)
    const { style } = doc.nodes.n_0
    const paint = zoneDashPaint(style.fill, style.opacity, doc.settings.background)
    expect(kerbs.color.getHexString()).toBe(new Color(paint.color).getHexString())
    expect(kerbs.opacity).toBeCloseTo(paint.strength, 6)
    expect(kerbs.side).toBe(DoubleSide)
    dispose()
  })

  it('with a dash too, its file is to the byte the file of the zone with brackets alone, and not the file of the dashed zone', async () => {
    const both = await modelFileOf(garden([bracketed({ dash: 'dashed' })]))
    const alone = await modelFileOf(garden([bracketed()]))
    const dashed = await modelFileOf(garden([{ name: 'Trellis', kind: 'zone', style: { dash: 'dashed' } }]))
    expect(lengthAndHash(both)).toBe(lengthAndHash(alone))
    expect(lengthAndHash(both)).not.toBe(lengthAndHash(dashed))
  })
})

describe('a drawing in which no zone says corner brackets, in a 3D model file', () => {
  withFileReader()

  it('a zone whose word for its frame is another word is to the byte the file of the zone without a word, with a dash and with none', async () => {
    for (const dash of [undefined, 'dotted'] as const) {
      const other = await modelFileOf(garden([{ name: 'Hedge', kind: 'zone', style: { frame: 'scalloped', ...(dash && { dash }) } }]))
      const unsaid = await modelFileOf(garden([{ name: 'Hedge', kind: 'zone', style: { ...(dash && { dash }) } }]))
      expect(lengthAndHash(other)).toBe(lengthAndHash(unsaid))
    }
  })

  it.each<[how: string, more: Partial<NodeStyle>]>([
    ['with no dash', {}],
    ['with a dash', { dash: 'dashed' }],
  ])('a box that says the word, %s, is to the byte the file of the box without it', async (_how, more) => {
    const said = await modelFileOf(garden([{ name: 'Shed', kind: 'box', style: { frame: BRACKETS, ...more } }]))
    const unsaid = await modelFileOf(garden([{ name: 'Shed', kind: 'box', style: more }]))
    expect(lengthAndHash(said)).toBe(lengthAndHash(unsaid))
  })
})
