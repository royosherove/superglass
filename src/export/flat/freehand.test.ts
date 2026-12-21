import { describe, expect, it, vi } from 'vitest'
import { lineColor } from '../../freehand/ink'
import { FREEHAND_FULL, freehandLoad } from '../../freehand/on'
import { dashesRound } from '../../freehand/dashes'
import { FILL } from '../../freehand/fillLines'
import { freehandOutline } from '../../freehand/outline'
import { strokesOf } from '../../freehand/pieces'
import { bodyOutlines } from '../../geometry/shapes3d'
import { CLASSIC_THEME } from '../../art/registry'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem, ShapeKind } from '../../model/types'
import { renderSvg } from '../svg'
import { buildFlatDiagram, shapeExtent } from './build'
import { cubicsPath, FILL_LINES_ROLE, FREEHAND_ROLE, partsByHand, strokesPath } from './freehand'
import { pathBox, toSvgPath } from './path'
import type { FlatPart, FlatShape } from './types'

/*
 * The outlines of shapes as a hand draws them, in the flat drawing that the SVG and the PDF are written from.
 */

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand. No set of the build says it yet.
const QUILL = 'quill'
vi.mock('../../art/shippedSets', async (original) => ({ ...(await original<typeof import('../../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

/** The kinds whose border is drawn by hand, each at a usual size. */
const OUTLINED: ReadonlyArray<readonly [ShapeKind, number, number]> = [
  ['box', 160, 64],
  ['roundedBox', 160, 64],
  ['diamond', 150, 96],
  ['ellipse', 160, 80],
  ['hexagon', 170, 72],
  ['parallelogram', 160, 64],
  ['cloud', 160, 80],
]

function shapeOf(id: string, kind: ShapeKind, width: number, depth: number, more: Partial<NodeItem> = {}): NodeItem {
  const node = createNode({ id, kind, layerId: 'layer', label: '' })
  return { ...node, size: { ...node.size, width, depth }, ...more }
}

/** A drawing of those shapes on one layer, under the stand-in set or under another. */
function drawing(nodes: readonly NodeItem[], theme = QUILL): ArchDocument {
  const doc = createDocument('By hand')
  doc.settings.shapeTheme = theme
  doc.layers[0] = { ...doc.layers[0], id: 'layer' }
  for (const node of nodes) doc.nodes[node.id] = node
  return doc
}

const shapesOf = (doc: ArchDocument, options?: Parameters<typeof buildFlatDiagram>[1]): FlatShape[] => buildFlatDiagram(doc, options).layers.flatMap((layer) => layer.shapes)
const byHandOf = (shape: FlatShape): FlatPart[] => shape.parts.filter((part) => part.role === FREEHAND_ROLE)
const cubicsOf = (part: FlatPart): number => part.path.filter((command) => command.op === 'C').length

/** The cubics that a path of the file says, 8 numbers each, read back from its text. */
function readBack(d: string): number[] {
  const words = d.split(' ')
  const cubics: number[] = []
  let x = 0
  let y = 0
  for (let at = 0; at < words.length; ) {
    const numbers = (count: number) => words.slice(at + 1, at + 1 + count).map(Number)
    if (words[at] === 'M') {
      ;[x, y] = numbers(2) as [number, number]
      at += 3
    } else if (words[at] === 'C') {
      const six = numbers(6)
      cubics.push(x, y, ...six)
      ;[x, y] = six.slice(4) as [number, number]
      at += 7
    } else throw new Error(`a word that is no move and no curve: ${words[at]}`)
  }
  return cubics
}

/** The paths of one shape as the SVG writes them, each with its attributes. */
function writtenPaths(svg: string, id: string): string[] {
  const group = new RegExp(`<g [^>]*data-id="${id}"[^>]*>(.*?)\\n  </g>`, 's').exec(svg)?.[1] ?? svg.slice(svg.indexOf(`data-id="${id}"`))
  return [...group.matchAll(/<path [^>]*\/>/g)].map((found) => found[0])
}

describe('the outline of a shape in the flat drawing, under a set that draws lines by hand', () => {
  it.each(OUTLINED)('writes the line of a %s as the pen draws the ring of the stage, by the id of the shape, to the two decimals of the file', (kind, width, depth) => {
    const doc = drawing([shapeOf('n-one', kind, width, depth)])
    // Two paths end round: the lines of the fill, and over them the line.
    const paths = writtenPaths(renderSvg(doc).svg, 'n-one').filter((path) => path.includes('stroke-linecap="round"'))
    expect(paths).toHaveLength(2)
    const read = readBack(/ d="([^"]*)"/.exec(paths[1]!)![1]!)
    const pen = freehandOutline('n-one', bodyOutlines(kind, width, depth), 2)
    expect(pen.length).toBeGreaterThan(0)
    expect(read).toHaveLength(pen.length)
    let worst = 0
    for (let at = 0; at < pen.length; at++) worst = Math.max(worst, Math.abs(read[at]! - pen[at]!))
    expect(worst).toBeLessThan(0.01)
  })

  it.each(OUTLINED)('makes of the body of a %s its clean fill with no line, then the line with no fill, in the colour of a line by hand and the width of today', (kind, width, depth) => {
    const node = shapeOf('n-one', kind, width, depth)
    const [exact] = shapesOf(drawing([node], CLASSIC_THEME))
    const byHand = drawing([node])
    const [hand] = shapesOf(byHand)
    const stroke = lineColor(node, byHand.settings.background, true)
    expect(exact!.parts).toHaveLength(1)
    const body = exact!.parts[0]!
    expect(body.stroke).not.toBeNull()
    const line = { role: FREEHAND_ROLE, path: expect.any(Array), fill: null, stroke, strokeWidth: body.strokeWidth, dash: null }
    expect(hand!.parts).toEqual([
      { ...body, stroke: null, strokeWidth: 0 },
      // Under the line lie the lines of the fill, in its paint (./fillLinesSaved.test.ts holds them).
      { ...line, role: FILL_LINES_ROLE, strokeWidth: body.strokeWidth * FILL.widthShare },
      line,
    ])
    // What the shape says of itself is untouched but for the colour of its line: the line is the shape's.
    expect({ ...hand!, parts: [] }).toEqual({ ...exact!, parts: [], stroke })
  })

  it('writes round ends for the line by hand alone, and no fill', () => {
    const svg = renderSvg(drawing([shapeOf('n-one', 'box', 160, 64)])).svg
    const [fill, , line] = writtenPaths(svg, 'n-one')
    expect(fill).not.toContain('stroke')
    expect(fill).toContain(`fill="${createNode({ kind: 'box', layerId: 'layer' }).style.fill}"`)
    expect(line).toContain('fill="none"')
    expect(line).toContain('stroke-linecap="round"')
    expect(renderSvg(drawing([shapeOf('n-one', 'box', 160, 64)], CLASSIC_THEME)).svg).not.toContain('stroke-linecap="round"')
  })

  it('draws every line exact under a set that does not say so: the parts of today', () => {
    const nodes = OUTLINED.map(([kind, width, depth], at) => shapeOf(`n-${at}`, kind, width, depth))
    for (const shape of shapesOf(drawing(nodes, CLASSIC_THEME))) {
      expect(byHandOf(shape)).toEqual([])
      expect(shape.parts.every((part) => part.stroke !== null)).toBe(true)
    }
  })

  it('draws every line exact for a writer that asks for exact lines, whatever the set', () => {
    const nodes = OUTLINED.map(([kind, width, depth], at) => shapeOf(`n-${at}`, kind, width, depth))
    expect(shapesOf(drawing(nodes), { lines: 'exact' })).toEqual(shapesOf(drawing(nodes, CLASSIC_THEME)))
  })

  it('keeps the line of a shape to the letter when the shape is moved and turned', () => {
    const here = shapeOf('n-one', 'roundedBox', 160, 64)
    const there = { ...here, position: { ...here.position, x: 733.3, z: -412.7 }, rotation: 37 }
    expect(byHandOf(shapesOf(drawing([there]))[0]!)).toEqual(byHandOf(shapesOf(drawing([here]))[0]!))
  })

  it('gives another shape of the same kind and size another line', () => {
    const [one, two] = shapesOf(drawing([shapeOf('n-one', 'box', 160, 64), shapeOf('n-two', 'box', 160, 64)]))
    expect(byHandOf(one!)[0]!.path).not.toEqual(byHandOf(two!)[0]!.path)
  })

  const LEFT: ReadonlyArray<readonly [ShapeKind, string]> = [
    ['cylinder', 'a can is a symbol seen from the side, not the ring of the stage'],
    ['actor', 'a standing figure is a symbol seen from the side, not the ring of the stage'],
    ['pipe', 'the outline of a pipe is not by hand'],
    ['note', 'its edge stays clean'],
    ['text', 'it has no line'],
    ['image', 'its card has no line'],
  ]
  it.each(LEFT)('leaves a %s as it is drawn today: %s', (kind) => {
    const node = shapeOf('n-one', kind, 120, 90)
    expect(shapesOf(drawing([node]))[0]!.parts).toEqual(shapesOf(drawing([node], CLASSIC_THEME))[0]!.parts)
  })

  it('draws a person with ONE line by hand round its shoulders and its head, the rings of the stage, after their two clean fills', () => {
    const node = shapeOf('n-one', 'person', 60, 60)
    const [exact] = shapesOf(drawing([node], CLASSIC_THEME))
    const [hand] = shapesOf(drawing([node]))
    expect(exact!.parts.map((part) => part.role)).toEqual(['body', 'head'])
    expect(hand!.parts.map((part) => part.role)).toEqual(['body', 'head', FREEHAND_ROLE])
    expect(hand!.parts.slice(0, 2)).toEqual(exact!.parts.map((part) => ({ ...part, stroke: null, strokeWidth: 0 })))
    const stroke = lineColor(node, drawing([node]).settings.background, true)
    expect(hand!.parts[2]).toEqual({ role: FREEHAND_ROLE, path: cubicsPath(freehandOutline('n-one', bodyOutlines('person', 60, 60), 2)), fill: null, stroke, strokeWidth: 2, dash: null })
    expect(hand!.stroke).toBe(stroke)
  })

  it('draws the card of an image that was given a line with that line by hand', () => {
    const node = shapeOf('n-one', 'image', 160, 110)
    const framed = { ...node, style: { ...node.style, strokeWidth: 2 } }
    const [hand] = shapesOf(drawing([framed]))
    expect(hand!.parts.map((part) => part.role)).toEqual(['frame', FREEHAND_ROLE])
    expect(hand!.parts[1]!.path).toEqual(cubicsPath(freehandOutline('n-one', bodyOutlines('image', 160, 110), 2)))
  })

  it('keeps the line of a can and of a standing figure in the colour of the exact drawing: the ink is for a line that is by hand in the file', () => {
    for (const kind of ['cylinder', 'actor'] as const) {
      const node = shapeOf('n-one', kind, 120, 90)
      expect(shapesOf(drawing([node]))[0]!.stroke).toBe(shapesOf(drawing([node], CLASSIC_THEME))[0]!.stroke)
    }
  })

  it('makes no line by hand for a shape whose line has a width of nought', () => {
    const node = shapeOf('n-one', 'box', 160, 64)
    const none = { ...node, style: { ...node.style, strokeWidth: 0 } }
    const [shape] = shapesOf(drawing([none]))
    expect(byHandOf(shape!)).toEqual([])
    expect(shape!.parts).toEqual(shapesOf(drawing([none], CLASSIC_THEME))[0]!.parts)
  })

  it('writes the line of a box of two passes in under 500 letters', () => {
    const [shape] = shapesOf(drawing([shapeOf('n-one', 'box', 160, 64)]))
    const line = byHandOf(shape!)[0]!
    expect(cubicsOf(line)).toBe(8)
    expect(toSvgPath(line.path).length).toBeLessThan(500)
  })

  it('counts the line by hand into the room that a shape takes on the page', () => {
    const [shape] = shapesOf(drawing([shapeOf('n-one', 'box', 160, 64)]))
    const line = pathBox(byHandOf(shape!)[0]!.path)!
    const room = shapeExtent(shape!)
    expect(room.minX).toBeLessThanOrEqual(shape!.cx + line.minX)
    expect(room.maxX).toBeGreaterThanOrEqual(shape!.cx + line.maxX)
    expect(room.minY).toBeLessThanOrEqual(shape!.cy + line.minY)
    expect(room.maxY).toBeGreaterThanOrEqual(shape!.cy + line.maxY)
    // The pen stays near the clean line: the room grows by a few units at the most.
    expect(room.maxX - room.minX).toBeLessThan(160 + 12)
  })
})

describe('the one plan of a drawing in the flat builder', () => {
  it('draws every line twice in a drawing within the budget, and its first pass is the one pass of a heavier drawing', () => {
    const one = shapeOf('n-one', 'box', 160, 64)
    const light = drawing([one])
    const heavy = drawing([one, ...Array.from({ length: FREEHAND_FULL / 8 }, (_, at) => shapeOf(`n-${at}`, 'box', 160, 64))])
    expect(freehandLoad(light).all).toBeLessThanOrEqual(FREEHAND_FULL)
    expect(freehandLoad(heavy).all).toBeGreaterThan(FREEHAND_FULL)
    const twice = byHandOf(shapesOf(light)[0]!)[0]!.path
    const once = byHandOf(shapesOf(heavy).find((shape) => shape.id === 'n-one')!)[0]!.path
    expect(twice).toHaveLength(16)
    expect(once).toEqual(twice.slice(0, 8))
  })

  it('makes exactly 120,000 cubics of 20,000 hexagons, one pass each: the count is on the file, not on what is shown', () => {
    const doc = drawing(Array.from({ length: 20_000 }, (_, at) => shapeOf(`n-${at}`, 'hexagon', 160, 64, { position: { x: (at % 100) * 200, z: Math.floor(at / 100) * 100 } })))
    let cubics = 0
    let lines = 0
    for (const shape of shapesOf(doc)) {
      for (const line of byHandOf(shape)) {
        lines += 1
        cubics += cubicsOf(line)
      }
    }
    expect(lines).toBe(20_000)
    expect(cubics).toBe(120_000)
    // Half of them shown: the half alone would weigh 120,000 and get two passes, and it has the one pass of the whole file.
    const shown = shapesOf(doc, { shownNodeIds: Array.from({ length: 10_000 }, (_, at) => `n-${at}`) })
    expect(shown).toHaveLength(10_000)
    expect(shown.reduce((sum, shape) => sum + byHandOf(shape).reduce((of, line) => of + cubicsOf(line), 0), 0)).toBe(60_000)
  })

  // A side is one cubic a pass; a loop is 49 at the most (`LOOP.knotsMost` + 1 of src/freehand/loop.ts).
  it.each([
    ['box', 8],
    ['roundedBox', 98],
    ['ellipse', 98],
    ['cloud', 98],
  ] as const)('makes no more of a %s of 100,000 with a line 0.01 wide than of any other: %i cubics at the most, all of finite numbers', (kind, most) => {
    const cubicsAt = (size: number) => {
      const node = shapeOf('n-one', kind, size, size)
      const [shape] = shapesOf(drawing([{ ...node, style: { ...node.style, strokeWidth: 0.01 } }]))
      const [line] = byHandOf(shape!)
      expect(line!.path.every((command) => Object.values(command).every((value) => typeof value === 'string' || Number.isFinite(value)))).toBe(true)
      return cubicsOf(line!)
    }
    expect(cubicsAt(100)).toBeLessThanOrEqual(most)
    expect(cubicsAt(100_000)).toBeLessThanOrEqual(most)
  })
})

describe('a shape that the pen cannot draw', () => {
  const body: FlatPart = { role: 'body', path: [{ op: 'M', x: 0, y: 0 }], fill: '#ffffff', stroke: '#000000', strokeWidth: 2, dash: null }
  const plan = { passes: 2, every: true, hatch: false } as const

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -160])('is drawn exact where its size is %s: the very parts that were handed in', (size) => {
    const parts = [body]
    expect(partsByHand(parts, { id: 'n-one', kind: 'box', width: size, depth: 64 }, plan)).toBe(parts)
    expect(partsByHand(parts, { id: 'n-one', kind: 'ellipse', width: 160, depth: size }, plan)).toBe(parts)
  })

  it('is drawn by hand at the size that the builder makes of a size that is not finite, and nothing faults', () => {
    const node = shapeOf('n-one', 'box', Number.NaN, Number.POSITIVE_INFINITY)
    const [shape] = shapesOf(drawing([node]))
    expect(Number.isFinite(shape!.width) && Number.isFinite(shape!.height)).toBe(true)
    expect(cubicsOf(byHandOf(shape!)[0]!)).toBe(8)
  })

  it('is handed back as it came where there is no plan, where its line has no fill under it and where it is a symbol seen from the side', () => {
    const shape = { id: 'n-one', kind: 'box', width: 160, depth: 64 } as const
    const parts = [body]
    expect(partsByHand(parts, shape, null)).toBe(parts)
    const bare = [{ ...body, fill: null }]
    expect(partsByHand(bare, shape, plan)).toBe(bare)
    const two = [body, { ...body, role: 'cap' }]
    for (const kind of ['cylinder', 'actor', 'pipe'] as const) expect(partsByHand(two, { ...shape, kind }, plan)).toBe(two)
    expect(partsByHand(parts, shape, plan)).toHaveLength(2)
  })

  it('gives a shape of two parts with a line ONE line by hand, after the last of them, and both keep their fill', () => {
    const two = [body, { ...body, role: 'cap' }, { ...body, role: 'mark', stroke: null }]
    const drawn = partsByHand(two, { id: 'n-one', kind: 'person', width: 60, depth: 60 }, plan)
    expect(drawn.map((part) => [part.role, part.fill, part.stroke])).toEqual([
      ['body', body.fill, null],
      ['cap', body.fill, null],
      [FREEHAND_ROLE, null, body.stroke],
      ['mark', body.fill, null],
    ])
  })
})

describe('the cubics of the pen as a path', () => {
  it('begins each cubic with a move, and goes on without one where a cubic begins to the bit where the one before ended', () => {
    const cubics = Float64Array.from([0, 0, 1, 1, 2, 2, 3, 3, /* goes on */ 3, 3, 4, 4, 5, 5, 6, 6, /* anew */ 6.5, 6, 7, 7, 8, 8, 9, 9])
    expect(cubicsPath(cubics)).toEqual([
      { op: 'M', x: 0, y: 0 },
      { op: 'C', x1: 1, y1: 1, x2: 2, y2: 2, x: 3, y: 3 },
      { op: 'C', x1: 4, y1: 4, x2: 5, y2: 5, x: 6, y: 6 },
      { op: 'M', x: 6.5, y: 6 },
      { op: 'C', x1: 7, y1: 7, x2: 8, y2: 8, x: 9, y: 9 },
    ])
    expect(cubicsPath(new Float64Array(0))).toEqual([])
    // Numbers that do not make a whole cubic are left out.
    expect(cubicsPath(Float64Array.from([0, 0, 1, 1, 2, 2, 3, 3, 9, 9]))).toHaveLength(2)
  })
})

describe('a zone in the flat drawing', () => {
  const zone = () => shapeOf('z-one', 'zone', 600, 400)

  it('keeps its wall and the fill of its floor, and gets the line of its floor by hand, over the wall', () => {
    const [exact] = shapesOf(drawing([zone()], CLASSIC_THEME))
    const [hand] = shapesOf(drawing([zone()]))
    const [wall, floor] = exact!.parts
    expect(hand!.parts.map((part) => part.role)).toEqual([wall!.role, floor!.role, FREEHAND_ROLE])
    expect(hand!.parts[0]).toEqual(wall)
    expect(hand!.parts[1]).toEqual({ ...floor!, stroke: null, strokeWidth: 0 })
    expect(hand!.parts[2]).toEqual({ role: FREEHAND_ROLE, path: hand!.parts[2]!.path, fill: null, stroke: lineColor(zone(), drawing([zone()]).settings.background, true), strokeWidth: floor!.strokeWidth, dash: null })
    expect(readBack(toSvgPath(hand!.parts[2]!.path, 6))).toHaveLength(freehandOutline('z-one', bodyOutlines('zone', 600, 400), 2).length)
  })

  it.each([
    ['dashed', 30, 18],
    ['dotted', 6 * 1.3, 12],
  ] as const)('that says a dash keeps its floor, and its frame is the dashes of ONE pass of the pen once round, as wide and in the paint that it had: %s', (dash, ink, gap) => {
    const dashed = { ...zone(), style: { ...zone().style, dash } }
    const [exact] = shapesOf(drawing([dashed], CLASSIC_THEME))
    const [hand] = shapesOf(drawing([dashed]))
    const [floor, frame] = exact!.parts
    expect(hand!.parts.map((part) => part.role)).toEqual(exact!.parts.map((part) => part.role))
    expect(hand!.parts[0]).toEqual(floor)
    const dashes = dashesRound(strokesOf(freehandOutline('z-one', bodyOutlines('zone', 600, 400), 1)), ink, gap)
    expect(hand!.parts[1]).toEqual({ ...frame!, path: strokesPath(dashes), dash: null })
    expect(hand!.parts[1]!.path.filter((command) => command.op === 'M')).toHaveLength(dashes.length)
    expect(frame!.strokeWidth).toBe(6)
    // Each dash is a piece of the path with flat ends: no pattern is laid along it, and the round ends are for a whole line.
    const text = renderSvg(drawing([dashed])).svg
    expect(text).not.toContain('stroke-dasharray')
    expect(text).not.toContain('stroke-linecap')
  })

  it('carries the strength of the line it is made from, and says none for a line of whole strength', () => {
    const whole: FlatPart = { role: 'body', path: [], fill: '#ffffff', stroke: '#101010', strokeWidth: 2, dash: null }
    const shape = { id: 'z-one', kind: 'zone' as const, width: 600, depth: 400 }
    const faint = partsByHand([{ ...whole, strokeOpacity: 0.4 }], shape, { passes: 1, every: true, hatch: false })
    expect(faint.map((part) => [part.role, part.stroke, part.strokeOpacity])).toEqual([
      ['body', null, 0.4],
      [FREEHAND_ROLE, '#101010', 0.4],
    ])
    expect(Object.hasOwn(partsByHand([whole], shape, { passes: 1, every: true, hatch: false })[1]!, 'strokeOpacity')).toBe(false)
  })

  it('with a line of nought has no line by hand either', () => {
    const bare = { ...zone(), style: { ...zone().style, strokeWidth: 0 } }
    expect(byHandOf(shapesOf(drawing([bare]))[0]!)).toEqual([])
  })
})
