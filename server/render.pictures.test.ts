import JSZip from 'jszip'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encodePng } from '../src/export/flat/artRaster'
import { figure, figuresOnLayers, onBase, shapeOf } from '../src/export/flat/figures.testkit'
import { buildPptx, picturesCounted, shapesOfDeck } from '../src/export/pptx'
import { renderSvg, solidPictures } from '../src/export/svg'
import { formatCount } from '../src/factory/words'
import { createDocument, createLayer, createNode } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { loadSample, SAMPLES } from '../src/samples'
import { buildSolid } from '../src/solid/build'
import { LEGO_PERSON } from '../src/solid/testing/figures'
import { EXPORT_PAINTS_AT_MOST, Exporter, ExportError, picturesWithinBound } from './render'
import type { ExportRequestOptions } from './render'

/**
 * The most that the pictures of shapes made of parts may count in an SVG or a deck of the server: what is
 * refused, in which sentence, what still passes, and how many pictures are painted. No server and no browser
 * is started: the exporter is given no built app.
 */

vi.mock('../src/export/flat/artRaster', async (original) => {
  const real = await original<typeof import('../src/export/flat/artRaster')>()
  return { ...real, encodePng: vi.fn(real.encodePng) }
})

vi.mock('../src/solid/build', async (original) => {
  const real = await original<typeof import('../src/solid/build')>()
  return { ...real, buildSolid: vi.fn(real.buildSolid) }
})

/** How many times the one encoder of PNGs was asked. */
const painted = (): number => vi.mocked(encodePng).mock.calls.length
beforeEach(() => {
  vi.mocked(encodePng).mockClear()
})

const most = formatCount(EXPORT_PAINTS_AT_MOST)
const advice = 'Try one layer or one diagram inside it, or export it in the app.'
const refusal = (name: 'SVG' | 'PowerPoint', count: string): string =>
  `This drawing is too large for the server to export as ${name}: the pictures of its shapes made of parts count ${count}, and the server draws ${most} at the most. ${advice}`

/** What an exporter answers an ask with: the refusal's status and sentence, or the file. */
async function asked(exporter: Exporter, doc: ArchDocument, format: string, options: ExportRequestOptions = {}): Promise<{ status: number; says: string } | { bytes: Uint8Array }> {
  try {
    return { bytes: (await exporter.export(doc, format, options)).bytes }
  } catch (error) {
    if (error instanceof ExportError) return { status: error.status, says: error.message }
    throw error
  }
}

/** How many figures stand on the layer `l_few` of the drawing that needs too much. */
const FEW = 3

/**
 * A drawing made from numbers that needs one picture more than the server paints: figures that differ by one
 * number each, `FEW` of them on a layer of their own.
 */
function needsOneMore(): ArchDocument {
  const doc = createDocument('Needs one picture more')
  const few = createLayer('Few', 1, 'l_few')
  doc.layers.push(few)
  for (let at = 0; at <= EXPORT_PAINTS_AT_MOST; at++) doc.nodes[`n_${at}`] = shapeOf(`n_${at}`, at < FEW ? few.id : doc.layers[0].id, figure(at))
  return doc
}

/** A drawing of one shape made of parts, on the base it is given. */
function oneShape(width: number, depth: number, height?: number): ArchDocument {
  const doc = createDocument('One shape')
  doc.nodes.one = onBase(shapeOf('one', doc.layers[0].id, LEGO_PERSON), width, depth, height)
  return doc
}

/** A small drawing with one figure and a plain shape. */
function small(): ArchDocument {
  const doc = createDocument('Small')
  doc.nodes.one = shapeOf('one', doc.layers[0].id, LEGO_PERSON)
  doc.nodes.plain = createNode({ id: 'plain', layerId: doc.layers[0].id, label: 'Plain', x: 300 })
  return doc
}

describe('the one place that decides whether the server paints the pictures of an SVG or a deck', () => {
  it.each(['svg', 'pptx'] as const)('passes a count of exactly the bound as %s', (kind) => {
    expect(() => picturesWithinBound(kind, EXPORT_PAINTS_AT_MOST)).not.toThrow()
    expect(() => picturesWithinBound(kind, 0)).not.toThrow()
  })

  it.each([
    ['svg', 'SVG'],
    ['pptx', 'PowerPoint'],
  ] as const)('refuses one more than the bound as %s, in one sentence', (kind, name) => {
    let refused: unknown
    try {
      picturesWithinBound(kind, EXPORT_PAINTS_AT_MOST + 1)
    } catch (error) {
      refused = error
    }
    expect(refused).toBeInstanceOf(ExportError)
    expect(refused).toMatchObject({ status: 400, message: refusal(name, formatCount(EXPORT_PAINTS_AT_MOST + 1)) })
  })

  it('refuses a count that is no number', () => {
    expect(() => picturesWithinBound('svg', Number.NaN)).toThrow(refusal('SVG', 'more than can be counted'))
    expect(() => picturesWithinBound('pptx', Number.POSITIVE_INFINITY)).toThrow(refusal('PowerPoint', 'more than can be counted'))
  })

  it.each([
    ['svg', 'SVG'],
    ['pptx', 'PowerPoint'],
  ] as const)('says more than can be counted as %s for a count too large to be written as a whole number', (kind, name) => {
    expect(() => picturesWithinBound(kind, 1.27001953125e22)).toThrow(refusal(name, 'more than can be counted'))
    expect(() => picturesWithinBound(kind, Number.MAX_SAFE_INTEGER + 1)).toThrow(refusal(name, 'more than can be counted'))
  })

  it('still writes a count that is large and whole as its number', () => {
    expect(() => picturesWithinBound('svg', 9_922_027_588)).toThrow(refusal('SVG', '9,922,027,588'))
    expect(() => picturesWithinBound('pptx', Number.MAX_SAFE_INTEGER)).toThrow(refusal('PowerPoint', formatCount(Number.MAX_SAFE_INTEGER)))
  })
})

describe('an SVG or a deck whose pictures of shapes made of parts count past the bound, asked of the exporter', () => {
  const oneMore = formatCount(EXPORT_PAINTS_AT_MOST + 1)

  it('refuses a drawing that needs one picture more than the bound, as SVG and as a deck, and paints none', async () => {
    const doc = needsOneMore()
    const exporter = new Exporter({ appUrl: () => null })
    expect(await asked(exporter, doc, 'svg')).toEqual({ status: 400, says: refusal('SVG', oneMore) })
    expect(await asked(exporter, doc, 'pptx')).toEqual({ status: 400, says: refusal('PowerPoint', oneMore) })
    expect(painted()).toBe(0)
  })

  it('refuses one shape on a base far wider than deep, and one on a base with no height, and paints none', async () => {
    const exporter = new Exporter({ appUrl: () => null })
    // A thousand times as wide as deep: its one picture would be as large as about a thousand usual ones.
    const long = oneShape(30_000, 30)
    const counts = picturesCounted(shapesOfDeck(long), EXPORT_PAINTS_AT_MOST)
    expect(counts).toBeGreaterThan(EXPORT_PAINTS_AT_MOST)
    expect(await asked(exporter, long, 'svg')).toEqual({ status: 400, says: refusal('SVG', formatCount(counts)) })
    expect(await asked(exporter, long, 'pptx')).toEqual({ status: 400, says: refusal('PowerPoint', formatCount(counts)) })
    const flat = oneShape(120, 120, 0)
    expect(await asked(exporter, flat, 'svg')).toEqual({ status: 400, says: refusal('SVG', 'more than can be counted') })
    expect(await asked(exporter, flat, 'pptx')).toEqual({ status: 400, says: refusal('PowerPoint', 'more than can be counted') })
    expect(painted()).toBe(0)
  })

  it('says more than can be counted for one shape on a base that is next to no height', async () => {
    const exporter = new Exporter({ appUrl: () => null })
    const thin = oneShape(120, 120, 0.000000001)
    expect(await asked(exporter, thin, 'svg')).toEqual({ status: 400, says: refusal('SVG', 'more than can be counted') })
    expect(await asked(exporter, thin, 'pptx')).toEqual({ status: 400, says: refusal('PowerPoint', 'more than can be counted') })
    expect(painted()).toBe(0)
  })

  it('builds no solid again for a drawing read from its text that the count refuses', async () => {
    const written = createDocument('A hundred on long bases')
    // From 400 on: figures that no other row has built. Each on a base far wider than deep: together they count past the bound.
    for (let at = 0; at < 100; at++) written.nodes[`n_${at}`] = onBase(shapeOf(`n_${at}`, written.layers[0].id, figure(400 + at)), 3_000, 30)
    const { doc } = parseDocument(serializeDocument(written))
    expect(Object.keys(doc.nodes)).toHaveLength(100)
    vi.mocked(buildSolid).mockClear()
    const exporter = new Exporter({ appUrl: () => null })
    expect(await asked(exporter, doc, 'svg')).toMatchObject({ status: 400 })
    expect(await asked(exporter, doc, 'pptx')).toMatchObject({ status: 400 })
    expect(vi.mocked(buildSolid)).not.toHaveBeenCalled()
    expect(painted()).toBe(0)
  })

  it('makes one layer of that drawing, and paints the figures of that layer alone', async () => {
    const exporter = new Exporter({ appUrl: () => null })
    const svg = await asked(exporter, needsOneMore(), 'svg', { layer: 'l_few' })
    expect('bytes' in svg && new TextDecoder().decode(svg.bytes).match(/<image /g)).toHaveLength(FEW)
    expect(painted()).toBe(FEW)
    const deck = await asked(exporter, needsOneMore(), 'pptx', { layer: 'l_few' })
    expect('bytes' in deck && deck.bytes.length).toBeGreaterThan(1_000)
    expect(painted()).toBe(FEW * 2)
  })

  it('makes a small drawing with the same exporter right after a refusal, and answers the JSON of the refused drawing', async () => {
    const exporter = new Exporter({ appUrl: () => null })
    const doc = needsOneMore()
    expect(await asked(exporter, doc, 'pptx')).toHaveProperty('status', 400)
    const svg = await asked(exporter, small(), 'svg')
    expect('bytes' in svg && new TextDecoder().decode(svg.bytes)).toContain('<image ')
    const json = await asked(exporter, doc, 'json')
    expect('bytes' in json && Object.keys(JSON.parse(new TextDecoder().decode(json.bytes)).nodes)).toHaveLength(EXPORT_PAINTS_AT_MOST + 1)
  })

  it('refuses it in the same sentence where a command exports a file by itself', async () => {
    const alone = new Exporter({ appUrl: () => null, alone: true })
    expect(await asked(alone, needsOneMore(), 'svg')).toEqual({ status: 400, says: refusal('SVG', oneMore) })
    expect(await asked(alone, needsOneMore(), 'pptx')).toEqual({ status: 400, says: refusal('PowerPoint', oneMore) })
    expect(painted()).toBe(0)
  })
})

describe('an SVG or a deck whose pictures count within the bound, asked of the exporter', () => {
  it('paints no more than the count said for a deck with a diagram inside', async () => {
    const doc = figuresOnLayers()
    const counted = picturesCounted(shapesOfDeck(doc), EXPORT_PAINTS_AT_MOST)
    expect(await asked(new Exporter({ appUrl: () => null }), doc, 'pptx')).toHaveProperty('bytes')
    expect(painted()).toBe(counted)
    expect(counted).toBe(4)
  })

  it('gives the SVG and the deck that the drawing gave before its pictures were counted', async () => {
    const doc = figuresOnLayers()
    const exporter = new Exporter({ appUrl: () => null })
    const svg = await asked(exporter, doc, 'svg')
    // Every shape of the diagram is handed a picture here, drawn or not: the file is the same to the letter.
    const before = renderSvg(doc, { embedFont: true, solidPictures: await solidPictures(doc) }).svg
    expect('bytes' in svg && new TextDecoder().decode(svg.bytes)).toBe(before)

    const entries = async (bytes: ArrayBuffer | Uint8Array): Promise<Record<string, string>> => {
      const zip = await JSZip.loadAsync(bytes)
      const names = Object.keys(zip.files).filter((name) => !zip.files[name].dir && name !== 'docProps/core.xml')
      return Object.fromEntries(await Promise.all(names.map(async (name) => [name, await zip.files[name].async('base64')] as const)))
    }
    const deck = await asked(exporter, doc, 'pptx')
    const plain = await entries(await (await buildPptx(doc)).arrayBuffer())
    expect(Object.keys(plain).length).toBeGreaterThan(10)
    expect('bytes' in deck && (await entries(deck.bytes))).toEqual(plain)
  })

  it('needs less than a tenth of the bound for every example of the app', () => {
    const counts = SAMPLES.map((sample) => [sample.id, picturesCounted(shapesOfDeck(loadSample(sample.id) as ArchDocument), EXPORT_PAINTS_AT_MOST)] as const)
    expect(counts.filter(([, count]) => count >= EXPORT_PAINTS_AT_MOST / 10)).toEqual([])
    expect(counts.length).toBeGreaterThan(10)
  })
})
