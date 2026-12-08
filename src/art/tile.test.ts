import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { glyphIds, glyphNodes } from '../glyphs'
import type { GlyphNode } from '../glyphs'
import { CONCEPTS, conceptLook, KINDS } from '../model/defaults'
import type { ConceptSpec } from '../model/defaults'
import type { ShapeKind } from '../model/types'
import { SET_RULES } from './check'
import { flattenElement, pointInRing, toRegions } from './flatten'
import type { Point, Ring } from './flatten'
import { parseArtwork, serializeArtwork } from './parse'
import type { ArtElement, Artwork } from './parse'
import { CLASSIC_THEME, packArtwork, registerShapeTheme, shapeThemes } from './registry'
import { buildRelief } from './relief'
import { fallbackTile } from './tile'

/**
 * The tile made at run time for a concept no theme has drawn (docs/design/ai-factory-spec.md, 7.2): what
 * `fallbackTile` draws, for the concepts of the catalogue and for concepts of this file's own, and what the app
 * makes of it. What stands in for which picture is the registry's, and is tested in fallback.test.ts and
 * tileSource.test.ts.
 */

/**
 * Glyphs of this file's own, beside the app's: for what the glyph set has no example of. Each element is one a
 * glyph may be made of, as [tag, attributes].
 */
const MADE_UP = vi.hoisted(
  (): Record<string, ReadonlyArray<readonly [string, Record<string, string>]>> => ({
    // A line from corner to corner of the grid: where it lands on a tile says where the tile puts the grid.
    'tile-test:corner-to-corner': [['path', { d: 'M0 0L24 24' }]],
    // Every command path data has, absolute and relative, written as shortly as it can be: numbers that run
    // into each other, a command's numbers given twice, the flags of an arc with nothing after them, radii too
    // short to reach, an ellipse turned on its side, and one a hair short of half a turn.
    'tile-test:every-command': [
      ['path', { d: 'M3 12H9V8L12 4 15 8Q18 8 18 11T15 14C15 17 12 17 12 20S9 21 6 20A3 3 0 013 17zm4-9l2 2-2 2' }],
      ['path', { d: 'm2 2h4v4l2 2q2 0 2 2t2 2c0 2 2 2 2 4s2 2 4 0a2 2 0 10-4-4z' }],
      ['path', { d: 'M8 12A8 4 30 0 1 16 12M6 20A8 4 30 0 1 18 20' }],
      ['path', { d: 'M1.5.5.5 1.5-1-1' }],
    ],
    // Every element a glyph can be made of that is not a path.
    'tile-test:every-element': [
      ['polygon', { points: '4,4 20,4 12,20' }],
      ['polyline', { points: '4 22 12 18 20 22' }],
      ['ellipse', { cx: '12', cy: '11', rx: '5', ry: '3' }],
      ['circle', { cx: '12', cy: '12', r: '1' }],
      ['rect', { x: '2', y: '2', width: '20', height: '20', rx: '3' }],
      ['rect', { x: '3', y: '3', width: '18', height: '12', ry: '2' }],
      ['rect', { x: '8', y: '16', width: '8', height: '4', rx: '6' }],
      ['rect', { x: '9', y: '9', width: '6', height: '4' }],
      ['line', { x1: '2', y1: '12', x2: '22', y2: '12' }],
    ],
    // One element that can be drawn, and six that cannot.
    'tile-test:half-read': [
      ['path', { d: 'M4 4L20 20' }],
      ['path', { d: 'M4 20L20 4 and so on' }],
      ['path', { d: 'L5 5' }],
      ['path', {}],
      ['circle', { cx: '12', cy: '12', r: 'wide' }],
      ['polyline', { points: '1 2 3' }],
      ['text', { x: '1' }],
    ],
    'tile-test:unread': [
      ['path', { d: 'not path data' }],
      ['rect', { width: '0', height: '4' }],
    ],
    // Far more than a picture of a pack may hold.
    'tile-test:too-long': [['path', { d: `M1 1${'l1 0l-1 0'.repeat(2000)}` }]],
    // Curves that leave out their first control point where there is none to mirror: `S` after a quadratic and
    // `T` after a cubic, and both after a straight line. The control point is then where the line is.
    'tile-test:nothing-to-mirror': [
      ['path', { d: 'M2 12Q6 2 10 12S16 22 20 12' }],
      ['path', { d: 'M2 6C4 2 8 2 10 6T18 6' }],
      ['path', { d: 'M3 21H6S9 17 12 21T21 21' }],
    ],
    // No list of elements: what the glyph set answers with for the name of something every object has.
    'tile-test:no-list': (() => 'no glyph') as unknown as ReadonlyArray<readonly [string, Record<string, string>]>,
  }),
)

vi.mock('../glyphs', async (original) => {
  const real = await original<typeof import('../glyphs')>()
  // Only what this file made up itself: every other id, "constructor" among them, is the real set's to answer.
  return { ...real, glyphNodes: (id: string) => (Object.hasOwn(MADE_UP, id) ? MADE_UP[id] : real.glyphNodes(id)) }
})

/** The concepts that get a tile: the ones with a glyph that are not zones. */
const WITH_TILE = CONCEPTS.filter((concept) => concept.glyph !== undefined && concept.kind !== 'zone')

/** The eight silhouettes a tile can have (7.2), each with one kind of shape that has it. */
const SILHOUETTES: Array<{ name: string; kind: ShapeKind }> = [
  { name: 'a rounded square', kind: 'box' },
  { name: 'a diamond', kind: 'diamond' },
  { name: 'a hexagon', kind: 'hexagon' },
  { name: 'a circle', kind: 'ellipse' },
  { name: 'a can', kind: 'cylinder' },
  { name: 'a cloud', kind: 'cloud' },
  { name: 'a capsule', kind: 'pipe' },
  { name: 'a figure', kind: 'person' },
]

/** A concept of this file's own: nothing of the catalogue, so that a test says exactly what it is given. */
function concept(kind: ShapeKind, glyph: string | undefined, fill?: string): ConceptSpec {
  return {
    id: `tile-test-${kind}`,
    name: 'Made up',
    group: 'Tools',
    kind,
    label: 'Made up',
    hint: '',
    ...(glyph === undefined ? {} : { glyph }),
    ...(fill === undefined ? {} : { style: { fill } }),
  }
}

/** The tile of a concept, read. It must be artwork with nothing wrong with it. */
function read(spec: ConceptSpec): Artwork {
  const text = fallbackTile(spec)
  expect(text, spec.id).not.toBeNull()
  const { artwork, problems } = parseArtwork(text as string)
  expect(problems, spec.id).toEqual([])
  expect(artwork, spec.id).not.toBeNull()
  return artwork as Artwork
}

const ringsOf = (element: ArtElement): Ring[] => flattenElement(element.tag, element.geometry)

/** Every straight stretch of some rings. */
function stretches(rings: readonly Ring[]): Array<[Point, Point]> {
  const out: Array<[Point, Point]> = []
  for (const { points, closed } of rings) {
    for (let i = 0; i < points.length; i++) {
      if (i + 1 < points.length) out.push([points[i], points[i + 1]])
      else if (closed) out.push([points[i], points[0]])
    }
  }
  return out
}

/** The corners of some rings, and the middle of every stretch between them. */
function samples(rings: readonly Ring[]): Point[] {
  return [...rings.flatMap((ring) => ring.points), ...stretches(rings).map(([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }))]
}

function distance(p: Point, [a, b]: [Point, Point]): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

/** How near a point is to a drawing. */
function nearest(p: Point, to: ReadonlyArray<[Point, Point]>): number {
  let best = Infinity
  for (const stretch of to) best = Math.min(best, distance(p, stretch))
  return best
}

/** How far the furthest point of one drawing is from another drawing. */
function furthest(from: readonly Ring[], to: readonly Ring[]): number {
  const lines = stretches(to)
  return samples(from).reduce((worst, p) => Math.max(worst, nearest(p, lines)), 0)
}

/** Whether a point is on the paint of a filled element. */
function painted(body: ArtElement): (p: Point) => boolean {
  const regions = toRegions(ringsOf(body), body.fillRule)
  return (p) => regions.some((region) => pointInRing(region.outer, p) && !region.holes.some((hole) => pointInRing(hole, p)))
}

/** Where a tile of a kind puts the grid of its glyph, found by drawing a line from corner to corner of the grid. */
function gridOn(kind: ShapeKind): { left: number; top: number; scale: number } {
  const [from, to] = ringsOf(read(concept(kind, 'tile-test:corner-to-corner')).elements[2])[0].points
  const scale = (to.x - from.x) / 24
  // Scaled evenly: as far down as across.
  expect((to.y - from.y) / 24).toBeCloseTo(scale, 9)
  return { left: from.x, top: from.y, scale }
}

/** A glyph as the app itself reads its elements, put where a tile of a kind puts it. */
function ownReading(kind: ShapeKind, nodes: readonly GlyphNode[]): Ring[] {
  const { left, top, scale } = gridOn(kind)
  return nodes
    .flatMap(([tag, attrs]) => flattenElement(tag, attrs))
    .map((ring) => ({ closed: ring.closed, points: ring.points.map((p) => ({ x: left + p.x * scale, y: top + p.y * scale })) }))
}

/**
 * How far apart two drawings of one glyph may be and still be the same drawing: curves are turned into corners
 * a little differently at two sizes, and a tile is written to two decimals. The furthest any glyph of the set
 * is from the app's own reading is 0.13; the line of a glyph on a tile is some 4 wide.
 */
const SAME = 0.25

/** How light a colour is, from 0 to 1. */
function lightness(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** How well two colours are told apart, from 1 to 21. */
function contrast(a: string, b: string): number {
  const [dark, light] = [lightness(a), lightness(b)].sort((x, y) => x - y)
  return (light + 0.05) / (dark + 0.05)
}

const channels = (hex: string): number[] => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))

/** The two inks of the Icon tiles. */
const DARK = '#141b2d'
const LIGHT = '#ffffff'

/**
 * The line along a body and the line inside it are shades of the body's colour towards an ink: between the two,
 * channel by channel, the line inside nearer the body, and both on the ink's side of the body in lightness.
 */
function expectShades(fill: string, edge: string | null, inner: string | null, towards: string): void {
  expect(edge, fill).toMatch(/^#[0-9a-f]{6}$/)
  expect(inner, fill).toMatch(/^#[0-9a-f]{6}$/)
  const from = channels(fill)
  const to = channels(towards)
  const along = channels(edge as string)
  const inside = channels(inner as string)
  for (let i = 0; i < 3; i++) {
    const [low, high] = [from[i], to[i]].sort((a, b) => a - b)
    for (const value of [along[i], inside[i]]) {
      expect(value, fill).toBeGreaterThanOrEqual(low)
      expect(value, fill).toBeLessThanOrEqual(high)
    }
    expect(Math.abs(inside[i] - from[i]), fill).toBeLessThanOrEqual(Math.abs(along[i] - from[i]))
  }
  const side = lightness(towards) < lightness(fill) ? -1 : 1
  expect(side * (lightness(inner as string) - lightness(fill)), fill).toBeGreaterThan(0)
  expect(side * (lightness(edge as string) - lightness(inner as string)), fill).toBeGreaterThan(0)
}

describe('the tile made for a concept', () => {
  it('is made for every concept that has a glyph and is not a zone, and for no other', () => {
    for (const spec of CONCEPTS) {
      const wanted = spec.glyph !== undefined && spec.kind !== 'zone'
      expect(fallbackTile(spec) !== null, spec.id).toBe(wanted)
    }
    // The forty-five new parts that are not zones, and "External system".
    expect(WITH_TILE.length).toBeGreaterThanOrEqual(46)
    expect(fallbackTile(concept('zone', 'bot'))).toBeNull()
    expect(fallbackTile(concept('box', undefined))).toBeNull()
    expect(fallbackTile(concept('cloud', undefined, '#56d364'))).toBeNull()
  })

  it('is artwork the parser reads with nothing wrong, and reads back as exactly itself', () => {
    for (const spec of WITH_TILE) {
      const text = fallbackTile(spec) as string
      const { artwork, problems } = parseArtwork(text)
      expect(problems, spec.id).toEqual([])
      expect(artwork, spec.id).not.toBeNull()
      expect(serializeArtwork(artwork as Artwork), spec.id).toBe(text)
    }
    // A colour written in capitals, or in three digits, is in the text as the format writes a colour: such a tile
    // reads back as itself too.
    for (const [fill, written] of [['#1BA', '#11bbaa'], ['#ABCDEF', '#abcdef'], ['#FFD23F', '#ffd23f']]) {
      const text = fallbackTile(concept('box', 'bot', fill)) as string
      const { artwork, problems } = parseArtwork(text)
      expect(problems, fill).toEqual([])
      expect(serializeArtwork(artwork as Artwork), fill).toBe(text)
      expect(text, fill).toContain(`fill="${written}"`)
      expect(text, fill).not.toMatch(/#[0-9a-f]*[A-F]/)
    }
  })

  it('has one body, in the colour of the concept, with a line along it', () => {
    for (const spec of WITH_TILE) {
      const tile = read(spec)
      const bodies = tile.elements.filter((element) => element.role === 'body')
      expect(bodies, spec.id).toHaveLength(1)
      expect(bodies[0], spec.id).toBe(tile.elements[0])
      expect(spec.style?.fill, spec.id).toMatch(/^#[0-9a-f]{6}$/)
      expect(bodies[0].fill, spec.id).toBe(spec.style?.fill)
      expect(tile.bodyFill, spec.id).toBe(spec.style?.fill)
      expect(bodies[0].stroke, spec.id).not.toBeNull()
      expect(bodies[0].strokeWidth, spec.id).toBe(2)
    }
  })

  it('keeps to the rules a picture of a pack is held to', () => {
    for (const spec of WITH_TILE) {
      const text = fallbackTile(spec) as string
      const tile = read(spec)
      expect(tile.elements.length, spec.id).toBeLessThanOrEqual(SET_RULES.maxElements)
      for (const side of [tile.width, tile.depth]) {
        expect(side, spec.id).toBeGreaterThanOrEqual(SET_RULES.minSide)
        expect(side, spec.id).toBeLessThanOrEqual(SET_RULES.maxSide)
      }
      expect(text, spec.id).toMatch(/data-role="body"/)
      expect(text, spec.id).not.toMatch(/<\s*(g|text|defs|use|style|image|linearGradient|radialGradient|clipPath|mask|filter)\b/i)
      expect(text, spec.id).not.toMatch(/\btransform\s*=/)
      expect(serializeArtwork(tile).length, spec.id).toBeLessThanOrEqual(SET_RULES.picture)
    }
  })

  it('is the same text every time', () => {
    for (const spec of WITH_TILE) expect(fallbackTile(spec), spec.id).toBe(fallbackTile({ ...spec }))
  })

  it('carries the glyph of the concept as one line with no fill, every one of them, and is drawn without it when the glyph set has no such glyph', () => {
    for (const spec of WITH_TILE) {
      const tile = read(spec)
      // Every glyph the catalogue names is in the glyph set, so every tile of the catalogue carries its own.
      expect(glyphNodes(spec.glyph as string), `${spec.id}: ${spec.glyph}`).not.toBeNull()
      expect(tile.elements, spec.id).toHaveLength(3)
      // The glyph says it is the tile's mark, so that a person's mark colour finds it (./mark.ts).
      expect(tile.elements[2], spec.id).toMatchObject({ tag: 'path', fill: null, role: 'mark', lineCap: 'round', lineJoin: 'round', opacity: 1 })
      // The same concept with a glyph nobody knows: a tile all the same, with fewer elements.
      const bare = read({ ...spec, glyph: 'tile-test:no-such-glyph' })
      expect(bare.elements, spec.id).toHaveLength(2)
      expect(bare.elements, spec.id).toEqual(tile.elements.slice(0, 2))
      expect([bare.width, bare.depth, bare.height], spec.id).toEqual([tile.width, tile.depth, tile.height])
    }
  })

  it('is drawn without a glyph, and never left out, for an id that is no glyph: an empty one, one the set writes otherwise, the name of something every object has', () => {
    const bare = read(concept('box', 'tile-test:no-such-glyph'))
    expect(bare.elements).toHaveLength(2)
    // From "constructor" on: names of things every object has. Looked up in a plain object, such a name finds
    // that thing, which is no list of elements. The last is one of this file's own, for the day the glyph set
    // stops answering with them.
    for (const id of ['', ' ', 'BOT', 'bot ', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'tile-test:no-list']) {
      expect(fallbackTile(concept('box', id)), JSON.stringify(id)).not.toBeNull()
      expect(read(concept('box', id)), JSON.stringify(id)).toEqual(bare)
    }
    expect(read(concept('box', 'bot')).elements).toHaveLength(3)
  })
})

describe('the silhouette of a tile', () => {
  /** For each silhouette: the kinds that have it, its footprint, and points that are on its body and off it. */
  const EXPECTED: Array<{ name: string; of: string; kinds: ShapeKind[]; size: [number, number]; on: Array<[number, number]>; off: Array<[number, number]> }> = [
    { name: 'a rounded square', of: 'a box, a rounded box and every kind with no silhouette of its own', kinds: ['box', 'roundedBox', 'note', 'parallelogram', 'text', 'image', 'art'], size: [96, 96], on: [[48, 48], [48, 3], [3, 48], [93, 48], [48, 93], [9, 9]], off: [[3, 3], [93, 3], [3, 93], [93, 93]] },
    { name: 'a diamond', of: 'a diamond', kinds: ['diamond'], size: [104, 104], on: [[52, 52], [52, 3], [101, 52], [52, 101], [3, 52]], off: [[18, 18], [86, 18], [18, 86], [86, 86]] },
    { name: 'a hexagon', of: 'a hexagon', kinds: ['hexagon'], size: [108, 96], on: [[54, 48], [54, 3], [54, 93], [5, 48], [103, 48], [30, 6]], off: [[6, 6], [102, 6], [6, 90], [102, 90]] },
    { name: 'a circle', of: 'an ellipse', kinds: ['ellipse'], size: [96, 96], on: [[48, 48], [48, 3], [3, 48], [93, 48], [48, 93], [16, 16]], off: [[11, 11], [85, 11], [11, 85], [85, 85]] },
    { name: 'a can', of: 'a cylinder', kinds: ['cylinder'], size: [88, 104], on: [[44, 52], [44, 3], [44, 101], [3, 52], [85, 52]], off: [[3, 3], [85, 3], [3, 101], [85, 101]] },
    { name: 'a cloud', of: 'a cloud', kinds: ['cloud'], size: [116, 84], on: [[55, 49], [54, 3], [3, 61], [113, 59], [56, 81]], off: [[5, 5], [5, 30], [111, 10], [111, 30], [3, 81], [113, 81]] },
    { name: 'a capsule', of: 'a pipe', kinds: ['pipe'], size: [124, 72], on: [[62, 36], [3, 36], [121, 36], [62, 3], [62, 69]], off: [[5, 5], [119, 5], [5, 67], [119, 67]] },
    { name: 'a figure', of: 'a person and a standing figure', kinds: ['person', 'actor'], size: [96, 112], on: [[48, 19], [48, 3], [48, 80], [3, 100], [93, 100]], off: [[48, 39.5], [5, 5], [91, 5], [5, 45], [91, 45]] },
  ]

  it.each(EXPECTED)('is $name for $of', ({ kinds, size, on, off }) => {
    const first = read(concept(kinds[0], 'bot'))
    expect([first.width, first.depth]).toEqual(size)
    const inside = painted(first.elements[0])
    for (const [x, y] of on) expect(inside({ x, y }), `${x} ${y}`).toBe(true)
    for (const [x, y] of off) expect(inside({ x, y }), `${x} ${y}`).toBe(false)
    // The body keeps inside its footprint with the line along it, and reaches all four sides of it. (A curve is
    // read as corners, which fall a little short of where it bulges most.)
    const points = ringsOf(first.elements[0]).flatMap((ring) => ring.points)
    const half = first.elements[0].strokeWidth / 2
    const sides = [
      Math.min(...points.map((p) => p.x)) - half,
      Math.min(...points.map((p) => p.y)) - half,
      size[0] - Math.max(...points.map((p) => p.x)) - half,
      size[1] - Math.max(...points.map((p) => p.y)) - half,
    ]
    for (const gap of sides) {
      expect(gap).toBeGreaterThanOrEqual(-1e-9)
      expect(gap).toBeLessThan(0.3)
    }
    for (const kind of kinds) expect(read(concept(kind, 'bot', '#12b3a6')), kind).toEqual(read(concept(kinds[0], 'bot', '#12b3a6')))
  })

  it('is one of eight, and every kind of shape but a zone has one', () => {
    const named = EXPECTED.flatMap((row) => row.kinds)
    expect([...named, 'zone'].sort()).toEqual(Object.keys(KINDS).sort())
    const bodies = new Set(EXPECTED.map((row) => read(concept(row.kinds[0], 'bot')).elements[0].geometry.d))
    expect(bodies.size).toBe(8)
    expect(SILHOUETTES.map(({ name, kind }) => EXPECTED.findIndex((row) => row.name === name && row.kinds.includes(kind)))).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
  })

  it('is in two parts for a figure, head and shoulders, and in one part for every other', () => {
    for (const { kind } of SILHOUETTES) {
      const body = read(concept(kind, 'bot')).elements[0]
      expect(toRegions(ringsOf(body), body.fillRule), kind).toHaveLength(kind === 'person' ? 2 : 1)
    }
  })

  it('has a line inside it that keeps on the body', () => {
    for (const { kind } of SILHOUETTES) {
      const [body, inner] = read(concept(kind, 'bot')).elements
      expect(inner, kind).toMatchObject({ fill: null, role: 'detail' })
      expect(inner.stroke, kind).not.toBeNull()
      const inside = painted(body)
      const half = inner.strokeWidth / 2
      for (const p of samples(ringsOf(inner))) {
        for (const [dx, dy] of [[0, 0], [half, 0], [-half, 0], [0, half], [0, -half]]) expect(inside({ x: p.x + dx, y: p.y + dy }), `${kind} ${p.x} ${p.y}`).toBe(true)
      }
    }
  })

  it('has that line 7 units in from the edge of the body all the way round, and further in only where the body turns a corner', () => {
    // How much further in than 7 units the line is at its furthest: round the corners of a diamond and of a
    // hexagon, which the line takes a little wider than the body does, and where two lobes of a cloud meet.
    const further: Partial<Record<ShapeKind, number>> = { diamond: 0.85, hexagon: 0.35, cloud: 5.5 }
    for (const { kind } of SILHOUETTES) {
      // A can has the near rim of its lid there: the next test.
      if (kind === 'cylinder') continue
      const [body, inner] = read(concept(kind, 'bot')).elements
      const edge = stretches(ringsOf(body))
      const depths = samples(ringsOf(inner)).map((p) => nearest(p, edge))
      expect(depths.length, kind).toBeGreaterThan(40)
      // A curve is read as corners, which cut it a little short: by a tenth of a unit, about.
      expect(Math.min(...depths), kind).toBeGreaterThan(6.85)
      expect(Math.min(...depths), kind).toBeLessThan(7.01)
      expect(Math.max(...depths), kind).toBeLessThan(7.01 + (further[kind] ?? 0))
    }
  })

  it('has the near rim of its lid as that line on a can: from side to side, as far below the middle of the lid as the top of the can is above it', () => {
    const tile = read(concept('cylinder', 'bot'))
    const [body, inner] = tile.elements
    const rims = ringsOf(inner)
    expect(rims).toHaveLength(1)
    expect(rims[0].closed).toBe(false)
    const { points } = rims[0]
    const [first, last] = [points[0], points[points.length - 1]]
    // It begins and ends at one height, the middle of the lid, a hair inside the sides of the can.
    expect(first.y).toBe(last.y)
    expect(first.x).toBeGreaterThan(1)
    expect(first.x).toBeLessThan(3)
    expect(tile.width - last.x).toBeCloseTo(first.x, 9)
    const top = Math.min(...ringsOf(body).flatMap((ring) => ring.points).map((p) => p.y))
    const lowest = Math.max(...points.map((p) => p.y))
    expect(Math.abs(lowest - first.y - (first.y - top))).toBeLessThan(1)
    expect(lowest - first.y).toBeGreaterThan(10)
  })
})

describe('the colours of a tile', () => {
  it('are the concept\'s own colour, and the colour of its basic shape when it names none', () => {
    for (const kind of Object.keys(KINDS) as ShapeKind[]) {
      if (kind === 'zone') continue
      // The table of tile.ts and the kinds of the catalogue say the same.
      expect(read(concept(kind, 'bot')).bodyFill, kind).toBe(KINDS[kind].style.fill?.toLowerCase())
      expect(read(concept(kind, 'bot', '#12b3a6')).bodyFill, kind).toBe('#12b3a6')
      // Written as the artwork format writes a colour; and what is not a hex colour is not taken.
      expect(read(concept(kind, 'bot', '#1BA')).bodyFill, kind).toBe('#11bbaa')
      expect(read(concept(kind, 'bot', 'tomato')).bodyFill, kind).toBe(KINDS[kind].style.fill?.toLowerCase())
    }
  })

  it('draw the glyph in dark ink on a light body and in light ink on a dark one', () => {
    expect(read(concept('box', 'bot', '#ffe58a')).elements[2].stroke).toBe('#141b2d')
    expect(read(concept('box', 'bot', '#ffffff')).elements[2].stroke).toBe('#141b2d')
    expect(read(concept('box', 'bot', '#3b4252')).elements[2].stroke).toBe('#ffffff')
    expect(read(concept('box', 'bot', '#000000')).elements[2].stroke).toBe('#ffffff')
  })

  it('draw the line along the body and the line inside it as darker shades of the body, the one inside nearer the body, whatever ink the glyph is drawn in', () => {
    // Light bodies under a dark glyph; then slate, red, blue and violet ones under a white glyph, as the Icon
    // tiles drawn by hand have them. The last is the darkest body those tiles draw a darker line on.
    const fills: Array<[fill: string, ink: string]> = [['#ffe58a', DARK], ['#ffffff', DARK], ['#12b3a6', DARK], ['#7a8296', DARK], ['#5b6478', LIGHT], ['#e5383b', LIGHT], ['#3d6dff', LIGHT], ['#4338ca', LIGHT]]
    for (const [fill, ink] of fills) {
      const [body, inner, glyph] = read(concept('hexagon', 'bot', fill)).elements
      expect(glyph.stroke, fill).toBe(ink)
      expectShades(fill, body.stroke, inner.stroke, DARK)
    }
  })

  it('draw them as lighter shades only on a body nearly as dark as the dark ink, on which a darker line could not be seen', () => {
    // The first is a body the Icon tiles draw a lighter line on, the lightest of them but one; the second is the
    // colour of Secrets.
    for (const fill of ['#7b2a86', '#3b4252', '#2b313c', '#141b2d', '#000000']) {
      const [body, inner, glyph] = read(concept('hexagon', 'bot', fill)).elements
      expect(glyph.stroke, fill).toBe(LIGHT)
      expectShades(fill, body.stroke, inner.stroke, LIGHT)
    }
  })

  it('draw a dark line under the white glyph of the slate and the red tiles of the catalogue, and a light one on Secrets', () => {
    const tileOf = (id: string): Artwork => {
      const spec = WITH_TILE.find((one) => one.id === id)
      expect(spec, id).toBeDefined()
      return read(spec as ConceptSpec)
    }
    // 7.1: Agent console, Local computer and Credential vault are #5b6478, Kill switch is #e5383b, Secrets #3b4252.
    for (const id of ['agent-console', 'local-computer', 'credential-vault', 'kill-switch', 'secret']) {
      const tile = tileOf(id)
      const [body, inner, glyph] = tile.elements
      expect(glyph.stroke, id).toBe(LIGHT)
      expectShades(tile.bodyFill, body.stroke, inner.stroke, id === 'secret' ? LIGHT : DARK)
    }
  })

  it('draw both lines so that they can be told from the body, whatever its colour', () => {
    // Every fifth grey from black to white, and the colours of a coarse cube.
    const fills: string[] = []
    const hex = (...rgb: number[]): string => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`
    for (let v = 0; v <= 255; v += 5) fills.push(hex(v, v, v))
    for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) fills.push(hex(r, g, b))
    for (const fill of [...fills, ...WITH_TILE.map((spec) => spec.style?.fill as string)]) {
      const [body, inner, glyph] = read(concept('box', 'bot', fill)).elements
      expect(contrast(body.stroke as string, fill), fill).toBeGreaterThanOrEqual(1.4)
      expect(contrast(inner.stroke as string, fill), fill).toBeGreaterThanOrEqual(1.2)
      expect(contrast(glyph.stroke as string, fill), fill).toBeGreaterThanOrEqual(4)
      // Both on one side of the body: darker, or lighter.
      expect(lightness(body.stroke as string) < lightness(fill), fill).toBe(lightness(inner.stroke as string) < lightness(fill))
    }
  })

  it('let the glyph of every concept of the catalogue be told from its body', () => {
    for (const spec of WITH_TILE) {
      const tile = read(spec)
      expect(tile.elements, spec.id).toHaveLength(3)
      expect(contrast(tile.elements[2].stroke as string, tile.bodyFill), spec.id).toBeGreaterThanOrEqual(4)
    }
  })
})

describe('the glyph on a tile', () => {
  it.each(SILHOUETTES)('is the glyph of the set, moved and scaled evenly into the tile: every glyph, on $name', ({ kind }) => {
    const ids = glyphIds()
    expect(ids.length).toBeGreaterThan(200)
    for (const id of ids) {
      const tile = read(concept(kind, id))
      expect(tile.elements, id).toHaveLength(3)
      const drawn = ringsOf(tile.elements[2])
      const own = ownReading(kind, glyphNodes(id) as readonly GlyphNode[])
      expect(furthest(drawn, own), id).toBeLessThanOrEqual(SAME)
      expect(furthest(own, drawn), id).toBeLessThanOrEqual(SAME)
    }
  })

  it.each(SILHOUETTES)('lies on the body with the whole width of its line, clear of the line inside: every glyph, on $name', ({ kind }) => {
    for (const id of glyphIds()) {
      const [body, inner, glyph] = read(concept(kind, id)).elements
      const inside = painted(body)
      const half = glyph.strokeWidth / 2
      const innerLines = stretches(ringsOf(inner))
      for (const p of ringsOf(glyph).flatMap((ring) => ring.points)) {
        for (const [dx, dy] of [[0, 0], [half, 0], [-half, 0], [0, half], [0, -half]]) {
          if (!inside({ x: p.x + dx, y: p.y + dy })) expect.fail(`${id}: ${p.x} ${p.y} is off the body`)
        }
        if (nearest(p, innerLines) < half + inner.strokeWidth / 2 + 1) expect.fail(`${id}: ${p.x} ${p.y} touches the line inside`)
      }
    }
  })

  it('is drawn in a line a little bolder than the two units a glyph is designed for', () => {
    for (const { kind } of SILHOUETTES) {
      const width = read(concept(kind, 'bot')).elements[2].strokeWidth / gridOn(kind).scale
      expect(width, kind).toBeGreaterThanOrEqual(2)
      expect(width, kind).toBeLessThanOrEqual(2.5)
    }
  })

  it('reads path data however shortly it is written, and every element a glyph can be made of', () => {
    for (const id of ['tile-test:every-command', 'tile-test:every-element', 'tile-test:nothing-to-mirror']) {
      for (const { kind } of SILHOUETTES) {
        const tile = read(concept(kind, id))
        expect(tile.elements, `${id} ${kind}`).toHaveLength(3)
        const drawn = ringsOf(tile.elements[2])
        const own = ownReading(kind, MADE_UP[id])
        // As many lines as the app reads, each closed or open as the app has it.
        expect(drawn.map((ring) => ring.closed), `${id} ${kind}`).toEqual(own.map((ring) => ring.closed))
        expect(furthest(drawn, own), `${id} ${kind}`).toBeLessThanOrEqual(SAME)
        expect(furthest(own, drawn), `${id} ${kind}`).toBeLessThanOrEqual(SAME)
      }
    }
  })

  it('takes where the line is as the control point a curve leaves out, when the curve before it was of the other kind or no curve', () => {
    // On a rounded square the grid begins at 24, 24 and is drawn at twice its size.
    expect(read(concept('box', 'tile-test:nothing-to-mirror')).elements[2].geometry.d).toBe(
      'M28 48Q36 28 44 48C44 48 56 68 64 48' + 'M28 36C32 28 40 28 44 36Q44 36 60 36' + 'M30 66L36 66C36 66 42 58 48 66Q48 66 66 66',
    )
  })

  it('is drawn in a square of its own on each silhouette, its middle on the body, at much the same size on all', () => {
    /** Where the square of the grid is on each silhouette: its left, its top and its side. */
    const squares: Partial<Record<ShapeKind, [left: number, top: number, side: number]>> = {
      box: [24, 24, 48],
      diamond: [30, 30, 44],
      hexagon: [31, 25, 46],
      ellipse: [25, 25, 46],
      cylinder: [22, 40, 44],
      cloud: [33, 27, 44],
      pipe: [42, 16, 40],
      person: [29, 59, 38],
    }
    for (const { kind } of SILHOUETTES) {
      const tile = read(concept(kind, 'tile-test:corner-to-corner'))
      const [from, to] = ringsOf(tile.elements[2])[0].points
      const [left, top, side] = squares[kind] as [number, number, number]
      expect([from.x, from.y, to.x, to.y], kind).toEqual([left, top, left + side, top + side])
      // The middle of the square is on the body, and the square is within the tile.
      expect(painted(tile.elements[0])({ x: left + side / 2, y: top + side / 2 }), kind).toBe(true)
      expect(left + side, kind).toBeLessThan(tile.width)
      expect(top + side, kind).toBeLessThan(tile.depth)
      expect(side, kind).toBeGreaterThanOrEqual(38)
      expect(side, kind).toBeLessThanOrEqual(48)
    }
  })

  it('leaves out an element it cannot read and draws the rest', () => {
    const tile = read(concept('box', 'tile-test:half-read'))
    expect(tile.elements).toHaveLength(3)
    const drawn = ringsOf(tile.elements[2])
    expect(drawn).toEqual(ownReading('box', MADE_UP['tile-test:half-read'].slice(0, 1)))
    expect(drawn).toEqual([{ closed: false, points: [{ x: 32, y: 32 }, { x: 64, y: 64 }] }])
  })

  it('is left out when nothing of it can be read, and when it would make the tile longer than a picture of a pack may be', () => {
    for (const id of ['tile-test:unread', 'tile-test:too-long']) {
      const tile = read(concept('box', id))
      expect(tile.elements, id).toHaveLength(2)
      expect(tile, id).toEqual(read(concept('box', 'tile-test:no-such-glyph')))
      expect((fallbackTile(concept('box', id)) as string).length, id).toBeLessThanOrEqual(SET_RULES.picture)
    }
  })
})

describe('a tile in the app', () => {
  it('means no concept with a glyph is a bare shape, in any shape theme but the classic one', () => {
    // A theme with no picture at all, beside the themes the app has.
    registerShapeTheme({ id: 'tile-test-empty', name: 'Empty', description: '' }, {})
    const themes = shapeThemes().filter((theme) => theme.id !== CLASSIC_THEME)
    expect(themes.map((theme) => theme.id)).toEqual(expect.arrayContaining(['tiles', 'tile-test-empty']))
    for (const theme of themes) {
      for (const spec of WITH_TILE) {
        const look = conceptLook(spec, theme.id)
        expect(look.kind, `${theme.id}/${spec.id}`).toBe('art')
        expect(look.art, `${theme.id}/${spec.id}`).toBe(`${theme.id}/${spec.id}`)
        expect(packArtwork(look.art), `${theme.id}/${spec.id}`).not.toBeNull()
      }
    }
    for (const spec of WITH_TILE) expect(conceptLook(spec, CLASSIC_THEME).kind, spec.id).toBe(spec.kind)
  })

  it('is what a shape looks like in a theme made of the tiles: its footprint, its height and the concept\'s colour', () => {
    const tiles = Object.fromEntries(WITH_TILE.map((spec) => [spec.id, fallbackTile(spec) as string]))
    registerShapeTheme({ id: 'tile-test-made', name: 'Made', description: '' }, tiles)
    for (const spec of WITH_TILE) {
      const tile = read(spec)
      expect(packArtwork(`tile-test-made/${spec.id}`), spec.id).toEqual(tile)
      expect(conceptLook(spec, 'tile-test-made'), spec.id).toMatchObject({
        kind: 'art',
        art: `tile-test-made/${spec.id}`,
        size: { width: tile.width, depth: tile.depth, height: tile.height },
        style: { fill: spec.style?.fill },
      })
      // The name goes under a tile, as under every picture of the Icon tiles.
      expect(tile.label, spec.id).toBe('below')
      expect(tile.height, spec.id).toBeGreaterThanOrEqual(10)
      expect(tile.height, spec.id).toBeLessThanOrEqual(34)
    }
  })

  it('stands in 3D as one slab in the concept\'s colour, with the line inside and the glyph lying on top of it', () => {
    for (const spec of WITH_TILE) {
      const tile = read(spec)
      const relief = buildRelief(tile, { width: tile.width, depth: tile.depth, height: tile.height as number })
      expect(relief.layers, spec.id).toHaveLength(1)
      expect(relief.layers[0], spec.id).toMatchObject({ role: 'body', color: spec.style?.fill, opacity: 1, top: tile.height })
      expect(relief.layers[0].outline, spec.id).not.toBeNull()
      expect(relief.layers[0].regions, spec.id).toHaveLength(spec.kind === 'person' || spec.kind === 'actor' ? 2 : 1)
      expect(relief.height, spec.id).toBe(tile.height)
      expect(relief.marks, spec.id).toHaveLength(tile.elements.length - 1)
      for (const mark of relief.marks) {
        expect(mark.y, spec.id).toBeGreaterThan(relief.layers[0].top)
        expect(mark.opacity, spec.id).toBe(1)
      }
    }
  })

  it('gives a concept added tomorrow its picture the day it is added, in every theme with pictures', () => {
    const tomorrow: ConceptSpec = { id: 'tile-test-tomorrow', name: 'Tomorrow', group: 'Tools', kind: 'hexagon', label: 'Tomorrow', hint: 'Not in the catalogue yet', glyph: 'rocket', style: { fill: '#12b3a6' } }
    const tile = read(tomorrow)
    expect(tile.elements).toHaveLength(3)
    CONCEPTS.push(tomorrow)
    try {
      for (const theme of shapeThemes()) {
        const look = conceptLook(tomorrow, theme.id)
        if (theme.id === CLASSIC_THEME) {
          expect(look).toMatchObject({ kind: 'hexagon', style: { fill: '#12b3a6' } })
          expect(look.art).toBeUndefined()
          continue
        }
        // No theme has drawn it, the Icon tiles neither: the tile made for it is its picture, under the theme's own id.
        expect(look, theme.id).toMatchObject({
          kind: 'art',
          art: `${theme.id}/tile-test-tomorrow`,
          size: { width: tile.width, depth: tile.depth, height: tile.height },
          style: { fill: '#12b3a6' },
        })
        expect(packArtwork(look.art), theme.id).toEqual(tile)
      }
    } finally {
      CONCEPTS.splice(CONCEPTS.indexOf(tomorrow), 1)
    }
    expect(CONCEPTS).not.toContain(tomorrow)
  })
})

describe('the file the tile is drawn in', () => {
  it('can be loaded by itself: it takes the glyphs, and of the model only types', () => {
    const source = readFileSync(fileURLToPath(new URL('./tile.ts', import.meta.url)), 'utf8')
    const imports = [...source.matchAll(/^import\s+(type\s+)?[^'"]*from\s+['"]([^'"]+)['"]/gm)].map((found) => ({ type: found[1] !== undefined, from: found[2] }))
    expect(imports.length).toBeGreaterThan(0)
    expect(imports.filter((line) => !line.type).map((line) => line.from)).toEqual(['../glyphs'])
    expect(source).not.toMatch(/\bimport\s*\(|\brequire\s*\(/)
  })
})

describe('the script that writes the tiles to files', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url))
  const script = path.join(root, 'scripts', 'gen-tiles.mjs')
  const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8' })

  // The packs under builtin/ hold pictures drawn by hand, under the names the script writes, and src/ is the app's
  // code. Each folder tried here is one that is not there, and `--only` names no concept: were a call not refused,
  // nothing would be written.
  it('refuses a folder under src/ or builtin/, however it is named, and makes nothing', () => {
    const under: [out: string, kept: string][] = [
      ['src', 'src'],
      ['src/art/tile-test-not-there', 'src'],
      ['./src/art/../art/tile-test-not-there/below', 'src'],
      [path.join(root, 'src', 'tile-test-not-there'), 'src'],
      ['builtin', 'builtin'],
      ['builtin/tiles/../tile-test-not-there/iconSet', 'builtin'],
    ]
    for (const [out, kept] of under) {
      const result = run('--out', out, '--only', 'tile-test-no-such-concept')
      expect(result.status, out).toBe(2)
      expect(result.stderr, out).toContain(`${out} is under ${kept}/`)
      expect(result.stdout, out).toBe('')
    }
    expect(existsSync(path.join(root, 'src', 'art', 'tile-test-not-there'))).toBe(false)
    expect(existsSync(path.join(root, 'src', 'tile-test-not-there'))).toBe(false)
    expect(existsSync(path.join(root, 'builtin', 'tile-test-not-there'))).toBe(false)
  }, 60_000)

  it('refuses a call it does not understand, with how it is called', () => {
    const made = path.join(root, 'tmp', 'tile-test-not-there')
    try {
      for (const args of [[], ['--out'], ['--out', 'tmp/tile-test-not-there', '--only', ' , '], ['--out', 'tmp/tile-test-not-there', '--into', 'x']]) {
        const result = run(...args)
        expect(result.status, args.join(' ')).toBe(2)
        expect(result.stderr, args.join(' ')).toContain('Usage: node scripts/gen-tiles.mjs --out <folder>')
      }
      expect(existsSync(made)).toBe(false)
    } finally {
      // A script that went on where it should have refused has written there: nothing of it stays for the next run.
      rmSync(made, { recursive: true, force: true })
    }
  }, 60_000)
})
