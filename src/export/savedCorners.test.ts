// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { cornerRadius, nodeFootprint, outlineExit } from '../geometry/outline'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument, ShapeKind } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { FREEHAND_ROLE } from './flat/freehand'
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

  it('a connector that leaves such a box on the diagonal ends on the arc of its corner, where the stage ends it', () => {
    const square = { width: 100, depth: 100 }
    const doc = createDocument('Corners')
    const layerId = doc.layers[0].id
    doc.nodes.n_kettle = createNode({ id: 'n_kettle', layerId, kind: 'box', label: 'Kettle', size: square, style: { radius: OWN } })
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
