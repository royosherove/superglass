import { describe, expect, it, vi } from 'vitest'
import { createNode } from '../model/defaults'
import { footprintBounds } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { lineStylesInUse } from '../model/lineStylesInUse'
import { drawing, wire } from '../model/testing/drawing'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, DiagramContent, NodeItem } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { factoryReport, runScenario } from './factory'
import { LEGEND_NAME_ROOM } from './legendLaid'
import { LEGEND_ROWS_MOST, lineLegendRows } from './lineLegendRows'
import { OpError } from './fields'
import { applyOps } from './ops'
import type { OpResult } from './ops'
import { describeDocument } from './outline'

// The one function that reads the styles of a drawing, as it is, with its calls counted.
vi.mock('../model/lineStylesInUse', async (original) => {
  const real = await original<typeof import('../model/lineStylesInUse')>()
  return { ...real, lineStylesInUse: vi.fn(real.lineStylesInUse) }
})

const SHAPES = ['mill', 'vane', 'sack', 'dray']
const BRICK = { color: '#b0452c', width: 3, dash: 'dashed', arrowStart: 'none', arrowEnd: 'none' }
const MOSS = { ...BRICK, color: '#4f7a3a' }

/** Connectors between the four shapes, one after another round them, each with what the list says of it. */
const joined = (lines: readonly Record<string, unknown>[]): unknown[] =>
  lines.map((more, at) => ({ op: 'connect', from: SHAPES[at % 4], to: SHAPES[(at + 1) % 4], ...more }))

/** Twelve connectors in four styles: five usual ones, four in brick, two in moss, and one that says who trusts whom. */
const LINES = [{}, { style: BRICK }, {}, { style: MOSS }, { style: BRICK }, {}, { means: 'trusts' }, { style: BRICK }, {}, { style: MOSS }, { style: BRICK }, {}]
const granary = (): ArchDocument => applyOps(drawing(SHAPES, []), joined(LINES)).doc

const LEGEND = { op: 'addLegend' }

const refusal = (doc: ArchDocument, ops: readonly unknown[]): string => {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'not refused'
}

/** The shapes that an answer names, in its order, read in the diagram that holds them. */
const shapesOf = (content: DiagramContent, result: OpResult): NodeItem[] => (result.ids ?? []).map((id) => content.nodes[id])
const lieOnEachOther = (a: Rect2, b: Rect2): boolean => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ
const holds = (frame: Rect2, node: NodeItem): boolean => {
  const own = footprintBounds(node)
  return own.minX >= frame.minX && own.maxX <= frame.maxX && own.minZ >= frame.minZ && own.maxZ <= frame.maxZ
}
/** The texts of a legend: every second shape after its zone. */
const wordsOf = (shapes: readonly NodeItem[]): string[] => shapes.filter((shape) => shape.kind === 'text').map((shape) => shape.label)

const legendZones = (doc: ArchDocument) => Object.values(doc.nodes).filter((shape) => shape.kind === 'zone' && shape.label === 'Legend')

describe('addLegend on a drawing of twelve connectors in four styles', () => {
  const before = granary()
  const { doc, results, warnings } = applyOps(before, [LEGEND])
  const [answer] = results
  const [zone, ...inside] = shapesOf(doc, answer)
  const rows = lineLegendRows(before).rows

  it('makes one zone named Legend and two shapes a row, and nothing else', () => {
    expect(Object.keys(doc.nodes)).toHaveLength(SHAPES.length + 1 + 2 * 4)
    expect(Object.keys(doc.edges)).toEqual(Object.keys(before.edges))
    expect([zone.kind, zone.label, answer.id]).toEqual(['zone', 'Legend', zone.id])
    expect(answer.ids?.slice(0, 3)).toEqual(['legend-1', 'legend-1-sample-1', 'legend-1-text-1'])
    expect(inside.map((shape) => shape.kind)).toEqual(['art', 'text', 'art', 'text', 'art', 'text', 'art', 'text'])
  })

  it('names in its answer the zone, then the sample and the text of each row in the order of the rows', () => {
    expect(wordsOf(inside)).toEqual(rows.map((row) => row.words))
    expect(inside.filter((shape) => shape.kind === 'art').map((shape) => shape.artSvg)).toEqual(rows.map((row) => row.sample))
    expect(wordsOf(inside)[0]).toBe('solid (5 connectors)')
    expect(wordsOf(inside).some((words) => words.includes('trusts'))).toBe(true)
  })

  it('says each row as a reader of no picture reads it, and how the legend is made again', () => {
    for (const row of rows) expect(answer.say).toContain(row.said)
    expect(answer.say).toMatch(/^A legend of 4 rows: \(1\) solid \(5 connectors\), colour /)
    expect(answer.say).toMatch(/It follows no restyle and no change of look: send addLegend again, and a new legend replaces this one in its place\.$/)
    expect(answer.say).not.toContain('not listed')
    expect(answer.say).not.toContain('replaces the legend that stood')
    expect(answer.removedShapes).toBeUndefined()
    expect(warnings).toEqual([])
  })

  it('stands under the drawing at its left edge and lies on no shape that stood', () => {
    const stood = Object.values(before.nodes).map(footprintBounds)
    const frame = footprintBounds(zone)
    expect(stood.some((one) => lieOnEachOther(one, frame))).toBe(false)
    expect(frame.minX).toBe(Math.min(...stood.map((one) => one.minX)))
    expect(frame.minZ).toBeGreaterThan(Math.max(...stood.map((one) => one.maxZ)))
  })

  it('holds every sample and every text whole in the zone, under its name, each text beside its sample', () => {
    const frame = footprintBounds(zone)
    expect(inside.filter((shape) => !holds(frame, shape))).toEqual([])
    expect(Math.min(...inside.map((shape) => footprintBounds(shape).minZ))).toBeGreaterThanOrEqual(frame.minZ + LEGEND_NAME_ROOM)
    for (let row = 0; row < inside.length; row += 2) {
      expect(inside[row + 1].position.z).toBe(inside[row].position.z)
      expect(footprintBounds(inside[row + 1]).minX).toBeGreaterThan(footprintBounds(inside[row]).maxX)
    }
    expect(inside.every((shape) => shape.layerId === zone.layerId && zone.layerId === before.groundLayerId)).toBe(true)
  })

  it('warns of no label that stands twice where two styles differ in colour alone', () => {
    const words = wordsOf(inside)
    expect(words.filter((one) => one === 'dashed, no arrowheads (2 connectors)')).toHaveLength(1)
    const alike = applyOps(drawing(SHAPES, []), [...joined([{ style: BRICK }, { style: MOSS }]), LEGEND])
    expect(wordsOf(Object.values(alike.doc.nodes))).toEqual(['dashed, no arrowheads (1 connector)', 'dashed, no arrowheads (1 connector)'])
    expect(alike.warnings).toEqual([])
  })

  it('is written to a file and read back to the letter, with no repair and no warning', () => {
    const file = serializeDocument(doc)
    const read = parseDocument(file)
    expect([read.warnings, read.repairs, read.kept]).toEqual([[], 0, []])
    expect(serializeDocument(read.doc)).toBe(file)
  })

  it('leaves the styles in use, a run and its findings as they were, and is listed in the outline as ordinary shapes', () => {
    expect(lineStylesInUse(doc)).toEqual(lineStylesInUse(before))
    const inARun = (drawn: ArchDocument) => {
      const report = factoryReport(drawn)
      return { shapes: report.shapes, entries: report.entries, problems: report.problems, day: runScenario(drawn, { scenario: 'A working day' }, '2026-11-26T18:00:00.000Z').headline }
    }
    expect(inARun(doc)).toEqual(inARun(before))
    const outline = describeDocument(doc)
    expect(outline).toContain('Legend')
    for (const words of wordsOf(inside)) expect(outline).toContain(words)
  })
})

describe('addLegend sent again', () => {
  const once = applyOps(granary(), [LEGEND])
  const first = shapesOf(once.doc, once.results[0])
  const corner = (zone: NodeItem) => [footprintBounds(zone).minX, footprintBounds(zone).minZ]

  it('takes the legend that stood away and lays the new one in its place: the same rows, the same count of shapes', () => {
    const twice = applyOps(once.doc, [LEGEND])
    const second = shapesOf(twice.doc, twice.results[0])
    expect(wordsOf(second)).toEqual(wordsOf(first))
    expect(Object.keys(twice.doc.nodes)).toHaveLength(Object.keys(once.doc.nodes).length)
    expect(first.filter((shape) => Object.hasOwn(twice.doc.nodes, shape.id))).toEqual([])
    expect(corner(second[0])).toEqual(corner(first[0]))
    expect(twice.results[0].removedShapes).toEqual(once.results[0].ids)
    expect(twice.results[0].say).toContain(' It replaces the legend that stood: the 9 shapes of that one are removed. ')
    expect(twice.warnings).toEqual([])
  })

  it('leaves one legend where it is sent twice in one batch', () => {
    const { doc, results, warnings } = applyOps(granary(), [LEGEND, LEGEND])
    expect(legendZones(doc)).toHaveLength(1)
    expect(results[1].removedShapes).toEqual(results[0].ids)
    expect(results[1].ids?.[0]).toBe('legend-2')
    expect(warnings).toEqual([])
  })

  it('follows a restyle: the rows are those of the drawing as it is now', () => {
    const { doc, results } = applyOps(once.doc, [{ op: 'updateWhere', connectors: { dash: 'dashed' }, set: { style: { dash: 'dotted' } } }, LEGEND])
    expect(wordsOf(shapesOf(doc, results[1]))).toContain('dotted, no arrowheads (4 connectors)')
    expect(wordsOf(Object.values(doc.nodes)).some((words) => words.startsWith('dashed, no arrowheads'))).toBe(false)
  })

  it('finds a legend whose zone a person renamed and moved, and stands where that one stood, on its layer', () => {
    const moved = applyOps(once.doc, [{ op: 'addLayer', name: 'Loft', id: 'loft' }, { op: 'updateShape', shape: 'legend-1', label: 'Key', position: { x: 2000, z: -700 } }, { op: 'moveToLayer', shapes: ['legend-1'], layer: 'Loft' }]).doc
    const { doc, results } = applyOps(moved, [LEGEND])
    const [zone, ...inside] = shapesOf(doc, results[0])
    expect(corner(zone)).toEqual(corner(moved.nodes['legend-1']))
    expect([zone.label, zone.layerId]).toEqual(['Legend', 'loft'])
    expect(inside.every((shape) => shape.layerId === 'loft')).toBe(true)
    expect(Object.values(doc.nodes).filter((shape) => shape.label === 'Key')).toEqual([])
  })

  it('stands where "at" and "layer" say, not where the legend stood, where they are given', () => {
    const { doc, results } = applyOps(once.doc, [{ ...LEGEND, at: { x: 40, z: 3000 } }])
    expect(corner(doc.nodes[results[0].id as string])).toEqual([40, 3000])
    expect(legendZones(doc)).toHaveLength(1)
  })

  it('takes away nothing that a person added in the zone, and a connector that a person drew to a text of it goes with the text', () => {
    const { doc, results } = applyOps(once.doc, [
      { op: 'addShape', kind: 'note', label: 'Read me', id: 'mine', in: 'legend-1' },
      { op: 'connect', from: 'legend-1-text-1', to: 'mill', id: 'pointer', style: MOSS },
      LEGEND,
    ])
    expect(doc.nodes.mine.label).toBe('Read me')
    expect(results[2].removedConnectors).toEqual(['pointer'])
    expect(results[2].say).toContain(', and with them 1 connector that ended at one of them.')
    // The connector that went is no line in use: the rows are those of the drawing without it.
    expect(wordsOf(shapesOf(doc, results[2]))).toEqual(wordsOf(first))
  })

  it('lays a new legend under everything where a person deleted the zone, and leaves what stood in it', () => {
    const { doc, results } = applyOps(once.doc, [{ op: 'removeShape', shape: 'legend-1' }, LEGEND])
    expect(results[1].removedShapes).toBeUndefined()
    const left = first.slice(1).map((shape) => doc.nodes[shape.id])
    expect(left.every((shape) => shape !== undefined)).toBe(true)
    expect(footprintBounds(doc.nodes[results[1].id as string]).minZ).toBeGreaterThan(Math.max(...left.map((shape) => footprintBounds(shape).maxZ)))
  })

  it('wears ids that nothing wears, whatever ids the drawing holds', () => {
    const held = applyOps(granary(), [{ op: 'addShape', kind: 'box', id: 'legend-1-text-3', label: 'crank' }, { op: 'addShape', kind: 'box', id: 'legend-2', label: 'belt' }]).doc
    const { doc, results } = applyOps(held, [LEGEND])
    expect(results[0].ids?.[0]).toBe('legend-3')
    // A shape that is no zone is no legend, whatever its id: it stays.
    expect(results[0].removedShapes).toBeUndefined()
    expect([doc.nodes['legend-1-text-3'].label, doc.nodes['legend-2'].label]).toEqual(['crank', 'belt'])
  })

  it('replaces the legend of the diagram that it is sent to, and no legend of another diagram', () => {
    const { doc, results } = applyOps(once.doc, [
      { op: 'createSubDiagram', shape: 'mill', name: 'Gears' },
      { op: 'addShape', diagram: 'Gears', kind: 'box', label: 'cog', id: 'cog' },
      { op: 'addShape', diagram: 'Gears', kind: 'box', label: 'axle', id: 'axle' },
      { op: 'connect', diagram: 'Gears', from: 'cog', to: 'axle' },
      { ...LEGEND, diagram: 'Gears' },
      { ...LEGEND, diagram: 'Gears' },
    ])
    expect(results[4].removedShapes).toBeUndefined()
    expect(results[5].removedShapes).toEqual(results[4].ids)
    expect(first.every((shape) => Object.hasOwn(doc.nodes, shape.id))).toBe(true)
  })

  it('is refused where no connector is left to list, and the legend that stood stays', () => {
    const none = applyOps(once.doc, [{ op: 'updateWhere', connectors: {}, set: { label: '' } }]).doc
    const without = applyOps(none, Object.keys(none.edges).map((connector) => ({ op: 'removeConnector', connector }))).doc
    expect(refusal(without, [LEGEND])).toMatch(/has no connector for a legend to list/)
    expect(first.every((shape) => Object.hasOwn(without.nodes, shape.id))).toBe(true)
  })
})

describe('addLegend takes away only what it laid', () => {
  const once = applyOps(granary(), [LEGEND])
  const laid = once.results[0].ids as string[]

  it('leaves a zone and boxes that wear the ids of a legend without being one, with all that hangs on them, and lays a legend beside them', () => {
    const theirs = applyOps(granary(), [
      { op: 'addShape', kind: 'zone', id: 'legend-7', label: 'Payments' },
      { op: 'addShape', kind: 'box', id: 'legend-7-sample-1', label: 'Card vault' },
      { op: 'createSubDiagram', shape: 'legend-7-sample-1', name: 'In the vault' },
      { op: 'addShape', diagram: 'In the vault', kind: 'box', label: 'Safe', id: 'safe' },
      { op: 'addShape', kind: 'box', id: 'legend-7-text-2', label: 'Ledger' },
      { op: 'connect', from: 'legend-7-sample-1', to: 'mill', id: 'w1' },
      { op: 'connect', from: 'legend-7-text-2', to: 'vane', id: 'w2' },
      { op: 'addLoop', home: 'legend-7-text-2', end: 'mill', id: 'round' },
    ]).doc
    const { doc, results, warnings } = applyOps(theirs, [LEGEND])
    const [answer] = results
    expect([answer.id, answer.removedShapes, answer.removedConnectors, answer.removedLoops]).toEqual(['legend-8', undefined, undefined, undefined])
    expect(answer.say).not.toContain('replaces the legend that stood')
    expect(warnings).toEqual([])
    // The drawing without the new legend is the drawing as it was, to the letter.
    expect(serializeDocument(applyOps(doc, [{ op: 'removeShape', shapes: answer.ids }]).doc)).toBe(serializeDocument(theirs))
    const again = applyOps(doc, [LEGEND])
    expect(again.results[0].removedShapes).toEqual(answer.ids)
    expect(legendZones(again.doc)).toHaveLength(1)
    expect(Object.keys(again.doc.nodes)).toEqual(expect.arrayContaining(['legend-7', 'legend-7-sample-1', 'legend-7-text-2']))
  })

  it('leaves a sample that holds a diagram inside, with that diagram, replaces the rest, and piles up no second legend', () => {
    const opened = applyOps(once.doc, [
      { op: 'createSubDiagram', shape: 'legend-1-sample-2', name: 'Notes' },
      { op: 'addShape', diagram: 'Notes', kind: 'box', label: 'jot', id: 'jot' },
    ]).doc
    const { doc, results, warnings } = applyOps(opened, [LEGEND])
    expect(doc.nodes['legend-1-sample-2']).toEqual(opened.nodes['legend-1-sample-2'])
    expect(doc.diagrams).toEqual(opened.diagrams)
    expect(results[0].removedShapes).toEqual(laid.filter((id) => id !== 'legend-1-sample-2'))
    expect(warnings).toEqual([])
    const again = applyOps(doc, [LEGEND])
    expect(again.results[0].removedShapes).toEqual(results[0].ids)
    expect(legendZones(again.doc)).toHaveLength(1)
    expect(again.doc.diagrams).toEqual(opened.diagrams)
  })

  it('leaves a text of the legend that a person turned into a box, and replaces the rest', () => {
    const turned = applyOps(once.doc, [{ op: 'updateShape', shape: 'legend-1-text-2', kind: 'box', label: 'mine now' }]).doc
    const { doc, results } = applyOps(turned, [LEGEND])
    expect(doc.nodes['legend-1-text-2']).toEqual(turned.nodes['legend-1-text-2'])
    expect(results[0].removedShapes).toEqual(laid.filter((id) => id !== 'legend-1-text-2'))
    expect(legendZones(doc)).toHaveLength(1)
  })

  it('leaves two empty zones that wear the ids of legends, and one legend stands however often it is sent', () => {
    const empty = applyOps(granary(), [
      { op: 'addShape', kind: 'zone', id: 'legend-1', label: 'Yard' },
      { op: 'addShape', kind: 'zone', id: 'legend-2', label: 'Shed' },
    ]).doc
    const { doc, results } = applyOps(empty, [LEGEND, LEGEND, LEGEND])
    expect([doc.nodes['legend-1'], doc.nodes['legend-2']]).toEqual([empty.nodes['legend-1'], empty.nodes['legend-2']])
    expect([results[0].id, results[0].removedShapes]).toEqual(['legend-3', undefined])
    expect(results[2].removedShapes).toEqual(results[1].ids)
    expect(legendZones(doc)).toHaveLength(1)
  })

  it('says in its sentence how many shapes of the old legend were changed since and stay', () => {
    const opened = applyOps(once.doc, [{ op: 'createSubDiagram', shape: 'legend-1-sample-2', name: 'Notes' }]).doc
    expect(applyOps(opened, [LEGEND]).results[0].say).toContain(' It replaces the legend that stood: 8 shapes of that one are removed; 1 shape of that one was changed since it was laid and stays where it is. ')
    const both = applyOps(opened, [{ op: 'updateShape', shape: 'legend-1-text-3', kind: 'box' }, LEGEND])
    expect(both.results[1].say).toContain(' It replaces the legend that stood: 7 shapes of that one are removed; 2 shapes of that one were changed since they were laid and stay where they are. ')
    // A shape that wears the id of a row of no legend is said by no answer.
    expect(applyOps(both.doc, [LEGEND]).results[0].say).toContain(' It replaces the legend that stood: the 9 shapes of that one are removed. ')
  })

  it('names in its answer the loops that went with the old legend, beside the connectors', () => {
    const hung = applyOps(once.doc, [
      { op: 'connect', from: 'legend-1-text-1', to: 'mill', id: 'pointer', style: MOSS },
      { op: 'addLoop', home: 'legend-1-text-2', end: 'vane', id: 'ring' },
    ]).doc
    const [answer] = applyOps(hung, [LEGEND]).results
    expect([answer.removedConnectors, answer.removedLoops]).toEqual([['pointer'], ['ring']])
    expect(answer.say).toContain(' the 9 shapes of that one are removed, and with them 1 connector that ended at one of them. ')
  })
})

describe('where addLegend stands', () => {
  it('lays the top left corner of the zone at "at"', () => {
    const { doc, results } = applyOps(granary(), [{ ...LEGEND, at: { x: -900, z: 1300 } }])
    const frame = footprintBounds(doc.nodes[results[0].id as string])
    expect([frame.minX, frame.minZ]).toEqual([-900, 1300])
  })

  it('stands on the layer that "layer" names, every shape of it', () => {
    const { doc, results } = applyOps(granary(), [{ op: 'addLayer', name: 'Loft', id: 'loft' }, { ...LEGEND, layer: 'Loft' }])
    expect(shapesOf(doc, results[1]).map((shape) => shape.layerId)).toEqual(Array.from({ length: 9 }, () => 'loft'))
  })

  it('lists the connectors of the diagram inside a shape alone, and stands there', () => {
    const { doc, results } = applyOps(granary(), [
      { op: 'createSubDiagram', shape: 'mill', name: 'Gears' },
      { op: 'addShape', diagram: 'Gears', kind: 'box', label: 'cog', id: 'cog' },
      { op: 'addShape', diagram: 'Gears', kind: 'box', label: 'axle', id: 'axle' },
      { op: 'connect', diagram: 'Gears', from: 'cog', to: 'axle', style: MOSS },
      { ...LEGEND, diagram: 'Gears' },
    ])
    const inner = doc.diagrams?.[results[0].id as string] as DiagramContent
    expect(wordsOf(shapesOf(inner, results[4]))).toEqual(['dashed, no arrowheads (1 connector)'])
    expect(Object.values(doc.nodes).some((shape) => shape.label === 'Legend')).toBe(false)
  })

  it('comes in the look Dark as a zone and a text of addShape come in it, and keeps each sample to the letter', () => {
    const dark = applyOps(granary(), [{ op: 'setSettings', palette: 'dark' }]).doc
    const { doc, results } = applyOps(dark, [LEGEND, { op: 'addShape', kind: 'zone', id: 'z' }, { op: 'addShape', kind: 'text', id: 't' }])
    const [zone, sample, text] = shapesOf(doc, results[0])
    const colours = ({ style }: NodeItem) => [style.fill, style.stroke, style.textColor]
    expect(colours(zone)).toEqual(colours(doc.nodes.z))
    expect(colours(text)).toEqual(colours(doc.nodes.t))
    expect(sample.artSvg).toBe(lineLegendRows(dark).rows[0].sample)
  })
})

describe('the bound of addLegend', () => {
  /** So many connectors, each of a width of its own. */
  const ofStyles = (count: number): ArchDocument =>
    drawing(
      SHAPES,
      Array.from({ length: count }, (_, at) => wire(`w${at}`, 'mill', 'vane', '', undefined, { width: 1 + at / 1000 })),
    )

  it(`lists ${LEGEND_ROWS_MOST} rows of 31 styles and says that 1 style is not listed`, () => {
    const { results } = applyOps(ofStyles(31), [LEGEND])
    expect(results[0].ids).toHaveLength(1 + 2 * LEGEND_ROWS_MOST)
    expect(results[0].say).toContain(' 1 more style is not listed. ')
  })

  it('reads the styles of 20,000 connectors in 20,000 styles once', () => {
    const many = ofStyles(20_000)
    vi.mocked(lineStylesInUse).mockClear()
    const { results } = applyOps(many, [LEGEND])
    expect(vi.mocked(lineStylesInUse)).toHaveBeenCalledTimes(1)
    expect(results[0].ids).toHaveLength(1 + 2 * LEGEND_ROWS_MOST)
    expect(results[0].say).toContain(' 19,970 more styles are not listed. ')
  })
})

describe('addLegend is refused, and nothing is made', () => {
  it.each<[string, () => ArchDocument, Record<string, unknown>, RegExp]>([
    ['on a drawing with no connector', () => drawing(SHAPES, []), {}, /has no connector for a legend to list.*Draw one with connect, then send addLegend again/],
    ['on a drawing whose only lines are the bands of a Sankey', budget, {}, /has no connector for a legend to list \(the bands of a Sankey are not listed\)/],
    ['with a field that is not one of its own', granary, { label: 'Key' }, /"label"/],
    ['with "at" outside the world', granary, { at: { x: 0, z: 2_000_000 } }, /"at\.z"/],
    ['with "at" so near the edge of the world that the legend would reach past it', granary, { at: { x: 999_990, z: 0 } }, /"at" x 999990, z 0: the legend would reach past where a shape may stand/],
    ['with a layer that is not there', granary, { layer: 'Attic' }, /"layer" "Attic"/],
  ])('%s', (_, made, fields, says) => {
    const doc = made()
    expect(refusal(doc, [{ ...LEGEND, ...fields }])).toMatch(says)
  })

  it('says the place and blames no field where the legend that stands lies too near the edge of the world', () => {
    const atTheEdge = applyOps(granary(), [LEGEND, { op: 'updateShape', shape: 'legend-1', position: { x: 999_990, z: 0 } }]).doc
    const said = refusal(atTheEdge, [LEGEND])
    expect(said).toMatch(/: the legend would stand at x [\d.]+, z [-\d.]+, where the corner of the legend that stands is, and reach past where a shape may stand \(-1000000 to 1000000\)\. Send addLegend again with a point further up and to the left\.$/)
    expect(said).not.toContain('"at"')
    expect(said).not.toContain('an object')
  })

  it('in a document that has no room for its shapes: one zone and two a row', () => {
    const full = granary()
    const filler = createNode({ id: 'f', layerId: full.layers[0].id, kind: 'box', label: '', x: 0, z: -400 })
    for (let at = Object.keys(full.nodes).length; at < LIMITS.nodes - 8; at++) full.nodes[`f${at}`] = { ...filler, id: `f${at}` }
    expect(refusal(full, [LEGEND])).toMatch(/a legend of 4 rows is 9 shapes: that would make 20,001 shapes in the document, and a document keeps 20,000 at the most/)
    delete full.nodes[`f${LIMITS.nodes - 9}`]
    expect(applyOps(full, [LEGEND]).results[0].ids).toHaveLength(9)
  })

  it('and a batch that it stops leaves the drawing as it was', () => {
    const doc = drawing(SHAPES, [])
    const kept = serializeDocument(doc)
    expect(refusal(doc, [{ op: 'addShape', kind: 'box', label: 'bin' }, LEGEND])).toMatch(/^ops\[1\] \(addLegend\)/)
    expect(serializeDocument(doc)).toBe(kept)
  })
})
