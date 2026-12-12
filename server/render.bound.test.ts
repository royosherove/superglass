import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { crowdedDocument } from '../src/export/flat/testDiagrams'
import { buildPptx, heldByDeck } from '../src/export/pptx'
import { formatCount } from '../src/factory/words'
import { createDocument, createEdge, createNode } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { loadSample, SAMPLES } from '../src/samples'
import { drawnWithinBound, EXPORT_DRAWS_AT_MOST, Exporter, ExportError } from './render'
import type { ExportRequestOptions } from './render'

/**
 * The most that the server draws into an SVG or a deck: what is refused, in which sentence, and what still
 * passes. No server and no browser is started: the exporter is given no built app.
 */

const most = formatCount(EXPORT_DRAWS_AT_MOST)
const advice = 'Export one layer or one diagram inside it, or export it in the app.'

/** What an exporter answers an ask with: the refusal's status and sentence, or the file. */
async function asked(exporter: Exporter, doc: ArchDocument, format: string, options: ExportRequestOptions = {}): Promise<{ status: number; says: string } | { bytes: Uint8Array }> {
  try {
    return { bytes: (await exporter.export(doc, format, options)).bytes }
  } catch (error) {
    if (error instanceof ExportError) return { status: error.status, says: error.message }
    throw error
  }
}

/** How many shapes the drawing that holds too much has: few enough for a file to bring it. */
const SHAPES = EXPORT_DRAWS_AT_MOST / 5 + 1

/**
 * A drawing made from numbers that holds one thing more than the server draws: shapes in a row, each joined to
 * the next by a connector with three bend points.
 */
function holdsTooMuch(): ArchDocument {
  const doc = createDocument('Holds too much')
  for (let at = 0; at < SHAPES; at++) doc.nodes[`n_${at}`] = createNode({ id: `n_${at}`, layerId: doc.layers[0].id, x: at * 200, z: 0, label: `S${at}` })
  for (let at = 1; at < SHAPES; at++) {
    const bends = [50, 100, 150].map((along, i) => ({ x: (at - 1) * 200 + along, z: i === 1 ? -120 : 120 }))
    doc.edges[`e_${at}`] = { ...createEdge({ id: `e_${at}`, source: `n_${at - 1}`, target: `n_${at}` }), waypoints: bends }
  }
  return doc
}

/** A drawing that holds a ninth of what the server draws, and whose slides would draw more than it draws: every loop and connector stands on four pages or more. */
const drawsTooMuch = (): ArchDocument => crowdedDocument(3_000, 2_000)

describe('the one place that decides whether the server draws an SVG or a deck', () => {
  it.each(['svg', 'pptx'] as const)('passes a count of exactly the bound as %s', (kind) => {
    expect(() => drawnWithinBound(kind, EXPORT_DRAWS_AT_MOST, 'draws')).not.toThrow()
    expect(() => drawnWithinBound(kind, EXPORT_DRAWS_AT_MOST, 'holds')).not.toThrow()
    expect(() => drawnWithinBound(kind, 0, 'draws')).not.toThrow()
  })

  const over = formatCount(EXPORT_DRAWS_AT_MOST + 1)
  it.each([
    ['svg', 'draws', `This drawing is too large for the server to export as SVG: its picture would draw ${over} shapes and lines, and the server draws ${most} at the most. ${advice}`],
    ['pptx', 'draws', `This drawing is too large for the server to export as PowerPoint: its slides would draw ${over} shapes and lines, and the server draws ${most} at the most. ${advice}`],
    ['svg', 'holds', `This drawing is too large for the server to export as SVG: it holds ${over} shapes and lines, and the server draws ${most} at the most. ${advice}`],
    ['pptx', 'holds', `This drawing is too large for the server to export as PowerPoint: it holds ${over} shapes and lines, and the server draws ${most} at the most. ${advice}`],
  ] as const)('refuses the bound and one as %s (%s) with status 400 and one sentence', (kind, counted, sentence) => {
    let refusal: unknown
    try {
      drawnWithinBound(kind, EXPORT_DRAWS_AT_MOST + 1, counted)
    } catch (error) {
      refusal = error
    }
    expect(refusal).toBeInstanceOf(ExportError)
    expect((refusal as ExportError).status).toBe(400)
    expect((refusal as ExportError).message).toBe(sentence)
  })

  it('refuses a count that is no number', () => {
    expect(() => drawnWithinBound('svg', Number.NaN, 'draws')).toThrow(ExportError)
    expect(() => drawnWithinBound('pptx', Number.POSITIVE_INFINITY, 'draws')).toThrow(ExportError)
  })
})

describe('an SVG or a deck of a drawing that is past the bound, asked of the exporter', () => {
  it('refuses a drawing that holds more than the bound, as SVG and as a deck, before anything is built', async () => {
    const doc = holdsTooMuch()
    const holds = formatCount(EXPORT_DRAWS_AT_MOST + 1)
    const exporter = new Exporter({ appUrl: () => null })
    // The whole drawing as SVG and as a deck: neither is built.
    expect(await asked(exporter, doc, 'svg')).toEqual({ status: 400, says: `This drawing is too large for the server to export as SVG: it holds ${holds} shapes and lines, and the server draws ${most} at the most. ${advice}` })
    expect(await asked(exporter, doc, 'pptx')).toEqual({ status: 400, says: `This drawing is too large for the server to export as PowerPoint: it holds ${holds} shapes and lines, and the server draws ${most} at the most. ${advice}` })
  })

  it('refuses a deck whose slides would draw more than the bound though the drawing holds far less, and names nothing of the drawing', async () => {
    const doc = drawsTooMuch()
    expect(heldByDeck(doc)).toBeLessThan(EXPORT_DRAWS_AT_MOST / 5)
    const refused = await asked(new Exporter({ appUrl: () => null }), doc, 'pptx')
    if (!('says' in refused)) throw new Error('The deck was not refused.')
    expect(refused.status).toBe(400)
    const counted = /^This drawing is too large for the server to export as PowerPoint: its slides would draw ([0-9,]+) shapes and lines, and the server draws ([0-9,]+) at the most\. (.*)$/.exec(refused.says)
    expect(counted?.[2]).toBe(most)
    expect(counted?.[3]).toBe(advice)
    expect(Number(counted?.[1].replaceAll(',', ''))).toBeGreaterThan(EXPORT_DRAWS_AT_MOST)
    expect(refused.says).not.toContain(doc.name)
  })

  it('makes the deck of one layer of that drawing, and a small deck right after a refusal, with the same exporter', async () => {
    const doc = drawsTooMuch()
    const exporter = new Exporter({ appUrl: () => null })
    expect('says' in (await asked(exporter, doc, 'pptx'))).toBe(true)
    const layer = await asked(exporter, doc, 'pptx', { layer: doc.layers[0].id })
    if (!('bytes' in layer)) throw new Error(`One layer was refused: ${layer.says}`)
    const slides = Object.keys((await JSZip.loadAsync(layer.bytes)).files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    expect(slides.length).toBeGreaterThan(1)
    const small = await asked(exporter, loadSample(SAMPLES[0].id) as ArchDocument, 'pptx')
    // A .pptx is a zip archive.
    expect('bytes' in small && [...small.bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04])
  })

  it('answers the JSON of a drawing that it does not draw', async () => {
    const answer = await asked(new Exporter({ appUrl: () => null }), holdsTooMuch(), 'json')
    if (!('bytes' in answer)) throw new Error(`The JSON was refused: ${answer.says}`)
    expect(Object.keys((JSON.parse(new TextDecoder().decode(answer.bytes)) as ArchDocument).nodes)).toHaveLength(SHAPES)
  })
})

describe('the examples of the app, each as a deck with every option at its default', () => {
  /** What the slides of a deck would draw: the deck says its count and no slide is made. */
  async function slidesDraw(doc: ArchDocument): Promise<number> {
    const counted = new Error('counted')
    let drawn = -1
    await buildPptx(doc, {
      beforeDrawing: (count) => {
        drawn = count
        throw counted
      },
    }).catch((error: unknown) => {
      if (error !== counted) throw error
    })
    return drawn
  }

  it('each count under a tenth of the bound', async () => {
    const counts: Record<string, number> = {}
    for (const sample of SAMPLES) counts[sample.id] = await slidesDraw(loadSample(sample.id) as ArchDocument)
    const heavy = Object.entries(counts).filter(([, drawn]) => drawn < 1 || drawn >= EXPORT_DRAWS_AT_MOST / 10)
    expect(heavy).toEqual([])
    expect(Object.keys(counts).length).toBeGreaterThan(10)
  }, 60_000)
})
