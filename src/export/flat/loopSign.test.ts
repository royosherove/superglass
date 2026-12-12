// @vitest-environment jsdom
import { inflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { flattenElement } from '../../art/flatten'
import { factoryDoc } from '../../factory/engine/testkit'
import { getRoutes } from '../../geometry/routing'
import { GLYPH_GRID } from '../../glyphs'
import { inkFor } from '../../model/colors'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { connectDefaults, edgeLookForRole } from '../../model/factory'
import { LOOP_LOGICS, LOOP_LOGIC_KINDS } from '../../model/loopLogic'
import type { LoopLogic } from '../../model/loopLogic'
import type { ArchDocument, Color, EdgeItem, ID } from '../../model/types'
import { loopSignAt } from '../../scene/edges/loopSignPlace'
import { markNodes } from '../../scene/factory/marks'
import { DRAWING_SHARE, DRAWING_STROKE, RING_LINE, RING_PAPER, signPx } from '../../scene/factory/signRules'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { sayLoop } from '../../ui/factory/build/loopRuns'
import { buildPdf } from '../pdf'
import { buildPptx } from '../pptx'
import { renderSvg } from '../svg'
import { buildFlatDiagram } from './build'
import type { FlatOptions } from './build'
import { readableParts } from './parts'
import { pathBox } from './path'
import type { Box, Pt } from './path'
import type { FlatConnector, FlatSign } from './types'

/*
 * The sign a loop wears for the logic it says, in the flat exports: the SVG, the PDF and the deck show it where
 * the stage shows it, in the stage's own drawing. The drawings here are made as a person makes them: a loop is a
 * connector pulled out of a shape's dot and let go on the same shape, and it says its logic by the choice
 * "Loop", which in the AI factory also makes a loop that says "While … is true" a hand-off.
 */

/** A loop on the shape `on`, out of its east or its west side; `logic` is what the choice "Loop" lays on it. */
interface Loop {
  id: ID
  on: ID
  side?: 'e' | 'w'
  logic?: LoopLogic
}

type Drawing = (loops: readonly Loop[]) => ArchDocument

/** The drawing after the choice "Loop" was made on every loop that says a logic. */
function said(doc: ArchDocument, appMode: 'basic' | 'factory', loops: readonly Loop[]): ArchDocument {
  useDoc.getState().setDocument(doc)
  useUI.setState({ appMode, toasts: [] })
  for (const loop of loops) if (loop.logic) sayLoop([loop.id], loop.logic)
  return useDoc.getState().doc
}

/** "Tests" and "Merge" with an arrow between them, drawn in Basic. */
const basic: Drawing = (loops) => {
  const doc = createDocument('Loops')
  const layer = doc.layers[0].id
  doc.nodes.tests = createNode({ id: 'tests', layerId: layer, x: 0, z: 0, label: 'Tests' })
  doc.nodes.merge = createNode({ id: 'merge', layerId: layer, x: 420, z: 0, label: 'Merge' })
  doc.edges.onward = createEdge({ id: 'onward', source: 'tests', target: 'merge' })
  for (const loop of loops) doc.edges[loop.id] = createEdge({ id: loop.id, source: loop.on, target: loop.on, sourceSide: loop.side })
  return said(doc, 'basic', loops)
}

/** The same two shapes in the AI factory, where work starts at "Start" and "Tests" ends as passed or as failed. */
const factory: Drawing = (loops) => {
  const doc = factoryDoc(
    [
      { id: 'start', label: 'Start', role: 'source', by: 'system' },
      { id: 'tests', label: 'Tests', takes: 60, outcomes: { passed: 0.5, failed: 0.5 } },
      { id: 'merge', label: 'Merge', takes: 60 },
    ],
    [
      { id: 'in', from: 'start', to: 'tests' },
      { id: 'onward', from: 'tests', to: 'merge' },
    ],
  )
  for (const loop of loops) {
    const pulled = createEdge({ id: loop.id, source: loop.on, target: loop.on, sourceSide: loop.side })
    doc.edges[loop.id] = { ...pulled, ...connectDefaults(doc, pulled) }
  }
  return said(doc, 'factory', loops)
}

const INTERFACES: ReadonlyArray<[string, Drawing]> = [
  ['Basic', basic],
  ['the AI factory', factory],
]

/** Where the stage shows the sign of this loop, seen from above: what its own rule answers for the loop's drawn line. */
function onStage(doc: ArchDocument, id: ID): Pt {
  const at = loopSignAt(getRoutes(doc).get(id)?.samples ?? [], doc.nodes[doc.edges[id].source.nodeId].position)
  if (!at) throw new Error(`The loop "${id}" has no line`)
  return { x: at.x, y: at.z }
}

const connectorsOf = (doc: ArchDocument, options?: FlatOptions): FlatConnector[] => buildFlatDiagram(doc, options).layers.flatMap((layer) => layer.connectors)

function connectorOf(doc: ArchDocument, id: ID, options?: FlatOptions): FlatConnector {
  const found = connectorsOf(doc, options).find((connector) => connector.id === id)
  if (!found) throw new Error(`The flat page has no connector "${id}"`)
  return found
}

function signOf(doc: ArchDocument, id: ID, options?: FlatOptions): FlatSign {
  const { sign } = connectorOf(doc, id, options)
  if (!sign) throw new Error(`The connector "${id}" wears no sign`)
  return sign
}

/** The same drawing with nothing said on any loop: every line as it is, and no sign. */
function nothingSaid(doc: ArchDocument): ArchDocument {
  const edges = Object.fromEntries(Object.entries(doc.edges).map(([id, { logic: _said, ...edge }]) => [id, edge as EdgeItem]))
  return { ...doc, edges }
}

/** The same drawing with one connector changed: what the store hands out is not written into. */
function withEdge(doc: ArchDocument, id: ID, change: (edge: EdgeItem) => EdgeItem): ArchDocument {
  return { ...doc, edges: { ...doc.edges, [id]: change(doc.edges[id]) } }
}

const middle = (box: Box): Pt => ({ x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 })
const across = (box: Box): number => box.maxX - box.minX

function boxOf(sign: FlatSign, role: string): Box {
  const box = pathBox(sign.parts.find((part) => part.role === role)?.path ?? [])
  if (!box) throw new Error(`The sign has no ${role}`)
  return box
}

/* ---------------------------------------------------------------- reading the three files */

function signsInSvg(doc: ArchDocument, options?: Parameters<typeof renderSvg>[1]): Element[] {
  const { svg } = renderSvg(doc, options)
  expect(svg).not.toMatch(/NaN|Infinity|undefined/)
  const page = new DOMParser().parseFromString(svg, 'image/svg+xml')
  expect(page.querySelector('parsererror')).toBeNull()
  return [...page.querySelectorAll('[data-loop-sign]')]
}

/** The box of the first path of a sign in the SVG (its paper), read from the path's own numbers. */
function paperInSvg(sign: Element): Box {
  const numbers = (sign.querySelector('path')?.getAttribute('d') ?? '').match(/-?\d+(\.\d+)?/g)?.map(Number) ?? []
  const xs = numbers.filter((_, index) => index % 2 === 0)
  const ys = numbers.filter((_, index) => index % 2 === 1)
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
}

function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

/** How many outlines the PDF of a drawing fills and how many it strokes, and how many times it asks for round ends. */
async function paintedInPdf(doc: ArchDocument): Promise<{ filled: number; stroked: number; roundEnds: number }> {
  const raw = Buffer.from(await bytesOf(await buildPdf(doc))).toString('latin1')
  let drawing = ''
  for (const found of raw.matchAll(/stream\r?\n/g)) {
    const start = (found.index ?? 0) + found[0].length
    try {
      drawing += `${inflateSync(Buffer.from(raw.slice(start, raw.indexOf('endstream', start)), 'latin1')).toString('latin1')}\n`
    } catch {
      // not a deflated stream
    }
  }
  expect(drawing.replace(/[^\x20-\x7e\n]/g, '')).not.toMatch(/NaN|Infinity|undefined/)
  const count = (operator: RegExp): number => (drawing.match(operator) ?? []).length
  return { filled: count(/^(f|f\*|B|B\*)$/gm), stroked: count(/^(S|B|B\*)$/gm), roundEnds: count(/^1 J$/gm) }
}

/** An object of a slide: its name, and its box in the slide's own units. */
interface SlideObject {
  name: string
  box: Box
  xml: string
}

/** The objects of the slide that shows the diagram (the deck's first slide is its title). */
async function slideObjects(doc: ArchDocument): Promise<SlideObject[]> {
  const zip = await JSZip.loadAsync(await bytesOf(await buildPptx(doc)))
  const xml = (await zip.file('ppt/slides/slide2.xml')?.async('string')) ?? ''
  expect(xml).not.toMatch(/NaN|Infinity|undefined/)
  const out: SlideObject[] = []
  for (const [object] of xml.matchAll(/<p:sp>.*?<\/p:sp>/gs)) {
    const name = /<p:cNvPr id="\d+" name="([^"]*)"/.exec(object)?.[1] ?? ''
    const off = /<a:off x="(-?\d+)" y="(-?\d+)"\/>/.exec(object)
    const ext = /<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(object)
    if (!off || !ext) continue
    const [x, y, width, height] = [off[1], off[2], ext[1], ext[2]].map(Number)
    out.push({ name, box: { minX: x, minY: y, maxX: x + width, maxY: y + height }, xml: object })
  }
  return out
}

/** Reads a place of the drawing off a slide: by where the slide laid two shapes whose places in the drawing are known. */
function slidePlace(objects: readonly SlideObject[], doc: ArchDocument): { at: (place: Pt) => Pt; unit: number } {
  const laid = (label: string): Pt => {
    const object = objects.find((candidate) => candidate.name === label)
    if (!object) throw new Error(`The slide has no shape "${label}"`)
    return middle(object.box)
  }
  const [tests, merge] = [laid('Tests'), laid('Merge')]
  const [from, to] = [doc.nodes.tests.position, doc.nodes.merge.position]
  const unit = (merge.x - tests.x) / (to.x - from.x)
  return { unit, at: (place) => ({ x: tests.x + (place.x - from.x) * unit, y: tests.y + (place.y - from.z) * unit }) }
}

/* ------------------------------------------------------------------------------ the cases */

describe.each(INTERFACES)('in %s, a connector to itself that says its logic', (_interface, drawing) => {
  describe.each(LOOP_LOGIC_KINDS)('"%s"', (logic) => {
    const words = LOOP_LOGICS[logic].words
    const drawn = (): ArchDocument => drawing([{ id: 'loop', on: 'tests', logic }])

    it('wears one sign on the flat page, where the stage shows it, with the words of its kind', () => {
      const doc = drawn()
      const sign = signOf(doc, 'loop')
      expect(sign).toMatchObject({ logic, words })
      expect(sign.x).toBeCloseTo(onStage(doc, 'loop').x, 6)
      expect(sign.y).toBeCloseTo(onStage(doc, 'loop').y, 6)
      expect(connectorsOf(doc).filter((connector) => connector.sign)).toHaveLength(1)
    })

    it('is in the SVG once, at that place, titled with the words of its kind', () => {
      const doc = drawn()
      const signs = signsInSvg(doc)
      expect(signs).toHaveLength(1)
      expect(signs[0].getAttribute('data-loop-sign')).toBe(logic)
      expect(signs[0].getAttribute('data-sign-for')).toBe('loop')
      expect(signs[0].querySelector('title')?.textContent).toBe(words)
      expect(signs[0].querySelectorAll('path')).toHaveLength(3)
      const at = middle(paperInSvg(signs[0]))
      expect(at.x).toBeCloseTo(onStage(doc, 'loop').x, 1)
      expect(at.y).toBeCloseTo(onStage(doc, 'loop').y, 1)
    })

    it('is in the PDF once: its paper filled, its ring and its drawing stroked with round ends', async () => {
      const doc = drawn()
      const [withSign, without] = [await paintedInPdf(doc), await paintedInPdf(nothingSaid(doc))]
      expect(withSign.filled - without.filled).toBe(1)
      expect(withSign.stroked - without.stroked).toBe(2)
      expect(withSign.roundEnds).toBeGreaterThan(without.roundEnds)
    })

    it('is in the deck once, at that place, named with the words of its kind', async () => {
      const doc = drawn()
      const objects = await slideObjects(doc)
      const sign = objects.filter((object) => object.name.includes(`(${words})`))
      expect(sign.map((object) => object.name)).toEqual([`Tests to Tests (${words})`, `Tests to Tests (${words}), ring`, `Tests to Tests (${words}), drawing`])
      const { at, unit } = slidePlace(objects, doc)
      const expected = at(onStage(doc, 'loop'))
      // A slide's numbers are whole: half a unit of the drawing is far closer than a person can tell.
      expect(Math.abs(middle(sign[0].box).x - expected.x)).toBeLessThan(unit / 2)
      expect(Math.abs(middle(sign[0].box).y - expected.y)).toBeLessThan(unit / 2)
      expect(across(sign[0].box) / unit).toBeCloseTo(signPx(0) + 2 * RING_PAPER, 0)
    })
  })

  it('is drawn with its line as the stage draws it: solid with an arrowhead for a hand-off and in Basic, dotted with no head for a relation', () => {
    const doc = drawing([
      { id: 'while', on: 'tests', logic: 'while' },
      { id: 'recursive', on: 'merge', logic: 'recursive' },
    ])
    const look = ({ dash, startHead, endHead }: FlatConnector) => ({ dash, startHead, endHead })
    const solid = { dash: 'solid', startHead: 'none', endHead: 'arrow' }
    const inFactory = doc.edges.while.factory?.role === 'flow'
    expect(look(connectorOf(doc, 'while'))).toEqual(solid)
    expect(look(connectorOf(doc, 'recursive'))).toEqual(inFactory ? { dash: edgeLookForRole('link').dash, startHead: 'none', endHead: 'none' } : solid)
    expect(connectorsOf(doc).filter((connector) => connector.sign)).toHaveLength(2)
  })
})

describe('the sign of a loop on a flat page', () => {
  const one = (logic: LoopLogic = 'while'): ArchDocument => basic([{ id: 'loop', on: 'tests', logic }])

  it('is the stage’s ring by its numbers: as large as the stage shows it at 100 per cent on its smallest stage, on its paper, with the ring’s own line', () => {
    const sign = signOf(one(), 'loop')
    const size = signPx(0)
    expect(sign.parts.map((part) => part.role)).toEqual(['paper', 'ring', 'drawing'])
    expect(across(boxOf(sign, 'paper'))).toBeCloseTo(size + 2 * RING_PAPER, 6)
    expect(across(boxOf(sign, 'ring'))).toBeCloseTo(size - RING_LINE, 6)
    expect(sign.parts[1].strokeWidth).toBe(RING_LINE)
    expect(sign.radius).toBeCloseTo(size / 2 + RING_PAPER, 6)
    for (const role of ['paper', 'ring']) {
      expect(middle(boxOf(sign, role)).x).toBeCloseTo(sign.x, 6)
      expect(middle(boxOf(sign, role)).y).toBeCloseTo(sign.y, 6)
    }
  })

  it.each(LOOP_LOGIC_KINDS)('draws the outlines of the kind’s own drawing ("%s"), stroke for stroke, as large inside the ring as on the stage', (logic) => {
    const sign = signOf(one(logic), 'loop')
    const strokes = (markNodes(LOOP_LOGICS[logic].drawing) ?? []).flatMap(([tag, attrs]) => flattenElement(tag, attrs))
    const drawing = sign.parts[2]
    const size = signPx(0) * DRAWING_SHARE
    const onPage = (grid: Pt): Pt => ({ x: sign.x - size / 2 + (grid.x * size) / GLYPH_GRID, y: sign.y - size / 2 + (grid.y * size) / GLYPH_GRID })
    const begins = drawing.path.filter((command) => command.op === 'M')
    expect(strokes.length).toBeGreaterThan(0)
    expect(begins).toHaveLength(strokes.length)
    strokes.forEach((stroke, index) => {
      expect(begins[index]).toMatchObject({ x: expect.closeTo(onPage(stroke.points[0]).x, 6), y: expect.closeTo(onPage(stroke.points[0]).y, 6) })
    })
    expect(drawing.strokeWidth).toBeCloseTo((DRAWING_STROKE * size) / GLYPH_GRID, 6)
    expect(drawing.fill).toBeNull()
    const box = boxOf(sign, 'drawing')
    expect(Math.max(across(box), box.maxY - box.minY)).toBeLessThanOrEqual(size)
  })

  it.each<[string, Color]>([
    ['a dark page', '#0f172a'],
    ['a light page', '#ffffff'],
  ])('follows the page: on %s its paper is the page’s colour and its ring and drawing are in the page’s ink', (_page, background) => {
    const [paper, ring, drawing] = signOf(one(), 'loop', { background }).parts
    expect(paper).toMatchObject({ fill: background, stroke: null })
    expect(ring).toMatchObject({ fill: null, stroke: inkFor(background) })
    expect(drawing.stroke).toBe(inkFor(background))
  })

  it('grows with the picture as an arrowhead does: an SVG asked twice as large holds the same sign in the same units', () => {
    const numbers = (signs: Element[]) => signs.map((sign) => [...sign.querySelectorAll('path')].map((path) => path.getAttribute('d')))
    expect(numbers(signsInSvg(one(), { scale: 2 }))).toEqual(numbers(signsInSvg(one())))
  })

  it('is as faint as its connector', async () => {
    const doc = withEdge(one(), 'loop', (edge) => ({ ...edge, style: { ...edge.style, opacity: 0.4 } }))
    expect(signsInSvg(doc)[0].getAttribute('opacity')).toBe('0.4')
    const paper = (await slideObjects(doc)).find((object) => object.name === `Tests to Tests (${LOOP_LOGICS.while.words})`)
    expect(paper?.xml).toContain('<a:alpha val="40000"/>')
  })

  it('stands whole on a page with no room round the drawing', () => {
    const doc = one()
    const { bounds } = buildFlatDiagram(doc, { padding: 0 })
    const paper = boxOf(signOf(doc, 'loop', { padding: 0 }), 'paper')
    expect(paper.minX).toBeGreaterThanOrEqual(bounds.x)
    expect(paper.minY).toBeGreaterThanOrEqual(bounds.y)
    expect(paper.maxX).toBeLessThanOrEqual(bounds.x + bounds.width)
    expect(paper.maxY).toBeLessThanOrEqual(bounds.y + bounds.height)
  })

  it('two loops on one shape that each say a logic wear two signs, each on its own line', async () => {
    const doc = basic([
      { id: 'east', on: 'tests', side: 'e', logic: 'while' },
      { id: 'west', on: 'tests', side: 'w', logic: 'recursive' },
    ])
    const signs = signsInSvg(doc)
    expect(signs.map((sign) => [sign.getAttribute('data-sign-for'), sign.getAttribute('data-loop-sign')])).toEqual([
      ['east', 'while'],
      ['west', 'recursive'],
    ])
    expect(signOf(doc, 'east').x).toBeCloseTo(onStage(doc, 'east').x, 6)
    expect(signOf(doc, 'west').x).toBeCloseTo(onStage(doc, 'west').x, 6)
    expect(signOf(doc, 'east').x).toBeGreaterThan(signOf(doc, 'west').x)
    const named = (await slideObjects(doc)).map((object) => object.name)
    expect(named.filter((name) => name === `Tests to Tests (${LOOP_LOGICS.while.words})`)).toHaveLength(1)
    expect(named.filter((name) => name === `Tests to Tests (${LOOP_LOGICS.recursive.words})`)).toHaveLength(1)
    const [both, none] = [await paintedInPdf(doc), await paintedInPdf(nothingSaid(doc))]
    expect([both.filled - none.filled, both.stroked - none.stroked]).toEqual([2, 4])
  })

  it('a loop that a large drawing cuts into stretches wears its sign once: on the part whose frame it stands in', () => {
    const doc = createDocument('Far apart')
    const layer = doc.layers[0].id
    doc.nodes.tests = createNode({ id: 'tests', layerId: layer, label: 'Tests' })
    doc.nodes.far = createNode({ id: 'far', layerId: layer, x: 4000, label: 'Far' })
    // The loop swings out to a bend point beside "Far", which stands on another page of a deck.
    doc.edges.wide = { ...createEdge({ id: 'wide', source: 'tests', target: 'tests', waypoints: [{ x: 3900, z: -60 }] }), logic: 'while' }
    const parts = readableParts(buildFlatDiagram(doc), { width: 12.4, height: 6.15 }, 6 / (15 * 72))
    const stretches = parts.map((part) => part.layers.flatMap((each) => each.connectors))
    expect(stretches.map((part) => part.length)).toEqual([2, 1])
    expect(stretches.map((part) => part.filter((stretch) => stretch.sign).length)).toEqual([0, 1])
    const { bounds } = parts[1]
    const sign = stretches[1][0].sign as FlatSign
    expect(sign.x).toBeGreaterThan(bounds.x)
    expect(sign.x).toBeLessThan(bounds.x + bounds.width)
    expect(sign.x).toBeCloseTo(onStage(doc, 'wide').x, 6)
  })

  it('a loop on a zone, which a file can bring, wears its sign where the stage shows it', () => {
    const doc = createDocument('A zone')
    doc.nodes.zone = createNode({ id: 'zone', layerId: doc.layers[0].id, kind: 'zone', label: 'Checks' })
    doc.edges.round = { ...createEdge({ id: 'round', source: 'zone', target: 'zone' }), logic: 'while' }
    expect(signOf(doc, 'round').x).toBeCloseTo(onStage(doc, 'round').x, 6)
    expect(signOf(doc, 'round').y).toBeCloseTo(onStage(doc, 'round').y, 6)
    expect(signsInSvg(doc)).toHaveLength(1)
  })

  it('a loop that says nothing wears none, and neither does a line between two shapes, whatever it holds', async () => {
    const doc = withEdge(basic([{ id: 'quiet', on: 'tests' }]), 'onward', (edge) => ({ ...edge, logic: 'while' }))
    expect(connectorsOf(doc).map((connector) => Object.hasOwn(connector, 'sign'))).toEqual([false, false])
    expect(signsInSvg(doc)).toHaveLength(0)
    expect((await slideObjects(doc)).map((object) => object.name).filter((name) => name.includes('('))).toEqual(['Tests to Tests (end)'])
    const [here, bare] = [await paintedInPdf(doc), await paintedInPdf(nothingSaid(doc))]
    expect(here).toEqual(bare)
  })

  it('a loop whose word is none of the table’s wears none', () => {
    const doc = withEdge(basic([{ id: 'odd', on: 'tests' }]), 'odd', (edge) => ({ ...edge, logic: 'until' as LoopLogic }))
    expect(connectorOf(doc, 'odd').sign).toBeUndefined()
    expect(signsInSvg(doc)).toHaveLength(0)
  })
})
