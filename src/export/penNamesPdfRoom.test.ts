// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CUBIC } from '../freehand/line'
import { FREEHAND_NAMES } from '../freehand/on'
import { penWords } from '../freehand/penWords'
import { createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { bundledAdvance } from '../scene/nodes/fontMetrics'
import { buildFlatDiagram } from './flat/build'
import { penRoom } from './flat/penNames'
import { renderFlatSvg } from './svg'
import { curvesIn, streamsOf, writtenPdf } from './testing/pdfDrawn'
import { timesIn } from './testing/pdfFile'
import { textsOf } from './testing/pdfWords'
import { curvesOf, penDrawing } from './testing/penNameFiles'
import type { MadeShape } from './testing/penNameFiles'
import { penPart } from './testing/penPart'

/*
 * One written PDF has one room of pen strokes for all its pages: the open diagram, each diagram inside it and
 * each of their layers draw on the same room, and a page that finds it spent prints its names. Held by counts.
 * The rows take names as a part by hand, which the one place does not say.
 */

vi.mock('../freehand/on', async (original) => (await import('./testing/penPart')).penPartTaken(await original<typeof import('../freehand/on')>()))

/** Twelve small letters. */
const TWELVE = 'weighandpack'
/** How many cubics the pen lays for a name of one line. */
const weighs = (name: string): number => (penWords([name], 15, 'regular', 'made-up|name', bundledAdvance)?.[0].cubics.length ?? 0) / CUBIC
/** How many names of twelve letters a drawing may hold and still be written by the pen. */
const MOST_NAMES = Math.floor(FREEHAND_NAMES / weighs(TWELVE))

const text = (id: string, label: string): MadeShape => ({ id, kind: 'text', label })
const penCurves = (svg: string): number => [...svg.matchAll(/role="img">\s*<title>[^<]*<\/title>\s*<path d="([^"]*)"/g)].reduce((sum, found) => sum + curvesOf(found[1]), 0)

/** A drawing of `inside` doors, each with a diagram inside of `names` text shapes of twelve letters: every diagram weighs under what the names of a drawing may weigh. */
function yardOfDoors(inside: number, names: number): ArchDocument {
  const doc = penDrawing(Array.from({ length: inside }, (_, at): MadeShape => ({ id: `door${at}`, kind: 'box', label: `Door ${at}` })))
  doc.diagrams = {}
  for (let at = 0; at < inside; at++) {
    const nodes: ArchDocument['nodes'] = {}
    for (let nth = 0; nth < names; nth++) nodes[`d${at}t${nth}`] = createNode({ id: `d${at}t${nth}`, kind: 'text', label: TWELVE, layerId: 'ground', x: (nth % 40) * 400, z: Math.floor(nth / 40) * 250 })
    doc.diagrams[`in${at}`] = { id: `in${at}`, name: `Inside ${at}`, layers: [{ ...doc.layers[0] }], groundLayerId: 'ground', nodes, edges: {}, views: [] }
    doc.nodes[`door${at}`] = { ...doc.nodes[`door${at}`], explodesTo: `in${at}` }
  }
  return doc
}

/** The same file with every name printed: the one place asked as it is. */
async function printedPdf(doc: ArchDocument): Promise<string> {
  penPart.taken = false
  try {
    return await writtenPdf(doc, {})
  } finally {
    penPart.taken = true
  }
}

beforeEach(() => {
  penPart.taken = true
})

describe('the room of pen strokes of a written file', () => {
  it('a room that is handed to the writer is drawn on by each text that it writes, and a text that finds it spent prints its names', () => {
    const flat = buildFlatDiagram(penDrawing([text('one', TWELVE), text('two', TWELVE)]))
    const room = penRoom()
    expect(penCurves(renderFlatSvg(flat, { penRoom: room }).svg)).toBe(2 * weighs(TWELVE))
    expect(room.left).toBe(FREEHAND_NAMES - 2 * weighs(TWELVE))
    renderFlatSvg(flat, { penRoom: room })
    expect(room.left).toBe(FREEHAND_NAMES - 4 * weighs(TWELVE))
    const short = { left: 2 * weighs(TWELVE) - 1 }
    const spent = renderFlatSvg(flat, { penRoom: short }).svg
    expect(penCurves(spent)).toBe(weighs(TWELVE))
    expect(short.left).toBe(0)
    expect(spent.match(/<text[ >]/g)).toHaveLength(1)
    expect(penCurves(renderFlatSvg(flat, { penRoom: short }).svg)).toBe(0)
    // Without a room the text is a file by itself.
    expect(penCurves(renderFlatSvg(flat).svg)).toBe(2 * weighs(TWELVE))
  })

  it('a small drawing of two layers is written by the pen on every page of its PDF: each name on the page of the whole and on the page of its layer', async () => {
    const twoLayers = (name: string): ArchDocument => {
      const doc = penDrawing([text('one', name), text('two', name)])
      doc.layers.push({ ...doc.layers[0], id: 'upper', name: 'Upper' })
      doc.nodes.two = { ...doc.nodes.two, layerId: 'upper' }
      return doc
    }
    const pen = await writtenPdf(twoLayers(TWELVE), {})
    expect(timesIn(pen, '/Type /Page\n')).toBe(3)
    expect(curvesIn(streamsOf(pen)) - curvesIn(streamsOf(await writtenPdf(twoLayers(''), {})))).toBe(4 * weighs(TWELVE))
    expect(textsOf(pen).filter((written) => !written.painted).map((written) => written.words)).toEqual([TWELVE, TWELVE, TWELVE, TWELVE])
  })

  it('three diagrams inside, each of as many names as one drawing may hold: the PDF holds no more cubics of names than one drawing may weigh, and every name of every page is in it once, by the pen or printed', async () => {
    const doc = yardOfDoors(3, MOST_NAMES)
    const printed = await printedPdf(doc)
    const pen = await writtenPdf(doc, {})
    const pages = timesIn(pen, '/Type /Page\n')
    expect(pages).toBeGreaterThan(100)
    expect(timesIn(printed, '/Type /Page\n')).toBe(pages)
    const curves = curvesIn(streamsOf(pen)) - curvesIn(streamsOf(printed))
    expect(curves).toBeLessThanOrEqual(FREEHAND_NAMES)
    expect(curves).toBeGreaterThan(FREEHAND_NAMES - 2 * weighs(TWELVE))
    const texts = textsOf(pen)
    const unpainted = texts.filter((written) => !written.painted)
    expect(unpainted.length).toBeGreaterThan(MOST_NAMES - 10)
    expect(unpainted.length).toBeLessThanOrEqual(MOST_NAMES + 3 * 2)
    expect(texts).toHaveLength(textsOf(printed).length)
    expect(texts.map((written) => written.words).sort()).toEqual(textsOf(printed).map((written) => written.words).sort())
  }, 120_000)
})
