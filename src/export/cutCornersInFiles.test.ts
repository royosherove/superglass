// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { freehandOutline } from '../freehand/outline'
import { cornerRadius, cutDrawn, footprintOutline, nodeFootprint, outlineExit } from '../geometry/outline'
import { bodyOutlines, offsetOutline } from '../geometry/shapes3d'
import { zoneLineDashes, zoneWallThick } from '../geometry/zoneWall'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import { withFillRun } from '../model/fillRun'
import { cornerHanded, CUT_CORNER, cutCorner } from '../model/radiusWord'
import type { ArchDocument, NodeItem, ShapeDash, ShapeKind, Vec2 } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { cubicsPath, FREEHAND_ROLE } from './flat/freehand'
import { readableParts } from './flat/parts'
import { flatten, roundedRect } from './flat/path'
import type { PathCommand, Pt } from './flat/path'
import { DASHES_ROLE, WALL_ROLE } from './flat/symbols'
import type { FlatPart, FlatShape } from './flat/types'
import { renderSvg } from './svg'
import { lettersOf, slideObjects } from './testing/filesRead'
import { curvesIn, drawnInPdf } from './testing/pdfDrawn'

/*
 * Corners that the style of a box, a rounded box or a zone says are cut, in the files that a drawing is saved
 * as: an SVG, a PDF and a deck draw the straight chord that the flat view draws, by the outlines of the geometry.
 */

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

const BY_HAND = 'quill'
const BENCH = { width: 240, depth: 140 }
const TINT = '#b9d6c2'
/** A radius of its own: not the one that a rounded box or a zone of `BENCH` reckons. */
const SAID = 34
const CUT_KINDS = ['box', 'roundedBox', 'zone'] satisfies ShapeKind[]

interface Says {
  radius?: number
  corner?: unknown
  dash?: ShapeDash
  theme?: string
  size?: { width: number; depth: number }
  more?: Partial<NodeItem>
}

/** A drawing of one shape, "Bench", of this kind, with what its style says. */
function bench(kind: ShapeKind, says: Says = {}): ArchDocument {
  const doc = createDocument('Workshop')
  doc.settings.shapeTheme = says.theme ?? CLASSIC_THEME
  const made = createNode({ id: 'n_bench', layerId: doc.layers[0].id, kind, label: 'Bench', size: says.size ?? BENCH })
  const style = { ...made.style, fill: TINT, ...(says.radius !== undefined && { radius: says.radius }), ...(says.dash && { dash: says.dash }) }
  doc.nodes.n_bench = { ...made, style: says.corner === undefined ? style : ({ ...style, corner: says.corner } as NodeItem['style']), ...says.more }
  return doc
}

/** That drawing with the corners of "Bench" cut. */
const cutBench = (kind: ShapeKind, radius?: number, says: Says = {}): ArchDocument => bench(kind, { radius, corner: CUT_CORNER, ...says })

/** The same drawing with another word for the corners of "Bench", or with none. */
function saying(doc: ArchDocument, corner?: unknown): ArchDocument {
  const copy = structuredClone(doc)
  const { corner: _taken, ...style } = copy.nodes.n_bench.style
  copy.nodes.n_bench.style = corner === undefined ? style : ({ ...style, corner } as NodeItem['style'])
  return copy
}

/** "Bench" gets a diagram inside and a state. */
function furnished(doc: ArchDocument): ArchDocument {
  const inner = newSubDiagram('Under the bench', 'g_under')
  inner.nodes.n_vice = createNode({ id: 'n_vice', layerId: inner.layers[0].id, label: 'Vice' })
  doc.diagrams = { [inner.id]: inner }
  doc.nodes.n_bench = { ...doc.nodes.n_bench, explodesTo: inner.id, state: 'built' }
  return doc
}

/** What each kind of saved file holds of a drawing, as letters. */
const FILES: Array<[what: string, letters: (doc: ArchDocument) => Promise<string>]> = [
  ['an SVG', async (doc) => renderSvg(doc).svg],
  ['a PDF', (doc) => drawnInPdf(doc)],
  ['a deck', async (doc) => (await slideObjects(doc)).map(lettersOf).join('\n')],
]

const benchOf = (doc: ArchDocument): FlatShape => {
  const shape = buildFlatDiagram(doc).layers.flatMap((layer) => layer.shapes).find((one) => one.id === 'n_bench')
  if (!shape) throw new Error('no flat shape of the bench')
  return shape
}

function partOf(shape: FlatShape, role: string): FlatPart {
  const part = shape.parts.find((one) => one.role === role)
  if (!part) throw new Error(`the shape has no part ${role}`)
  return part
}

/** The corners of "Bench" as the stage hands them to the builders of its outline. */
const handed = ({ nodes: { n_bench: shape } }: ArchDocument) => cornerHanded(shape.kind, shape.size, shape.style)

/** The outline that the geometry answers for "Bench". */
const outlineOf = (doc: ArchDocument): Vec2[] => footprintOutline(doc.nodes.n_bench.kind, doc.nodes.n_bench.size.width, doc.nodes.n_bench.size.depth, handed(doc))

/** The corners of a closed line: its points without the one that closes it. */
function cornersOf(ring: readonly Pt[]): Pt[] {
  const last = ring[ring.length - 1]
  return ring.length > 1 && Math.hypot(ring[0].x - last.x, ring[0].y - last.y) < 1e-9 ? ring.slice(0, -1) : [...ring]
}

const ringsOf = (path: readonly PathCommand[]): Pt[][] => flatten(path, 32).map(cornersOf)
const curved = (path: readonly PathCommand[]): number => path.filter((command) => command.op === 'C').length

/** How many of these points are no point of the outline, to a hundredth. */
const strays = (points: readonly Pt[], outline: readonly Vec2[]): number => points.filter((p) => !outline.some((answer) => Math.hypot(answer.x - p.x, answer.z - p.y) <= 0.01)).length

/** The sides of a closed line that run at half a right angle, and those that run neither so nor level nor upright. */
function sidesOf(ring: readonly Pt[]): { chords: number; askew: number } {
  let chords = 0
  let askew = 0
  ring.forEach((p, at) => {
    const next = ring[(at + 1) % ring.length]
    const across = Math.abs(next.x - p.x)
    const down = Math.abs(next.y - p.y)
    if (across < 1e-6 || down < 1e-6) return
    if (Math.abs(across - down) < 1e-6) chords++
    else askew++
  })
  return { chords, askew }
}

/** Every path that the SVG of a drawing draws, in its order: its points and whether it holds a curve. */
function pathsInSvg(svg: string): Array<{ points: Pt[]; curve: boolean; element: string }> {
  return [...svg.matchAll(/<path[^>]* d="([^"]*)"[^>]*>/g)].map(([element, d]) => {
    const points: Pt[] = []
    for (const [, op, rest] of d.matchAll(/([ML])([^MLCZ]*)/g)) {
      const [x, y] = (rest.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? []).map(Number)
      if (op) points.push({ x, y })
    }
    return { points, curve: d.includes('C'), element }
  })
}

/** These points about their own middle. */
function aboutMiddle(points: readonly Pt[]): Pt[] {
  const middle = { x: (Math.min(...points.map((p) => p.x)) + Math.max(...points.map((p) => p.x))) / 2, y: (Math.min(...points.map((p) => p.y)) + Math.max(...points.map((p) => p.y))) / 2 }
  return points.map((p) => ({ x: p.x - middle.x, y: p.y - middle.y }))
}

/** How many straight lines the drawing instructions of a PDF hold. */
const linesIn = (content: string): number => content.match(/ l\n/g)?.length ?? 0

describe('a box, a rounded box and a zone that say a radius and that their corners are cut', () => {
  it.each(CUT_KINDS)('the %s is saved with eight corners and no curve, at the points of the outline of the geometry', (kind) => {
    const doc = cutBench(kind, SAID)
    const shape = benchOf(doc)
    const body = partOf(shape, 'body')
    expect(curved(body.path)).toBe(0)
    const [ring] = ringsOf(body.path)
    expect(ring).toHaveLength(8)
    expect(strays(ring, outlineOf(doc))).toBe(0)
    expect(cutDrawn(kind, BENCH.width, BENCH.depth, shape.radius)).toBe(SAID)

    const drawn = pathsInSvg(renderSvg(doc).svg)[shape.parts.indexOf(body)]
    expect(drawn.curve).toBe(false)
    expect(drawn.points).toHaveLength(8)
    expect(strays(aboutMiddle(drawn.points), outlineOf(doc))).toBe(0)
  })

  it.each(CUT_KINDS)('the PDF of the %s draws four straight sides more than that of the square shape and not one curve more', async (kind) => {
    const square = await drawnInPdf(bench(kind, { radius: 0.004 }))
    const cut = await drawnInPdf(cutBench(kind, SAID))
    const round = await drawnInPdf(bench(kind, { radius: SAID }))
    expect(curvesIn(cut)).toBe(curvesIn(square))
    expect(curvesIn(round)).toBeGreaterThan(curvesIn(square))
    const bodies = kind === 'zone' ? 3 : 1
    expect(linesIn(cut) - linesIn(square)).toBe(4 * bodies)
  })

  it.each(CUT_KINDS)('the round twin of the %s is drawn as before, to the letter', (kind) => {
    const twin = benchOf(bench(kind, { radius: SAID }))
    expect(twin.radius).toBe(SAID)
    expect(partOf(twin, 'body').path).toEqual(roundedRect(BENCH.width / 2, BENCH.depth / 2, SAID))
  })
})

describe('corners that are cut with no radius said', () => {
  it.each(['roundedBox', 'zone'] satisfies ShapeKind[])('a %s is cut by the corner of its kind', (kind) => {
    const doc = cutBench(kind)
    const shape = benchOf(doc)
    expect(cutDrawn(kind, BENCH.width, BENCH.depth, shape.radius)).toBe(cornerRadius(kind, BENCH.width, BENCH.depth))
    const [ring] = ringsOf(partOf(shape, 'body').path)
    expect(ring).toHaveLength(8)
    expect(strays(ring, footprintOutline(kind, BENCH.width, BENCH.depth, cutCorner(undefined)))).toBe(0)
  })

  it.each(FILES)('%s of a plain box that says the word is the file of the plain box, also with a diagram inside and a state', async (_what, letters) => {
    const plain = cutBench('box')
    expect(await letters(plain)).toBe(await letters(saying(plain)))
    const worn = furnished(cutBench('box'))
    expect(await letters(worn)).toBe(await letters(saying(worn)))
    expect(benchOf(worn)).not.toHaveProperty('radius')
  })
})

describe('a zone whose corners are cut', () => {
  const YARD = { width: 600, depth: 400 }
  const yard = (radius: number, dash?: ShapeDash): ArchDocument => cutBench('zone', radius, { size: YARD, dash })

  it('its floor, both edges of its wall and the middle line of its dashes each go along four chords, with no curve', () => {
    const walled = benchOf(yard(60))
    const dashed = benchOf(yard(60, 'dashed'))
    const lines = [...ringsOf(partOf(walled, 'body').path), ...ringsOf(partOf(walled, WALL_ROLE).path), ...ringsOf(partOf(dashed, DASHES_ROLE).path)]
    expect(lines).toHaveLength(4)
    for (const ring of lines) expect(sidesOf(ring)).toEqual({ chords: 4, askew: 0 })
    for (const part of [...walled.parts, ...dashed.parts]) expect(curved(part.path)).toBe(0)
  })

  it.each([9, 16, YARD.depth / 2])('at a cut of %s the inner edge of its wall stays the width of the wall inside the zone and inside its chords', (size) => {
    const thick = zoneWallThick({ ...YARD, height: 0 })
    const [outer, inner] = ringsOf(partOf(benchOf(yard(size)), WALL_ROLE).path)
    expect(Math.max(...outer.map((p) => Math.abs(p.x)))).toBeCloseTo(YARD.width / 2, 6)
    const chordAt = YARD.width / 2 + YARD.depth / 2 - size
    const outside = inner.filter((p) => Math.abs(p.x) > YARD.width / 2 - thick + 1e-6 || Math.abs(p.y) > YARD.depth / 2 - thick + 1e-6 || Math.abs(p.x) + Math.abs(p.y) > chordAt - thick * Math.SQRT2 + 1e-6)
    expect(outside).toHaveLength(0)
  })

  it.each(['dashed', 'dotted'] satisfies ShapeDash[])('it has as many %s dashes as the stage lays round its cut outline', (dash) => {
    const doc = yard(60, dash)
    const line = partOf(benchOf(doc), DASHES_ROLE)
    const { gaps } = zoneLineDashes(bodyOutlines('zone', YARD.width, YARD.depth, handed(doc))[0], line.strokeWidth, dash)
    const laid = gaps.filter((gap, at) => gap && !gaps[(at + 1) % gaps.length]).length
    const [ring] = ringsOf(line.path)
    const round = ring.reduce((sum, p, at) => sum + Math.hypot(ring[(at + 1) % ring.length].x - p.x, ring[(at + 1) % ring.length].y - p.y), 0)
    expect(laid).toBeGreaterThan(8)
    expect(round / (line.dash![0] + line.dash![1])).toBeCloseTo(laid, 6)
  })
})

describe('what stands on and at a shape whose corners are cut', () => {
  it.each(['box', 'zone'] satisfies ShapeKind[])('a connector that leaves such a %s on the diagonal ends on the chord, where the stage ends it, and the body reaches no further', (kind) => {
    const square = { width: 100, depth: 100 }
    const doc = cutBench(kind, 30, { size: square })
    doc.nodes.n_shelf = createNode({ id: 'n_shelf', layerId: doc.layers[0].id, kind: 'box', x: 300, z: 300, label: 'Shelf', size: square })
    doc.edges.e_reach = createEdge({ id: 'e_reach', source: 'n_bench', target: 'n_shelf', routing: 'straight' })

    const [start] = buildFlatDiagram(doc).layers.flatMap((layer) => layer.connectors)[0].points
    const onStage = outlineExit(nodeFootprint(doc.nodes.n_bench), 1, 1)
    expect(Math.hypot(start.x - onStage.x, start.y - onStage.z)).toBeLessThan(0.1)
    // The chord of a cut of 30 crosses this diagonal where x and y add up to 70.
    expect(start.x + start.y).toBeCloseTo(70, 1)
    const [body] = ringsOf(partOf(benchOf(doc), 'body').path)
    expect(Math.max(...body.map((p) => p.x + p.y))).toBeLessThanOrEqual(start.x + start.y + 0.01)
  })

  it('a fill that runs is named by the cut body, and the head holds the one entry of the round twin', () => {
    const twin = bench('box', { radius: SAID })
    twin.nodes.n_bench.style = withFillRun(twin.nodes.n_bench.style, { from: '#fde68a', to: '#f97316' })
    const round = renderSvg(twin).svg
    const cut = renderSvg(saying(twin, CUT_CORNER)).svg
    const entries = (svg: string): string[] => svg.match(/<linearGradient[^]*?<\/linearGradient>/g) ?? []
    expect(entries(cut)).toHaveLength(1)
    expect(entries(cut)).toEqual(entries(round))
    const [body] = pathsInSvg(cut)
    expect(body.curve).toBe(false)
    expect(body.points).toHaveLength(8)
    expect(body.element).toContain(`url(#${/ id="([^"]+)"/.exec(entries(cut)[0])?.[1]})`)
  })

  it.each(CUT_KINDS)('under a set that draws by hand the pen goes round the %s as the stage draws it', (kind) => {
    const pen = (doc: ArchDocument) => partOf(benchOf(doc), FREEHAND_ROLE).path
    const stage = (doc: ArchDocument, passes: 1 | 2) => cubicsPath(freehandOutline('n_bench', bodyOutlines(kind, BENCH.width, BENCH.depth, handed(doc)), passes))
    const round = bench(kind, { radius: SAID, theme: BY_HAND })
    const cut = cutBench(kind, SAID, { theme: BY_HAND })
    const passes = ([1, 2] as const).find((count) => JSON.stringify(pen(round)) === JSON.stringify(stage(round, count)))
    expect(passes).toBeDefined()
    expect(pen(cut)).toEqual(stage(cut, passes!))
    expect(pen(cut)).not.toEqual(pen(round))
  })
})

describe('a part of a large drawing that keeps a piece of a zone whose corners are cut', () => {
  /** A zone far wider than a page, with crates along it: `corner` is what its style says of its corners. */
  function hall(corner?: string): ArchDocument {
    const doc = createDocument('Long hall')
    const layerId = doc.layers[0].id
    const zone = createNode({ id: 'n_hall', kind: 'zone', layerId, label: 'Hall', x: 2200, z: 0, size: { width: 5000, depth: 700 } })
    doc.nodes.n_hall = { ...zone, style: { ...zone.style, radius: 120, ...(corner && { corner }) } }
    for (let at = 0; at < 12; at++) doc.nodes[`n_crate${at}`] = createNode({ id: `n_crate${at}`, kind: 'box', layerId, label: `Crate ${at}`, x: 400 * at, z: 0 })
    return doc
  }
  const piecesOf = (doc: ArchDocument): FlatShape[] =>
    readableParts(buildFlatDiagram(doc), { width: 12.4, height: 6.15 }, 6 / (15 * 72))
      .flatMap((part) => part.layers.flatMap((layer) => layer.shapes))
      .filter((shape) => shape.id === 'n_hall' && shape.width < 5000)

  it('draws that piece cut, by the outline of the geometry for what is left of the zone', () => {
    const pieces = piecesOf(hall(CUT_CORNER))
    expect(pieces.length).toBeGreaterThan(1)
    for (const piece of pieces) {
      const body = partOf(piece, 'body')
      expect(curved(body.path)).toBe(0)
      const [ring] = ringsOf(body.path)
      expect(sidesOf(ring)).toEqual({ chords: 4, askew: 0 })
      expect(strays(ring, footprintOutline('zone', piece.width, piece.height, piece.radius))).toBe(0)
      for (const edge of ringsOf(partOf(piece, WALL_ROLE).path)) expect(sidesOf(edge)).toEqual({ chords: 4, askew: 0 })
    }
    for (const piece of piecesOf(hall())) expect(curved(partOf(piece, 'body').path)).toBeGreaterThan(0)
  })
})

describe('a deck of a drawing with corners that are cut', () => {
  const named = async (doc: ArchDocument, name: string) => (await slideObjects(doc)).filter((object) => object.name === name)
  const fillOf = (xml: string): string | undefined => /<a:solidFill>.*?<\/a:solidFill>/.exec(xml)?.[0]

  it.each(['box', 'roundedBox'] satisfies ShapeKind[])('lays the %s as one freeform of eight points with the name, the link and the fill of its round twin', async (kind) => {
    const [cut, ...more] = await named(furnished(cutBench(kind, SAID)), 'Bench')
    const [round] = await named(furnished(bench(kind, { radius: SAID })), 'Bench')
    expect(more).toHaveLength(0)
    expect(cut.xml).toContain('<a:custGeom>')
    expect(cut.xml).not.toContain('prst="roundRect"')
    expect(cut.xml.match(/<a:pt /g)).toHaveLength(8)
    expect(cut.xml).toContain('<a:t>Bench</a:t>')
    expect(cut.xml).toContain('<a:hlinkClick ')
    expect(fillOf(cut.xml)).toBe(fillOf(round.xml))
    expect(cut.box).toEqual(round.box)
  })

  it('lays the floor of a zone as one freeform with no text of its own, and its title as a text box where the flat shapes laid it', async () => {
    const doc = cutBench('zone', SAID)
    const [floor, ...more] = await named(doc, 'Bench')
    expect(more).toHaveLength(0)
    expect(floor.xml).toContain('<a:custGeom>')
    expect(floor.xml.match(/<a:pt /g)).toHaveLength(8)
    expect(floor.xml).not.toContain('<a:t>')
    expect(fillOf(floor.xml)).toBe(fillOf((await named(bench('zone', { radius: SAID }), 'Bench'))[0].xml))

    const [title] = await named(doc, 'Bench (label)')
    const label = benchOf(doc).label!
    const unit = (floor.box.maxX - floor.box.minX) / BENCH.width
    expect(title.xml).toContain('<a:t>Bench</a:t>')
    expect((title.box.minX - floor.box.minX) / unit).toBeCloseTo(label.x + BENCH.width / 2, 0)
    expect((title.box.minY - floor.box.minY) / unit).toBeCloseTo(label.y + BENCH.depth / 2, 0)
    for (const role of [WALL_ROLE]) expect((await named(doc, `Bench (${role})`))[0].xml.match(/<a:pt /g)).toHaveLength(16)
  })

  it.each(CUT_KINDS)('lays the round twin of the %s as the rounded rectangle of before', async (kind) => {
    const twin = bench(kind, { radius: SAID })
    const objects = (await slideObjects(twin)).map(lettersOf)
    expect(objects.filter((xml) => xml.includes('prst="roundRect"'))).toHaveLength(1)
    expect((await slideObjects(saying(twin, 'bevel'))).map(lettersOf)).toEqual(objects)
  })
})

describe('the one word decides', () => {
  const LATER: unknown[] = ['bevel', CUT_CORNER.toUpperCase(), 7, [CUT_CORNER]]

  it.each(FILES)('%s of a shape that says another word, a number or a list for its corners is the file without the word', async (_what, letters) => {
    for (const kind of CUT_KINDS) {
      const plain = bench(kind, { radius: SAID })
      const file = await letters(plain)
      for (const word of LATER) expect(await letters(saying(plain, word))).toBe(file)
    }
  })

  it.each(FILES)('%s of a kind that has no such corners is the file without the word', async (_what, letters) => {
    for (const kind of ['ellipse', 'note', 'hexagon'] satisfies ShapeKind[]) {
      const plain = bench(kind, { radius: SAID })
      expect(await letters(saying(plain, CUT_CORNER))).toBe(await letters(plain))
    }
  })
})

describe('every point of a cut corner in a saved file', () => {
  const SIZES = [BENCH, { width: 90, depth: 90 }, { width: 400, depth: 60 }, { width: 33, depth: 71 }, { width: 1200, depth: 800 }]
  const RADII = [3, 11, 26.5, 48, 700]

  it('is a point that the geometry answers: of the body, of both edges of the wall and of the middle line of the dashes', () => {
    let seen = 0
    let astray = 0
    const count = (points: readonly Pt[], outline: readonly Vec2[]) => {
      seen += points.length
      astray += strays(points, outline)
    }
    for (const size of SIZES) {
      for (const radius of RADII) {
        for (const kind of CUT_KINDS) {
          const doc = cutBench(kind, radius, { size })
          count(ringsOf(partOf(benchOf(doc), 'body').path)[0], outlineOf(doc))
        }
        const walled = cutBench('zone', radius, { size })
        const outline = bodyOutlines('zone', size.width, size.depth, handed(walled))[0]
        const [outer, inner] = ringsOf(partOf(benchOf(walled), WALL_ROLE).path)
        count(outer, outline)
        count(inner, offsetOutline(outline, zoneWallThick({ ...size, height: 0 })))
        const line = partOf(benchOf(cutBench('zone', radius, { size, dash: 'dashed' })), DASHES_ROLE)
        count(ringsOf(line.path)[0], offsetOutline(outline, line.strokeWidth / 2))
      }
    }
    expect(seen).toBeGreaterThan(25 * 6 * 4)
    expect(astray).toBe(0)
  })
})

describe('a drawing with cut corners that was saved before is saved still', () => {
  const longTitle = 'Receiving, sorting and dispatch of everything that arrives before noon'
  const HONEST: Array<[what: string, doc: () => ArchDocument]> = [
    ['a zone of 2 by 2', () => cutBench('zone', 1, { size: { width: 2, depth: 2 } })],
    ['a zone cut by half its short side', () => cutBench('zone', BENCH.depth / 2)],
    ['a zone cut by less than its wall', () => cutBench('zone', 2)],
    ['a zone in dashes cut by less than half its dashes', () => cutBench('zone', 0.5, { dash: 'dashed' })],
    ['a box turned by 30 degrees', () => cutBench('box', SAID, { more: { rotation: 30 } })],
    ['a zone in dashes', () => cutBench('zone', SAID, { dash: 'dashed' })],
    ['a zone in dots', () => cutBench('zone', SAID, { dash: 'dotted' })],
    ['a rounded box with a diagram inside and a state', () => furnished(cutBench('roundedBox', SAID))],
    ['a zone with a sign and a long title', () => cutBench('zone', SAID, { more: { concept: 'aws-account', label: longTitle } })],
    ['a radius of 50,000 on a shape of 40,000', () => cutBench('box', 50_000, { size: { width: 40_000, depth: 40_000 } })],
    ['a cut under a hundredth', () => cutBench('zone', 0.004)],
  ]

  it.each(HONEST)('%s: as an SVG, a PDF and a deck, with a closed body and no letter that is no number', async (_what, doc) => {
    const body = partOf(benchOf(doc()), 'body').path
    expect(body[body.length - 1].op).toBe('Z')
    expect(flatten(body, 8).flat().filter((p) => !Number.isFinite(p.x + p.y))).toHaveLength(0)
    for (const [, letters] of FILES) expect((await letters(doc())).match(/NaN|Infinity/g) ?? []).toHaveLength(0)
  })
})
