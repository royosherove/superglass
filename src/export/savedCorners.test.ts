// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { cornerRadius, nodeFootprint, outlineExit } from '../geometry/outline'
import { zoneWallThick } from '../geometry/zoneWall'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument, ShapeKind } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { FREEHAND_ROLE } from './flat/freehand'
import { flatten } from './flat/path'
import type { PathCommand } from './flat/path'
import { DASHES_ROLE, WALL_ROLE, zoneDashes } from './flat/symbols'
import type { FlatShape } from './flat/types'
import { renderSvg } from './svg'
import { slideObjects } from './testing/filesRead'
import { drawnInPdf } from './testing/pdfDrawn'

/*
 * The corner radius that the style of a box says, in the files that a drawing is saved as: an SVG, a PDF, a deck,
 * and the SVG and the PDF under a set that draws lines by hand.
 */

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand. No set of the build says it yet.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

const BY_HAND = 'quill'
const SIZE = { width: 220, depth: 120 }
const HALF_SHORT_SIDE = SIZE.depth / 2
/** The radius that a rounded box of `SIZE` reckons for itself. */
const RECKONED = cornerRadius('roundedBox', SIZE.width, SIZE.depth)
/** A radius of its own: neither the reckoned one nor half the short side. */
const OWN = 30

/** One fill for every kind, so that two files differ by the corner alone. */
const FILL = '#c8d4e3'

/** A drawing of one shape, "Kettle", of this kind and with this radius on its style. */
function kettle(kind: ShapeKind, radius?: number, theme: string = CLASSIC_THEME): ArchDocument {
  const doc = createDocument('Corners')
  doc.settings.shapeTheme = theme
  doc.nodes.n_kettle = createNode({ id: 'n_kettle', layerId: doc.layers[0].id, kind, label: 'Kettle', size: SIZE, style: { fill: FILL, ...(radius !== undefined && { radius }) } })
  return doc
}

const shapesOf = (doc: ArchDocument): FlatShape[] => buildFlatDiagram(doc).layers.flatMap((layer) => layer.shapes)

/** Every outline that the SVG of a drawing draws, in its order. */
const outlinesOf = (doc: ArchDocument): string[] => [...renderSvg(doc).svg.matchAll(/ d="([^"]*)"/g)].map((found) => found[1])

/** The objects of a deck's slide that bear this name. */
const namedInDeck = async (doc: ArchDocument, name: string): Promise<string[]> => (await slideObjects(doc)).filter((object) => object.name === name).map((object) => object.xml)

/** What each kind of saved file draws of "Kettle". */
const FILES: Array<[what: string, drawn: (kind: ShapeKind, radius?: number) => unknown]> = [
  ['an SVG', (kind, radius) => outlinesOf(kettle(kind, radius))],
  ['a PDF', (kind, radius) => drawnInPdf(kettle(kind, radius))],
  ['a deck', (kind, radius) => namedInDeck(kettle(kind, radius), 'Kettle')],
  ['an SVG drawn by hand', (kind, radius) => outlinesOf(kettle(kind, radius, BY_HAND))],
  ['a PDF drawn by hand', (kind, radius) => drawnInPdf(kettle(kind, radius, BY_HAND))],
]

describe('the corner radius of a box in a saved file', () => {
  it.each(FILES)('%s draws a box that says the radius of a rounded box as that rounded box', async (_what, drawn) => {
    const box = await drawn('box', RECKONED)
    expect(box).toEqual(await drawn('roundedBox'))
    expect(box).not.toEqual(await drawn('box'))
  })

  it.each(FILES)('%s draws a rounded box that says a radius with that radius', async (_what, drawn) => {
    const rounded = await drawn('roundedBox', OWN)
    expect(rounded).toEqual(await drawn('box', OWN))
    expect(rounded).not.toEqual(await drawn('roundedBox'))
  })

  it.each(FILES)('%s draws a radius past half the short side as half the short side', async (_what, drawn) => {
    const past = await drawn('box', 4000)
    expect(past).toEqual(await drawn('box', HALF_SHORT_SIDE))
    expect(past).not.toEqual(await drawn('box'))
  })

  it('the pen of a set that draws by hand goes round the corner that the box says', () => {
    const pen = (kind: ShapeKind, radius?: number) => shapesOf(kettle(kind, radius, BY_HAND))[0].parts.find((part) => part.role === FREEHAND_ROLE)?.path
    expect(pen('box', RECKONED)).toBeDefined()
    expect(pen('box', RECKONED)).toEqual(pen('roundedBox'))
    expect(pen('box', OWN)).not.toEqual(pen('box'))
  })

  it('a deck keeps such a box as one rounded rectangle with its name, its link and its radius', async () => {
    const doc = kettle('box', OWN)
    const inner = newSubDiagram('Inside the kettle', 'g_inside')
    inner.nodes.n_coil = createNode({ id: 'n_coil', layerId: inner.layers[0].id, label: 'Coil' })
    doc.diagrams = { [inner.id]: inner }
    doc.nodes.n_kettle.explodesTo = inner.id
    doc.nodes.n_tray = createNode({ id: 'n_tray', layerId: doc.layers[0].id, kind: 'box', x: 400, label: 'Tray', size: SIZE })

    const kettles = await namedInDeck(doc, 'Kettle')
    expect(kettles).toHaveLength(1)
    expect(kettles[0]).toContain('prst="roundRect"')
    expect(kettles[0]).toContain('<a:hlinkClick ')
    const adjustment = Number(/<a:gd name="adj" fmla="val (\d+)"\/>/.exec(kettles[0])?.[1])
    expect((adjustment / 100000) * Math.min(SIZE.width, SIZE.depth)).toBeCloseTo(OWN, 2)

    const trays = await namedInDeck(doc, 'Tray')
    expect(trays).toHaveLength(1)
    expect(trays[0]).toContain('prst="rect"')
  })

  it.each<ShapeKind>(['box', 'zone'])('a connector that leaves such a %s on the diagonal ends on the arc of its corner, where the stage ends it', (kind) => {
    const square = { width: 100, depth: 100 }
    const doc = createDocument('Corners')
    const layerId = doc.layers[0].id
    doc.nodes.n_kettle = createNode({ id: 'n_kettle', layerId, kind, label: 'Kettle', size: square, style: { radius: OWN } })
    doc.nodes.n_tray = createNode({ id: 'n_tray', layerId, kind: 'box', x: 300, z: 300, label: 'Tray', size: square })
    doc.edges.e_pour = createEdge({ id: 'e_pour', source: 'n_kettle', target: 'n_tray', routing: 'straight' })

    const [start] = buildFlatDiagram(doc).layers.flatMap((layer) => layer.connectors)[0].points
    const onStage = outlineExit(nodeFootprint(doc.nodes.n_kettle), 1, 1)
    expect(Math.hypot(start.x - onStage.x, start.y - onStage.z)).toBeLessThan(0.1)
    // The square corner lies 12 units further out than the arc on this diagonal.
    expect(Math.hypot(start.x, start.y)).toBeLessThan(Math.hypot(50, 50) - 10)
  })

  it('the mark of a diagram inside sits on the arc of the corner', () => {
    const doc = kettle('box', OWN)
    const inner = newSubDiagram('Inside the kettle', 'g_inside')
    doc.diagrams = { [inner.id]: inner }
    doc.nodes.n_kettle.explodesTo = inner.id

    const mark = shapesOf(doc)[0].inside
    if (!mark) throw new Error('no mark of a diagram inside')
    // The mark hangs over the outline by three tenths of its radius, towards the top right.
    const onOutline = { x: mark.x + mark.radius * 0.3, y: mark.y - mark.radius * 0.3 }
    const fromArcCentre = Math.hypot(onOutline.x - (SIZE.width / 2 - OWN), onOutline.y + (SIZE.depth / 2 - OWN))
    // The arc is drawn in straight pieces: the seat lies within the sag of one piece of the true arc.
    expect(fromArcCentre).toBeGreaterThan(OWN - 0.3)
    expect(fromArcCentre).toBeLessThanOrEqual(OWN + 1e-9)
  })

  it('a box and a rounded box that say no radius carry none', () => {
    for (const kind of ['box', 'roundedBox'] satisfies ShapeKind[]) expect(shapesOf(kettle(kind))[0]).not.toHaveProperty('radius')
  })

  it('a box that says a radius carries the radius that it draws, and a kind without such corners none', () => {
    expect(shapesOf(kettle('box', OWN))[0].radius).toBe(OWN)
    expect(shapesOf(kettle('roundedBox', 4000))[0].radius).toBe(HALF_SHORT_SIDE)
    expect(shapesOf(kettle('ellipse', OWN))[0]).not.toHaveProperty('radius')
  })
})

describe('the corner radius of a zone in a saved file', () => {
  const YARD = { width: 600, depth: 400 }
  const ROUND = 60
  const USUAL = cornerRadius('zone', YARD.width, YARD.depth)

  /** A drawing of one zone, "Yard", with this radius and this dash on its style. */
  function yard(radius?: number, dash?: 'dashed' | 'dotted', theme: string = CLASSIC_THEME): ArchDocument {
    const doc = createDocument('Yards')
    doc.settings.shapeTheme = theme
    doc.nodes.n_yard = createNode({ id: 'n_yard', layerId: doc.layers[0].id, kind: 'zone', label: 'Yard', size: YARD, style: { ...(radius !== undefined && { radius }), ...(dash && { dash }) } })
    return doc
  }

  /** The objects of a deck's slide that are pieces of "Yard": its wall, its floor, its dashes. */
  const yardInDeck = async (doc: ArchDocument): Promise<string[]> => (await slideObjects(doc)).filter((object) => object.name.startsWith('Yard')).map((object) => object.xml)

  /** What each kind of saved file draws of "Yard". */
  const YARD_FILES: Array<[what: string, drawn: (radius?: number, dash?: 'dashed' | 'dotted') => unknown]> = [
    ['an SVG', (radius, dash) => outlinesOf(yard(radius, dash))],
    ['a PDF', (radius, dash) => drawnInPdf(yard(radius, dash))],
    ['a deck', (radius, dash) => yardInDeck(yard(radius, dash))],
    ['an SVG drawn by hand', (radius, dash) => outlinesOf(yard(radius, dash, BY_HAND))],
    ['a PDF drawn by hand', (radius, dash) => drawnInPdf(yard(radius, dash, BY_HAND))],
  ]

  /** How far the points of a closed line that lie in the square of the south-east corner of the yard are from the centre of the arc of `ROUND`. */
  function inCorner(path: readonly PathCommand[], loop = 0): number[] {
    const centre = { x: YARD.width / 2 - ROUND, y: YARD.depth / 2 - ROUND }
    return flatten(path, 32)[loop].filter((p) => p.x > centre.x + 1e-6 && p.y > centre.y + 1e-6).map((p) => Math.hypot(p.x - centre.x, p.y - centre.y))
  }

  it.each(YARD_FILES)('%s draws a zone that says the corner of its kind as the zone that says none, with its wall and in dashes', async (_what, drawn) => {
    expect(await drawn(USUAL)).toEqual(await drawn())
    expect(await drawn(USUAL, 'dashed')).toEqual(await drawn(undefined, 'dashed'))
  })

  it.each(YARD_FILES)('%s draws a zone round the radius that it says, with its wall and in dashes, and a radius past half the short side as half the short side', async (_what, drawn) => {
    for (const dash of [undefined, 'dashed'] as const) {
      const round = await drawn(ROUND, dash)
      expect(round).not.toEqual(await drawn(undefined, dash))
      expect(await drawn(4000, dash)).toEqual(await drawn(YARD.depth / 2, dash))
      expect(await drawn(4000, dash)).not.toEqual(round)
    }
  })

  it('its floor, both edges of its wall and the middle line of its dashes go round one corner to a tenth of a unit', () => {
    const [walled] = shapesOf(yard(ROUND))
    const [dashed] = shapesOf(yard(ROUND, 'dashed'))
    const piece = (shape: FlatShape, role: string) => shape.parts.find((part) => part.role === role)!
    const onArcOf = (reaches: number[], radius: number) => {
      expect(reaches.length).toBeGreaterThan(8)
      for (const reach of reaches) expect(Math.abs(reach - radius)).toBeLessThan(0.1)
    }
    expect(walled.radius).toBe(ROUND)
    onArcOf(inCorner(piece(walled, 'body').path), ROUND)
    onArcOf(inCorner(piece(walled, WALL_ROLE).path, 0), ROUND)
    onArcOf(inCorner(piece(walled, WALL_ROLE).path, 1), ROUND - zoneWallThick({ ...YARD, height: 0 }))
    onArcOf(inCorner(piece(dashed, 'body').path), ROUND)
    onArcOf(inCorner(piece(dashed, DASHES_ROLE).path), ROUND - piece(dashed, DASHES_ROLE).strokeWidth / 2)
  })

  it.each([0.004, 0.1, 9, 16, 20])('at a radius of %s the inner edge of its wall stays the width of the wall inside the zone', (radius) => {
    const thick = zoneWallThick({ ...YARD, height: 0 })
    const wall = shapesOf(yard(radius))[0].parts.find((part) => part.role === WALL_ROLE)!
    const [outer, inner] = flatten(wall.path, 32)
    expect(Math.max(...outer.map((p) => Math.abs(p.x)))).toBeCloseTo(YARD.width / 2, 6)
    for (const p of inner) expect(Math.abs(p.x) <= YARD.width / 2 - thick + 1e-6 && Math.abs(p.y) <= YARD.depth / 2 - thick + 1e-6).toBe(true)
  })

  it('a zone that says 0.1 has square corners to a tenth of a unit, and one that says less than a hundredth has the dashes of that zone', () => {
    const corner = Math.hypot(YARD.width / 2, YARD.depth / 2)
    for (const radius of [0.1, 0.004]) {
      const floor = shapesOf(yard(radius))[0].parts.find((part) => part.role === 'body')!
      expect(Math.max(...flatten(floor.path, 32)[0].map((p) => Math.hypot(p.x, p.y)))).toBeGreaterThan(corner - 0.1)
    }
    const [inked, gap] = zoneDashes(YARD.width, YARD.depth, 2, 'dashed', 0.004).pattern!
    const [inkedAtATenth, gapAtATenth] = zoneDashes(YARD.width, YARD.depth, 2, 'dashed', 0.1).pattern!
    expect(inked).toBeCloseTo(inkedAtATenth, 1)
    expect(gap).toBeCloseTo(gapAtATenth, 1)
  })

  it('a deck keeps such a zone as one rounded rectangle with its name, its link and its radius, and its wall goes round the same corner', async () => {
    const doc = yard(ROUND)
    const inner = newSubDiagram('Inside the yard', 'g_inside')
    inner.nodes.n_shed = createNode({ id: 'n_shed', layerId: inner.layers[0].id, label: 'Shed' })
    doc.diagrams = { [inner.id]: inner }
    doc.nodes.n_yard.explodesTo = inner.id

    const yards = await namedInDeck(doc, 'Yard')
    expect(yards).toHaveLength(1)
    expect(yards[0]).toContain('prst="roundRect"')
    expect(yards[0]).toContain('<a:hlinkClick ')
    const adjustment = Number(/<a:gd name="adj" fmla="val (\d+)"\/>/.exec(yards[0])?.[1])
    expect((adjustment / 100000) * Math.min(YARD.width, YARD.depth)).toBeCloseTo(ROUND, 2)
    const walls = await namedInDeck(doc, `Yard (${WALL_ROLE})`)
    expect(walls).toHaveLength(1)
    expect(walls).not.toEqual(await namedInDeck(yard(), `Yard (${WALL_ROLE})`))
  })

  it('a zone carries the radius that it draws, and none where it says none', () => {
    expect(shapesOf(yard(4000))[0].radius).toBe(YARD.depth / 2)
    expect(shapesOf(yard())[0]).not.toHaveProperty('radius')
  })
})
