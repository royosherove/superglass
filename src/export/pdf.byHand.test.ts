// @vitest-environment jsdom
import { inflateSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { buildPdf } from './pdf'

/*
 * A PDF is the drawing's SVG converted: under a set that draws lines by hand it has the lines of the pen.
 */

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand. No set of the build says it yet.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

/** One box with no name: its border is four straight sides, or eight curves of the pen. */
function drawing(theme: string): ArchDocument {
  const doc = createDocument('By hand')
  doc.settings.shapeTheme = theme
  doc.nodes['n-one'] = createNode({ id: 'n-one', kind: 'box', layerId: doc.layers[0].id, label: '' })
  return doc
}

function bytesOf(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer().then((buffer) => new Uint8Array(buffer))
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

/** The drawing instructions of a PDF: every stream of it that inflates. */
async function drawnIn(doc: ArchDocument): Promise<string> {
  const raw = Buffer.from(await bytesOf(await buildPdf(doc, { includeSubDiagrams: false, perLayer: false }))).toString('latin1')
  let content = ''
  for (const found of raw.matchAll(/stream\r?\n/g)) {
    const start = (found.index ?? 0) + found[0].length
    try {
      content += inflateSync(Buffer.from(raw.slice(start, raw.indexOf('endstream', start)), 'latin1')).toString('latin1') + '\n'
    } catch {
      // not a deflated stream
    }
  }
  return content
}

/** How many curves the instructions draw, and whether a stroke is given round ends. */
const curves = (content: string): number => content.match(/ c\n/g)?.length ?? 0
const roundEnds = (content: string): boolean => /(^|\n)1 J\n/.test(content)

describe('a PDF of a drawing whose set draws lines by hand', () => {
  it('draws the border of a box as the eight curves of the pen, with round ends, where a set of exact lines draws none', async () => {
    const exact = await drawnIn(drawing(CLASSIC_THEME))
    const byHand = await drawnIn(drawing('quill'))
    // And under them the 17 lines of its fill.
    expect(curves(byHand) - curves(exact)).toBe(8 + 17)
    expect(roundEnds(byHand)).toBe(true)
    expect(roundEnds(exact)).toBe(false)
  })
})
