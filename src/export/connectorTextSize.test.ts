import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'

/** A text that the flat drawing breaks into several lines at the usual size. */
const TEXT = 'asks the reviewer to look at the whole change once more'
/** The size of the text on a connector while neither it nor its drawing says one. */
const USUAL = connectorTextSize(undefined, {})

/** Two shapes and the connector `ab` between them, which says this size for its text, or none. */
function diagram(own?: number, ofDrawing?: number): ArchDocument {
  const made = createDocument('exported')
  made.nodes.a = createNode({ id: 'a', kind: 'box', label: 'Asker', x: 0, z: 0, layerId: made.layers[0].id })
  made.nodes.b = createNode({ id: 'b', kind: 'box', label: 'Answerer', x: 900, z: 0, layerId: made.layers[0].id })
  made.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label: TEXT, style: own === undefined ? {} : { fontSize: own } })
  if (ofDrawing !== undefined) made.settings.connectorFontSize = ofDrawing
  return made
}

const SIZES: Array<[said: string, own: number | undefined, ofDrawing: number | undefined]> = [
  ['the usual size where neither the connector nor its drawing says one', undefined, undefined],
  ['the size its drawing says for every connector', undefined, USUAL * 2],
  ['its own size where it says one', USUAL * 2, USUAL * 3],
]

/** The label of the one connector as the flat drawing lays it. */
function labelOf(doc: ArchDocument) {
  const label = buildFlatDiagram(doc).layers.flatMap((layer) => layer.connectors)[0].label
  if (!label) throw new Error('the connector has no label in the flat drawing')
  return label
}

/** The size of the run of the deck that begins with these words, in hundredths of a point. */
async function sizeOnSlide(doc: ArchDocument, words: string): Promise<number> {
  const zip = await JSZip.loadAsync(await (await buildPptx(doc)).arrayBuffer())
  const slides = await Promise.all(Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).map((name) => zip.file(name)!.async('string')))
  const run = slides.flatMap((slide) => slide.split('<a:r>')).find((piece) => piece.includes(`<a:t>${words}`))
  expect(run, slides.join('\n').slice(0, 3000)).toBeDefined()
  return Number(/\bsz="(\d+)"/.exec(run ?? '')?.[1])
}

describe('the text on a connector in the flat drawing', () => {
  it.each(SIZES)('is laid at %s, each line as high as that size makes it', (_, own, ofDrawing) => {
    const doc = diagram(own, ofDrawing)
    const size = connectorTextSize(doc.edges.ab, doc.settings)
    const label = labelOf(doc)
    expect(label.fontSize).toBe(size)
    expect(label.height).toBe(label.lines.length * label.lineHeight)
    expect(label.lineHeight / label.fontSize).toBe(labelOf(diagram()).lineHeight / USUAL)
  })

  it('breaks its lines where it breaks them at the usual size: the width it may take grows with the size', () => {
    const usual = labelOf(diagram())
    expect(usual.lines.length).toBeGreaterThan(1)
    for (const times of [0.5, 2, 4]) {
      const label = labelOf(diagram(USUAL * times))
      expect(label.lines).toEqual(usual.lines)
      expect(label.maxWidth).toBe(usual.maxWidth * times)
      expect(label.width).toBeCloseTo(usual.width * times, 6)
    }
  })

  it('keeps the padding and the corner of its plate at every size', () => {
    expect(labelOf(diagram(USUAL * 4)).plate).toEqual(labelOf(diagram()).plate)
  })
})

describe('the text on a connector in an SVG and on a slide', () => {
  it.each(SIZES)('is written at %s in the SVG', (_, own, ofDrawing) => {
    const doc = diagram(own, ofDrawing)
    const size = connectorTextSize(doc.edges.ab, doc.settings)
    const texts = renderSvg(doc).svg.split('<text').filter((piece) => piece.includes(labelOf(doc).lines[0]))
    expect(texts).toHaveLength(1)
    expect(texts[0]).toContain(`font-size="${size}"`)
  })

  it('is twice as large on a slide at twice the size, of the connector or of the drawing', async () => {
    const first = labelOf(diagram()).lines[0]
    const usual = await sizeOnSlide(diagram(), first)
    expect(usual).toBeGreaterThan(0)
    expect((await sizeOnSlide(diagram(USUAL * 2), first)) / usual).toBeCloseTo(2, 1)
    expect((await sizeOnSlide(diagram(undefined, USUAL * 2), first)) / usual).toBeCloseTo(2, 1)
  })
})
