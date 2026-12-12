import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { createEdge } from '../model/defaults'
import { withManyHomeLoops } from '../model/testing/homeLoops'
import type { ArchDocument } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { drawnOnPages, heldByDiagrams } from './flat/drawn'
import { nestedDocument } from './flat/testDiagrams'
import { buildPptx, heldByDeck } from './pptx'
import type { PptxOptions } from './pptx'
import { heldBySvg, renderSvg } from './svg'

/** A drawing of two layers with a diagram inside, two loops and a connector with bend points. */
function drawing(): ArchDocument {
  const doc = withManyHomeLoops(nestedDocument(), 2)
  doc.edges.e_bent = { ...createEdge({ id: 'e_bent', source: 's0', target: 's1' }), waypoints: [{ x: 100, z: 700 }, { x: 300, z: 100 }] }
  return doc
}

/** The slides of a deck, in their order, as the texts that the file holds. */
async function slidesOf(doc: ArchDocument, opts: PptxOptions = {}): Promise<string[]> {
  const zip = await JSZip.loadAsync(await (await buildPptx(doc, opts)).arrayBuffer())
  const names = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
  const inOrder = names.sort((a, b) => Number(/\d+/.exec(a)?.[0]) - Number(/\d+/.exec(b)?.[0]))
  return Promise.all(inOrder.map((name) => (zip.file(name) as JSZip.JSZipObject).async('string')))
}

describe('beforeDrawing: an export says how much its pages draw before it draws them', () => {
  it('says once how much the one page of an SVG draws', () => {
    const doc = drawing()
    const said: number[] = []
    renderSvg(doc, { beforeDrawing: (drawn) => said.push(drawn) })
    expect(said).toEqual([drawnOnPages([buildFlatDiagram(doc, {})])])
    expect(said[0]).toBeGreaterThan(0)
  })

  it('makes no SVG when it throws', () => {
    expect(() =>
      renderSvg(drawing(), {
        beforeDrawing: () => {
          throw new Error('not this one')
        },
      }),
    ).toThrow('not this one')
  })

  it('says once how much the slides of a deck draw: the open diagram, its layers and the diagrams inside', async () => {
    const doc = drawing()
    const said: number[] = []
    const whole = (await slidesOf(doc, { beforeDrawing: (drawn) => said.push(drawn) })).length
    expect(said).toHaveLength(1)
    const open = drawnOnPages([buildFlatDiagram(doc, {})])
    // The open diagram is drawn whole and once more layer by layer; the diagrams inside come on top.
    expect(said[0]).toBeGreaterThan(2 * open)
    // A deck without the slides of its layers and without the diagrams inside draws the open diagram once.
    const narrow: number[] = []
    const slides = await slidesOf(doc, { perLayer: false, includeSubDiagrams: false, beforeDrawing: (drawn) => narrow.push(drawn) })
    expect(narrow).toEqual([open])
    expect(slides.length).toBeLessThan(whole)
  })

  it('makes no deck when it throws', async () => {
    const refused = buildPptx(drawing(), {
      beforeDrawing: () => {
        throw new Error('not this one')
      },
    })
    await expect(refused).rejects.toThrow('not this one')
  })

  it('draws the same picture and the same slides whether or not it is asked', async () => {
    const doc = drawing()
    const asked = { beforeDrawing: (): void => undefined }
    expect(renderSvg(doc, asked).svg).toBe(renderSvg(doc).svg)
    const slides = await slidesOf(doc)
    expect(slides.length).toBeGreaterThan(4)
    expect(await slidesOf(doc, asked)).toEqual(slides)
  })
})

describe('how much an export holds, asked before anything is laid out', () => {
  it('an SVG holds the open diagram, and less of it for the layers that are asked for', () => {
    const doc = drawing()
    expect(heldBySvg(doc)).toBe(heldByDiagrams(doc, undefined, false))
    expect(heldBySvg(doc, { layerIds: [doc.layers[0].id] })).toBeLessThan(heldBySvg(doc))
  })

  it('a deck holds the diagrams inside too, unless they are left out', () => {
    const doc = drawing()
    expect(heldByDeck(doc)).toBe(heldByDiagrams(doc, undefined, true))
    expect(heldByDeck(doc)).toBeGreaterThan(heldBySvg(doc))
    expect(heldByDeck(doc, { includeSubDiagrams: false })).toBe(heldBySvg(doc))
  })
})
