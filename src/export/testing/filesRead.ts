import { inflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { expect } from 'vitest'
import type { ArchDocument } from '../../model/types'
import type { Box } from '../flat/path'
import { buildPdf } from '../pdf'
import { buildPptx } from '../pptx'

/** What a test reads of a PDF and of a deck that the exporters made of a drawing. */

function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

/** How many outlines the PDF of a drawing fills and how many it strokes, and how many times it asks for round ends. */
export async function paintedInPdf(doc: ArchDocument): Promise<{ filled: number; stroked: number; roundEnds: number }> {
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
export interface SlideObject {
  name: string
  box: Box
  xml: string
}

/** The objects of the slide that shows the diagram (the deck's first slide is its title). */
export async function slideObjects(doc: ArchDocument): Promise<SlideObject[]> {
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
