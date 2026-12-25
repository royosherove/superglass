// @vitest-environment jsdom
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { NO_TEXT_PLATE } from '../../model/colors'
import { BASIC_KINDS, createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { buildPdf } from '../pdf'
import { buildPptx } from '../pptx'
import { renderSvg } from '../svg'
import { buildFlatDiagram } from './build'
import { soundEdge, soundNode } from './sound'

describe('soundNode / soundEdge', () => {
  it('leaves a healthy shape and connector as they are', () => {
    const node = createNode({ id: 'a', layerId: 'l', kind: 'cylinder', label: 'DB', rotation: 30, imageSrc: 'data:image/png;base64,AAAA' })
    expect(soundNode(node)).toEqual(node)
    const edge = createEdge({ id: 'e', source: 'a', target: 'b', label: 'x', style: { dash: 'dotted', color: '#e5383b' } })
    expect(soundEdge(edge)).toEqual(edge)
  })

  it('keeps the colour of the text of a connector and of the plate under it where each is a colour, and leaves anything else out', () => {
    const edge = createEdge({ id: 'e', source: 'a', target: 'b', label: 'x', style: { textColor: '#FE6', textBackground: ' #101820 ' } })
    // Each written with six digits, as every colour of a saved file.
    expect(soundEdge(edge).style).toMatchObject({ textColor: '#ffee66', textBackground: '#101820' })
    const bad = createEdge({ id: 'e', source: 'a', target: 'b', label: 'x' })
    Object.assign(bad.style, { textColor: 'red', textBackground: 7 })
    expect(['textColor', 'textBackground'].filter((key) => key in soundEdge(bad).style)).toEqual([])
  })

  it('keeps the word by which a connector says that no plate is drawn under its text where it is that word itself, and leaves anything else out', () => {
    const styleSaying = (textPlate: unknown): EdgeItem['style'] => {
      const edge = createEdge({ id: 'e', source: 'a', target: 'b', label: 'x' })
      Object.assign(edge.style, { textPlate })
      return soundEdge(edge).style
    }
    expect(styleSaying(NO_TEXT_PLATE).textPlate).toBe(NO_TEXT_PLATE)
    const capital = NO_TEXT_PLATE[0].toUpperCase() + NO_TEXT_PLATE.slice(1)
    const others: unknown[] = [capital, NO_TEXT_PLATE.toUpperCase(), ` ${NO_TEXT_PLATE}`, 'outline', '', 7, true, null, {}, [NO_TEXT_PLATE], { toString: () => NO_TEXT_PLATE }, 'constructor', '__proto__', 'toString', 'hasOwnProperty']
    expect(others.filter((other) => 'textPlate' in styleSaying(other))).toEqual([])
    // A word that the style only inherits is not a word of the connector.
    const inherits = createEdge({ id: 'e', source: 'a', target: 'b', label: 'x' })
    inherits.style = Object.assign(Object.create({ textPlate: NO_TEXT_PLATE }), inherits.style)
    expect('textPlate' in soundEdge(inherits).style).toBe(false)
  })

  it('keeps the word by which a connector says the monospace font for its label where it is that word itself, and leaves anything else out', () => {
    const styleSaying = (font: unknown): EdgeItem['style'] => {
      const edge = createEdge({ id: 'e', source: 'a', target: 'b', label: 'x' })
      Object.assign(edge.style, { font })
      return soundEdge(edge).style
    }
    expect(styleSaying('mono').font).toBe('mono')
    const others: unknown[] = ['Mono', 'MONO', ' mono', 'monospace', 'serif', '', 7, true, null, {}, ['mono'], { toString: () => 'mono' }, 'constructor', '__proto__', 'toString', 'hasOwnProperty']
    expect(others.filter((other) => 'font' in styleSaying(other))).toEqual([])
    expect('font' in soundEdge(createEdge({ id: 'e', source: 'a', target: 'b', label: 'x' })).style).toBe(false)
    // A word that the style only inherits is not a word of the connector.
    const inherits = createEdge({ id: 'e', source: 'a', target: 'b', label: 'x' })
    inherits.style = Object.assign(Object.create({ font: 'mono' }), inherits.style)
    expect('font' in soundEdge(inherits).style).toBe(false)
  })

  it('repairs numbers that are missing, not finite or out of range', () => {
    const broken = createNode({ id: 'a', layerId: 'l' })
    broken.position = { x: Number.NaN, z: Infinity }
    broken.size = { width: -5, depth: Number.NaN, height: -1 }
    broken.rotation = Number.NaN
    broken.style.opacity = 7
    broken.style.strokeWidth = -2
    broken.style.fontSize = 0
    const node = soundNode(broken)
    expect(node.position).toEqual({ x: 0, z: 0 })
    expect(node.size).toEqual({ width: 1, depth: 80, height: 0 })
    expect(node.rotation).toBe(0)
    expect(node.style).toMatchObject({ opacity: 1, strokeWidth: 0, fontSize: 1 })

    const edge = createEdge({ id: 'e', source: 'a', target: 'b' })
    edge.style.width = Number.NaN
    edge.style.opacity = -1
    expect(soundEdge(edge).style).toMatchObject({ width: 2.5, opacity: 0 })
    edge.style.width = 0
    expect(soundEdge(edge).style.width).toBe(0.25)
  })

  it('repairs colours, kinds and enumerations it does not know', () => {
    const broken = createNode({ id: 'a', layerId: 'l', kind: 'diamond' })
    Object.assign(broken, { kind: 'blob', label: 42 })
    Object.assign(broken.style, { fill: 'tomato', stroke: 'rgb(1,2,3)', textColor: '#ABC' })
    const node = soundNode(broken)
    expect(node.kind).toBe('roundedBox')
    expect(node.label).toBe('')
    expect(node.style).toMatchObject({ fill: '#ffffff', stroke: 'auto', textColor: '#aabbcc' })

    const edge = createEdge({ id: 'e', source: 'a', target: 'b' })
    Object.assign(edge.style, { color: 'blue', dash: 'wavy', arrowStart: 'star', arrowEnd: 'dot' })
    expect(soundEdge(edge).style).toMatchObject({ color: 'auto', dash: 'solid', arrowStart: 'none', arrowEnd: 'dot' })
  })

  it('keeps the dash of a shape where it is dashed or dotted, and no other word', () => {
    const styleWith = (dash: unknown) => {
      const node = createNode({ id: 'a', layerId: 'l', kind: 'zone' })
      Object.assign(node.style, { dash })
      return soundNode(node).style
    }
    expect([styleWith('dashed').dash, styleWith('dotted').dash]).toEqual(['dashed', 'dotted'])
    for (const word of ['solid', 'wavy', String.fromCodePoint(95, 95, 112, 114, 111, 116, 111, 95, 95), 5, null, ['dashed']]) expect(Object.hasOwn(styleWith(word), 'dash')).toBe(false)
  })
})

/** A document full of values that should never be there. */
function brokenDocument(): ArchDocument {
  const doc = createDocument('Broken <&> "doc" \u0002')
  const lower = doc.layers[0].id
  const upper = createLayer('', 1)
  doc.layers.push(upper)
  const add = (node: NodeItem, patch: (n: NodeItem) => void = () => undefined) => {
    patch(node)
    doc.nodes[node.id] = node
  }
  add(createNode({ id: 'zero', layerId: lower, size: { width: 0, depth: 0 }, label: 'zero' }))
  add(createNode({ id: 'negative', layerId: lower, x: 200, size: { width: -50, depth: -20 }, label: 'negative' }))
  add(createNode({ id: 'nan', layerId: lower, label: 'nan' }), (n) => {
    n.position = { x: Number.NaN, z: Number.NaN }
    n.rotation = Number.NaN
  })
  add(createNode({ id: 'long', layerId: lower, x: 600, label: 'word '.repeat(60), style: { fontSize: 40 } }))
  add(createNode({ id: 'loop', layerId: lower, x: 1200, label: 'self loop' }))
  add(createNode({ id: 'style', layerId: lower, x: 1500, label: 'bad style' }), (n) => {
    Object.assign(n.style, { opacity: Number.NaN, strokeWidth: -3, fill: 'nope', stroke: 'nope', textColor: 'red', fontSize: Number.NaN })
  })
  BASIC_KINDS.forEach((kind, i) =>
    add(createNode({ id: `k${i}`, layerId: upper.id, kind, x: i * 150, z: 400, rotation: i * 37, size: { width: 1, depth: 300 }, label: `${kind}\n\n\nline` })),
  )
  const link = (edge: EdgeItem, patch: (e: EdgeItem) => void = () => undefined) => {
    patch(edge)
    doc.edges[edge.id] = edge
  }
  link({ ...createEdge({ id: 'self', source: 'loop', target: 'loop', label: 'loop' }), logic: 'while' })
  link(createEdge({ id: 'wide', source: 'zero', target: 'negative', label: 'x'.repeat(300) }))
  link(createEdge({ id: 'bad', source: 'nan', target: 'long' }), (e) => Object.assign(e.style, { width: Number.NaN, opacity: 5, color: 'nope', dash: 'zigzag' }))
  link(createEdge({ id: 'thin', source: 'long', target: 'loop', style: { width: 0 } }))
  link(createEdge({ id: 'cross', source: 'k0', target: 'zero', routing: 'curved' }))
  link(createEdge({ id: 'bends', source: 'loop', target: 'style', waypoints: [{ x: Number.NaN, z: 0 }, { x: 1300, z: 300 }] }))
  link(createEdge({ id: 'dangling', source: 'loop', target: 'missing' }))
  return doc
}

describe('a broken document', () => {
  const doc = brokenDocument()

  it('still gives a flat diagram made of finite numbers', () => {
    const flat = buildFlatDiagram(doc)
    const numbers: number[] = [flat.bounds.x, flat.bounds.y, flat.bounds.width, flat.bounds.height]
    for (const layer of flat.layers) {
      for (const s of layer.shapes) numbers.push(s.cx, s.cy, s.width, s.height, s.rotation, s.opacity, s.strokeWidth, s.label?.fontSize ?? 1, s.label?.width ?? 0)
      for (const c of layer.connectors) numbers.push(c.width, c.opacity, ...c.points.flatMap((p) => [p.x, p.y]), ...(c.sign ? [c.sign.x, c.sign.y, c.sign.radius] : []))
    }
    expect(numbers.every(Number.isFinite)).toBe(true)
    // The loop says a logic: its sign is among what is drawn.
    expect(flat.layers.flatMap((l) => l.connectors).filter((c) => c.sign).map((c) => c.id)).toEqual(['self'])
    expect(flat.layers.flatMap((l) => l.shapes).every((s) => s.width >= 1 && s.height >= 1)).toBe(true)
    expect(flat.layers.flatMap((l) => l.shapes).every((s) => /^#[0-9a-f]{6}$/.test(s.fill) && (s.stroke === null || /^#[0-9a-f]{6}$/.test(s.stroke)))).toBe(true)
  })

  it('says the name of a shape in finite numbers whatever its turn and its size: turned by 1e308 degrees, and with no size at all', () => {
    const turned = createDocument('Out of range')
    const kinds = ['box', 'zone', 'cylinder', 'pipe', 'actor', 'image', 'text'] as const
    kinds.forEach((kind, at) => {
      for (const [row, size] of [{}, { width: 0, depth: 0 }].entries()) {
        const node = createNode({ id: `${kind}_${row}`, layerId: turned.layers[0].id, kind, x: at * 300, z: row * 300, label: 'A name of four words' })
        turned.nodes[node.id] = { ...node, rotation: 1e308, size: { ...node.size, ...size } }
      }
    })
    const shapes = buildFlatDiagram(turned).layers[0].shapes
    expect(shapes.filter((shape) => shape.label)).toHaveLength(kinds.length * 2)
    const numbers = ({ x, y, maxWidth, fontSize, lineHeight, width, height }: NonNullable<(typeof shapes)[number]['label']>) => ({ x, y, maxWidth, fontSize, lineHeight, width, height })
    const notFinite = shapes.flatMap((shape) => Object.entries(numbers(shape.label!)).filter(([, value]) => !Number.isFinite(value)).map(([key]) => `${shape.id}.${key}`))
    expect(notFinite).toEqual([])
  })

  it('exports to well-formed SVG', () => {
    const { svg, width, height } = renderSvg(doc)
    expect(svg).not.toMatch(/NaN|Infinity|undefined/)
    expect(Number.isFinite(width) && Number.isFinite(height)).toBe(true)
    expect(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')).toBeNull()
  })

  it('exports to a deck without a bad value in it', async () => {
    const blob = await buildPptx(doc)
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as ArrayBuffer)
      reader.onerror = () => reject(reader.error)
      reader.readAsArrayBuffer(blob)
    })
    const zip = await JSZip.loadAsync(bytes)
    const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    // the title, the diagram and its two layers, each in as many parts as it takes to be read (it is far too large for one slide)
    expect(slides.length).toBeGreaterThanOrEqual(4)
    for (const name of slides) {
      const xml = await zip.file(name)!.async('string')
      expect(xml).not.toMatch(/NaN|Infinity|undefined/)
      expect(xml).not.toMatch(/(cx|cy|w)="-/) // no negative sizes
      const colours = [...xml.matchAll(/<a:srgbClr val="([^"]*)"/g)].map((m) => m[1])
      expect(colours.length).toBeGreaterThan(0)
      expect(colours.every((c) => /^[0-9A-F]{6}$/.test(c))).toBe(true)
      expect(new DOMParser().parseFromString(xml, 'application/xml').querySelector('parsererror')).toBeNull()
    }
  })

  it('exports to PDF', async () => {
    const blob = await buildPdf(doc)
    expect(blob.size).toBeGreaterThan(5000)
  })
})
