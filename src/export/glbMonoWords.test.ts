// @vitest-environment jsdom
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MONO_ADVANCE, MONO_LINE_HEIGHT, monoCovers, monoText } from '../look/mono'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument, EdgeItem, NodeItem, ShapeKind } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { EDGE_LABEL } from '../scene/edges/look'
import { faceLabelBox } from '../scene/nodes/labelLayout'
import { fitScale, LINE_HEIGHT } from '../scene/nodes/textFit'
import { buildGlb, buildModel, createLabelPainter, GLB_SCALE } from './glb'
import type { GlbOptions, LabelPainter, LabelSpec } from './glb'
import { MONO_FONT_FAMILY, monoFontCss } from './monoWords'
import { readGlb, withFileReader } from './testing/glbFile'

/**
 * A 3D model file paints the words of a shape and the label of a connector in the monospace font where the
 * drawing says that font and the font holds every character of them: upright, their room reckoned by the one
 * advance of the font. Every other label is asked for as it was.
 */

const COLUMN = String.fromCodePoint(0xa0)
const TAB = String.fromCodePoint(9)
/** A character that the monospace font does not draw. */
const NOT_IN_THE_FONT = String.fromCodePoint(0x4e2d)
/** A box-drawing character: words that hold one stand at the line distance of the font. */
const BOX_LINE = String.fromCodePoint(0x2500)

/** Two lines of a price list: the first begins with spaces and both hold runs of spaces. */
const PRICES = '  rye   12\n  malt   3'

/** The specs that a model asks its painter for, in the order of the asking. */
function asked(doc: ArchDocument, options: GlbOptions = {}): LabelSpec[] {
  const specs: LabelSpec[] = []
  buildModel(doc, options, (spec) => (specs.push(spec), null)).dispose()
  return specs
}

type Look = Partial<NodeItem['style']>

/** A drawing of one shape, "loaf". */
function oneShape(kind: ShapeKind, label: string, style: Look): ArchDocument {
  const doc = createDocument('Bakery')
  doc.nodes.loaf = createNode({ id: 'loaf', layerId: doc.layers[0].id, kind, label, style })
  return doc
}

/** A drawing of two boxes with empty names and the connector between them. */
function oneConnector(label: string, style: Partial<EdgeItem['style']>): ArchDocument {
  const doc = createDocument('Mill')
  const layerId = doc.layers[0].id
  doc.nodes.silo = createNode({ id: 'silo', layerId, kind: 'box', label: '' })
  doc.nodes.oven = createNode({ id: 'oven', layerId, kind: 'box', label: '', x: 900 })
  doc.edges.belt = createEdge({ id: 'belt', source: 'silo', target: 'oven', label, style })
  return doc
}

const PLACES: Array<{ place: string; kind: ShapeKind; style: Look }> = [
  { place: 'the caption below', kind: 'person', style: {} },
  { place: 'the title of a zone in its corner', kind: 'zone', style: {} },
  { place: 'the tag that stands above', kind: 'box', style: { labelMode: 'billboard' } },
  { place: 'the face', kind: 'box', style: {} },
]

describe('the words of a shape that says the monospace font, in a 3D model', () => {
  it.each(PLACES)('are asked in the font with their columns kept, upright and from one left edge: $place', ({ kind, style }) => {
    const [today] = asked(oneShape(kind, PRICES, { ...style, bold: true, italic: true }))
    const specs = asked(oneShape(kind, PRICES, { ...style, bold: true, italic: true, font: 'mono' }))
    expect(specs).toHaveLength(1)
    const [inFont] = specs
    expect(inFont.text).toBe(`${COLUMN}${COLUMN}rye${COLUMN}${COLUMN}${COLUMN}12\n${COLUMN}${COLUMN}malt${COLUMN}${COLUMN}${COLUMN}3`)
    expect(inFont.text).toBe(monoText(PRICES))
    // All but the words, the slant, the edge that the lines begin at and the size that fits are of the spec of today.
    expect({ ...inFont, fontSize: 0 }).toStrictEqual({ ...today, fontSize: 0, text: monoText(PRICES), italic: false, align: 'left', font: 'mono' })
    expect(today.italic).toBe(true)
    expect(today).not.toHaveProperty('font')
  })

  it.each(PLACES)('are asked as before where the font lacks one character, holds a tab, or no font is said: $place', ({ kind, style }) => {
    for (const label of [`rye ${NOT_IN_THE_FONT} 12`, `rye${TAB}12`, PRICES]) {
      const today = asked(oneShape(kind, label, style))
      expect(today).toHaveLength(1)
      expect(today[0]).not.toHaveProperty('font')
      if (label !== PRICES) expect(asked(oneShape(kind, label, { ...style, font: 'mono' }))).toStrictEqual(today)
    }
  })

  it('on a face are asked at the size that fits them in the font, which is not the size that fits them in the usual font', () => {
    const words = 'sourdough starter fed twice a day at dawn and dusk'
    const doc = oneShape('box', words, { font: 'mono' })
    const { size, style } = doc.nodes.loaf
    const box = faceLabelBox('box', size, style.fontSize)
    const inFont = fitScale(words, style.fontSize, box.maxWidth, box.maxHeight, 'regular', 'mono')
    const usual = fitScale(words, style.fontSize, box.maxWidth, box.maxHeight, 'regular')
    expect(inFont).toBeLessThan(usual)
    expect(asked(doc).map((spec) => spec.fontSize)).toEqual([style.fontSize * inFont])
    expect(asked(oneShape('box', words, {})).map((spec) => spec.fontSize)).toEqual([style.fontSize * usual])
  })

  it('are no label where the shape has no words, as before', () => {
    expect(asked(oneShape('box', '', { font: 'mono' }))).toEqual([])
    expect(asked(oneShape('box', '   ', { font: 'mono' }))).toEqual([])
  })
})

describe('the label of a connector that says the monospace font, in a 3D model', () => {
  const LABEL = 'weighs  40 kg\nby noon'

  it('is asked in the font, to the letter of the connector, centred and never broken by its room', () => {
    const [today] = asked(oneConnector(LABEL, {}))
    const specs = asked(oneConnector(LABEL, { font: 'mono' }))
    expect(specs).toStrictEqual([{ ...today, font: 'mono' }])
    expect([specs[0].text, specs[0].align, specs[0].maxWidth]).toEqual([LABEL, 'center', Infinity])
  })

  it('is asked as before where the font lacks one character, holds a tab, or no font is said', () => {
    for (const label of [`weighs ${NOT_IN_THE_FONT}`, `weighs${TAB}40`, LABEL]) {
      const today = asked(oneConnector(label, {}))
      expect(today).toHaveLength(1)
      expect(today[0]).not.toHaveProperty('font')
      if (label !== LABEL) expect(asked(oneConnector(label, { font: 'mono' }))).toStrictEqual(today)
    }
  })

  it('is no label where the connector has no words, as before', () => {
    expect(asked(oneConnector('  ', { font: 'mono' }))).toEqual([])
  })
})

describe('the pictures of a 3D model', () => {
  /** Zones of one size with one title: `fonts` says the font of each. */
  function zones(fonts: Array<'mono' | undefined>): ArchDocument {
    const doc = createDocument('Shelves')
    fonts.forEach((font, at) => {
      doc.nodes[`shelf${at}`] = createNode({ id: `shelf${at}`, layerId: doc.layers[0].id, kind: 'zone', label: 'Ledger', x: at * 600, style: font ? { font } : {} })
    })
    return doc
  }

  it('are one for the same words twice in one font and two for the same words in the two fonts', () => {
    expect(asked(zones(['mono', 'mono']))).toHaveLength(1)
    expect(asked(zones([undefined, undefined]))).toHaveLength(1)
    const both = asked(zones(['mono', undefined, 'mono', undefined]))
    expect(both.map((spec) => spec.font)).toEqual(['mono', undefined])
    expect(both[0]).toStrictEqual({ ...both[1], font: 'mono' })
  })

  it('are as many as the words of 500 shapes and 500 connectors that say the font, each in the font', { timeout: 600_000 }, () => {
    const MANY = 500
    const doc = createDocument('Racks')
    const layerId = doc.layers[0].id
    for (let at = 0; at < MANY; at++) {
      doc.nodes[`rack${at}`] = createNode({ id: `rack${at}`, layerId, kind: 'box', label: `rack  ${at}`, x: (at % 25) * 260, z: Math.floor(at / 25) * 260, style: { font: 'mono' } })
    }
    for (let at = 0; at < MANY; at++) {
      doc.edges[`run${at}`] = createEdge({ id: `run${at}`, source: `rack${at}`, target: `rack${(at + 1) % MANY}`, label: `run  ${at}`, style: { font: 'mono' } })
    }
    const specs = asked(doc)
    expect(specs).toHaveLength(MANY * 2)
    expect(specs.filter((spec) => spec.font === 'mono')).toHaveLength(MANY * 2)
    expect(new Set(specs.map((spec) => spec.text)).size).toBe(MANY * 2)
  })
})

/** What a canvas was asked to write: the words, where, and with which font and alignment. */
interface Written {
  line: string
  x: number
  font: string
  align: string
}

/**
 * A canvas that records the lines it writes. It has no font of its own: it answers that a character is `share`
 * of the font size wide, which the monospace font is not.
 */
function recordingCanvas(share: number): { written: Written[]; restore: () => void } {
  const written: Written[] = []
  const pen = {
    font: '',
    fillStyle: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    beginPath: () => {},
    roundRect: () => {},
    fill: () => {},
    fillText: (line: string, x: number) => void written.push({ line, x, font: pen.font, align: pen.textAlign }),
    measureText: (text: string) => ({ width: Array.from(text).length * pixelsOf(pen.font) * share }),
  }
  const made = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => pen) as unknown as HTMLCanvasElement['getContext'])
  return { written, restore: () => made.mockRestore() }
}

const pixelsOf = (font: string): number => Number(/([\d.]+)px/.exec(font)?.[1])

describe('the painter of a 3D model, for words in the monospace font', () => {
  const SIZE = 10
  const words = (text: string, more: Partial<LabelSpec> = {}): LabelSpec => ({ text, fontSize: SIZE, bold: false, italic: false, color: '#20303a', maxWidth: Infinity, align: 'left', font: 'mono', ...more })
  /** The room of this many characters, and a hair. */
  const roomOf = (letters: number): number => letters * MONO_ADVANCE * SIZE + 0.01

  /** Paints with a canvas that answers `share` and says what was written and how large the picture is. */
  function painted(spec: LabelSpec, share = 0.5) {
    const canvas = recordingCanvas(share)
    const label = createLabelPainter()(spec)
    canvas.restore()
    if (!label) return null
    const pixels = pixelsOf(canvas.written[0].font)
    const perUnit = pixels / spec.fontSize
    return { label, written: canvas.written, pixels, perUnit, side: [label.image.width, label.image.height] }
  }

  afterEach(() => vi.restoreAllMocks())

  it('makes a picture as wide as its characters by the advance of the font plus its margins, whatever the canvas measures', () => {
    const LETTERS = 'crumpet'
    const pictures = [0.25, 0.5, 1].map((share) => painted(words(LETTERS), share)!)
    for (const { label, pixels, perUnit, side } of pictures) {
      expect(side[0]).toBe(Math.ceil(LETTERS.length * MONO_ADVANCE * pixels + 2 * label.padX * perUnit))
      expect(Math.abs(label.width - (LETTERS.length * MONO_ADVANCE * SIZE + 2 * label.padX))).toBeLessThan(1 / perUnit)
    }
    expect(new Set(pictures.map(({ side }) => side.join(' by '))).size).toBe(1)
    // The same words in the usual font are as wide as the canvas says: half as wide, then twice as wide.
    const usual = [0.25, 1].map((share) => painted(words(LETTERS, { font: undefined }), share)!.side[0])
    expect(usual[1]).toBeGreaterThan(usual[0] * 3)
  })

  it('breaks a line after as many characters as the advance lets into its room, whatever the canvas measures', () => {
    for (const share of [0.25, 1]) {
      expect(painted(words('x'.repeat(25), { maxWidth: roomOf(10) }), share)!.written.map(({ line }) => line.length)).toEqual([10, 10, 5])
      expect(painted(words('rye malt oats bran', { maxWidth: roomOf(10) }), share)!.written.map(({ line }) => line)).toEqual(['rye malt', 'oats bran'])
    }
  })

  it('lays every line of a shape at one left edge and every line of a connector at the middle', () => {
    const shape = painted(words('rye\nmalted oats\nbran'))!
    expect(shape.written.map(({ x }) => x)).toEqual(Array.from({ length: 3 }, () => shape.label.padX * shape.perUnit))
    expect(shape.written.map(({ align }) => align)).toEqual(['left', 'left', 'left'])
    const line = painted(words('rye\nmalted oats', { align: 'center' }))!
    expect(line.written.map(({ x, align }) => [x, align])).toEqual([[line.side[0] / 2, 'center'], [line.side[0] / 2, 'center']])
  })

  it('hands the canvas the font word of the monospace font, regular or bold and never slanted', () => {
    const fontOf = (more: Partial<LabelSpec>) => {
      const { written, pixels } = painted(words('rye', more))!
      return [written[0].font, pixels] as const
    }
    const [regular, pixels] = fontOf({ italic: true })
    expect(regular).toBe(monoFontCss(false, pixels))
    expect(fontOf({ bold: true, italic: true })[0]).toBe(monoFontCss(true, pixels))
    expect(regular).not.toMatch(/italic|oblique/)
    expect(regular).toContain(MONO_FONT_FAMILY)
    expect(painted(words('rye', { font: undefined, italic: true }))!.written[0].font).toMatch(/^italic /)
  })

  it('paints the spaces at the head of the first line as columns, and counts them in the width', () => {
    const { written, label, pixels, perUnit, side } = painted(words(` \n${COLUMN}${COLUMN}rye\nmalt \n `))!
    expect(written.map(({ line }) => line)).toEqual([`${COLUMN}${COLUMN}rye`, 'malt'])
    expect(side[0]).toBe(Math.ceil(5 * MONO_ADVANCE * pixels + 2 * label.padX * perUnit))
    // In the usual font the painter takes such spaces off, as before.
    expect(painted(words(`${COLUMN}${COLUMN}rye`, { font: undefined }))!.written.map(({ line }) => line)).toEqual(['rye'])
  })

  it('stands words that hold a box character at the line distance of the font, every other at the usual one', () => {
    expect(painted(words(`${BOX_LINE}${BOX_LINE}\nrye`))!.label.textHeight).toBeCloseTo(2 * SIZE * MONO_LINE_HEIGHT, 6)
    expect(painted(words('rye\nmalt'))!.label.textHeight).toBeCloseTo(2 * SIZE * LINE_HEIGHT, 6)
    expect(painted(words(`${BOX_LINE}${BOX_LINE}\nrye`, { font: undefined }))!.label.textHeight).toBeCloseTo(2 * SIZE * LINE_HEIGHT, 6)
  })

  it('keeps a picture of very long words within the longest side of a picture, its room still by the advance', () => {
    const LETTERS = 400
    const { label, side } = painted(words('m'.repeat(LETTERS)))!
    expect(Math.max(...side)).toBeLessThanOrEqual(2049)
    expect(label.width / (LETTERS * MONO_ADVANCE * SIZE + 2 * label.padX)).toBeCloseTo(1, 2)
  })

  it('paints nothing of an empty label', () => {
    expect(painted(words(''))).toBeNull()
    expect(painted(words(' \n '))).toBeNull()
  })
})

function named(root: THREE.Object3D, name: string): THREE.Mesh {
  const found = root.getObjectByName(name)
  if (!found) throw new Error(`no object named "${name}"`)
  return found as THREE.Mesh
}

/** The stretch along x around a place that no triangle of a mesh covers, in metres: the gap that a line leaves there. */
function gapAlongX({ geometry }: THREE.Mesh, x: number): number {
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  let before = -Infinity
  let after = Infinity
  for (let corner = 0; corner < (index ?? position).count; corner += 3) {
    const xs = [0, 1, 2].map((next) => position.getX(index ? index.getX(corner + next) : corner + next))
    if (Math.max(...xs) <= x) before = Math.max(before, ...xs)
    else if (Math.min(...xs) >= x) after = Math.min(after, ...xs)
    else return 0
  }
  return after - before
}

describe('the label of a connector in the monospace font, laid in a 3D model', () => {
  afterEach(() => vi.restoreAllMocks())

  /** The width of the label of the connector and the gap that its line leaves, in units of the drawing. */
  function laid(label: string, font: 'mono' | undefined): { width: number; gap: number } {
    const doc = oneConnector(label, font ? { font } : {})
    doc.nodes.silo.label = 'Silo'
    doc.nodes.oven.label = 'Oven'
    const canvas = recordingCanvas(0.3)
    const paint: LabelPainter = createLabelPainter()
    const { root, dispose } = buildModel(doc, {}, paint)
    canvas.restore()
    const picture = named(root, 'Silo to Oven label')
    const box = new THREE.Box3().setFromBufferAttribute(picture.geometry.getAttribute('position') as THREE.BufferAttribute).getSize(new THREE.Vector3())
    const found = { width: box.x / GLB_SCALE, gap: gapAlongX(named(root, 'Silo to Oven line'), picture.position.x) / GLB_SCALE }
    dispose()
    return found
  }

  it('is as wide as the plate of the stage, and the line leaves a gap that wide', () => {
    const LABEL = 'lifts 30 l'
    const inFont = laid(LABEL, 'mono')
    const plate = LABEL.length * MONO_ADVANCE * connectorTextSize(undefined, {}) + 2 * EDGE_LABEL.padX
    expect(Math.abs(inFont.width - plate)).toBeLessThanOrEqual(0.25)
    const usual = laid(LABEL, undefined)
    expect(inFont.width).toBeGreaterThan(usual.width * 1.5)
    // The line stops where the picture begins and goes on where it ends, in both fonts.
    expect(inFont.gap).toBeCloseTo(inFont.width, 3)
    expect(usual.gap).toBeCloseTo(usual.width, 3)
  })
})

describe('the fonts that a save of a 3D model asks for', () => {
  withFileReader()
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    Reflect.deleteProperty(document, 'fonts')
  })

  /**
   * Saves with the module read anew (it remembers the cuts of the usual font from one save to the next) and
   * counts the cuts of the usual font that it makes and the asks of the page for a cut of the monospace font.
   */
  async function saved(doc: ArchDocument, options: GlbOptions = {}, pageHasTheFont = true) {
    vi.resetModules()
    const usual: string[] = []
    const mono: string[] = []
    class CountedFace {
      constructor(_family: string, _source: string, said: { weight: string; style: string }) {
        usual.push(`${said.weight} ${said.style}`)
      }
      load(): Promise<this> {
        return Promise.resolve(this)
      }
    }
    vi.stubGlobal('FontFace', CountedFace)
    const load = (font: string): Promise<unknown[]> => {
      if (font.includes(MONO_FONT_FAMILY)) mono.push(font)
      return pageHasTheFont ? Promise.resolve([]) : Promise.reject(new Error('The font file did not arrive'))
    }
    Object.defineProperty(document, 'fonts', { configurable: true, value: { add: () => {}, load } })
    // A page that lays out; its canvas has nothing to paint with, so the file holds the solids alone.
    vi.stubGlobal('SVGGraphicsElement', class { getBBox(): void {} })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const anew = await import('./glb')
    const file = await anew.buildGlb(doc, options)
    return { usual: usual.length, mono, bytes: file.size }
  }

  const TWO_CUTS = [monoFontCss(false, 16), monoFontCss(true, 16)]

  it('are the four cuts of the usual font alone where no words are in the monospace font', async () => {
    expect(await saved(oneShape('box', 'Loaf', {}))).toMatchObject({ usual: 4, mono: [] })
    expect(await saved(oneConnector('rises', {}))).toMatchObject({ usual: 4, mono: [] })
  })

  it('are the two cuts of the monospace font beside them where a shape or a connector has such words', async () => {
    expect(await saved(oneShape('box', PRICES, { font: 'mono' }))).toMatchObject({ usual: 4, mono: TWO_CUTS })
    expect(await saved(oneConnector('rises', { font: 'mono' }))).toMatchObject({ usual: 4, mono: TWO_CUTS })
  })

  it('are none where the drawing is saved with labels off', async () => {
    expect(await saved(oneShape('box', PRICES, { font: 'mono' }), { labels: false })).toMatchObject({ usual: 0, mono: [] })
  })

  it('are not the two cuts where every such label falls to the usual font or is not in the file', async () => {
    expect(await saved(oneShape('box', `rye ${NOT_IN_THE_FONT}`, { font: 'mono' }))).toMatchObject({ usual: 4, mono: [] })
    expect(await saved(oneConnector(`rises${TAB}slowly`, { font: 'mono' }))).toMatchObject({ usual: 4, mono: [] })
    expect(await saved(oneShape('box', '', { font: 'mono' }))).toMatchObject({ usual: 4, mono: [] })
    const hidden = oneShape('box', PRICES, { font: 'mono' })
    const cellar = createLayer('Cellar', 1)
    hidden.layers.push({ ...cellar, visible: false })
    hidden.nodes.loaf.layerId = cellar.id
    expect(await saved(hidden)).toMatchObject({ usual: 4, mono: [] })
    const other = oneShape('box', PRICES, { font: 'mono' })
    other.nodes.bun = createNode({ id: 'bun', layerId: other.layers[0].id, kind: 'box', label: 'Bun', x: 400 })
    expect(await saved(other, { shownNodeIds: ['bun'] })).toMatchObject({ usual: 4, mono: [] })
  })

  it('still ends in a file where the page cannot load the monospace font', async () => {
    const withFont = await saved(oneShape('box', PRICES, { font: 'mono' }))
    const without = await saved(oneShape('box', PRICES, { font: 'mono' }), {}, false)
    expect(without.mono).toEqual(TWO_CUTS)
    expect(without.bytes).toBe(withFont.bytes)
    expect(without.bytes).toBeGreaterThan(0)
  })

  it('are none where there is no page, and the file holds no picture, as before', async () => {
    const made = vi.fn()
    vi.stubGlobal('FontFace', made)
    vi.stubGlobal('document', undefined)
    const file = await buildGlb(oneShape('box', PRICES, { font: 'mono' }))
    vi.unstubAllGlobals()
    expect(made).not.toHaveBeenCalled()
    expect(readGlb(new Uint8Array(await file.arrayBuffer())).json).not.toHaveProperty('images')
  })
})

describe('the examples as a 3D model, by the labels that they ask for', () => {
  /** The drawing with no word for a font on any shape or connector. */
  function withNoFontSaid(doc: ArchDocument): ArchDocument {
    const plain = structuredClone(doc)
    for (const item of [...Object.values(plain.nodes), ...Object.values(plain.edges)]) delete item.style.font
    return plain
  }

  it('ask in the monospace font for the words that say it and that the font holds, and for every other label as with no font said', { timeout: 600_000 }, () => {
    const inFont: Record<string, number> = {}
    let labels = 0
    for (const { id } of SAMPLES) {
      const doc = loadSample(id) as ArchDocument
      const specs = asked(doc)
      const plain = asked(withNoFontSaid(doc))
      labels += specs.length
      expect(specs.length, id).toBe(plain.length)
      expect(specs.filter((spec) => spec.font === undefined), id).toStrictEqual(plain.filter((_, at) => specs[at].font === undefined))
      const said = specs.filter((spec) => spec.font !== undefined).map((spec) => spec.text)
      // The words that say the font, reckoned from the drawing by what the font draws.
      const sayIt = [...Object.values(doc.nodes), ...Object.values(doc.edges)]
        .filter((item) => item.style.font === 'mono' && item.label.trim() !== '' && monoCovers(item.label))
        .map((item) => ('kind' in item ? monoText(item.label) : item.label))
      expect(said.sort(), id).toEqual(sayIt.sort())
      if (said.length > 0) inFont[id] = said.length
    }
    expect(labels).toBeGreaterThan(1000)
    // One example says the font today: the title of the bike share at night.
    expect(Object.values(inFont).reduce((sum, count) => sum + count, 0), `${labels} labels, in the font: ${JSON.stringify(inFont)}`).toBeGreaterThan(0)
  })
})
