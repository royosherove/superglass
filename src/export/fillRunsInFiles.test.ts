// @vitest-environment jsdom
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { hearingWhatADocumentLeavesOut, hearingWhatAPreviewLeavesOut, hearingWhatIsLeftOut } from '../art/drawn'
import type { ArchDocument, NodeItem, ShapeKind } from '../model/types'
import { drawingOfPicture, tileThatRuns } from './flat/runByHand.testkit'
import { TILE_ART } from './flat/testDiagrams'
import { buildGlb, buildModel } from './glb'
import { buildPdf } from './pdf'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'
import { PLUM_SAND, runs, vat, vats, withEach } from './testing/boxesThatRun'
import { withFileReader } from './testing/glbFile'

/*
 * A file that draws no gradient shows a shape whose fill runs from one colour into another in its one colour, the
 * middle, and says so once, in the hearing of whoever makes the export: in the one sentence that it says of the
 * gradient of a picture. The file itself is the file of the same shape in that one colour.
 */

const IN_THIS_FILE = 'Each gradient is one colour in this file: the colour at its middle.'
const IN_THIS_PREVIEW = 'Each gradient is one colour in this preview: the colour at its middle.'

/** What each kind of file says after it was made of a drawing. */
const SAID_BY: Record<string, (doc: ArchDocument) => Promise<string>> = {
  'a deck': async (doc) => (await hearingWhatIsLeftOut(() => buildPptx(doc))).leftOut,
  'a PDF': async (doc) => (await hearingWhatIsLeftOut((tell) => buildPdf(doc, { tell }))).leftOut,
  'a 3D model': async (doc) => (await hearingWhatIsLeftOut(async () => buildModel(doc).dispose())).leftOut,
  'the preview of a PDF or of slides': async (doc) => (await hearingWhatAPreviewLeavesOut(async (tell) => renderSvg(doc, { tell, pictures: 'one-colour' }))).leftOut,
}

/** Three vats whose fill runs beside three shapes of one picture whose body runs: another `disc` for another picture. */
function vatsAndPictures(disc: number): ArchDocument {
  const doc = drawingOfPicture(tileThatRuns(disc, 'body').text, 3)
  for (let n = 1; n <= 3; n++) doc.nodes[`v${n}`] = { ...runs(vat(doc, n)), position: { x: n * 240, z: 400 } }
  return doc
}

/** A vat whose fill was written anew after the run was laid: a colour that a person chose. */
const inAChosenColour = (node: NodeItem): NodeItem => ({ ...runs(node), style: { ...runs(node).style, fill: '#2f8f5b' } })

describe.each(Object.entries(SAID_BY))('%s of a drawing whose fills run', (name, said) => {
  const sentence = name.startsWith('the preview') ? IN_THIS_PREVIEW : IN_THIS_FILE

  it('says once that each gradient is one colour, for several fills and several pictures together', async () => {
    expect(await said(vatsAndPictures(31))).toBe(sentence)
  })

  it('says it once of fills alone', async () => {
    expect(await said(vats(4, runs))).toBe(sentence)
  })

  it('says nothing where no fill runs', async () => {
    expect(await said(vats(4))).toBe('')
  })

  it('says nothing where the fill is a colour that was chosen after the run', async () => {
    expect(await said(vats(3, inAChosenColour))).toBe('')
  })

  it('says it once of zones whose fills run', async () => {
    expect(await said(vats(3, runs, 'zone'))).toBe(sentence)
  })

  it('says nothing of zones in one colour', async () => {
    expect(await said(vats(3, undefined, 'zone'))).toBe('')
  })

  it.each(['cylinder', 'note', 'image'] as const satisfies readonly ShapeKind[])('says nothing of a shape of the kind "%s" that wears the words of a run', async (kind) => {
    expect(await said(vats(2, runs, kind))).toBe('')
  })

  it('says nothing of a shape made of a picture that wears the words of a run', async () => {
    const doc = drawingOfPicture(TILE_ART, 2)
    for (const id of Object.keys(doc.nodes)) doc.nodes[id] = runs(doc.nodes[id])
    expect(await said(doc)).toBe('')
  })
})

describe('a saved SVG file of a drawing whose fills run', () => {
  it('says nothing: it is not said of a file that draws the gradient of a picture', async () => {
    const { leftOut } = await hearingWhatADocumentLeavesOut(async (tell) => renderSvg(vats(3, runs), { tell }))
    expect(leftOut).toBe('')
  })
})

const bytesOf = async (file: Blob): Promise<Uint8Array> => new Uint8Array(await file.arrayBuffer())

/** A PDF as its text without what it bears of its making: the day it was made and the id of the file. */
async function pdfAsMade(doc: ArchDocument): Promise<string> {
  const text = Buffer.from(await bytesOf(await buildPdf(doc))).toString('latin1')
  return text.replace(/\/CreationDate \([^)]*\)/g, '/CreationDate ()').replace(/\/ID \[[^\]]*\]/g, '/ID []')
}

/** A deck as the bytes of each file in it, the file of its properties without the moments of its making. */
async function deckAsMade(doc: ArchDocument): Promise<Record<string, string>> {
  const zip = await JSZip.loadAsync(await bytesOf(await buildPptx(doc)))
  const files: Record<string, string> = {}
  for (const [name, file] of Object.entries(zip.files)) {
    const text = Buffer.from(await file.async('uint8array')).toString('latin1')
    files[name] = name === 'docProps/core.xml' ? text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '') : text
  }
  return files
}

describe('each file of a box whose fill runs', () => {
  withFileReader()

  /** Two vats in the middle colour, and the same two with the words of the run: one drawing but for those words. */
  const ONE_COLOUR = vats(2)
  const RUNS = withEach(ONE_COLOUR, runs)

  it('as an SVG, with each fill that runs written back as the colour behind the name of its gradient and the gradients taken out of its head, is the file of the same box in the middle colour, to the byte', () => {
    const svg = renderSvg(RUNS).svg
    const head = /  <defs>\n(?:    <linearGradient [^\n]*\n)+  <\/defs>\n/
    expect(svg).toMatch(head)
    const named = / fill="url\(#[^)"]*\) (#[0-9a-f]{6})"/g
    expect(svg.match(named)).toHaveLength(2)
    expect(svg.replace(head, '').replace(named, ' fill="$1"')).toBe(renderSvg(ONE_COLOUR).svg)
    expect(renderSvg(ONE_COLOUR).svg).toContain(` fill="${PLUM_SAND}"`)
  })

  it('as a PDF is the file of the same box in the middle colour, to the byte but for the day and the id of its making', async () => {
    const pdf = await pdfAsMade(RUNS)
    expect(pdf.length).toBeGreaterThan(1000)
    expect(pdf).toBe(await pdfAsMade(ONE_COLOUR))
  })

  it('as a deck holds the same files, each to the byte but for the moments of its making', async () => {
    const deck = await deckAsMade(RUNS)
    expect(Object.keys(deck).length).toBeGreaterThan(8)
    expect(deck).toEqual(await deckAsMade(ONE_COLOUR))
  })

  it('as a 3D model is the file of the same box in the middle colour, to the byte', async () => {
    const model = await bytesOf(await buildGlb(RUNS))
    expect(model.length).toBeGreaterThan(1000)
    expect(Buffer.from(model).equals(Buffer.from(await bytesOf(await buildGlb(ONE_COLOUR))))).toBe(true)
  })
})

describe('each file of a zone whose fill runs', () => {
  withFileReader()

  /** Two zones in the middle colour, and the same two with the words of the run: one drawing but for those words. */
  const ONE_COLOUR = vats(2, undefined, 'zone')
  const RUNS = withEach(ONE_COLOUR, runs)

  it('as a saved SVG says nothing and, with each floor written back as the colour behind the name of its gradient at the strength of the zone and the gradients taken out of its head, is the file of the same zone in the middle colour, to the byte', async () => {
    const { leftOut } = await hearingWhatADocumentLeavesOut(async (tell) => renderSvg(RUNS, { tell }))
    expect(leftOut).toBe('')
    const svg = renderSvg(RUNS).svg
    const head = /  <defs>\n(?:    <linearGradient [^\n]*\n)+  <\/defs>\n/
    expect(svg).toMatch(head)
    const floor = / fill="url\(#[^)"]*\) (#[0-9a-f]{6})" fill-opacity="[0-9.]+"/g
    expect(svg.match(floor)).toHaveLength(2)
    expect(svg.replace(head, '').replace(floor, ` fill="$1" fill-opacity="${ONE_COLOUR.nodes.v1.style.opacity}"`)).toBe(renderSvg(ONE_COLOUR).svg)
  })

  it('as the preview of a PDF or of slides is the preview of the same zone in the middle colour, to the letter', () => {
    const preview = renderSvg(RUNS, { pictures: 'one-colour' }).svg
    expect(preview).toContain(` fill-opacity="${ONE_COLOUR.nodes.v1.style.opacity}"`)
    expect(preview).toBe(renderSvg(ONE_COLOUR, { pictures: 'one-colour' }).svg)
  })

  it('as a PDF is the file of the same zone in the middle colour, to the byte but for the day and the id of its making', async () => {
    const pdf = await pdfAsMade(RUNS)
    expect(pdf.length).toBeGreaterThan(1000)
    expect(pdf).toBe(await pdfAsMade(ONE_COLOUR))
  })

  it('as a deck holds the same files, each to the byte but for the moments of its making', async () => {
    const deck = await deckAsMade(RUNS)
    expect(Object.keys(deck).length).toBeGreaterThan(8)
    expect(deck).toEqual(await deckAsMade(ONE_COLOUR))
  })

  it('as a 3D model is the file of the same zone in the middle colour, to the byte', async () => {
    const model = await bytesOf(await buildGlb(RUNS))
    expect(model.length).toBeGreaterThan(1000)
    expect(Buffer.from(model).equals(Buffer.from(await bytesOf(await buildGlb(ONE_COLOUR))))).toBe(true)
  })
})
