import { createHash } from 'node:crypto'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { drawingOf, passing } from '../geometry/testing/homeLoops'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { dropHomeLoops, homeLoopsOf } from '../model/homeLoop'
import type { ArchDocument, DashStyle, EdgeRouting } from '../model/types'
import { parseDocument } from '../model/validate'
import { buildGlb, buildModel, lineTriangles, linesPastBound, MAX_LINE_TRIANGLES } from './glb'
import { withFileReader } from './testing/glbFile'

/*
 * The lines of a 3D model file have a bound: every tube, dash and bead of the connectors and loops of a drawing is
 * counted before it is made, and past MAX_LINE_TRIANGLES the build says the count, the bound and what helps for the
 * lines at hand, and makes no file.
 * Every drawing here is laid so that the line that passes the bound is reckoned and never made.
 */

/** A drawing as a file of it is read. */
const asRead = (doc: ArchDocument): ArchDocument => parseDocument(JSON.parse(JSON.stringify(doc))).doc

interface Rope {
  length: number
  dash: DashStyle
  width?: number
  routing?: EdgeRouting
  label?: string
  /** How far its far end stands to the side of its near end. */
  aside?: number
}

/** Connectors without heads, one under another, each between two shapes of its own that stand `length` apart. */
function ropes(lines: readonly Rope[], called: (id: string) => string = (id) => id): ArchDocument {
  const doc = createDocument('Harbour')
  lines.forEach(({ length, dash, width, routing = 'straight', label, aside = 0 }, row) => {
    const [pier, buoy] = [`pier${row}`, `buoy${row}`]
    doc.nodes[pier] = createNode({ id: pier, layerId: doc.layers[0].id, x: -length / 2, z: row * 300, label: called(pier) })
    doc.nodes[buoy] = createNode({ id: buoy, layerId: doc.layers[0].id, x: length / 2, z: row * 300 + aside, label: called(buoy) })
    const style = { dash, arrowStart: 'none', arrowEnd: 'none', ...(width === undefined ? {} : { width }) } as const
    doc.edges[`rope${row}`] = createEdge({ id: `rope${row}`, source: pier, target: buoy, routing, label, style })
  })
  return doc
}

/** One loop between two shapes that stand `length` apart. */
const hoop = (length: number): ArchDocument => drawingOf([{ id: 'Quay', x: -length / 2, z: 0 }, { id: 'Skerry', x: length / 2, z: 0 }], [['Quay', 'Skerry']])

/** The drawing without its connectors and loops. */
function withoutLines(doc: ArchDocument): ArchDocument {
  const bare = { ...doc, edges: {} }
  dropHomeLoops(bare, homeLoopsOf(bare).map((loop) => loop.id))
  return bare
}

/** One thin dotted connector that is past the bound alone: about 240 triangles a unit of its length. */
const thinDotted = (called?: (id: string) => string): ArchDocument => asRead(ropes([{ length: 17_000, dash: 'dotted', width: 0.1 }], called))
/** One dashed connector of the usual width from corner to corner of the room that a drawing has: about 1.9 triangles a unit. */
const longDashed = (): ArchDocument => asRead(ropes([{ length: 2_000_000, dash: 'dashed', aside: 1_000_000 }]))

/** Connectors as a new one is made (right-angled, solid, an arrow at its end), each between two shapes of a grid, after the lines of `first`. */
function grid(connectors: number, first: ArchDocument = createDocument('Harbour')): ArchDocument {
  const doc = first
  const side = Math.ceil(Math.sqrt(connectors)) + 1
  const berth = (row: number, col: number): string => `berth${row}_${col}`
  for (let row = 0; row < side; row++) for (let col = 0; col < side; col++) doc.nodes[berth(row, col)] = createNode({ id: berth(row, col), layerId: doc.layers[0].id, x: col * 320, z: 600 + row * 260, label: 'Berth' })
  for (let made = 0; made < connectors; made++) {
    const [row, col] = [Math.floor(made / (side - 1)), made % (side - 1)]
    doc.edges[`chain${made}`] = createEdge({ id: `chain${made}`, source: berth(row, col), target: berth(row + 1, col + 1) })
  }
  return doc
}

/** Six thousand solid connectors of the usual kind: past the bound with not one dashed or dotted line. */
const manySolid = (): ArchDocument => asRead(grid(6_000))
/** The same six thousand beside one long dashed connector: past the bound were every line solid, and the dashes bring more. */
const solidAndDashed = (): ArchDocument => asRead(grid(6_000, ropes([{ length: 20_000, dash: 'dashed' }])))
/** A few solid connectors beside one thin dotted one that is past the bound alone. */
const fewSolidAndDotted = (): ArchDocument => asRead(grid(12, ropes([{ length: 17_000, dash: 'dotted', width: 0.1 }])))

const SOLID = 'turn long dashed or dotted lines solid or make them shorter, the thin ones first'
const FEWER = 'export fewer lines: hide a layer or show only a selection'
const SAID = /^No 3D model was written: the lines of this drawing would be built from ([\d,]+) small triangles and the lines of a 3D model file may take ([\d,]+) at the most, so ([^\n]+)\.$/
const numbersSaid = (said: string): number[] => (SAID.exec(said) ?? []).slice(1, 3).map((number) => Number(number.replaceAll(',', '')))
/** What the sentence says to change. */
const helpSaid = (said: string): string | undefined => SAID.exec(said)?.[3]

/** What a build that is refused says, with the geometries that it made and those that it freed. */
function refused(doc: ArchDocument): { said: string; made: Set<unknown>; freed: Set<unknown> } {
  const made = vi.spyOn(THREE.BufferGeometry.prototype, 'setIndex')
  const freed = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose')
  let said = ''
  try {
    buildModel(doc, { labels: false }).dispose()
  } catch (error) {
    said = (error as Error).message
  }
  const seen = { said, made: new Set(made.mock.contexts), freed: new Set(freed.mock.contexts) }
  vi.restoreAllMocks()
  return seen
}

/** The geometries that every build of a drawing makes, counted: the parts that the stage keeps for its shapes are made by a first build and stay. */
function madeBy(doc: ArchDocument): number {
  buildModel(doc, { labels: false }).dispose()
  const made = vi.spyOn(THREE.BufferGeometry.prototype, 'setIndex')
  buildModel(doc, { labels: false }).dispose()
  const count = new Set(made.mock.contexts).size
  vi.restoreAllMocks()
  return count
}

/** The triangles of the meshes of the lines of a model. */
function trianglesOfLines(root: THREE.Object3D): number {
  let triangles = 0
  root.traverse((part) => {
    const mesh = part as THREE.Mesh
    if (mesh.isMesh && mesh.name.endsWith(' line')) triangles += (mesh.geometry.getIndex()?.count ?? 0) / 3
  })
  return triangles
}

afterEach(() => vi.restoreAllMocks())

describe('the lines of a 3D model file have a bound', () => {
  withFileReader()

  it.each([
    ['one thin dotted connector', thinDotted],
    ['one dashed connector of the usual width', longDashed],
  ])('%s past the bound: the build says the count and the bound, makes no tube and frees what it made', async (_, drawing) => {
    const doc = drawing()
    const bare = madeBy(withoutLines(doc))
    const { said, made, freed } = refused(doc)
    const [count, bound] = numbersSaid(said)
    expect(bound).toBe(MAX_LINE_TRIANGLES)
    expect(count).toBeGreaterThan(MAX_LINE_TRIANGLES)
    expect(count).toBeLessThan(MAX_LINE_TRIANGLES * 2)
    expect(made.size).toBe(bare)
    expect([...made].filter((geometry) => !freed.has(geometry))).toEqual([])
    expect(helpSaid(said)).toBe(SOLID)
    await expect(buildGlb(doc, { labels: false })).rejects.toThrow(said)
  })

  it.each([
    ['solid lines alone: fewer lines, and no word of a dash or a dot', manySolid, FEWER],
    ['solid lines that are too many beside a long dashed one: both', solidAndDashed, `${SOLID}, and ${FEWER}`],
    ['a few solid lines beside a thin dotted one that is too much alone: solid or shorter', fewSolidAndDotted, SOLID],
  ])('what helps is said for the lines at hand: %s', (_, drawing, help) => {
    const { said, made, freed } = refused(drawing())
    const [count, bound] = numbersSaid(said)
    expect(bound).toBe(MAX_LINE_TRIANGLES)
    expect(count).toBeGreaterThan(MAX_LINE_TRIANGLES)
    expect(helpSaid(said)).toBe(help)
    expect(said).not.toContain('\n')
    expect([...made].filter((geometry) => !freed.has(geometry))).toEqual([])
  })

  it('one loop past the bound alone: the same, and not one of its dashes is made', async () => {
    const doc = asRead(hoop(1_200_000))
    const bare = madeBy(withoutLines(doc))
    const { said, made, freed } = refused(doc)
    const [count, bound] = numbersSaid(said)
    expect(bound).toBe(MAX_LINE_TRIANGLES)
    expect(count).toBeGreaterThan(MAX_LINE_TRIANGLES)
    // Its arch and its heads are made before its dashed line is reckoned: a handful, where its dashes are 140,000.
    expect(made.size - bare).toBeLessThan(12)
    expect([...made].filter((geometry) => !freed.has(geometry))).toEqual([])
    await expect(buildGlb(doc, { labels: false })).rejects.toThrow(said)
  })

  it('connectors under the bound and a loop under the bound, together past it: one count for the whole file', () => {
    const doc = hoop(1_000_000)
    doc.nodes.Jetty = createNode({ id: 'Jetty', layerId: doc.layers[0].id, x: -100_000, z: 900, label: 'Jetty' })
    doc.nodes.Mole = createNode({ id: 'Mole', layerId: doc.layers[0].id, x: 100_000, z: 900, label: 'Mole' })
    doc.edges.hawser = createEdge({ id: 'hawser', source: 'Jetty', target: 'Mole', routing: 'straight', style: { dash: 'dashed' } })
    const read = asRead(doc)
    const connector = buildModel({ ...withoutLines(read), edges: read.edges }, { labels: false })
    connector.dispose()
    const [whole] = numbersSaid(refused(read).said)
    expect(connector.lineTriangles).toBeGreaterThan(300_000)
    expect(whole - connector.lineTriangles).toBeLessThan(MAX_LINE_TRIANGLES)
    expect(whole).toBeGreaterThan(MAX_LINE_TRIANGLES)
  })

  it('the same long line on a hidden layer, or outside the shown shapes, is not counted: the file is written', async () => {
    const hidden = thinDotted()
    hidden.layers[0].visible = false
    expect((await buildGlb(hidden, { labels: false })).size).toBeGreaterThan(0)

    const beside = thinDotted()
    beside.nodes.Lantern = createNode({ id: 'Lantern', layerId: beside.layers[0].id, x: 0, z: 900, label: 'Lantern' })
    expect((await buildGlb(beside, { labels: false, shownNodeIds: ['Lantern'] })).size).toBeGreaterThan(0)
  })

  it('a drawing just under the bound is built', () => {
    const model = buildModel(asRead(ropes([{ length: 2_000_000, dash: 'dashed' }])), { labels: false })
    const made = trianglesOfLines(model.root)
    model.dispose()
    expect(model.lineTriangles).toBeGreaterThan(MAX_LINE_TRIANGLES * 0.9)
    expect(model.lineTriangles).toBeLessThanOrEqual(MAX_LINE_TRIANGLES)
    expect(made).toBeGreaterThan(MAX_LINE_TRIANGLES * 0.9)
  })

  it('the bound itself passes and one triangle more is refused', () => {
    expect(linesPastBound(MAX_LINE_TRIANGLES, MAX_LINE_TRIANGLES)).toBeNull()
    expect(numbersSaid(linesPastBound(MAX_LINE_TRIANGLES + 1, MAX_LINE_TRIANGLES + 1) ?? '')).toEqual([MAX_LINE_TRIANGLES + 1, MAX_LINE_TRIANGLES])
  })

  it('what helps follows what the lines would take were they all solid', () => {
    const [within, past] = [MAX_LINE_TRIANGLES, MAX_LINE_TRIANGLES + 1]
    expect(helpSaid(linesPastBound(past, within) ?? '')).toBe(SOLID)
    expect(helpSaid(linesPastBound(past + 1, past) ?? '')).toBe(`${SOLID}, and ${FEWER}`)
    expect(helpSaid(linesPastBound(past, past) ?? '')).toBe(FEWER)
    // Dots that take less than the same line would as a tube bring nothing: no word of them.
    expect(helpSaid(linesPastBound(past, past + 1) ?? '')).toBe(FEWER)
  })

  it('a straight dashed line is reckoned to the triangle: a dash is a tube of two rings and two caps', () => {
    const line = [{ x: 0, y: 0, z: 0 }, { x: 1_000, y: 0, z: 0 }]
    // Dashes of 6 with gaps of 4: a hundred of them begin within a thousand units.
    expect(lineTriangles(line, { dash: 6, gap: 4, round: false }, true)).toBe(100 * 32)
    expect(lineTriangles(line, { dash: 6, gap: 4, round: true }, true)).toBe(100 * 80)
    expect(lineTriangles(line, null, true)).toBe(32)
  })

  it.each<[string, readonly Rope[]]>([
    ['straight, dashed and dotted, thin to wide', [0.1, 1, 3, 12].flatMap((width) => [{ length: 700, dash: 'dashed', width }, { length: 700, dash: 'dotted', width }])],
    ['right-angled', [{ length: 900, dash: 'dashed', routing: 'orthogonal', aside: 400 }, { length: 900, dash: 'dotted', routing: 'orthogonal', aside: -350, width: 0.4 }]],
    ['curved', [{ length: 900, dash: 'dashed', routing: 'curved', aside: 500 }, { length: 1_300, dash: 'dotted', routing: 'curved', aside: -420, width: 0.6 }, { length: 800, dash: 'solid', routing: 'curved', aside: 300 }]],
    ['around the gap of a label', [{ length: 900, dash: 'dashed', label: 'Mooring line' }, { length: 900, dash: 'dotted', label: 'Tide', routing: 'curved', aside: 300 }]],
  ])('the count that a build keeps is near the triangles of its lines: %s', (_, lines) => {
    const model = buildModel(asRead(ropes(lines)), { labels: false })
    const made = trianglesOfLines(model.root)
    model.dispose()
    expect(made).toBeGreaterThan(500)
    expect(Math.abs(model.lineTriangles - made)).toBeLessThanOrEqual(made / 10)
  })

  it('the count that a build keeps is near the triangles of a loop with hops and upright pieces', () => {
    const doc = drawingOf(
      [
        { id: 'Quay', x: -900, z: 0 },
        { id: 'Skerry', x: 900, z: 0, layer: 'Upper deck' },
        { id: 'Float', x: -200, z: 60 },
        { id: 'Beacon', x: 300, z: -40, layer: 'Upper deck' },
      ],
      [['Quay', 'Skerry']],
    )
    passing(doc, 'Quay>Skerry', 'Quay', ['Float', 'Beacon'])
    passing(doc, 'Quay>Skerry', 'Skerry', ['Beacon'])
    const model = buildModel(asRead(doc), { labels: false })
    const made = trianglesOfLines(model.root)
    model.dispose()
    expect(made).toBeGreaterThan(1_000)
    // The heads of a loop are in the mesh of its line and not in the count: a few against its dashes.
    expect(Math.abs(model.lineTriangles - made)).toBeLessThanOrEqual(made / 10)
  })

  it('the sentence names nothing of the drawing: names of 10,000 letters, a line break and marks of direction change no letter', () => {
    const marks = String.fromCodePoint(0x202e, 0x2066, 0x200f)
    const named = (id: string): string => `${id} ${'w'.repeat(10_000)}\n${marks}`
    const { said } = refused(thinDotted(named))
    expect(said).toBe(refused(thinDotted()).said)
    expect(said).toMatch(SAID)
    expect(said).not.toContain('\n')

    const solid = manySolid()
    const renamed = { ...solid, nodes: Object.fromEntries(Object.entries(solid.nodes).map(([id, node]) => [id, { ...node, label: named(id) }])) }
    expect(refused(renamed).said).toBe(refused(solid).said)
  })

  it('a loop between a place of 0 and one of 1e308, handed in unread, ends: refused as more than can be counted, no dash made', () => {
    const far = drawingOf([{ id: 'Quay', x: 0, z: 0 }, { id: 'Skerry', x: 1e308, z: -1e308 }], [['Quay', 'Skerry']])
    const bare = madeBy(withoutLines(far))
    const { said, made } = refused(far)
    expect(said).toBe(linesPastBound(Infinity, 0))
    expect(said.endsWith(`, so ${SOLID}.`)).toBe(true)
    expect(said).toContain('more small triangles than can be counted')
    expect(made.size - bare).toBeLessThan(12)
  })

  it('a line of a length that is no number of this world is reckoned in one step, and refused', () => {
    const across = [{ x: -1e308, y: 0, z: 0 }, { x: 1e308, y: 0, z: 0 }]
    expect(lineTriangles(across, { dash: 6, gap: 4, round: false }, false)).toBe(Infinity)
    expect(lineTriangles([{ x: 0, y: 0, z: 0 }, { x: 1e308, y: 0, z: 0 }], { dash: 6, gap: 4, round: true }, true)).toBeGreaterThan(Number.MAX_SAFE_INTEGER)
    expect(linesPastBound(1e300, 0)).toBe(linesPastBound(Infinity, 0))
  })

  it('a large made drawing under the bound is the file that it was, to the byte', async () => {
    const doc = asRead(ropes(Array.from({ length: 1_000 }, () => ({ length: 400, dash: 'dashed' as const }))))
    const bytes = new Uint8Array(await (await buildGlb(doc, { labels: false })).arrayBuffer())
    expect(`${bytes.length} ${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}`).toBe('15152432 994b98a926c18ec6')
  })
})

/** The drawing with the word on every connector: each is a pair of lines where a pair is laid. */
const withTheWord = (doc: ArchDocument): ArchDocument => ({ ...doc, edges: Object.fromEntries(Object.entries(doc.edges).map(([id, edge]) => [id, { ...edge, means: 'trusts' as const }])) })

/** The triangles that a build counted for its lines and those that it made. */
function linesOf(doc: ArchDocument): { counted: number; made: number } {
  const model = buildModel(doc, { labels: false })
  const made = trianglesOfLines(model.root)
  model.dispose()
  return { counted: model.lineTriangles, made }
}

describe('the pairs of lines of a 3D model file at the bound of its lines', () => {
  withFileReader()

  it('a long dashed line that is under the bound as one line and past it as a pair is built as its one line', () => {
    const one = asRead(ropes([{ length: 2_000_000, dash: 'dashed' }]))
    const single = linesOf(one)
    expect(single.counted * 2).toBeGreaterThan(MAX_LINE_TRIANGLES)
    expect(linesOf(withTheWord(one))).toEqual(single)
  })

  it('all of the pairs of a file or none: a short pair beside that long line is its one line too', () => {
    const two = asRead(ropes([{ length: 400, dash: 'solid' }, { length: 2_000_000, dash: 'dashed' }]))
    const alone = asRead(ropes([{ length: 400, dash: 'solid' }]))
    expect(linesOf(withTheWord(alone)).made).toBe(linesOf(alone).made * 2)
    expect(linesOf(withTheWord(two))).toEqual(linesOf(two))
  })

  it('where the single lines pass the bound too, the refusal is that of the same drawing without the word', () => {
    const past = thinDotted()
    const said = refused(past).said
    expect(numbersSaid(said)[0]).toBeGreaterThan(MAX_LINE_TRIANGLES)
    expect(refused(withTheWord(past)).said).toBe(said)
  })
})
