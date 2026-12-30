import { inflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { nodeFootprint, sideAnchor } from '../geometry/outline'
import { FONT_NAME_AT_MOST } from '../model/deckFont'
import { createDocument, createEdge, createLayer, createNode, KINDS } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument, EdgeItem, NodeItem, ShapeKind } from '../model/types'
import { LIMITS } from '../model/validate'
import { nameOnStage } from '../scene/nodes/labelLayout'
import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { EVERY_KIND_OF_LETTER, fontsOfDeck, LEFT_BY_A_VALUE, NO_FONT_NAMES } from '../testing/deckFonts'
import { buildFlatDiagram } from './flat/build'
import { artworkDocument, nestedDocument, TURNS, turnedDocument } from './flat/testDiagrams'
import { writtenToTheLetter } from './flat/xml'
import { MONO_DECK_FACE } from './monoWords'
import { buildPptx, PPTX_MIME } from './pptx'
import { renderSvg } from './svg'
import type { PptxOptions } from './pptx'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4GBgYGJAQoAHxcCAk+Uzr4AAAAASUVORK5CYII='

interface Deck {
  blob: Blob
  zip: JSZip
  /** Slide XML in slide order. */
  slides: string[]
  notes: string[]
  /** For every slide, the slide number each of its relationships to another slide leads to, by relationship id. */
  jumps: Array<Map<string, number>>
}

async function deckOf(doc: ArchDocument, opts: PptxOptions = {}): Promise<Deck> {
  const blob = await buildPptx(doc, opts)
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const count = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).length
  const slides: string[] = []
  const notes: string[] = []
  const jumps: Array<Map<string, number>> = []
  for (let i = 1; i <= count; i++) {
    slides.push(await zip.file(`ppt/slides/slide${i}.xml`)!.async('string'))
    notes.push(await zip.file(`ppt/notesSlides/notesSlide${i}.xml`)!.async('string'))
    const rels = await zip.file(`ppt/slides/_rels/slide${i}.xml.rels`)!.async('string')
    jumps.push(new Map([...rels.matchAll(/<Relationship Id="(rId\d+)" Type="[^"]*\/relationships\/slide" Target="slide(\d+)\.xml"\/>/g)].map((m) => [m[1], Number(m[2])])))
  }
  return { blob, zip, slides, notes, jumps }
}

function sample(id: string): ArchDocument {
  const doc = loadSample(id)
  if (!doc) throw new Error(`No sample "${id}"`)
  return doc
}

function docWith(nodes: NodeItem[], edges: EdgeItem[] = [], doc = createDocument('Test')): ArchDocument {
  for (const n of nodes) doc.nodes[n.id] = n
  for (const e of edges) doc.edges[e.id] = e
  return doc
}

interface Obj {
  name: string
  xml: string
}

/** Every shape and picture on a slide, in drawing order. */
function objects(slide: string): Obj[] {
  return [...slide.matchAll(/<p:(sp|pic)>.*?<\/p:\1>/gs)].map((m) => ({ name: /<p:cNvPr id="\d+" name="([^"]*)"/.exec(m[0])?.[1] ?? '', xml: m[0] }))
}

const named = (slide: string, name: string): Obj => {
  const found = objects(slide).find((o) => o.name === name)
  if (!found) throw new Error(`No object named "${name}"`)
  return found
}
const texts = (xml: string): string[] => [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1])
const preset = (xml: string): string | null => /<a:prstGeom prst="([^"]+)"/.exec(xml)?.[1] ?? (xml.includes('<a:custGeom>') ? 'custGeom' : null)
const frame = (xml: string) => {
  const m = /<a:xfrm([^>]*)>\s*<a:off x="(-?\d+)" y="(-?\d+)"\/>\s*<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(xml)
  if (!m) throw new Error('No frame')
  return { attrs: m[1], x: Number(m[2]), y: Number(m[3]), cx: Number(m[4]), cy: Number(m[5]) }
}
const EMU = 914400
const SLIDE = { width: 13.333 * EMU, height: 7.5 * EMU }

function wellFormed(xml: string): void {
  // Tags must nest properly: a cheap structural check that catches unescaped text and broken output.
  const stack: string[] = []
  for (const m of xml.matchAll(/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>|<\?[^>]*\?>/g)) {
    if (!m[2]) continue
    if (m[1]) expect(stack.pop(), `closing ${m[2]}`).toBe(m[2])
    else if (!m[4]) stack.push(m[2])
  }
  expect(stack).toEqual([])
  expect(xml.replace(/<[^>]*>/g, '')).not.toMatch(/[<>]/)
}

describe('buildPptx(tiny)', () => {
  it('makes a two-slide 16:9 deck of native shapes', async () => {
    const doc = sample('tiny')
    const { blob, zip, slides, notes } = await deckOf(doc)
    expect(blob.type).toBe(PPTX_MIME)
    expect(blob.size).toBeGreaterThan(10_000)
    expect(slides).toHaveLength(2) // title + diagram: one layer needs no per-layer slides
    for (const xml of [...slides, ...notes]) wellFormed(xml)

    const presentation = await zip.file('ppt/presentation.xml')!.async('string')
    expect(presentation).toContain('<p:sldSz cx="12192000" cy="6858000"')
    expect(await zip.file('docProps/core.xml')!.async('string')).toContain('<dc:title>Tiny example</dc:title>')

    const [title, diagram] = slides
    expect(texts(title)).toEqual(['Tiny example', '1 layer, 3 shapes, 2 connectors.'])
    expect(objects(title).some((o) => o.xml.startsWith('<p:pic>'))).toBe(false)
    for (const slide of slides) expect(slide).toContain(`<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${doc.settings.background.slice(1).toUpperCase()}"/>`)

    expect(objects(diagram).map((o) => o.name)).toEqual(['Title', 'Client to Route', 'Route to Database', 'Client', 'Route', 'Database'])
    expect(texts(diagram)).toEqual(['Tiny example', 'Client', 'Route', 'Database'])
    expect(preset(named(diagram, 'Client').xml)).toBe('roundRect')
    expect(preset(named(diagram, 'Route').xml)).toBe('diamond')
    expect(preset(named(diagram, 'Database').xml)).toBe('can')
    expect(named(diagram, 'Client').xml).toContain('<a:solidFill><a:srgbClr val="45B6FF"/></a:solidFill>')
    expect(named(diagram, 'Client').xml).toContain('<a:srgbClr val="286A94"/>') // its outline
    expect(named(diagram, 'Client').xml).toMatch(/<a:rPr lang="en-US" sz="\d+" b="1" dirty="0"><a:solidFill><a:srgbClr val="16181D"\/>/)
    expect(named(diagram, 'Client').xml).toContain('typeface="Arial Narrow"')

    for (const name of ['Client to Route', 'Route to Database']) {
      const line = named(diagram, name).xml
      expect(preset(line)).toBe('line')
      expect(line).toContain('<a:tailEnd type="triangle"/>')
      expect(line).not.toContain('<a:headEnd')
      expect(line).toContain('<a:prstDash val="solid"/>')
      expect(line).toContain('<a:srgbClr val="F5F7FB"/>') // auto ink on the dark page
    }
  })

  it('scales the diagram uniformly into the slide, centred', async () => {
    const doc = sample('tiny')
    const { slides } = await deckOf(doc)
    const flat = buildFlatDiagram(doc)
    const client = frame(named(slides[1], 'Client').xml)
    const database = frame(named(slides[1], 'Database').xml)
    // one scale for both axes: a 160 x 80 box stays 2:1, a 120 x 120 can stays square
    expect(client.cx / client.cy).toBeCloseTo(2, 2)
    expect(database.cx / database.cy).toBeCloseTo(1, 2)
    const emuPerUnit = client.cx / 160
    expect(database.cx / 120).toBeCloseTo(emuPerUnit, -1)
    // the padded drawing is centred horizontally (this diagram is wide, so it fills the width)
    const left = client.x - (doc.nodes.n_a.position.x - 80 - flat.bounds.x) * emuPerUnit
    const right = left + flat.bounds.width * emuPerUnit
    expect(left).toBeGreaterThan(0)
    expect(right).toBeLessThan(SLIDE.width)
    expect(left + right).toBeCloseTo(SLIDE.width, -4)
    // text is scaled with the shapes: 15 units at this scale, in hundredths of a point
    const size = Number(/sz="(\d+)"/.exec(named(slides[1], 'Client').xml)?.[1])
    expect(size / 100).toBeCloseTo((15 * emuPerUnit) / 12700, 0)
  })

  it('writes the name of a layer into the speaker notes without the marks that no XML carries', async () => {
    const doc = structuredClone(sample('tiny'))
    doc.layers[0].name = `Ground${String.fromCodePoint(0x0, 0x1, 0x1b)} floor`
    const { notes } = await deckOf(doc)
    for (const xml of notes) wellFormed(xml)
    expect(notes.map((n) => texts(n).join('\n'))[1]).toContain('Ground floor: 3 shapes, 2 connectors.')
  })

  it('puts the layer list and the counts in the speaker notes of the diagram slide', async () => {
    const { notes } = await deckOf(sample('tiny'))
    const [, text] = notes.map((n) => texts(n).join('\n'))
    expect(text).toContain('Tiny example: 1 layer, 3 shapes, 2 connectors.')
    expect(text).toContain('Layer 1: 3 shapes, 2 connectors.')
  })
})

describe('buildPptx(kitchen)', () => {
  it('adds one slide per layer, top layer first', async () => {
    const doc = sample('kitchen')
    const { slides, notes } = await deckOf(doc)
    expect(slides).toHaveLength(4)
    for (const xml of slides) wellFormed(xml)
    expect(texts(slides[1])[0]).toBe('Kitchen sink')
    expect(texts(slides[2])[0]).toBe('Upper')
    expect(texts(slides[3])[0]).toBe('Shapes')
    expect(objects(slides[2])[0].name).toBe('Layer colour')

    const upperNames = Object.values(doc.nodes).filter((n) => n.layerId === 'l_upper').map((n) => n.label)
    const lowerNames = Object.values(doc.nodes).filter((n) => n.layerId !== 'l_upper').map((n) => n.label)
    for (const name of upperNames) {
      expect(texts(slides[2])).toContain(name)
      expect(texts(slides[3])).not.toContain(name)
      expect(texts(slides[1])).toContain(name)
    }
    for (const name of lowerNames) {
      expect(texts(slides[3])).toContain(name)
      expect(texts(slides[2])).not.toContain(name)
    }
    // a shape sits at the same place on its layer's slide as on the slide with everything
    expect(frame(named(slides[2], 'Upper layer').xml)).toEqual(frame(named(slides[1], 'Upper layer').xml))
    expect(frame(named(slides[3], 'Cylinder').xml)).toEqual(frame(named(slides[1], 'Cylinder').xml))

    const text = texts(notes[1]).join('\n')
    expect(text).toContain('Kitchen sink: 2 layers, 17 shapes, 13 connectors.')
    expect(text.indexOf('Upper: 3 shapes, 2 connectors.')).toBeLessThan(text.indexOf('Shapes: 14 shapes, 9 connectors.'))
    expect(text).toContain('2 connectors run between layers.')
    expect(texts(notes[2]).join(' ')).not.toContain('shapes') // only the diagram slide has notes
  })

  it('leaves the per-layer slides out when asked, under either option name', async () => {
    expect((await deckOf(sample('kitchen'), { perLayerSlides: false })).slides).toHaveLength(2)
    expect((await deckOf(sample('kitchen'), { perLayer: false })).slides).toHaveLength(2)
    expect((await deckOf(sample('kitchen'), { perLayerSlides: true, perLayer: false })).slides).toHaveLength(4)
  })

  it('draws every kind as an editable object carrying its own text', async () => {
    const doc = sample('kitchen')
    const { slides } = await deckOf(doc)
    const diagram = slides[1]
    const expectPreset = (name: string, prst: string) => expect(preset(named(diagram, name).xml), name).toBe(prst)
    expectPreset('Rounded box', 'roundRect')
    expectPreset('Box', 'rect')
    expectPreset('Diamond', 'diamond')
    expectPreset('Ellipse', 'ellipse')
    expectPreset('Hexagon', 'hexagon')
    expectPreset('Parallelogram', 'parallelogram')
    expectPreset('Cylinder', 'can')
    expectPreset('Pipe', 'can')
    expectPreset('Zone', 'roundRect')
    expectPreset('Cloud', 'custGeom')
    expectPreset('Sticky note', 'custGeom')
    expectPreset('Sticky note (fold)', 'custGeom')
    expectPreset('Person', 'custGeom')
    expectPreset('Person (head)', 'ellipse')
    expectPreset('Standing figure', 'custGeom')
    expectPreset('Standing figure (head)', 'ellipse')
    expectPreset('Text', 'rect')

    // labels live inside their shapes; captions are text boxes of their own
    for (const name of ['Rounded box', 'Box', 'Diamond', 'Ellipse', 'Hexagon', 'Parallelogram', 'Cylinder', 'Pipe', 'Zone', 'Cloud', 'Sticky note', 'Text']) {
      expect(texts(named(diagram, name).xml), name).toEqual([name])
    }
    expect(texts(named(diagram, 'Person').xml)).toEqual([])
    expect(texts(named(diagram, 'Person (caption)').xml)).toEqual(['Person'])
    expect(named(diagram, 'Person (caption)').xml).toContain('txBox="1"')
    expect(named(diagram, 'Text').xml).toContain('<a:noFill/>')

    // every label of the document is on the slide exactly as typed
    for (const node of Object.values(doc.nodes)) expect(texts(diagram)).toContain(node.label)
    // every object has a name of its own for the selection pane
    expect(objects(diagram).every((o) => o.name.length > 0)).toBe(true)
    const ids = [...diagram.matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => m[1])
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('uses only presets every presentation program draws', async () => {
    const { slides } = await deckOf(sample('kitchen'))
    const used = new Set(slides.flatMap((s) => [...s.matchAll(/prst="([^"]+)"/g)].map((m) => m[1])))
    for (const prst of used) expect(['rect', 'roundRect', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'can', 'line']).toContain(prst)
  })

  it('shapes zones, pipes and turned shapes the way the document has them', async () => {
    const { slides } = await deckOf(sample('kitchen'))
    const diagram = slides[1]
    const zone = named(diagram, 'Zone').xml
    expect(zone).toContain('<a:alpha val="16000"/>') // 16% opaque
    expect(zone).toContain('<a:ln') // outlined with a solid line, as on the stage
    expect(zone).not.toContain('<a:prstDash val="dash"/>')
    expect(zone).toContain('anchor="t"')
    expect(zone).toContain('<a:pPr algn="l"')
    // Under it the wall seen from above: one freeform with a hole, in the zone's colour at the wall's strength.
    const wall = named(diagram, 'Zone (wall)').xml
    expect(wall).toContain('<a:alpha val="38000"/>')
    expect(wall.match(/<a:close ?\/>/g)).toHaveLength(2)
    const drawn = objects(diagram).map((object) => object.name)
    expect(drawn.indexOf('Zone (wall)')).toBeLessThan(drawn.indexOf('Zone'))

    const pipe = named(diagram, 'Pipe').xml
    expect(frame(pipe).attrs).toContain('rot="5400000"') // a can turned a quarter turn
    expect(frame(pipe).cy / frame(pipe).cx).toBeCloseTo(190 / 64, 1)
    expect(pipe).toContain('vert="vert270"') // … with its text turned back

    expect(frame(named(diagram, 'Lifted').xml).attrs).toContain('rot="1200000"') // 20 degrees
    // a preset's adjust value is a fraction of its frame in hundred-thousandths, as the rounding of the frame leaves it
    const adjust = (name: string) => Number(/<a:gd name="adj" fmla="val (\d+)"\/>/.exec(named(diagram, name).xml)?.[1])
    expect(adjust('Hexagon') / 37500).toBeCloseTo(1, 2) // corners inset by a quarter of the width
    expect(adjust('Parallelogram') / 40000).toBeCloseTo(1, 2)
    expect(adjust('Cylinder') / 25000).toBeCloseTo(1, 2)
  })

  it('gives connectors their colour, width, dash and line ends', async () => {
    const { slides } = await deckOf(sample('kitchen'))
    const diagram = slides[1]
    const pieces = (name: string) => objects(diagram).filter((o) => o.name === name || o.name.startsWith(`${name} (`))
    const all = (name: string) => pieces(name).map((o) => o.xml).join('')

    const dashed = all('Box to Diamond')
    expect(dashed).toContain('<a:srgbClr val="2F5FD0"/>')
    expect(dashed).toContain('<a:prstDash val="dash"/>')
    expect(dashed).toContain('<a:tailEnd type="triangle"/>')

    const dotted = all('Diamond to Ellipse')
    expect(dotted).toContain('<a:srgbClr val="E5383B"/>')
    expect(dotted).toContain('<a:prstDash val="sysDot"/>')

    const both = all('Ellipse to Hexagon')
    expect(both).toContain('<a:headEnd type="triangle"/>')
    expect(both).toContain('<a:tailEnd type="triangle"/>')

    const dot = all('Cloud to Cylinder')
    expect(dot).toContain('<a:tailEnd type="oval"/>')
    const thick = Number(/<a:ln w="(\d+)">/.exec(dot)?.[1])
    const normal = Number(/<a:ln w="(\d+)">/.exec(dashed)?.[1])
    expect(thick / normal).toBeCloseTo(4 / 2.5, 1)

    const plain = all('Person to Standing figure')
    expect(plain).not.toContain('Arrow') // no line ends at all
    expect(plain).not.toContain('<a:tailEnd')
    expect(plain).not.toContain('<a:headEnd')

    // labels are small text boxes with a plate in the page colour
    const label = named(diagram, 'Label: dashed').xml
    expect(texts(label)).toEqual(['dashed'])
    expect(label).toContain('<a:srgbClr val="0F2440"><a:alpha val="90000"/></a:srgbClr>')
    expect(label).toContain('wrap="none"')
    // the connector between two shapes stacked on different layers is a short line that ends at its label and the name of the layer below
    expect(texts(named(diagram, 'Label: riser').xml)).toEqual(['riser', 'Shapes'])
  })
})

describe('a connector into a layer that is not on the slide', () => {
  it('is drawn from the shape on the slide as lines that grow more see-through, with its arrowhead at the end of them', async () => {
    const doc = createDocument('Layers')
    const upper = createLayer('Upper', 1, 'l_upper')
    upper.visible = false
    doc.layers.push(upper)
    docWith([createNode({ id: 'a', layerId: doc.layers[0].id, x: 0, label: 'A' }), createNode({ id: 'c', layerId: upper.id, x: 700, label: 'C' })], [createEdge({ id: 'ac', source: 'a', target: 'c' })], doc)
    const { slides } = await deckOf(doc)
    const lines = objects(slides[1]).filter((o) => o.name.startsWith('A to C ('))
    const pieces = lines.filter((o) => /\(\d of \d\)$/.test(o.name))
    expect(pieces.length).toBeGreaterThan(2)
    // The first is whole; the alpha of the line falls from piece to piece.
    const alpha = (xml: string) => Number(/<a:alpha val="(\d+)"\/>/.exec(xml)?.[1] ?? 100000)
    const strengths = pieces.map((o) => alpha(o.xml))
    expect(strengths[0]).toBe(100000)
    for (let k = 1; k < strengths.length; k++) expect(strengths[k]).toBeLessThanOrEqual(strengths[k - 1])
    expect(strengths[strengths.length - 1]).toBeLessThan(20000)
    // The arrowhead that belongs at the shape that is not drawn: a native line end, at 0.6.
    const head = lines.find((o) => o.name === 'A to C (head)')
    expect(head?.xml).toContain('<a:tailEnd type="triangle"/>')
    expect(alpha(head!.xml)).toBe(60000)
    expect(pieces.every((o) => !o.xml.includes('<a:tailEnd'))).toBe(true)
    // The shape itself is not on the slide.
    expect(objects(slides[1]).some((o) => o.name === 'C')).toBe(false)
  })
})

describe('connector geometry', () => {
  const layerOf = (doc: ArchDocument) => doc.layers[0].id

  async function straight(from: [number, number], to: [number, number], style: EdgeItem['style'] | Record<string, unknown> = {}) {
    const doc = createDocument('Lines')
    docWith(
      [
        createNode({ id: 'a', layerId: layerOf(doc), kind: 'ellipse', x: from[0], z: from[1], label: 'A', size: { width: 60, depth: 60 } }),
        createNode({ id: 'b', layerId: layerOf(doc), kind: 'ellipse', x: to[0], z: to[1], label: 'B', size: { width: 60, depth: 60 } }),
      ],
      [createEdge({ id: 'e', source: 'a', target: 'b', routing: 'straight', style: style as Partial<EdgeItem['style']> })],
      doc,
    )
    const { slides } = await deckOf(doc)
    return { slide: slides[1], line: named(slides[1], 'A to B').xml }
  }

  it('flips a line so that it starts at the source and ends at the target', async () => {
    const downRight = await straight([0, 0], [400, 300])
    expect(preset(downRight.line)).toBe('line')
    expect(frame(downRight.line).attrs).toBe('')

    const upLeft = await straight([400, 300], [0, 0])
    expect(frame(upLeft.line).attrs).toContain('flipH="1"')
    expect(frame(upLeft.line).attrs).toContain('flipV="1"')
    expect(upLeft.line).toContain('<a:tailEnd type="triangle"/>')

    const upRight = await straight([0, 300], [400, 0])
    expect(frame(upRight.line).attrs).not.toContain('flipH')
    expect(frame(upRight.line).attrs).toContain('flipV="1"')

    const left = await straight([400, 0], [0, 0])
    expect(frame(left.line).attrs).toContain('flipH="1"')
    expect(frame(left.line).attrs).not.toContain('flipV')
    expect(frame(left.line).cy).toBe(0) // a level line has no height
  })

  it('ends a line on the outlines of the two shapes', async () => {
    const { slide, line } = await straight([0, 0], [400, 0])
    const a = frame(named(slide, 'A').xml)
    const b = frame(named(slide, 'B').xml)
    const l = frame(line)
    expect(l.x).toBeCloseTo(a.x + a.cx, -3) // starts at A's right edge
    expect(l.x + l.cx).toBeCloseTo(b.x, -3) // ends at B's left edge
    expect(l.y).toBeCloseTo(a.y + a.cy / 2, -3)
  })

  it('puts each line end on its own end', async () => {
    const { line } = await straight([0, 0], [400, 0], { arrowStart: 'dot', arrowEnd: 'none', opacity: 0.5 })
    expect(line).toContain('<a:headEnd type="oval"/>')
    expect(line).not.toContain('<a:tailEnd')
    expect(line).toContain('<a:alpha val="50000"/>')
  })

  it('draws a bent connector as one freeform body with a line for each arrowhead', async () => {
    const doc = createDocument('Bent')
    docWith(
      [createNode({ id: 'a', layerId: layerOf(doc), kind: 'box', x: 0, z: 0, label: 'A' }), createNode({ id: 'b', layerId: layerOf(doc), kind: 'box', x: 500, z: 400, label: 'B' })],
      [createEdge({ id: 'e', source: 'a', target: 'b', routing: 'orthogonal', sourceSide: 'e', targetSide: 'n', style: { arrowStart: 'arrow', dash: 'dashed' } })],
      doc,
    )
    const { slides } = await deckOf(doc)
    const parts = objects(slides[1]).filter((o) => o.name.startsWith('A to B'))
    expect(parts.map((o) => o.name)).toEqual(['A to B (start)', 'A to B', 'A to B (end)'])
    const [start, body, end] = parts.map((o) => o.xml)
    expect(preset(body)).toBe('custGeom')
    expect(body).toContain('<a:noFill/>')
    expect(body).not.toContain('<a:tailEnd')
    expect(body).not.toContain('<a:headEnd')
    expect(body).toContain('<a:prstDash val="dash"/>')
    expect(body).toContain('<a:moveTo>')
    expect(body).not.toContain('<a:close')
    expect(preset(start)).toBe('line')
    expect(start).toContain('<a:headEnd type="triangle"/>')
    expect(start).not.toContain('<a:tailEnd')
    expect(preset(end)).toBe('line')
    expect(end).toContain('<a:tailEnd type="triangle"/>')
    // the pieces join up: the body starts where the start piece ends and the end piece runs down into B
    const s = frame(start)
    const b = frame(body)
    const e = frame(end)
    expect(s.x + s.cx).toBeCloseTo(b.x, -3)
    expect(e.cx).toBeLessThan(2000) // vertical
    expect(e.y).toBeCloseTo(b.y + b.cy, -3)
  })
})

describe('buildPptx options', () => {
  it('shows the picture of the 3D view large on the title slide', async () => {
    const { zip, slides } = await deckOf(sample('tiny'), { heroImage: { dataUrl: PNG, width: 1600, height: 900 } })
    const picture = objects(slides[0]).find((o) => o.xml.startsWith('<p:pic>'))
    expect(picture?.name).toBe('3D view')
    const f = frame(picture!.xml)
    expect(f.cx / f.cy).toBeCloseTo(16 / 9, 2)
    expect(f.cx).toBeGreaterThan(SLIDE.width * 0.6)
    expect(f.x + f.cx / 2).toBeCloseTo(SLIDE.width / 2, -4)
    expect(f.y + f.cy).toBeLessThan(SLIDE.height)
    const media = Object.keys(zip.files).filter((f2) => f2.startsWith('ppt/media/') && f2.endsWith('.png'))
    expect(media).toHaveLength(1)
    expect((await zip.file(media[0])!.async('uint8array')).length).toBeGreaterThan(50)
    expect(texts(slides[0])[0]).toBe('Tiny example')
    expect(picture?.xml).toContain('descr="Tiny example, 3D view"')
    // a picture of the 2D view is not called a 3D view
    const flatView = await deckOf(sample('tiny'), { heroImage: { dataUrl: PNG, width: 1600, height: 900, view: '2d' } })
    const plain = objects(flatView.slides[0]).find((o) => o.xml.startsWith('<p:pic>'))
    expect(plain?.name).toBe('Picture of the view')
    expect(plain?.xml).toContain('descr="Tiny example, picture of the view"')
  })

  it('ignores a hero image that is not a picture', async () => {
    const { slides } = await deckOf(sample('tiny'), { heroImage: { dataUrl: 'nonsense', width: 10, height: 10 } })
    expect(objects(slides[0]).some((o) => o.xml.startsWith('<p:pic>'))).toBe(false)
  })

  it('recolours the deck and its auto inks for another background', async () => {
    const doc = sample('tiny')
    const light = await deckOf(doc, { background: 'light' })
    for (const slide of light.slides) expect(slide).toContain('<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/>')
    expect(named(light.slides[1], 'Client to Route').xml).toContain('<a:srgbClr val="16181D"/>')
    expect(named(light.slides[1], 'Title').xml).toContain('<a:srgbClr val="16181D"/>')

    const dark = await deckOf(doc, { background: 'dark' })
    expect(dark.slides[1]).toContain('<p:bg><p:bgPr><a:solidFill><a:srgbClr val="0F2440"/>')

    const custom = await deckOf(doc, { background: '#fafafa' })
    expect(custom.slides[1]).toContain('<a:srgbClr val="FAFAFA"/>')
    // a deck cannot be transparent: it becomes white, which is what the inks assume
    const clear = await deckOf(doc, { background: 'transparent' })
    expect(clear.slides[1]).toContain('<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/>')
  })

  it('takes a title and a font', async () => {
    const { zip, slides } = await deckOf(sample('tiny'), { title: 'Q3 <review> & plan', fontFace: 'Calibri' })
    expect(texts(slides[0])[0]).toBe('Q3 &lt;review&gt; &amp; plan')
    expect(texts(slides[1])[0]).toBe('Q3 &lt;review&gt; &amp; plan')
    expect(slides[1]).toContain('typeface="Calibri"')
    expect(slides[1]).not.toContain('Arial Narrow')
    expect(await zip.file('docProps/core.xml')!.async('string')).toContain('Q3 &lt;review&gt; &amp; plan')
  })

  it('is set in the font of the brand that the drawing wears, where nobody asks for another', async () => {
    const drawing = sample('tiny')
    const branded = { ...drawing, settings: { ...drawing.settings, brand: { name: 'Crumb & Kettle', font: { name: 'Kettle Sans' } } } }
    expect(new Set((await fontsOfDeck(await buildPptx(branded))).runs)).toEqual(new Set(['Kettle Sans']))
    expect(new Set((await fontsOfDeck(await buildPptx(branded, { fontFace: 'Calibri' }))).runs)).toEqual(new Set(['Calibri']))
  })

  it('writes a font name to the letter, without the blanks at its ends, in every run of text and in the theme', async () => {
    for (const name of [EVERY_KIND_OF_LETTER, 'a'.repeat(FONT_NAME_AT_MOST)]) {
      expect(writtenToTheLetter(name)).toBe(true)
      const deck = await fontsOfDeck(await buildPptx(sample('tiny'), { fontFace: ` ${name} ` }))
      expect(new Set(deck.runs)).toEqual(new Set([name]))
      expect(deck.theme).toEqual([name, name])
    }
  })

  it.each(NO_FONT_NAMES)('is set in Arial Narrow where the font asked for is %s, and holds nothing of it', async (_what, value) => {
    const usual = await fontsOfDeck(await buildPptx(sample('tiny')))
    const deck = await fontsOfDeck(await buildPptx(sample('tiny'), { fontFace: value as string }))
    expect(deck.runs).toEqual(usual.runs)
    expect(deck.theme).toEqual(['Arial Narrow', 'Arial Narrow'])
    expect(deck.whole).not.toContain(LEFT_BY_A_VALUE)
  })

  it('includes only the chosen layers', async () => {
    const { slides } = await deckOf(sample('kitchen'), { layerIds: ['l_upper'] })
    expect(slides).toHaveLength(2)
    expect(texts(slides[1])).toEqual(['Kitchen sink', 'Directly above', 'Upper layer', 'Lifted'])
  })
})

describe('a deck without its titles (slideTitles: false)', () => {
  /** The objects of a deck that are no part of a drawing and no way back: what the option leaves out. */
  const TITLES = ['Title', 'Summary', 'Accent', 'Layer colour']
  const bare = (doc: ArchDocument, opts: PptxOptions = {}) => deckOf(doc, { ...opts, slideTitles: false })
  /** What a slide draws but for its titles: each object by its name, its frame and its text. */
  const drawn = (slide: string) => objects(slide).filter((o) => !TITLES.includes(o.name)).map((o) => ({ name: o.name, frame: frame(o.xml), texts: texts(o.xml) }))
  /** The slide that each linked object of a slide leads to, counted from `first`. */
  const leads = (deck: Deck, slide: number, first: number) =>
    objects(deck.slides[slide]).flatMap((o) => {
      const link = /<a:hlinkClick r:id="(rId\d+)"/.exec(o.xml)?.[1]
      return link ? [[o.name, (deck.jumps[slide].get(link) as number) - first]] : []
    })
  /** A drawing with diagrams inside whose main diagram is too large for one slide: it is shown whole and then in two parts. */
  const inParts = (): ArchDocument => {
    const doc = nestedDocument()
    doc.nodes.billing.position.x = 5200
    return doc
  }

  it('is one slide of a small diagram, which holds the objects of the drawing alone, each by the label of its shape', async () => {
    const { slides } = await bare(sample('tiny'))
    expect(slides).toHaveLength(1)
    expect(objects(slides[0]).map((o) => o.name)).toEqual(['Client to Route', 'Route to Database', 'Client', 'Route', 'Database'])
    expect(texts(slides[0])).toEqual(['Client', 'Route', 'Database'])
  })

  it('has no title, summary, accent or layer colour on any slide, with layers and with diagrams inside', async () => {
    for (const doc of [sample('kitchen'), nestedDocument()]) {
      const { slides } = await bare(doc)
      expect(slides.length).toBeGreaterThan(2)
      for (const slide of slides) expect(objects(slide).filter((o) => TITLES.includes(o.name))).toEqual([])
    }
  })

  it.each([
    ['layers', () => sample('kitchen')],
    ['diagrams inside', nestedDocument],
    ['a diagram shown in parts', inParts],
  ])('moves nothing of a drawing with %s: each slide is the next slide of the deck with titles, object for object', async (_what, doc) => {
    const [without, titled] = [await bare(doc()), await deckOf(doc())]
    expect(without.slides).toHaveLength(titled.slides.length - 1)
    without.slides.forEach((slide, k) => expect(drawn(slide), `slide ${k + 1}`).toEqual(drawn(titled.slides[k + 1])))
  })

  it.each([
    ['diagrams inside', nestedDocument],
    ['a diagram shown in parts', inParts],
  ])('leads every link of a drawing with %s where it led: into a diagram inside, and back to the slide that shows its shape', async (_what, doc) => {
    const [without, titled] = [await bare(doc()), await deckOf(doc())]
    const led = without.slides.map((_slide, k) => leads(without, k, 1))
    expect(led.flat().length).toBeGreaterThan(6)
    expect(led).toEqual(without.slides.map((_slide, k) => leads(titled, k + 1, 2)))
    expect(led.flat().map(([name]) => name)).toEqual(expect.arrayContaining(['Orders', 'Back', 'Back (arrow)']))
    for (const [, slide] of led.flat()) expect(slide).toBeGreaterThanOrEqual(0)
  })

  it('keeps the speaker notes of each diagram and the title in the properties of the file', async () => {
    const [without, titled] = [await bare(nestedDocument()), await deckOf(nestedDocument())]
    /** The words of the notes of a slide, without the number of the slide. */
    const said = (note: string) => texts(note).filter((words) => !/^\d*$/.test(words))
    expect(without.notes.map(said)).toEqual(titled.notes.slice(1).map(said))
    expect(texts(without.notes[0]).join('\n')).toContain('Shop: 2 layers, 3 shapes, 2 connectors')
    const properties = (deck: Deck) => deck.zip.file('docProps/core.xml')!.async('string')
    expect(await properties(without)).toContain('<dc:title>Shop</dc:title>')
    expect(await properties(await bare(nestedDocument(), { title: 'Q3 review' }))).toContain('<dc:title>Q3 review</dc:title>')
  })

  it('with the slides of the layers and the diagrams inside left out as well, is the slide of the whole diagram, followed by its parts only where it is too large for one', async () => {
    const alone = { perLayer: false, includeSubDiagrams: false }
    expect((await bare(nestedDocument(), alone)).slides).toHaveLength(1)
    expect((await bare(inParts(), alone)).slides).toHaveLength(3)
    expect((await bare(sample('kitchen'), { perLayer: false })).slides).toHaveLength(1)
  })

  it('draws no picture of the view, where it is handed one', async () => {
    const { zip, slides } = await bare(sample('tiny'), { heroImage: { dataUrl: PNG, width: 1600, height: 900 } })
    expect(slides).toHaveLength(1)
    expect(objects(slides[0]).some((o) => o.xml.startsWith('<p:pic>'))).toBe(false)
    expect(Object.keys(zip.files).filter((file) => file.startsWith('ppt/media/') && file.endsWith('.png'))).toEqual([])
  })

  it('is the deck of no options where the option is true: the same slides and notes, text for text', async () => {
    for (const doc of [() => sample('kitchen'), nestedDocument]) {
      const [asked, usual] = [await deckOf(doc(), { slideTitles: true }), await deckOf(doc())]
      expect(asked.slides).toEqual(usual.slides)
      expect(asked.notes).toEqual(usual.notes)
    }
    expect(texts((await deckOf(sample('tiny'), { slideTitles: true })).slides[0])).toEqual(['Tiny example', '1 layer, 3 shapes, 2 connectors.'])
  })
})

describe('awkward documents', () => {
  it('survives an empty document', async () => {
    const { slides } = await deckOf(createDocument('Empty'))
    expect(slides).toHaveLength(2)
    expect(texts(slides[0])).toEqual(['Empty', '1 layer, 0 shapes, 0 connectors.'])
    expect(objects(slides[1]).map((o) => o.name)).toEqual(['Title'])
  })

  it('escapes labels and keeps their line breaks as paragraphs', async () => {
    const doc = createDocument('Escapes')
    docWith([createNode({ id: 'a', layerId: doc.layers[0].id, label: 'R&D <team>\n"second" line \u0001' })], [], doc)
    const { slides } = await deckOf(doc)
    wellFormed(slides[1])
    // the object is named after the whole label, on one line, escaped once
    const shape = named(slides[1], 'R&amp;D &lt;team&gt; &quot;second&quot; line').xml
    expect(texts(shape)).toEqual(['R&amp;D &lt;team&gt;', '&quot;second&quot; line'])
    expect(shape.match(/<a:p>/g)).toHaveLength(2)
  })

  it('places pictures as pictures on their card, fitted, with a caption', async () => {
    const doc = createDocument('Picture')
    // the picture is 2 by 2; its shape is twice as wide as it is deep, and turned
    docWith([createNode({ id: 'i', layerId: doc.layers[0].id, kind: 'image', label: 'Logo', imageSrc: PNG, size: { width: 200, depth: 100, height: 4 }, rotation: 15 })], [], doc)
    const { zip, slides } = await deckOf(doc)
    const picture = named(slides[1], 'Logo')
    expect(picture.xml.startsWith('<p:pic>')).toBe(true)
    expect(frame(picture.xml).attrs).toContain('rot="900000"')
    // square, as the picture is: never stretched over its shape
    expect(frame(picture.xml).cx / frame(picture.xml).cy).toBeCloseTo(1, 3)
    // the card under it has the shape's size, fill and turn, and comes first
    const card = named(slides[1], 'Logo (card)')
    expect(preset(card.xml)).toBe('roundRect')
    expect(card.xml).toContain(`<a:srgbClr val="${doc.nodes.i.style.fill.slice(1).toUpperCase()}"`)
    expect(frame(card.xml).attrs).toContain('rot="900000"')
    expect(frame(card.xml).cx / frame(card.xml).cy).toBeCloseTo(2, 2)
    expect(frame(picture.xml).cy / frame(card.xml).cy).toBeCloseTo(97.04 / 100, 3)
    const centre = (xml: string) => [frame(xml).x + frame(xml).cx / 2, frame(xml).y + frame(xml).cy / 2]
    expect(Math.abs(centre(picture.xml)[0] - centre(card.xml)[0])).toBeLessThan(2000)
    expect(Math.abs(centre(picture.xml)[1] - centre(card.xml)[1])).toBeLessThan(2000)
    expect(slides[1].indexOf('name="Logo (card)"')).toBeLessThan(slides[1].indexOf('name="Logo"'))
    expect(texts(named(slides[1], 'Logo (caption)').xml)).toEqual(['Logo'])
    expect(Object.keys(zip.files).some((f) => /^ppt\/media\/.*\.png$/.test(f))).toBe(true)
  })

  it('keeps the place of a picture it cannot show', async () => {
    const doc = createDocument('Picture')
    const webp = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=='
    docWith([createNode({ id: 'i', layerId: doc.layers[0].id, kind: 'image', label: '', imageSrc: webp })], [], doc)
    const { zip, slides } = await deckOf(doc)
    // its card alone, under the shape's own name
    expect(preset(named(slides[1], 'Image').xml)).toBe('roundRect')
    expect(slides[1]).not.toContain('<p:pic>')
    expect(Object.keys(zip.files).some((f) => f.endsWith('.webp'))).toBe(false)
  })

  it('keeps a turned can and a turned standing figure upright, with their names level: the can carries its name itself, the figure has its caption under it', async () => {
    const doc = createDocument('Turned')
    const layerId = doc.layers[0].id
    docWith(
      [
        createNode({ id: 'can', layerId, kind: 'cylinder', x: 0, z: 0, label: 'Database', rotation: 45 }),
        createNode({ id: 'user', layerId, kind: 'actor', x: 400, z: 0, label: 'User', rotation: 45 }),
        createNode({ id: 'plain', layerId, kind: 'cylinder', x: 800, z: 0, label: 'Plain' }),
        createNode({ id: 'long', layerId, kind: 'cylinder', x: 1200, z: 0, label: 'Long', rotation: 90, size: { width: 240, depth: 100 } }),
      ],
      [],
      doc,
    )
    const { slides } = await deckOf(doc)
    wellFormed(slides[1])
    // a can that is longer than deep, turned a quarter turn, stands in the room its shape takes on the stage:
    // 100 wide and 240 deep, where the plain one beside it is 120 by 120
    const long = frame(named(slides[1], 'Long').xml)
    const plain = frame(named(slides[1], 'Plain').xml)
    expect(preset(named(slides[1], 'Long').xml)).toBe('can')
    expect(long.attrs).not.toContain('rot=')
    expect(long.cx / plain.cx).toBeCloseTo(100 / 120, 2)
    expect(long.cy / plain.cy).toBeCloseTo(240 / 120, 2)
    expect(texts(named(slides[1], 'Long').xml)).toEqual(['Long'])
    // the can stands and carries its name itself, level, as a can that is not turned does
    for (const name of ['Database', 'Plain']) {
      const can = named(slides[1], name)
      expect(preset(can.xml), name).toBe('can')
      expect(frame(can.xml).attrs, name).not.toContain('rot=')
      expect(texts(can.xml), name).toEqual([name])
    }
    expect(objects(slides[1]).filter((o) => o.name.endsWith('(label)'))).toEqual([])
    // the figure stands, and so does its caption
    const figure = objects(slides[1]).filter((o) => o.name === 'User' || o.name.startsWith('User ('))
    expect(figure.map((o) => o.name)).toContain('User (caption)')
    for (const o of figure) expect(frame(o.xml).attrs, o.name).not.toContain('rot=')
  })

  it('handles a hundred shapes on several layers', async () => {
    const doc = createDocument('Big')
    const layers = [doc.layers[0], createLayer('Two', 1), createLayer('Three', 2)]
    doc.layers.push(layers[1], layers[2])
    const nodes: NodeItem[] = []
    const edges: EdgeItem[] = []
    for (let i = 0; i < 100; i++) {
      nodes.push(createNode({ id: `n${i}`, layerId: layers[i % 3].id, x: (i % 10) * 220, z: Math.floor(i / 10) * 140, label: `Service ${i}` }))
      if (i > 0) edges.push(createEdge({ id: `e${i}`, source: `n${i - 1}`, target: `n${i}` }))
    }
    docWith(nodes, edges, doc)
    const { slides } = await deckOf(doc)
    // 2200 by 1400 units is too much for one readable slide: the diagram and each layer are shown whole, as the
    // overview, and then in two parts
    expect(slides.map((s) => texts(s)[0])).toEqual([
      'Big',
      'Big',
      'Big (part 1 of 2)',
      'Big (part 2 of 2)',
      'Three',
      'Three (part 1 of 2)',
      'Three (part 2 of 2)',
      'Two',
      'Two (part 1 of 2)',
      'Two (part 2 of 2)',
      'Layer 1',
      'Layer 1 (part 1 of 2)',
      'Layer 1 (part 2 of 2)',
    ])
    // the overview shows every shape, and every shape is on exactly one part
    expect(texts(slides[1]).filter((t) => t.startsWith('Service '))).toHaveLength(100)
    const names = [...texts(slides[2]), ...texts(slides[3])].filter((t) => t.startsWith('Service '))
    expect(names).toHaveLength(100)
    expect(new Set(names).size).toBe(100)
    for (const slide of slides) wellFormed(slide)
  })
})

describe('diagrams inside shapes', () => {
  /** The slide a click on the object jumps to, or null when the object is not a link. */
  function jumpOf(deck: Deck, slide: number, name: string): number | null {
    // (a picture's properties carry its description as well as its name)
    const m = /<p:cNvPr id="\d+" name="[^"]*"[^>]*>\s*<a:hlinkClick r:id="(rId\d+)" tooltip="[^"]*" action="ppaction:\/\/hlinksldjump"\/>/.exec(named(deck.slides[slide - 1], name).xml)
    if (!m) return null
    const target = deck.jumps[slide - 1].get(m[1])
    if (!target) throw new Error(`"${name}" on slide ${slide} links through ${m[1]}, which leads to no slide`)
    return target
  }
  const tooltip = (xml: string) => /<a:hlinkClick [^>]*tooltip="([^"]*)"/.exec(xml)?.[1]

  it('adds a section for every diagram that can be reached, after the open one', async () => {
    const deck = await deckOf(nestedDocument())
    const { slides, notes } = deck
    for (const xml of [...slides, ...notes]) wellFormed(xml)
    expect(slides.map((s) => texts(s)[0])).toEqual([
      'Shop',
      'Shop',
      'Clients',
      'Services',
      'Inside: Service internals', // shared by Orders and Billing: once
      'Inside: Worker loop', // nested in it; its link back to "Service internals" adds nothing
      'Inside: Worker loop, Checks',
      'Inside: Worker loop, Steps',
    ])
    expect(texts(slides[0])).toEqual(['Shop', '2 layers, 3 shapes, 2 connectors, 2 diagrams inside.'])
    expect(texts(slides[4])).toEqual(['Inside: Service internals', 'Queue', 'Worker', 'Back to Shop'])
    expect(texts(notes[4]).join('\n')).toContain('Service internals: 1 layer, 2 shapes, 1 connector.')
    expect(texts(notes[5]).join('\n')).toContain('Worker loop: 2 layers, 2 shapes, 1 connector.')
    expect(objects(slides[6])[0].name).toBe('Layer colour')
  })

  it('makes every shape with a diagram inside a link to that diagram’s slide', async () => {
    const deck = await deckOf(nestedDocument())
    // on the slide with everything and on the slide of their layer, both shapes lead to the diagram they share
    for (const slide of [2, 4]) {
      expect(jumpOf(deck, slide, 'Orders')).toBe(5)
      expect(jumpOf(deck, slide, 'Billing')).toBe(5)
      expect(tooltip(named(deck.slides[slide - 1], 'Orders').xml)).toBe('Inside: Service internals')
    }
    expect(jumpOf(deck, 2, 'Shopper')).toBeNull()
    expect(jumpOf(deck, 2, 'Orders to Billing (before the label)')).toBeNull()
    expect(jumpOf(deck, 5, 'Worker')).toBe(6)
    expect(jumpOf(deck, 5, 'Queue')).toBeNull()
    expect(jumpOf(deck, 6, 'Handle')).toBe(5) // back up to the diagram it is nested in
    expect(jumpOf(deck, 7, 'Handle')).toBe(5)

    deck.slides.forEach((slide, i) => {
      // every link on a slide leads to a slide of the deck
      for (const m of slide.matchAll(/<a:hlinkClick r:id="([^"]*)"/g)) expect(deck.jumps[i].get(m[1]), `slide ${i + 1} ${m[1]}`).toBeGreaterThan(0)
      // the object is the link; its text is left alone (no underline, no link colour)
      for (const run of slide.matchAll(/<a:rPr[^>]*>.*?<\/a:rPr>/gs)) expect(run[0]).not.toContain('hlinkClick')
      expect(slide).not.toContain(' u="sng"')
    })
    const orders = named(deck.slides[1], 'Orders').xml
    expect(texts(orders)).toEqual(['Orders'])
    expect(preset(orders)).toBe('roundRect')
  })

  it('marks those shapes at the top-right corner', async () => {
    const deck = await deckOf(nestedDocument())
    const slide = deck.slides[1]
    expect(objects(slide).map((o) => o.name)).toEqual([
      'Title',
      'Orders to Billing (before the label)',
      'Orders to Billing (after the label)',
      'Orders',
      'Orders (diagram inside)',
      'Orders (diagram inside), sheets',
      'Billing',
      'Billing (diagram inside)',
      'Billing (diagram inside), sheets',
      'Label: charge',
      'Shopper to Orders',
      'Shopper',
      'Shopper (head)',
      'Shopper (caption)',
    ])
    const plate = named(slide, 'Orders (diagram inside)').xml
    const sheets = named(slide, 'Orders (diagram inside), sheets').xml
    expect(preset(plate)).toBe('ellipse')
    expect(plate).toContain('<a:solidFill><a:srgbClr val="F5F7FB"/></a:solidFill>')
    expect(preset(sheets)).toBe('custGeom')
    expect(sheets).toContain('<a:solidFill><a:srgbClr val="0F2440"/></a:solidFill>')
    expect(sheets.match(/<a:moveTo>/g)).toHaveLength(1) // one outline: Keynote draws only the first of several
    expect(jumpOf(deck, 2, 'Orders (diagram inside)')).toBe(5)
    expect(jumpOf(deck, 2, 'Orders (diagram inside), sheets')).toBe(5)

    // a round plate, a quarter of the box's height across, centred just inside the box's top-right corner
    const box = frame(named(slide, 'Orders').xml)
    const mark = frame(plate)
    expect(mark.cx).toBe(mark.cy)
    expect(mark.cx / box.cy).toBeCloseTo(0.25, 2)
    const centre = { x: mark.x + mark.cx / 2, y: mark.y + mark.cy / 2 }
    expect(centre.x).toBeGreaterThan(box.x + box.cx - mark.cx / 2)
    expect(centre.x).toBeLessThan(box.x + box.cx)
    expect(centre.y).toBeGreaterThan(box.y)
    expect(centre.y).toBeLessThan(box.y + mark.cy / 2)
    // the sheets lie on the plate
    const glyph = frame(sheets)
    expect(glyph.x).toBeGreaterThan(mark.x)
    expect(glyph.x + glyph.cx).toBeLessThan(mark.x + mark.cx)
    expect(glyph.y).toBeGreaterThan(mark.y)
    expect(glyph.y + glyph.cy).toBeLessThan(mark.y + mark.cy)
  })

  it('gives every slide of a sub-diagram a way back to the diagram it was reached from', async () => {
    const deck = await deckOf(nestedDocument())
    const back = (slide: number) => objects(deck.slides[slide - 1]).filter((o) => o.name === 'Back' || o.name === 'Back (arrow)')
    for (const slide of [1, 2, 3, 4]) expect(back(slide)).toEqual([])
    expect(texts(named(deck.slides[4], 'Back').xml)).toEqual(['Back to Shop'])
    expect(jumpOf(deck, 5, 'Back')).toBe(2)
    expect(jumpOf(deck, 5, 'Back (arrow)')).toBe(2)
    for (const slide of [6, 7, 8]) {
      expect(texts(named(deck.slides[slide - 1], 'Back').xml)).toEqual(['Back to Service internals'])
      expect(jumpOf(deck, slide, 'Back')).toBe(5)
      expect(jumpOf(deck, slide, 'Back (arrow)')).toBe(5)
    }
    // below the diagram, inside the slide
    const f = frame(named(deck.slides[4], 'Back').xml)
    expect(f.y).toBeGreaterThan(SLIDE.height * 0.9)
    expect(f.y + f.cy).toBeLessThan(SLIDE.height)
  })

  it('leaves the sub-diagrams out when asked, keeping the marks', async () => {
    const deck = await deckOf(nestedDocument(), { includeSubDiagrams: false })
    expect(deck.slides.map((s) => texts(s)[0])).toEqual(['Shop', 'Shop', 'Clients', 'Services'])
    expect(texts(deck.slides[0])[1]).toBe('2 layers, 3 shapes, 2 connectors.')
    expect(objects(deck.slides[1]).some((o) => o.name === 'Orders (diagram inside)')).toBe(true)
    for (const slide of deck.slides) expect(slide).not.toContain('hlinkClick')
    expect((await deckOf(nestedDocument(), { perLayer: false })).slides.map((s) => texts(s)[0])).toEqual(['Shop', 'Shop', 'Inside: Service internals', 'Inside: Worker loop'])
  })

  it('shifts nothing when the title slide carries a picture', async () => {
    const deck = await deckOf(nestedDocument(), { heroImage: { dataUrl: PNG, width: 1600, height: 900 } })
    expect(deck.slides).toHaveLength(8)
    expect(jumpOf(deck, 2, 'Orders')).toBe(5)
    expect(jumpOf(deck, 5, 'Back')).toBe(2)
  })

  it('starts from the sub-diagram that is open, under its name', async () => {
    useDoc.getState().setDocument(nestedDocument())
    expect(useDoc.getState().enterDiagram('orders')).toBe(true)
    const deck = await deckOf(useDoc.getState().doc)
    expect(deck.slides.map((s) => texts(s)[0])).toEqual(['Service internals', 'Service internals', 'Inside: Worker loop', 'Inside: Worker loop, Checks', 'Inside: Worker loop, Steps'])
    expect(texts(deck.slides[0])[1]).toBe('1 layer, 2 shapes, 1 connector, 1 diagram inside.')
    expect(await deck.zip.file('docProps/core.xml')!.async('string')).toContain('<dc:title>Service internals</dc:title>')
    expect(jumpOf(deck, 2, 'Worker')).toBe(3)
    expect(objects(deck.slides[1]).some((o) => o.name === 'Back')).toBe(false) // the open diagram is where the deck starts
    expect(jumpOf(deck, 3, 'Handle')).toBe(2) // its link back to the open diagram leads to that diagram's slide
    expect(texts(named(deck.slides[2], 'Back').xml)).toEqual(['Back to Service internals'])
    expect(jumpOf(deck, 3, 'Back')).toBe(2)
  })

  it('links every piece of every kind of shape, pictures and captions included', async () => {
    const doc = createDocument('Kinds')
    const inner = newSubDiagram('Inner', 'g_inner')
    inner.nodes.part = createNode({ id: 'part', layerId: inner.layers[0].id, label: 'Part' })
    doc.diagrams = { [inner.id]: inner }
    const kinds = Object.keys(KINDS) as ShapeKind[]
    kinds.forEach((kind, i) => {
      const node = createNode({ id: `n_${kind}`, layerId: doc.layers[0].id, kind, x: (i % 5) * 260, z: Math.floor(i / 5) * 220, label: `The ${kind}`, rotation: i % 2 ? 15 : 0 })
      if (kind === 'image') node.imageSrc = PNG
      doc.nodes[node.id] = { ...node, explodesTo: inner.id }
    })
    const deck = await deckOf(doc)
    expect(deck.slides).toHaveLength(3)
    wellFormed(deck.slides[1])
    const all = objects(deck.slides[1]).filter((o) => o.name !== 'Title')
    expect(all.length).toBeGreaterThan(kinds.length * 3)
    for (const o of all) expect(jumpOf(deck, 2, o.name), o.name).toBe(3)
    expect(named(deck.slides[1], 'The image').xml.startsWith('<p:pic>')).toBe(true)
    // the diagram inside has its slide, and the way back
    expect(texts(deck.slides[2])).toEqual(['Inside: Inner', 'Part', 'Back to Kinds'])
    expect(jumpOf(deck, 3, 'Back')).toBe(2)
    // text keeps its place and its look on every kind
    for (const kind of kinds) expect(texts(deck.slides[1])).toContain(`The ${kind}`)
  })

  it('does not announce a diagram called "Inside …" twice', async () => {
    const doc = nestedDocument()
    doc.diagrams!.g_service.name = 'Inside Orders' // the name a new diagram gets from its shape
    const deck = await deckOf(doc)
    expect(texts(deck.slides[4])[0]).toBe('Inside Orders')
    expect(tooltip(named(deck.slides[1], 'Orders').xml)).toBe('Inside Orders')
    expect(texts(named(deck.slides[5], 'Back').xml)).toEqual(['Back to Inside Orders'])
  })
})

describe('shapes made of artwork', () => {
  const ART = ['Robot', 'Turned robot', 'Faded robot', 'On the face', 'Always-on agent']

  /** The picture file an object on a slide shows, decoded: its size and a way to read a pixel. */
  async function pictureOf(deck: Deck, slide: number, name: string) {
    const xml = named(deck.slides[slide - 1], name).xml
    const id = /<a:blip r:embed="(rId\d+)"/.exec(xml)?.[1]
    const rels = await deck.zip.file(`ppt/slides/_rels/slide${slide}.xml.rels`)!.async('string')
    const target = new RegExp(`<Relationship Id="${id}" Type="[^"]*/relationships/image" Target="\\.\\./(media/[^"]+)"/>`).exec(rels)?.[1]
    if (!target) throw new Error(`"${name}" on slide ${slide} shows no picture file`)
    const bytes = await deck.zip.file(`ppt/${target}`)!.async('uint8array')
    expect([...bytes.subarray(0, 8)], target).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const width = view.getUint32(16)
    const height = view.getUint32(20)
    // The one data chunk follows the 13-byte header chunk; every row starts with its filter type (0).
    const rows = inflateSync(bytes.subarray(41, 41 + view.getUint32(33)))
    const pixel = (x: number, y: number): string => {
      const at = y * (width * 4 + 1) + 1 + x * 4
      return [...rows.subarray(at, at + 4)].map((v) => v.toString(16).padStart(2, '0')).join('')
    }
    return { file: target, width, height, pixel }
  }

  it('become a picture of the artwork with the name in a text box', async () => {
    const deck = await deckOf(artworkDocument())
    // title, the diagram, its two layers, the diagram inside the robot
    expect(deck.slides).toHaveLength(5)
    const slide = deck.slides[1]
    wellFormed(slide)
    const pictures = objects(slide).filter((o) => o.xml.startsWith('<p:pic>'))
    expect(pictures.map((o) => o.name).sort()).toEqual([...ART].sort())
    const order = objects(slide).map((o) => o.name)
    for (const name of ART) {
      // the name is what a screen reader says for the picture
      expect(named(slide, name).xml).toContain(`descr="${name}"`)
      const boxName = name === 'On the face' ? `${name} (label)` : `${name} (caption)`
      const box = named(slide, boxName)
      expect(box.xml.startsWith('<p:sp>')).toBe(true)
      expect(box.xml).toContain('txBox="1"')
      expect(texts(box.xml)).toEqual([name])
      // the text box comes straight after the picture, so the name is never under the artwork
      expect(order.indexOf(boxName)).toBe(order.indexOf(name) + 1)
    }
    // an ordinary shape is still a shape with its text inside
    expect(preset(named(slide, 'Box').xml)).toBe('roundRect')
    expect(texts(named(slide, 'Box').xml)).toEqual(['Box'])
  })

  it('put the picture in the shape at its own proportions, turned and faded with the shape', async () => {
    const source = artworkDocument()
    const deck = await deckOf(source)
    const slide = deck.slides[1]
    const flat = buildFlatDiagram(source)
    const scale = Math.min((SLIDE.width - 0.9 * EMU) / flat.bounds.width, (SLIDE.height - 1.35 * EMU) / flat.bounds.height)

    const robot = frame(named(slide, 'Robot').xml)
    expect(robot.cx).toBeCloseTo(96 * scale, -3)
    expect(robot.cy).toBeCloseTo(96 * scale, -3)
    expect(robot.attrs).not.toContain('rot=')
    // a square picture in a shape 144 wide and 96 deep: fitted and centred, never stretched
    const turned = frame(named(slide, 'Turned robot').xml)
    expect(turned.cx / turned.cy).toBeCloseTo(1, 2)
    expect(turned.cx).toBeCloseTo(96 * scale, -3)
    expect(turned.attrs).toContain('rot="1800000"')
    // 260 units to the right of the robot, centre to centre
    expect(turned.x + turned.cx / 2 - (robot.x + robot.cx / 2)).toBeCloseTo(260 * scale, -3)
    expect(named(slide, 'Faded robot').xml).toContain('<a:alphaModFix amt="50000"/>')
    expect(named(slide, 'Robot').xml).not.toContain('alphaModFix')

    // the caption hangs under the picture, centred on it, and stays level under a picture that is turned
    const caption = frame(named(slide, 'Robot (caption)').xml)
    expect(caption.y).toBeGreaterThan(robot.y + robot.cy)
    expect(caption.y - (robot.y + robot.cy)).toBeCloseTo(8 * scale, -3)
    expect(caption.x + caption.cx / 2).toBeCloseTo(robot.x + robot.cx / 2, -3)
    expect(frame(named(slide, 'Turned robot (caption)').xml).attrs).not.toContain('rot=')
    // the name of a tile lies on the tile
    const tile = frame(named(slide, 'On the face').xml)
    const label = frame(named(slide, 'On the face (label)').xml)
    expect(label.x + label.cx / 2).toBeCloseTo(tile.x + tile.cx / 2, -3)
    expect(label.y + label.cy / 2).toBeCloseTo(tile.y + tile.cy / 2, -3)
    expect(label.cy).toBeLessThan(tile.cy)
    expect(named(slide, 'On the face (label)').xml).toContain('anchor="ctr"')
  })

  it('draw the pictures as PNG files that show the artwork in the shape’s colour', async () => {
    const deck = await deckOf(artworkDocument())
    const media = Object.keys(deck.zip.files).filter((f) => f.startsWith('ppt/media/') && !deck.zip.files[f].dir)
    // nothing but PNG: Keynote and Quick Look do not draw SVG pictures
    expect(media.every((f) => f.endsWith('.png'))).toBe(true)
    expect(await deck.zip.file('[Content_Types].xml')!.async('string')).not.toContain('media/image-2-1.svg')
    expect(media.filter((f) => f.startsWith('ppt/media/image-2-'))).toHaveLength(ART.length)

    const robot = await pictureOf(deck, 2, 'Robot')
    expect([robot.width, robot.height]).toEqual([512, 512])
    expect(robot.pixel(256, 200)).toBe('2fc55eff') // the body, in the artwork's own green
    expect(robot.pixel(256, 262)).toBe('f5f7fbff') // the face plate
    expect(robot.pixel(197, 299)).toBe('2fc55eff') // an eye: a hole in the plate
    expect(robot.pixel(4, 4)).toBe('00000000') // nothing: see-through
    const turned = await pictureOf(deck, 2, 'Turned robot')
    // the artwork as drawn; the slide stretches and turns it
    expect([turned.width, turned.height]).toEqual([512, 512])
    expect(turned.pixel(256, 200)).toBe('e5484dff')
    expect(turned.pixel(256, 262)).toBe('f5f7fbff')
    const tile = await pictureOf(deck, 2, 'On the face')
    expect([tile.width, tile.height]).toEqual([512, 288])
    expect(tile.pixel(256, 144)).toBe('1f3a8aff')
    // a themed concept shows the theme's artwork
    const agent = await pictureOf(deck, 2, 'Always-on agent')
    expect(agent.pixel(256, 200)).toBe('2fc55eff')
    // a picture stays small enough to have one on every slide
    for (const f of media) expect((await deck.zip.file(f)!.async('uint8array')).length, f).toBeLessThan(40_000)
  })

  it('keep the place of artwork that is missing with a plain block and its caption', async () => {
    const source = artworkDocument()
    const { slides } = await deckOf(source)
    const block = named(slides[1], 'Lost artwork')
    expect(block.xml.startsWith('<p:sp>')).toBe(true)
    expect(preset(block.xml)).toBe('rect')
    expect(block.xml).toContain(`<a:srgbClr val="${source.nodes.lost.style.fill.slice(1).toUpperCase()}"`)
    expect(texts(block.xml)).toEqual([])
    expect(texts(named(slides[1], 'Lost artwork (caption)').xml)).toEqual(['Lost artwork'])
  })

  it('make the picture of artwork with a diagram inside a link to that diagram', async () => {
    const deck = await deckOf(artworkDocument())
    const jump = (slide: number, name: string) => {
      const m = /<a:hlinkClick r:id="(rId\d+)" tooltip="Inside the robot" action="ppaction:\/\/hlinksldjump"\/>/.exec(named(deck.slides[slide - 1], name).xml)
      return m ? deck.jumps[slide - 1].get(m[1]) : undefined
    }
    // on the slide of the whole diagram and on the slide of its layer: the picture, its caption and its mark
    for (const slide of [2, 4]) {
      for (const name of ['Robot', 'Robot (caption)', 'Robot (diagram inside)', 'Robot (diagram inside), sheets']) expect(jump(slide, name), `${name} on slide ${slide}`).toBe(5)
    }
    expect(named(deck.slides[1], 'Turned robot').xml).not.toContain('hlinkClick')
    // the diagram inside is drawn the same way, with the way back
    wellFormed(deck.slides[4])
    expect(texts(deck.slides[4])).toEqual(['Inside the robot', 'Head', 'Back to Artwork'])
    expect(named(deck.slides[4], 'Head').xml.startsWith('<p:pic>')).toBe(true)
    expect((await pictureOf(deck, 5, 'Head')).pixel(256, 200)).toBe('2fc55eff')
  })
})

describe('show only', () => {
  it('draws only the shapes that are shown, counts them, and leaves out the layers and diagrams they do not reach', async () => {
    const doc = nestedDocument() // Orders and Billing on "Services", Shopper on "Clients"; both services lead to "Service internals"
    const whole = await deckOf(doc)
    expect(whole.slides).toHaveLength(8)

    const deck = await deckOf(doc, { shownNodeIds: ['orders', 'shopper'] })
    expect(texts(deck.slides[0])[1]).toBe('2 layers, 2 shapes, 1 connector, 2 diagrams inside.')
    expect(texts(deck.notes[1]).join('\n')).toContain('Clients: 1 shape, 0 connectors.')
    const names = objects(deck.slides[1]).map((o) => o.name)
    expect(names).toEqual(expect.arrayContaining(['Orders', 'Shopper', 'Shopper to Orders']))
    expect(names.some((n) => n.includes('Billing'))).toBe(false)
    expect(texts(deck.notes[1]).join('\n')).toContain('Shop: 2 layers, 2 shapes, 1 connector.')
    // the diagrams inside show everything
    expect(deck.slides.map((s) => texts(s)[0])).toEqual(['Shop', 'Shop', 'Clients', 'Services', 'Inside: Service internals', 'Inside: Worker loop', 'Inside: Worker loop, Checks', 'Inside: Worker loop, Steps'])
    expect(texts(deck.slides[4])).toEqual(expect.arrayContaining(['Queue', 'Worker']))

    // only one layer has anything on it: no slides per layer; the shape that is not shown leads nowhere
    const one = await deckOf(doc, { shownNodeIds: ['shopper'] })
    expect(one.slides.map((s) => texts(s)[0])).toEqual(['Shop', 'Shop'])
    expect(texts(one.slides[0])[1]).toBe('1 layer, 1 shape, 0 connectors.')
    expect(texts(one.notes[1]).join('\n')).not.toContain('Services')
    // null and an empty list show everything
    expect((await deckOf(doc, { shownNodeIds: null })).slides).toHaveLength(8)
    expect((await deckOf(doc, { shownNodeIds: [] })).slides).toHaveLength(8)
  })
})

describe('connector ends put somewhere along a side', () => {
  it('draws the connector where the router put it, from the point one end was put at to the point of the other', async () => {
    const doc = createDocument('Ends')
    const layer = doc.layers[0].id
    docWith(
      [createNode({ id: 'a', layerId: layer, x: 0, z: 0, label: 'A' }), createNode({ id: 'b', layerId: layer, kind: 'diamond', x: 460, z: 240, label: 'B' })],
      [createEdge({ id: 'ab', source: 'a', sourceSide: 'e', sourceOffset: 0.8, target: 'b', targetSide: 'n', targetOffset: -0.5, style: { arrowStart: 'dot' } })],
      doc,
    )
    const { slides } = await deckOf(doc)
    const flat = buildFlatDiagram(doc)
    const { points } = flat.layers[0].connectors[0]
    const a = frame(named(slides[1], 'A').xml)
    const emuPerUnit = a.cx / 160
    const toSlide = (p: { x: number; y: number }) => ({ x: a.x + (p.x + 80) * emuPerUnit, y: a.y + (p.y + 40) * emuPerUnit })
    /** The two ends of a line object: it runs from one corner of its frame to the opposite one, as its flips say. */
    const ends = (xml: string) => {
      const f = frame(xml)
      const flipH = f.attrs.includes('flipH="1"')
      const flipV = f.attrs.includes('flipV="1"')
      return {
        start: { x: f.x + (flipH ? f.cx : 0), y: f.y + (flipV ? f.cy : 0) },
        end: { x: f.x + (flipH ? 0 : f.cx), y: f.y + (flipV ? 0 : f.cy) },
      }
    }
    // a bent connector: a short line at each end carries the head, laid exactly on the path
    const first = named(slides[1], 'A to B (start)')
    const last = named(slides[1], 'A to B (end)')
    expect(preset(first.xml)).toBe('line')
    expect(first.xml).toContain('<a:headEnd type="oval"/>')
    expect(last.xml).toContain('<a:tailEnd type="triangle"/>')
    const from = toSlide(points[0])
    const to = toSlide(points[points.length - 1])
    // within a hundredth of a unit of the point 0.8 of the way down A's east side (on the round of its corner) …
    const anchor = sideAnchor(nodeFootprint(doc.nodes.a), 'e', 0.8)
    expect(anchor.z).toBeGreaterThan(25)
    expect(Math.hypot(points[0].x - anchor.x, points[0].y - anchor.z)).toBeLessThan(0.05)
    expect(Math.hypot(ends(first.xml).start.x - from.x, ends(first.xml).start.y - from.y)).toBeLessThan(emuPerUnit * 0.05)
    // … and of the point on the diamond's north-west edge
    expect(points[points.length - 1].x).toBeLessThan(460 - 20)
    expect(Math.hypot(ends(last.xml).end.x - to.x, ends(last.xml).end.y - to.y)).toBeLessThan(emuPerUnit * 0.05)
  })
})

describe('readable slides', () => {
  /** Font sizes of the names on a slide's shapes, in points (titles, "Back" links and connector labels aside). */
  const nameSizes = (slide: string): number[] =>
    objects(slide)
      .filter((o) => !['Title', 'Back'].includes(o.name) && !o.name.startsWith('Label: '))
      .flatMap((o) => [...o.xml.matchAll(/<a:rPr[^>]* sz="(\d+)"/g)].map((m) => Number(m[1]) / 100))

  it('shows a diagram that is too large for one slide in parts, so that names stay at 6 points or more', async () => {
    const doc = sample('ai-software-factory')
    const flat = buildFlatDiagram(doc)
    // fitted to one slide, the names of this diagram would be under 4 points
    const fitted = Math.min((13.333 - 0.9) / flat.bounds.width, (7.5 - 1.35) / flat.bounds.height)
    expect(15 * fitted * 72).toBeLessThan(4)

    const { slides } = await deckOf(doc)
    const titles = slides.map((s) => texts(s)[0])
    expect(titles.filter((t) => /^AI software factory \(part \d of \d\)$/.test(t)).length).toBeGreaterThan(1)
    // the whole diagram comes first, in shapes: the overview of how the parts lie together
    expect(titles.slice(1, 3)).toEqual(['AI software factory', 'AI software factory (part 1 of 2)'])
    const everyShape = flat.layers.flatMap((l) => l.shapes).filter((s) => s.kind !== 'zone')
    const onOverview = new Set(objects(slides[1]).map((o) => o.name))
    expect(everyShape.filter((s) => !onOverview.has(s.name.replace(/&/g, '&amp;'))).map((s) => s.name)).toEqual([])
    // an overview is what its parts follow: it alone may have names too small to read
    const overview = (index: number) => /\(part 1 of \d\)$/.test(titles[index + 1] ?? '')
    for (const [index, slide] of slides.entries()) {
      wellFormed(slide)
      if (index === 0 || overview(index)) continue
      const sizes = nameSizes(slide).sort((x, y) => x - y)
      if (sizes.length === 0) continue
      // three quarters of the names on every slide are at 6 points or more, and none is tiny
      expect(sizes[Math.floor((sizes.length - 1) / 4)], titles[index]).toBeGreaterThanOrEqual(5.95)
      expect(sizes[0], titles[index]).toBeGreaterThanOrEqual(3.6)
    }
    // every shape of the diagram is on exactly one part of it
    const partSlides = slides.filter((s) => /^AI software factory \(part/.test(texts(s)[0]))
    const total = flat.layers.reduce((n, l) => n + l.shapes.filter((s) => s.kind !== 'zone').length, 0)
    const drawn = partSlides.flatMap((s) => objects(s).map((o) => o.name)).filter((name) => flat.layers.some((l) => l.shapes.some((s) => s.kind !== 'zone' && s.name === name)))
    expect(drawn.length).toBeGreaterThanOrEqual(total)
  })

  it('sets a connector’s label at 6 points at the least, where it is, on a diagram whose names can be read', async () => {
    const doc = sample('workflow-3d')
    const { slides } = await deckOf(doc)
    const flat = buildFlatDiagram(doc)
    // this diagram fits one slide with its names above 6 points, and its connector labels would be under 4
    const fitted = Math.min((13.333 - 0.9) / flat.bounds.width, (7.5 - 1.35) / flat.bounds.height)
    const label = flat.layers.flatMap((l) => l.connectors).find((c) => c.label)!.label!
    expect(label.fontSize * fitted * 72).toBeLessThan(4.5)
    expect(texts(slides[1])[0]).toBe('Delivery workflow in layers')
    const labels = slides.flatMap((s) => objects(s)).filter((o) => o.name.startsWith('Label: '))
    expect(labels.length).toBeGreaterThan(1)
    for (const o of labels) expect(Number(/sz="(\d+)"/.exec(o.xml)?.[1]), o.name).toBeGreaterThanOrEqual(600)
    // it grows about its own middle: the box is centred on the label's place on the slide
    const first = named(slides[1], `Label: ${label.lines[0]}`)
    const box = frame(first.xml)
    const left = ((13.333 - flat.bounds.width * fitted) / 2) * EMU
    const top = (1.0 + (7.5 - 1.35 - flat.bounds.height * fitted) / 2) * EMU
    expect(box.x + box.cx / 2).toBeCloseTo(left + (label.x - flat.bounds.x) * fitted * EMU, -4)
    expect(box.y + box.cy / 2).toBeCloseTo(top + (label.y - flat.bounds.y) * fitted * EMU, -4)
  })

  /** The slide a click on the object jumps to. */
  const jump = (deck: Deck, slide: number, name: string) => {
    const m = /<a:hlinkClick r:id="(rId\d+)"/.exec(named(deck.slides[slide - 1], name).xml)
    return m ? deck.jumps[slide - 1].get(m[1]) : undefined
  }

  it('numbers the slides of the diagrams inside by the slides the parts take, so links still land', async () => {
    const doc = nestedDocument()
    // spread the root diagram out until it needs parts
    doc.nodes.billing.position.x = 5200
    const deck = await deckOf(doc)
    const titles = deck.slides.map((s) => texts(s)[0])
    expect(titles.slice(0, 4)).toEqual(['Shop', 'Shop', 'Shop (part 1 of 2)', 'Shop (part 2 of 2)'])
    const inside = titles.indexOf('Inside: Service internals') + 1
    expect(inside).toBeGreaterThan(4)
    // from the overview and from the parts alike
    expect(jump(deck, 2, 'Orders')).toBe(inside)
    expect(jump(deck, 2, 'Billing')).toBe(inside)
    expect(jump(deck, 3, 'Orders')).toBe(inside)
    expect(jump(deck, 4, 'Billing')).toBe(inside)
    // "Back" leads to the part that shows the shape large enough to read, not to the overview
    expect(jump(deck, inside, 'Back')).toBe(3)
    // a diagram that fits is one slide, as before
    expect(titles.filter((t) => t.startsWith('Inside: Service internals'))).toEqual(['Inside: Service internals'])
  })

  it('leads "Back" to the part that shows the shape the reader came in through', async () => {
    const doc = nestedDocument()
    doc.nodes.billing.position.x = 5200
    // only Billing, which is on the second part, has the diagram inside now
    delete doc.nodes.orders.explodesTo
    const deck = await deckOf(doc)
    const titles = deck.slides.map((s) => texts(s)[0])
    expect(titles.slice(0, 4)).toEqual(['Shop', 'Shop', 'Shop (part 1 of 2)', 'Shop (part 2 of 2)'])
    const inside = titles.indexOf('Inside: Service internals') + 1
    expect(jump(deck, 4, 'Billing')).toBe(inside)
    expect(jump(deck, inside, 'Back')).toBe(4)
    expect(jump(deck, inside, 'Back (arrow)')).toBe(4)
    // the diagram inside that one is reached from its only slide, and leads back to it
    const loop = titles.indexOf('Inside: Worker loop') + 1
    expect(jump(deck, loop, 'Back')).toBe(inside)
  })

  it('holds a name that is set a little smaller than the rest at 6 points, unless it was shrunk to stay on its shape', async () => {
    const doc = createDocument('Names')
    const layerId = doc.layers[0].id
    const long = 'Orchestration and scheduling of every background job in the whole system and beyond it'
    docWith(
      [
        ...[0, 1, 2, 3, 4].map((i) => createNode({ id: `b${i}`, layerId, x: i * 465, z: 0, label: `Box ${i}` })),
        ...[0, 1, 2, 3, 4].map((i) => createNode({ id: `c${i}`, layerId, x: i * 465, z: 220, label: `Below ${i}` })),
        createNode({ id: 'who', layerId, kind: 'person', x: 0, z: -220, label: 'Shopper' }),
        createNode({ id: 'tight', layerId, x: 930, z: -220, label: long }),
      ],
      [],
      doc,
    )
    const flat = buildFlatDiagram(doc)
    const shape = (id: string) => flat.layers[0].shapes.find((s) => s.id === id)!
    const fitted = Math.min((13.333 - 0.9) / flat.bounds.width, (7.5 - 1.35) / flat.bounds.height)
    const points = (id: string) => shape(id).label!.fontSize * fitted * 72
    // one slide on which the boxes' names can be read; the person's caption and the shrunk name would be under 6 points
    expect(points('b0')).toBeGreaterThanOrEqual(6)
    expect(shape('who').label).toMatchObject({ fontSize: 13, valign: 'top' })
    expect(points('who')).toBeLessThan(5.9)
    expect(shape('tight').label?.shrunk).toBe(true)
    expect(points('tight')).toBeLessThan(5.9)
    expect(points('tight')).toBeGreaterThan(4)

    const { slides } = await deckOf(doc)
    expect(slides).toHaveLength(2)
    const size = (name: string) => Number(/<a:rPr[^>]* sz="(\d+)"/.exec(named(slides[1], name).xml)?.[1]) / 100
    expect(size('Box 0')).toBeCloseTo(points('b0'), 1)
    expect(size('Shopper (caption)')).toBe(6)
    expect(size(shape('tight').name)).toBeCloseTo(points('tight'), 1)
    // the caption grows where it is: still centred under its shape, starting at the same height, with room for the larger text
    const caption = shape('who').label!
    const box = frame(named(slides[1], 'Shopper (caption)').xml)
    const left = ((13.333 - flat.bounds.width * fitted) / 2) * EMU
    const top = (1.0 + (7.5 - 1.35 - flat.bounds.height * fitted) / 2) * EMU
    expect(box.x + box.cx / 2).toBeCloseTo(left + (shape('who').cx + caption.x - flat.bounds.x) * fitted * EMU, -4)
    expect(box.y).toBeCloseTo(top + (shape('who').cy + caption.y - flat.bounds.y) * fitted * EMU, -4)
    expect(box.cx).toBeGreaterThan(caption.maxWidth * fitted * EMU * 1.02)
  })
})

describe('the slides of the layers of a diagram that is on one slide', () => {
  /** What places an object and sets its words: its name, its frame and the sizes of its text. */
  const placed = (o: Obj) => JSON.stringify([o.name, frame(o.xml), [...o.xml.matchAll(/ sz="(\d+)"/g)].map((m) => m[1])])

  /** Two people over two boxes over a cylinder: the name of a person is set smaller than that of a box. With `more` connectors. */
  function publishing(more: EdgeItem[] = [], pipelineName = 'Pipeline'): ArchDocument {
    const doc = createDocument('Publishing')
    const pipeline = createLayer(pipelineName, 1)
    const people = createLayer('People', 2)
    doc.layers.push(pipeline, people)
    return docWith(
      [
        createNode({ id: 'p1', layerId: people.id, kind: 'person', x: 0, label: 'Writer' }),
        createNode({ id: 'p2', layerId: people.id, kind: 'person', x: 300, label: 'Reviewer' }),
        createNode({ id: 's1', layerId: pipeline.id, x: 0, label: 'Draft' }),
        createNode({ id: 's2', layerId: pipeline.id, x: 300, label: 'Review' }),
        createNode({ id: 'd1', layerId: doc.layers[0].id, kind: 'cylinder', x: 0, label: 'Drafts' }),
      ],
      [
        createEdge({ id: 'e0', source: 'p1', target: 'p2', label: 'asks' }),
        createEdge({ id: 'e1', source: 's1', target: 's2' }),
        createEdge({ id: 'e2', source: 'p1', target: 's2' }),
        ...more,
      ],
      doc,
    )
  }
  /** Three connectors, each between two shapes that stand one over the other, with no side set. */
  const straightDown = (): EdgeItem[] => [
    createEdge({ id: 'e3', source: 'p1', target: 's1' }),
    createEdge({ id: 'e4', source: 's2', target: 'p2', label: 'sent to' }),
    createEdge({ id: 'e5', source: 's1', target: 'd1' }),
  ]

  it('draw every object where the slide of the whole diagram draws it, with text of the same size', async () => {
    const { slides } = await deckOf(publishing())
    expect(slides.slice(1).map((slide) => texts(slide)[0])).toEqual(['Publishing', 'People', 'Pipeline', 'Layer 1'])
    const whole = new Set(objects(slides[1]).map(placed))
    const ofLayers = slides.slice(2).map((slide) => objects(slide).filter((o) => !['Title', 'Layer colour'].includes(o.name)))
    for (const own of ofLayers) {
      expect(own.length).toBeGreaterThan(0)
      expect(own.map(placed).filter((o) => !whole.has(o))).toEqual([])
    }
    // a connector between two layers is on the slide of the whole diagram alone
    expect(objects(slides[1]).map((o) => o.name)).toContain('Writer to Review')
    expect(ofLayers.flat().map((o) => o.name)).not.toContain('Writer to Review')
  })

  it('name every connector between two layers on the slide of the whole diagram and none on the slide of a layer; one that runs straight down ends at the name of the other layer', async () => {
    const { slides } = await deckOf(publishing(straightDown()))
    const between = ['Writer to Review', 'Writer to Draft', 'Review to Reviewer', 'Draft to Drafts']
    const names = (slide: string) => objects(slide).map((o) => o.name)
    for (const name of between) expect(names(slides[1])).toContain(name)
    for (const slide of slides.slice(2)) expect(names(slide).filter((name) => between.includes(name) || name.startsWith('Label: '))).toEqual(slide === slides[2] ? ['Label: asks'] : [])
    // each short line says the layer of the shape under it; a label of its own stands over that name
    expect(texts(named(slides[1], 'Label: Pipeline').xml)).toEqual(['Pipeline'])
    expect(texts(named(slides[1], 'Label: sent to').xml)).toEqual(['sent to', 'Pipeline'])
    expect(texts(named(slides[1], 'Label: Layer 1').xml)).toEqual(['Layer 1'])
  })

  it('say the name of a layer that holds letters of markup as text, in the SVG too', async () => {
    const name = 'R&D <"live">'
    const doc = publishing(straightDown(), name)
    const { slides } = await deckOf(doc)
    wellFormed(slides[1])
    const asTyped = (xml: string) => xml.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    const labels = objects(slides[1]).filter((o) => o.name.startsWith('Label: '))
    expect(labels.map((o) => texts(o.xml).map(asTyped))).toContainEqual([name])
    const svg = renderSvg(doc).svg
    expect(svg).not.toContain('<"live">')
    const label = /<g[^>]*data-label-for="e3"[^>]*>[\s\S]*?<text[^>]*>([\s\S]*?)<\/text>/.exec(svg)?.[1] ?? ''
    expect(asTyped(label.replace(/<[^>]+>/g, '')).trim()).toBe(name)
  })
})

describe('diagrams with nothing in them', () => {
  it('get no slide: the shape keeps its mark and is no link', async () => {
    const doc = nestedDocument()
    const empty = newSubDiagram('Inside Shopper', 'g_empty')
    doc.diagrams = { ...doc.diagrams, [empty.id]: empty }
    doc.nodes.shopper = { ...doc.nodes.shopper, explodesTo: empty.id }
    const deck = await deckOf(doc)
    expect(deck.slides).toHaveLength(8) // as without it
    expect(deck.slides.some((s) => texts(s)[0] === 'Inside Shopper')).toBe(false)
    expect(texts(deck.slides[0])[1]).toBe('2 layers, 3 shapes, 2 connectors, 2 diagrams inside.')
    const mark = named(deck.slides[1], 'Shopper (diagram inside)')
    expect(mark.xml).not.toContain('hlinkClick')
    expect(named(deck.slides[1], 'Shopper').xml).not.toContain('hlinkClick')
    // the diagrams that have something in them are linked as before
    expect(named(deck.slides[1], 'Orders (diagram inside)').xml).toContain('hlinkClick')
  })
})

describe('words in the monospace font', () => {
  it('are a deck’s own text, set from the left in a monospace face, and every other label keeps the deck’s face', async () => {
    const doc = createDocument('Test')
    const layerId = doc.layers[0].id
    const title = createNode({ id: 'title', layerId, kind: 'text', label: 'if (ready) go()', style: { font: 'mono' } })
    const { slides } = await deckOf(docWith([title, createNode({ id: 'box', layerId, label: 'Queue', x: 400 })], [], doc))
    const slide = slides.find((one) => texts(one).includes('Queue')) as string
    const words = named(slide, 'if (ready) go()').xml
    expect(texts(words)).toEqual(['if (ready) go()'])
    expect(words).toContain(`typeface="${MONO_DECK_FACE}"`)
    expect(words).toContain('algn="l"')
    expect(words).not.toContain('Arial Narrow')
    expect(named(slide, 'Queue').xml).toContain('typeface="Arial Narrow"')
    expect(named(slide, 'Queue').xml).not.toContain(MONO_DECK_FACE)
  })

  it('stay in their monospace face in a deck whose font was asked for', async () => {
    const doc = createDocument('Test')
    const layerId = doc.layers[0].id
    const title = createNode({ id: 'title', layerId, kind: 'text', label: 'if (ready) go()', style: { font: 'mono' } })
    const { slides } = await deckOf(docWith([title, createNode({ id: 'box', layerId, label: 'Queue', x: 400 })], [], doc), { fontFace: 'Calibri' })
    const slide = slides.find((one) => texts(one).includes('Queue')) as string
    expect(named(slide, 'if (ready) go()').xml).toContain(`typeface="${MONO_DECK_FACE}"`)
    expect(named(slide, 'if (ready) go()').xml).not.toContain('Calibri')
    expect(named(slide, 'Queue').xml).toContain('typeface="Calibri"')
  })
})

describe('the name of a rotated shape', () => {
  /** Which object of the slide carries the name of each shape of the drawing of turned shapes. */
  const CARRIES = {
    box: 'A name of six words here (label)',
    image: 'Picture with four words (caption)',
    art: 'Artwork with a name (caption)',
    tile: 'On the face (label)',
    text: 'Free text of four words',
    zone: 'Zone with a title (label)',
    cylinder: 'A can',
    pipe: 'A pipe (label)',
    actor: 'Standing figure (caption)',
  }

  it.each(TURNS)('is text on an object with no turn at %i degrees, and the body of its shape carries no words', async (rotation) => {
    const doc = turnedDocument(rotation)
    const slide = (await deckOf(doc)).slides[1]
    wellFormed(slide)
    const shapes = buildFlatDiagram(doc).layers.flatMap((layer) => layer.shapes)
    for (const [id, name] of Object.entries(CARRIES)) {
      const carrier = named(slide, name)
      // the letters of the shape's name, in the lines that the drawing gives them
      expect(texts(carrier.xml), id).toEqual(shapes.find((shape) => shape.id === id)?.label?.lines)
      expect(texts(carrier.xml).join('').replaceAll(' ', ''), id).toBe(doc.nodes[id].label.replaceAll(' ', ''))
      expect(frame(carrier.xml).attrs, id).not.toContain('rot=')
    }
    // the body turns as before: a box by its turn, a pipe a quarter further (it is a can laid on its side)
    const quarters = (turn: number) => `rot="${(turn % 360) * 60000}"`
    for (const [name, turn] of [['A name of six words here', rotation], ['Zone with a title', rotation], ['A pipe', rotation + 90]] as const) {
      expect(texts(named(slide, name).xml), name).toEqual([])
      expect(frame(named(slide, name).xml).attrs, name).toContain(quarters(turn))
    }
  })

  it.each(TURNS)('lies over the middle of a box turned by %i degrees, and under a picture where the stage begins it', async (rotation) => {
    const doc = turnedDocument(rotation)
    const slide = (await deckOf(doc)).slides[1]
    const middle = (name: string) => {
      const { x, y, cx, cy } = frame(named(slide, name).xml)
      return { x: x + cx / 2, y: y + cy / 2 }
    }
    // a frame keeps its size when it turns: the box is 160 units wide, and its middle is the middle of the shape
    const box = middle('A name of six words here')
    const scale = frame(named(slide, 'A name of six words here').xml).cx / 160
    expect(middle('A name of six words here (label)').x).toBeCloseTo(box.x, -3)
    expect(middle('A name of six words here (label)').y).toBeCloseTo(box.y, -3)
    const picture = doc.nodes.image
    const caption = frame(named(slide, 'Picture with four words (caption)').xml)
    expect(caption.x + caption.cx / 2).toBeCloseTo(box.x + picture.position.x * scale, -3)
    expect(caption.y).toBeCloseTo(box.y + (picture.position.z + nameOnStage(picture)!.top) * scale, -3)
  })
})

describe('a name of one word as long as a label may be', () => {
  it('still gives an SVG and a deck, the word cut into the same lines no wider than the room under its picture shape', async () => {
    const word = 'a'.repeat(LIMITS.label)
    const doc = createDocument('Test')
    doc.nodes.picture = createNode({ id: 'picture', layerId: doc.layers[0].id, kind: 'image', label: word })
    const label = buildFlatDiagram(doc).layers[0].shapes[0].label
    expect(label?.lines.join('')).toBe(word)
    expect(label?.width).toBeLessThanOrEqual(label?.maxWidth ?? 0)
    expect([...renderSvg(doc).svg.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((line) => line[1])).toEqual(label?.lines)
    const { slides } = await deckOf(doc)
    wellFormed(slides[1])
    expect(texts(objects(slides[1]).find((one) => one.name.endsWith(' (caption)'))?.xml ?? '')).toEqual(label?.lines)
  })
})

describe('a name that stands apart from its shape', () => {
  /** The words of each paragraph of an object. */
  const paragraphs = (xml: string): string[] => [...xml.matchAll(/<a:p>(.*?)<\/a:p>/gs)].map((paragraph) => texts(paragraph[1]).join(''))
  /** The spare width of a text box whose lines are fixed, over its widest line. */
  const SPARE = 1.12

  /** A picture, a person, a turned box and a person with words in the monospace font, each with a name of several lines, and two boxes joined by a line with a label. */
  function drawing(): ArchDocument {
    const doc = createDocument('Test')
    const layerId = doc.layers[0].id
    const shapes = [
      createNode({ id: 'picture', layerId, kind: 'image', label: 'Customer orders archive', style: { fontSize: 24 } }),
      createNode({ id: 'person', layerId, kind: 'person', label: 'Head of compliance', x: 300, style: { fontSize: 20 } }),
      createNode({ id: 'turned', layerId, label: 'A name of six words here', x: 600, rotation: 30 }),
      createNode({ id: 'mono', layerId, kind: 'person', label: 'if (ready)  go() and then stop it now', x: 900, style: { font: 'mono' } }),
      createNode({ id: 'near', layerId, label: 'Near', z: 300 }),
      createNode({ id: 'far', layerId, label: 'Far', x: 600, z: 300 }),
    ]
    return docWith(shapes, [createEdge({ id: 'line', source: 'near', target: 'far', label: 'paid in full' })], doc)
  }

  /** The slide of the whole drawing, its shapes as the export lays them, and where a place of the drawing lies on the slide: read from the box Far, which lies level. */
  async function laid(doc: ArchDocument) {
    const flat = buildFlatDiagram(doc).layers[0]
    const slide = (await deckOf(doc)).slides[1]
    const shape = (id: string) => flat.shapes.find((one) => one.id === id)!
    const far = frame(named(slide, 'Far').xml)
    const scale = far.cx / shape('far').width
    const x = (units: number) => far.x + far.cx / 2 + (units - shape('far').cx) * scale
    const y = (units: number) => far.y + far.cy / 2 + (units - shape('far').cy) * scale
    return { flat, slide, shape, scale, x, y }
  }

  it.each([
    ['picture', 'Customer orders archive (caption)'],
    ['person', 'Head of compliance (caption)'],
    ['turned', 'A name of six words here (label)'],
  ])('keeps the lines of the drawing, one paragraph a line, in a box with spare width about its own middle: %s', async (id, name) => {
    const { slide, shape, scale, x, y } = await laid(drawing())
    const label = shape(id).label!
    const box = named(slide, name).xml
    expect(label.lines.length).toBe(2)
    expect(paragraphs(box)).toEqual(label.lines)
    expect(box).toContain('wrap="none"')
    expect(box).toContain('txBox="1"')
    const { x: left, y: top, cx, cy } = frame(box)
    expect(cx / scale).toBeGreaterThan(label.maxWidth)
    expect(cx / scale).toBeCloseTo(Math.max(label.maxWidth, label.width) * SPARE, 0)
    expect((left + cx / 2) / scale).toBeCloseTo(x(shape(id).cx + label.x) / scale, 0)
    if (label.valign === 'top') expect(top / scale).toBeCloseTo(y(shape(id).cy + label.y) / scale, 0)
    else expect((top + cy / 2) / scale).toBeCloseTo(y(shape(id).cy + label.y) / scale, 0)
  })

  it('keeps the lines and the blanks of words in the monospace font, from their left edge', async () => {
    const { slide, shape, scale, x, y } = await laid(drawing())
    const label = shape('mono').label!
    const box = named(slide, 'if (ready) go() and then stop it now (caption)').xml
    expect(label.lines).toEqual(['if (ready)  go()', 'and then stop it', 'now'])
    expect(paragraphs(box)).toEqual(label.lines)
    expect(box).toContain('wrap="none"')
    expect(box).toContain('algn="l"')
    const { x: left, y: top, cx } = frame(box)
    expect(cx / scale).toBeCloseTo(Math.max(label.maxWidth, label.width) * SPARE, 0)
    expect(left / scale).toBeCloseTo(x(shape('mono').cx + label.x) / scale, 0)
    expect(top / scale).toBeCloseTo(y(shape('mono').cy + label.y) / scale, 0)
  })

  it('keeps a word that is wider than its picture whole, in a box as wide as the word with the spare', async () => {
    const doc = docWith([createNode({ id: 'narrow', layerId: 'unset', kind: 'image', label: 'Compliance', z: 300, size: { width: 140, depth: 100, height: 4 }, style: { fontSize: 36 } })], [], drawing())
    doc.nodes.narrow.layerId = doc.layers[0].id
    const { slide, shape, scale } = await laid(doc)
    const label = shape('narrow').label!
    const box = named(slide, 'Compliance (caption)').xml
    expect(paragraphs(box)).toEqual(['Compliance'])
    expect(label.width).toBeGreaterThan(label.maxWidth)
    expect(frame(box).cx / scale).toBeCloseTo(label.width * SPARE, 0)
  })

  it('leaves the caption of a shape with a diagram inside the link to that diagram', async () => {
    const deck = await deckOf(artworkDocument())
    const caption = named(deck.slides[1], 'Robot (caption)').xml
    expect(caption).toContain('wrap="none"')
    const link = /<a:hlinkClick r:id="(rId\d+)"[^>]* action="ppaction:\/\/hlinksldjump"\/>/.exec(caption)
    expect(link && deck.jumps[1].get(link[1])).toBe(5)
  })

  it('gives the label of a line the same spare width, with its plate', async () => {
    const { flat, slide, scale } = await laid(drawing())
    const label = flat.connectors[0].label!
    const box = named(slide, 'Label: paid in full').xml
    expect(paragraphs(box)).toEqual(['paid in full'])
    expect(box).toContain('wrap="none"')
    expect(frame(box).cx / scale).toBeCloseTo(label.width * SPARE + 2 * label.plate!.padX, 0)
  })
})

describe('the text of a connector in colours of its own, on a slide', () => {
  it('is written in its colour on a plate of its colour', async () => {
    const doc = createDocument('Test')
    const layerId = doc.layers[0].id
    const edge = createEdge({ id: 'line', source: 'a', target: 'b', label: 'asks', style: { textColor: '#FE6', textBackground: '#101820' } })
    const deck = await deckOf(docWith([createNode({ id: 'a', layerId, label: 'A' }), createNode({ id: 'b', layerId, label: 'B', x: 400 })], [edge], doc))
    const label = named(deck.slides[1], 'Label: asks').xml
    expect(label).toContain('<a:srgbClr val="101820"><a:alpha val="90000"/></a:srgbClr>')
    // A colour of three digits is written with six, as a slide needs it.
    expect(label).toContain('<a:srgbClr val="FFEE66"/>')
  })
})

describe('a zone that says a dash, on a slide', () => {
  const zones = (count: number, dash?: 'dashed' | 'dotted') =>
    docWith(Array.from({ length: count }, (_, k) => createNode({ id: `zone${k}`, layerId: 'layer', kind: 'zone', x: (k % 50) * 400, z: Math.floor(k / 50) * 300, size: { width: 300, depth: 200 }, label: `Zone ${k}`, ...(dash && { style: { dash } }) })))
  const diagramOf = async (doc: ArchDocument) => {
    for (const node of Object.values(doc.nodes)) node.layerId = doc.layers[0].id
    return (await deckOf(doc)).slides[1]
  }

  it.each([
    ['dashed', 'dash'],
    ['dotted', 'sysDot'],
  ] as const)('%s: is its floor with no line and, over it, a frame with no fill in the dashes of PowerPoint (%s), as strong as a line', async (dash, preset) => {
    const slide = await diagramOf(zones(1, dash))
    expect(objects(slide).map((o) => o.name).filter((name) => name.startsWith('Zone 0'))).toEqual(['Zone 0', 'Zone 0 (dashes)'])
    const floor = named(slide, 'Zone 0').xml
    expect(floor).not.toContain('<a:prstDash')
    expect(/<a:ln[^>]*>\s*<a:solidFill>/.test(floor)).toBe(false)
    const frame = named(slide, 'Zone 0 (dashes)').xml
    expect(frame).toContain(`<a:prstDash val="${preset}"/>`)
    expect(frame).toContain('<a:custGeom>')
    expect(/<a:ln[^>]*>\s*<a:solidFill><a:srgbClr val="[0-9A-F]{6}"><a:alpha val="90000"\/><\/a:srgbClr><\/a:solidFill>/.test(frame)).toBe(true)
    expect(/<\/a:custGeom>\s*<a:noFill\/>/.test(frame)).toBe(true)
  })

  it('leaves a solid zone with its band and its solid line', async () => {
    const slide = await diagramOf(zones(1))
    expect(objects(slide).map((o) => o.name).filter((name) => name.startsWith('Zone 0'))).toEqual(['Zone 0 (wall)', 'Zone 0'])
    expect(named(slide, 'Zone 0').xml).toContain('<a:ln')
    expect(slide).not.toContain('<a:prstDash val="dash"/>')
  })

  it('writes 2,000 dashed zones in fewer letters than one and a half times the same zones solid', async () => {
    const solid = (await diagramOf(zones(2000))).length
    expect((await diagramOf(zones(2000, 'dashed'))).length).toBeLessThan(solid * 1.5)
  })
})

describe('the line of a connector at its label, on a slide', () => {
  /** The diagram slide of two shapes, B `apart` from A, and the connector between them. */
  const diagram = async (label: string, apart = 400) => {
    const doc = createDocument('Test')
    const layerId = doc.layers[0].id
    const edge = createEdge({ id: 'line', source: 'a', target: 'b', label })
    return (await deckOf(docWith([createNode({ id: 'a', layerId, label: 'A' }), createNode({ id: 'b', layerId, label: 'B', x: apart })], [edge], doc))).slides[1]
  }
  const ofConnector = (slide: string) => objects(slide).filter((o) => o.name.startsWith('A to B'))
  /** A hundredth of a point: far under what a slide shows. */
  const SAME = 127

  it('is two lines named after the connector: one ends where the plate of the label begins, the other begins where it ends and carries the head', async () => {
    const slide = await diagram('asks')
    expect(ofConnector(slide).map((o) => o.name)).toEqual(['A to B (before the label)', 'A to B (after the label)'])
    const plate = frame(named(slide, 'Label: asks').xml)
    const before = named(slide, 'A to B (before the label)').xml
    const after = named(slide, 'A to B (after the label)').xml
    expect(Math.abs(frame(before).x + frame(before).cx - plate.x)).toBeLessThan(SAME)
    expect(Math.abs(frame(after).x - (plate.x + plate.cx))).toBeLessThan(SAME)
    expect(before).not.toContain('<a:tailEnd')
    expect(after).toContain('<a:tailEnd type="triangle"/>')
  })

  it('is the one line named as the connector where the connector says nothing', async () => {
    expect(ofConnector(await diagram('')).map((o) => o.name)).toEqual(['A to B'])
  })

  it('keeps the head of a line that lies wholly under the plate, on a line of its own that is as long as the head', async () => {
    const slide = await diagram('asks the question', 190)
    expect(ofConnector(slide).map((o) => o.name)).toEqual(['A to B (end)'])
    expect(named(slide, 'A to B (end)').xml).toContain('<a:tailEnd type="triangle"/>')
  })
})
