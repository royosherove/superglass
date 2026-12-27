import { inflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { expect } from 'vitest'
import type { ArchDocument } from '../../model/types'
import type { Box } from '../flat/path'
import { addConnector } from '../flat/pptxConnectors'
import type { FlatConnector } from '../flat/types'
import { buildPdf } from '../pdf'
import { buildPptx, loadPptxGen } from '../pptx'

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

/** The strengths at which the PDF of a drawing fills what it paints, as its graphics states say them: each once, the least first. A text is filled. */
export async function fillStrengthsInPdf(doc: ArchDocument): Promise<number[]> {
  const raw = Buffer.from(await bytesOf(await buildPdf(doc))).toString('latin1')
  return [...new Set([...raw.matchAll(/\/ca ([\d.]+)/g)].map((found) => Number(found[1])))].sort((a, b) => a - b)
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
  return objectsIn((await zip.file('ppt/slides/slide2.xml')?.async('string')) ?? '')
}

/** The units in which a slide says a place and a width: so many for a point, 72 points for an inch. */
export const EMU_A_POINT = 12700

/** The objects of every slide of the deck of a drawing, in the order of the slides. */
export async function deckObjects(doc: ArchDocument): Promise<SlideObject[][]> {
  const zip = await JSZip.loadAsync(await bytesOf(await buildPptx(doc)))
  const slides = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
  return Promise.all(slides.map(async (_, at) => objectsIn((await zip.file(`ppt/slides/slide${at + 1}.xml`)?.async('string')) ?? '')))
}

/** Inches for a unit of the drawing on the slide of `connectorOnSlide`, where nothing else is said. */
export const INCHES_A_UNIT = 0.01

/**
 * The objects that the deck lays for one connector of a flat drawing, on a slide of its own: a unit of the
 * drawing is `inchesAUnit` there, counted from one inch inside the corner of the slide.
 */
export async function connectorOnSlide(connector: FlatConnector, inchesAUnit = INCHES_A_UNIT): Promise<SlideObject[]> {
  const deck = new (await loadPptxGen())()
  const place = (units: number): number => 1 + units * inchesAUnit
  addConnector(deck.addSlide(), connector, { scale: inchesAUnit, x: place, y: place, fontFace: 'Arial' })
  const zip = await JSZip.loadAsync((await deck.write({ outputType: 'arraybuffer' })) as ArrayBuffer)
  return objectsIn((await zip.file('ppt/slides/slide1.xml')?.async('string')) ?? '')
}

/** What a slide says of the line of an object: how wide it is in points, its dash word, the line ends that it wears, and whether it is a freeform. */
export function lineOf({ xml }: SlideObject): { points: number; dash: string | null; ends: string[]; freeform: boolean } {
  return {
    points: Number(/<a:ln w="(\d+)"/.exec(xml)?.[1]) / EMU_A_POINT,
    dash: /<a:prstDash val="([^"]+)"/.exec(xml)?.[1] ?? null,
    ends: [...xml.matchAll(/<a:(?:headEnd|tailEnd) type="([^"]+)"/g)].map(([, kind]) => kind),
    freeform: xml.includes('<a:custGeom>'),
  }
}

/** The letters of an object without the number that a slide gives it for its place among the objects. */
export const lettersOf = ({ xml }: SlideObject): string => xml.replace(/<p:cNvPr id="\d+"/, '<p:cNvPr id=""')

/**
 * How many inches a unit of the drawing is on its slide: read off two shapes that the slide laid, the first
 * object of each name, whose middles stand `apart` units from each other along the page.
 */
export function inchesAUnitOn(objects: SlideObject[], [first, second]: readonly [string, string], apart: number): number {
  const middle = (name: string): number => {
    const { box } = objects.find((object) => object.name === name) as SlideObject
    return (box.minX + box.maxX) / 2
  }
  return Math.abs(middle(second) - middle(first)) / apart / (72 * EMU_A_POINT)
}

function objectsIn(xml: string): SlideObject[] {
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
