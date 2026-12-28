import { describe, expect, it } from 'vitest'
import { FILL, freehandFill } from '../../freehand/fillLines'
import { FREEHAND_FULL, FREEHAND_NAMES, freehandLoad, freehandPlan, freehandSet } from '../../freehand/on'
import { bodyOutlines } from '../../geometry/shapes3d'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem, ShapeKind } from '../../model/types'
import { nameBlock } from '../../scene/nodes/freehandLine'
import { loadedWith } from '../../testing/imports'
import { renderSvg } from '../svg'
import { EXACT_SET, lettersOf, manyShapes, underSet } from '../testing/penFiles'
import { buildFlatDiagram, shapeExtent } from './build'
import { cubicsPath, FILL_LINES_ROLE, FREEHAND_ROLE } from './freehand'
import { rotatePoint, toSvgPath } from './path'
import type { PathCommand, Pt } from './path'
import type { FlatLabel, FlatPart, FlatShape } from './types'

/*
 * The fill lines of plain shapes in the flat drawing that a saved SVG and PDF are written from, under a set
 * that draws lines by hand: the slanted strokes of the pen that the stage lays over the solid fill of a shape,
 * with the room of its name left free.
 */

/** The set of the build that draws lines by hand. */
const BY_HAND = freehandSet() ?? ''

/** The kinds that a file fills with lines, each at a size of these rows. */
const SEVEN: ReadonlyArray<readonly [ShapeKind, number, number]> = [
  ['box', 180, 90],
  ['roundedBox', 180, 90],
  ['diamond', 200, 120],
  ['ellipse', 190, 100],
  ['hexagon', 200, 96],
  ['parallelogram', 190, 90],
  ['cloud', 210, 120],
]

/** Names of one, two and three lines. */
const NAMES = ['Intake', 'Intake\nsorting', 'Intake\nsorting\nand dispatch'] as const

function plain(id: string, kind: ShapeKind, width: number, depth: number, label: string, more: Partial<NodeItem> = {}): NodeItem {
  const node = createNode({ id, kind, layerId: 'floor', label })
  return { ...node, size: { ...node.size, width, depth }, ...more }
}

/** A drawing of those shapes on one layer, under the set by hand or under another. */
function sheet(nodes: readonly NodeItem[], theme = BY_HAND): ArchDocument {
  const doc = createDocument('Fill lines')
  doc.settings.shapeTheme = theme
  doc.layers[0] = { ...doc.layers[0], id: 'floor' }
  for (const node of nodes) doc.nodes[node.id] = node
  return doc
}

/** The seven kinds side by side, each with that name. */
const sevenNamed = (label: string): NodeItem[] => SEVEN.map(([kind, width, depth], at) => plain(`fill-${kind}`, kind, width, depth, label, { position: { x: at * 400, z: 0 } }))

const shapesOf = (doc: ArchDocument, options?: Parameters<typeof buildFlatDiagram>[1]): FlatShape[] => buildFlatDiagram(doc, options).layers.flatMap((layer) => layer.shapes)
const fillOf = (shape: FlatShape): FlatPart | undefined => shape.parts.find((part) => part.role === FILL_LINES_ROLE)
const lineOf = (shape: FlatShape): FlatPart | undefined => shape.parts.find((part) => part.role === FREEHAND_ROLE)
const withoutFill = (shape: FlatShape): FlatPart[] => shape.parts.filter((part) => part.role !== FILL_LINES_ROLE)

/** The fill lines that the stage draws for that shape: its very call of the pen (scene/nodes/freehandLine.ts, `withFill`). */
const ofTheStage = (node: NodeItem): PathCommand[] => cubicsPath(freehandFill(node.id, bodyOutlines(node.kind, node.size.width, node.size.depth), node.style.strokeWidth, nameBlock(node)))

/** Points along every curve of a path, so many a curve, its two ends among them. */
function pointsAlong(path: readonly PathCommand[], each = 48): Pt[] {
  const points: Pt[] = []
  let from: Pt = { x: 0, y: 0 }
  for (const command of path) {
    if (command.op === 'C') {
      for (let step = 0; step <= each; step++) {
        const t = step / each
        const s = 1 - t
        points.push({
          x: s * s * s * from.x + 3 * s * s * t * command.x1 + 3 * s * t * t * command.x2 + t * t * t * command.x,
          y: s * s * s * from.y + 3 * s * s * t * command.y1 + 3 * s * t * t * command.y2 + t * t * t * command.y,
        })
      }
    }
    if (command.op === 'M' || command.op === 'C') from = { x: command.x, y: command.y }
  }
  return points
}

/** Whether a point lies inside the box of a name as the file writes it: its lines at the size they are written at, level with the page. */
function inName(label: FlatLabel, at: Pt): boolean {
  const left = label.align === 'middle' ? label.x - label.width / 2 : label.x
  const top = label.valign === 'middle' ? label.y - label.height / 2 : label.y
  return at.x > left && at.x < left + label.width && at.y > top && at.y < top + label.height
}

/** The points of the fill lines of a shape as the file lays them: turned with their shape, about its middle. */
const laid = (shape: FlatShape): Pt[] => pointsAlong(fillOf(shape)?.path ?? []).map((at) => rotatePoint(at, shape.rotation))

describe('the fill lines of a plain shape in the flat drawing, under a set that draws lines by hand', () => {
  it.each(SEVEN)('lays the fill lines of a %s after its clean fill and under its line by hand: the cubics of the stage, half as wide as the line', (kind, width, depth) => {
    const node = plain(`one-${kind}`, kind, width, depth, NAMES[0])
    const [shape] = shapesOf(sheet([node]))
    const roles = shape.parts.map((part) => part.role)
    expect(roles.slice(-2)).toEqual([FILL_LINES_ROLE, FREEHAND_ROLE])
    expect(roles.filter((role) => role === FILL_LINES_ROLE)).toHaveLength(1)
    expect(shape.parts.slice(0, -2).every((part) => part.fill !== null && part.stroke === null)).toBe(true)
    const fill = fillOf(shape) as FlatPart
    const line = lineOf(shape) as FlatPart
    expect(fill.path.length).toBeGreaterThan(0)
    expect(fill.path).toEqual(ofTheStage(node))
    expect(fill.strokeWidth).toBe(line.strokeWidth * FILL.widthShare)
    expect([fill.fill, fill.stroke, fill.strokeOpacity, fill.dash]).toEqual([null, line.stroke, line.strokeOpacity, null])
  })

  it.each(['cylinder', 'actor', 'person', 'image', 'zone', 'note', 'text', 'art'] as const)('lays no fill line in a %s', (kind) => {
    const [shape] = shapesOf(sheet([plain(`none-${kind}`, kind, 180, 120, NAMES[0])]))
    expect(fillOf(shape)).toBeUndefined()
  })

  it('lays no fill line where the line of the shape has a width of nought', () => {
    const node = plain('no-width', 'box', 180, 90, NAMES[0])
    const [shape] = shapesOf(sheet([{ ...node, style: { ...node.style, strokeWidth: 0 } }]))
    expect(fillOf(shape)).toBeUndefined()
  })

  it('lays no fill line where the line is not told from the fill, weighed in the colour that the file draws the line in', () => {
    const node = plain('pale', 'box', 180, 90, NAMES[0])
    const near = { ...node, style: { ...node.style, fill: '#ffffff', stroke: '#f2f2f2' } }
    expect(fillOf(shapesOf(sheet([near]))[0])).toBeUndefined()
    // An automatic line is told from its fill on every page, in another colour on a light page than on a dark one: the fill lines wear the colour of that page.
    const pale = { ...node, style: { ...node.style, fill: '#e9edf3', stroke: 'auto' } }
    const [onLight, onDark] = (['light', 'dark'] as const).map((background) => shapesOf(sheet([pale]), { background })[0])
    expect(onLight.stroke).not.toBe(onDark.stroke)
    expect([fillOf(onLight)?.stroke, fillOf(onDark)?.stroke]).toEqual([onLight.stroke, onDark.stroke])
  })

  it('lays no fill line in a drawing that weighs more than the plan fills, and every other part is as it was', () => {
    // A box so large that its fill has the most lines of a shape.
    const heavy = (count: number): ArchDocument =>
      sheet(Array.from({ length: count }, (_, at) => plain(`heavy-${at}`, 'box', 600, 600, '', { style: { ...createNode({ id: 'look', kind: 'box', layerId: 'floor', label: '' }).style, strokeWidth: 1 } })))
    const most = mostFilled(heavy(1))
    const [within, over] = [heavy(most), heavy(most + 1)]
    expect([freehandLoad(within), freehandLoad(over)].map((load) => load.all + load.fills <= FREEHAND_FULL)).toEqual([true, false])
    const filled = shapesOf(within)
    const clean = shapesOf(over)
    expect(filled.every((shape) => fillOf(shape) !== undefined)).toBe(true)
    expect(clean.some((shape) => fillOf(shape) !== undefined)).toBe(false)
    expect(filled.map(withoutFill)).toEqual(clean.slice(0, most).map((shape) => shape.parts))
  })

  it('lays no fill line under a set of exact lines, and none for a writer that keeps every line exact, as slides do', () => {
    const doc = sheet(sevenNamed(NAMES[0]))
    expect(shapesOf(doc).every((shape) => fillOf(shape) !== undefined)).toBe(true)
    expect(shapesOf(underSet(doc, EXACT_SET)).some((shape) => fillOf(shape) !== undefined || lineOf(shape) !== undefined)).toBe(false)
    expect(shapesOf(doc, { lines: 'exact' }).some((shape) => fillOf(shape) !== undefined || lineOf(shape) !== undefined)).toBe(false)
  })

  it('is not asked by the 3D model file: nothing that it loads is the flat builder or its pen', () => {
    const { files } = loadedWith('src/export/glb.ts')
    expect(files.filter((file) => file === 'src/export/flat/build.ts' || file === 'src/export/flat/freehand.ts')).toEqual([])
  })
})

describe('the name of a shape whose fill has lines', () => {
  it.each(SEVEN.flatMap(([kind, width, depth]) => NAMES.map((name, at) => [kind, at + 1, width, depth, name] as const)))('lies clear of every fill line of a %s with a name of %i lines', (kind, lines, width, depth, name) => {
    const [shape] = shapesOf(sheet([plain(`named-${kind}`, kind, width, depth, name)]))
    const label = shape.label as FlatLabel
    expect(label.lines).toHaveLength(lines)
    expect(laid(shape).filter((at) => inName(label, at))).toHaveLength(0)
  })

  it.each(SEVEN)('lies clear of every fill line of a %s that is turned by 30 degrees', (kind, width, depth) => {
    const [shape] = shapesOf(sheet([plain(`turned-${kind}`, kind, width, depth, NAMES[1], { rotation: 30 })]))
    expect(shape.rotation).toBe(30)
    expect(laid(shape).length).toBeGreaterThan(0)
    expect(laid(shape).filter((at) => inName(shape.label as FlatLabel, at))).toHaveLength(0)
  })

  it('leaves no block where the name is empty: the lines run through the middle of the shape', () => {
    const nearest = (shape: FlatShape): number => Math.min(...laid(shape).map((at) => Math.hypot(at.x, at.y)))
    const [bare, named] = [plain('bare', 'box', 180, 90, ''), plain('bare', 'box', 180, 90, NAMES[0])].map((node) => shapesOf(sheet([node]))[0])
    expect(nearest(bare)).toBeLessThan(FILL.gapWidths * 2)
    expect(nearest(named)).toBeGreaterThan(FILL.gapWidths * 2)
  })
})

describe('the fill lines of a shape that is turned or moved', () => {
  it.each([30, 90])('are those of the shape unturned at %i degrees, and the file turns them with the shape', (rotation) => {
    const still = plain('spun', 'hexagon', 200, 96, '')
    const [unturned, turned] = [still, { ...still, rotation }].map((node) => shapesOf(sheet([node]))[0])
    expect(turned.rotation).toBe(rotation)
    expect(fillOf(turned)?.path).toEqual(fillOf(unturned)?.path)
  })

  it('leave the room of the level name free in the frame of a turned shape: at a quarter turn its sides have changed places', () => {
    const still = plain('spun-named', 'box', 180, 90, NAMES[1])
    const quarter = { ...still, rotation: 90 }
    const [upright, onItsSide] = [nameBlock(still), nameBlock(quarter)]
    expect(onItsSide?.width).toBeCloseTo(upright?.depth ?? Number.NaN, 9)
    expect(onItsSide?.depth).toBeCloseTo(upright?.width ?? Number.NaN, 9)
    expect(fillOf(shapesOf(sheet([quarter]))[0])?.path).toEqual(ofTheStage(quarter))
  })

  it('are the same lines wherever the shape stands, and the same letters at a second build', () => {
    const here = plain('moved', 'cloud', 210, 120, NAMES[0])
    const there = { ...here, position: { x: 5120, z: -2048 } }
    expect(fillOf(shapesOf(sheet([there]))[0])?.path).toEqual(fillOf(shapesOf(sheet([here]))[0])?.path)
    const doc = sheet(sevenNamed(NAMES[0]))
    expect(renderSvg(doc).svg).toBe(renderSvg(doc).svg)
  })
})

/** What the page and each of the seven shapes of `sevenNamed` take without fill lines: numbers of the build before them. */
const ROOM_BEFORE = {
  bounds: { x: -134.24616406202318, y: -102.13997560117772, width: 2681.3735217974645, height: 204.3788989117217 },
  extents: [
    { minX: -94.24616406202317, minY: -47.276297132730484, maxX: 94.08819430112838, maxY: 47.4688755185008 },
    { minX: 308.0166851517467, minY: -48.90202796569261, maxX: 491.86264289213636, maxY: 48.10168657343819 },
    { minX: 697.6120304877309, minY: -62.139975601177724, maxX: 902.7431148802013, maxY: 62.23892331054398 },
    { minX: 1103.0866734341566, minY: -53.69808768706201, maxX: 1300.2260574439565, maxY: 53.09721280040964 },
    { minX: 1497.9228747888076, minY: -52.28818359518051, maxX: 1701.2492292576094, maxY: 49.81923908492857 },
    { minX: 1902.5958865445257, minY: -46.94669756580083, maxX: 2097.2885270570137, maxY: 46.886214324946025 },
    { minX: 2292.2019241466514, minY: -61, maxX: 2507.1273577354414, maxY: 61.31183000467009 },
  ],
}

describe('the room of a shape whose fill has lines', () => {
  it('is the room that it took before: no page and no extent of a shape moves by a fill line', () => {
    const flat = buildFlatDiagram(sheet(sevenNamed(NAMES[0])))
    const shapes = flat.layers.flatMap((layer) => layer.shapes)
    expect(shapes.every((shape) => fillOf(shape) !== undefined)).toBe(true)
    expect(flat.bounds).toEqual(ROOM_BEFORE.bounds)
    expect(shapes.map(shapeExtent)).toEqual(ROOM_BEFORE.extents)
  })
})

describe('a saved SVG of shapes whose fill has lines', () => {
  it('writes the fill lines of each of the seven with round ends, no fill and half the width of the line', () => {
    const doc = sheet(sevenNamed(NAMES[0]))
    const paths = renderSvg(doc).svg.split('<path')
    for (const shape of shapesOf(doc)) {
      const written = paths.filter((path) => path.includes(` d="${toSvgPath((fillOf(shape) as FlatPart).path)}"`))
      expect(written).toHaveLength(1)
      expect(written[0]).toContain('fill="none"')
      expect(written[0]).toContain('stroke-linecap="round"')
      expect(written[0]).toContain(`stroke-width="${shape.strokeWidth * FILL.widthShare}"`)
    }
  })

  it('is, under a set of exact lines, the SVG that it was before: 4,953 letters for the seven', () => {
    expect(renderSvg(sheet(sevenNamed(NAMES[0]), EXACT_SET)).svg).toHaveLength(4953)
  })
})

/** How many shapes like the first of a drawing the plan fills with lines: the weight of one, with its fill lines, into the budget. */
function mostFilled(one: ArchDocument): number {
  const load = freehandLoad(one)
  return Math.floor(FREEHAND_FULL / (load.all + load.fills))
}

/** The most letters of an SVG by hand without its fill parts, by the letters of the exact SVG of the same drawing (`mostLetters` of src/export/penBound.test.ts): the drawings of these rows keep it with them. */
const mostLetters = (exact: number): number => 12 * exact + 4_000_000

/** The most letters of all the names by the pen in one drawing: as many cubics as they may weigh, each six numbers of up to nine letters with a blank, and its letter. */
const NAMES_LETTERS = FREEHAND_NAMES * (6 * 10 + 1)

describe('the letters of an SVG whose shapes keep their fill lines', () => {
  /** Whether the drawing is filled with lines, and how many letters its SVG has by hand and exact. */
  function weighed(doc: ArchDocument): { filled: boolean; byHand: number; exact: number } {
    return { filled: freehandPlan(doc.settings, freehandLoad(doc))?.hatch === true, byHand: lettersOf(doc), exact: lettersOf(underSet(doc, EXACT_SET)) }
  }

  it('stay under the bound for as many boxes as the plan fills', () => {
    const { filled, byHand, exact } = weighed(manyShapes(mostFilled(manyShapes(1, 'box', 120)), 'box', 120))
    expect(filled).toBe(true)
    expect(byHand).toBeGreaterThan(exact)
    expect(byHand).toBeLessThanOrEqual(mostLetters(exact))
  })

  it('stay under the bound for boxes 100,000 wide with names, each with the most lines of a shape, and that of their names by the pen', () => {
    const { filled, byHand, exact } = weighed(manyShapes(mostFilled(manyShapes(1, 'box', 100_000)), 'box', 100_000))
    expect(filled).toBe(true)
    expect(byHand).toBeLessThanOrEqual(mostLetters(exact) + NAMES_LETTERS)
  })

  it('stay under the bound for clouds with names of three lines', () => {
    const cloud = (at: number): NodeItem => plain(`cloud-${at}`, 'cloud', 210, 120, NAMES[2], { position: { x: (at % 100) * 320, z: Math.floor(at / 100) * 200 } })
    const { filled, byHand, exact } = weighed(sheet(Array.from({ length: mostFilled(sheet([cloud(0)])) }, (_, at) => cloud(at))))
    expect(filled).toBe(true)
    expect(byHand).toBeLessThanOrEqual(mostLetters(exact))
  })
})
