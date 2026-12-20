import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { createEdge } from '../model/defaults'
import { withManyHomeLoops } from '../model/testing/homeLoops'
import type { ArchDocument } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { drawnOnPages, heldByDiagrams } from './flat/drawn'
import { gridDocument, nestedDocument } from './flat/testDiagrams'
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

/** A function that counts how often it is asked, and throws `STOP` at the asking `stopAt`. */
const STOP = new Error('stop here')
function asker(stopAt = 0): { asked: number; whileWorking: () => void } {
  const asker = {
    asked: 0,
    whileWorking: (): void => {
      asker.asked++
      if (asker.asked === stopAt) throw STOP
    },
  }
  return asker
}

/** The two files that are laid out before they are written, each made from a drawing with these options. */
const WRITERS = [
  ['an SVG', async (doc: ArchDocument, opts: Pick<PptxOptions, 'beforeDrawing' | 'whileWorking'> = {}): Promise<unknown> => renderSvg(doc, opts).svg],
  ['a deck', (doc: ArchDocument, opts: Pick<PptxOptions, 'beforeDrawing' | 'whileWorking'> = {}): Promise<unknown> => slidesOf(doc, opts)],
] as const

describe('whileWorking: an export asks before each thing that it lays out', () => {
  /** How often the function is asked before the count of the pages is said, and after it. */
  async function askings(make: (typeof WRITERS)[number][1], doc: ArchDocument): Promise<{ before: number; after: number }> {
    const counted = asker()
    let before = -1
    await make(doc, { whileWorking: counted.whileWorking, beforeDrawing: () => (before = counted.asked) })
    return { before, after: counted.asked - before }
  }

  it.each(WRITERS)('%s asks while its pages are laid out, more often for more', async (_, make) => {
    const few = await askings(make, gridDocument(200, 200))
    expect(few.before).toBeGreaterThanOrEqual(200)
    expect((await askings(make, gridDocument(400, 400))).before).toBeGreaterThan(few.before)
  })

  it('a deck asks no more once its slides are counted', async () => {
    expect((await askings(WRITERS[1][1], gridDocument(200, 200))).after).toBe(0)
  })

  it('an SVG asks at every two hundredth thing while its text is written, and is not made when the function throws there', async () => {
    const [, svg] = WRITERS[0]
    // A thousand shapes and no connector: a thousand things of one layer.
    const doc = gridDocument(1000, 0)
    const { before, after } = await askings(svg, doc)
    expect(after).toBe(5)
    await expect(svg(doc, { whileWorking: asker(before + 1).whileWorking })).rejects.toBe(STOP)
  })

  it.each(WRITERS)('%s is not made when the function throws, and what it threw comes out as it is', async (_, make) => {
    const doc = drawing()
    const whole = (await askings(make, structuredClone(doc))).before
    for (const at of [1, Math.ceil(whole / 2), whole]) {
      await expect(make(structuredClone(doc), { whileWorking: asker(at).whileWorking })).rejects.toBe(STOP)
    }
  })

  it.each(WRITERS)('%s of a drawing that is laid out to its end is the file of a drawing that asked nothing', async (_, make) => {
    const doc = drawing()
    expect(await make(doc, { whileWorking: (): void => undefined })).toEqual(await make(structuredClone(doc)))
  })

  // A deck that is stopped has routed some of its diagrams whole, and those are not routed again: each stop gets a drawing of its own.
  it.each(WRITERS)('%s of a drawing that was stopped at its first asking, in the middle or at its last is, built again, the file of one that never was', async (_, make) => {
    const doc = drawing()
    const neverStopped = await make(structuredClone(doc))
    const whole = (await askings(make, structuredClone(doc))).before
    for (const at of [1, Math.ceil(whole / 2), whole]) {
      const stopped = structuredClone(doc)
      await expect(make(stopped, { whileWorking: asker(at).whileWorking })).rejects.toBe(STOP)
      expect(await make(stopped)).toEqual(neverStopped)
    }
  })
})
