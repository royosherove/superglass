// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { hearingWhatADocumentLeavesOut, hearingWhatIsLeftOut } from '../art/drawn'
import type { ArchDocument, NodeStyle } from '../model/types'
import { drawingOfPicture, tileThatRuns } from './flat/runByHand.testkit'
import { TILE_ART } from './flat/testDiagrams'
import { buildModel } from './glb'
import { buildPdf } from './pdf'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'

/*
 * A file that draws no gradient shows a picture in its one flat colour and says so once, in the hearing of
 * whoever makes the export. Nothing is said where every painter draws one colour. An SVG draws the gradient and
 * says nothing of it.
 */

const ONE_COLOUR = 'Each gradient of a picture is one colour in this file: the colour at its middle.'

/** What each kind of file says after it was made of a drawing. */
const SAID_BY: Record<string, (doc: ArchDocument) => Promise<string>> = {
  'a deck': async (doc) => (await hearingWhatIsLeftOut(() => buildPptx(doc))).leftOut,
  'a PDF': async (doc) => (await hearingWhatIsLeftOut((tell) => buildPdf(doc, { tell }))).leftOut,
  'a 3D model': async (doc) => (await hearingWhatIsLeftOut(async () => buildModel(doc).dispose())).leftOut,
}

/** Three shapes of one picture whose body runs: another `disc` for each row, so each row has a picture of its own. */
const threeThatRun = (disc: number, style?: Partial<NodeStyle>): ArchDocument => drawingOfPicture(tileThatRuns(disc, 'body').text, 3, style)

describe('an SVG of a drawing whose pictures run', () => {
  it('draws the gradient once for the shapes that wear the picture, and says nothing of it', async () => {
    const { made, leftOut } = await hearingWhatADocumentLeavesOut(async (tell) => renderSvg(threeThatRun(27), { tell }))
    expect(leftOut).toBe('')
    expect(made.svg.match(/<linearGradient /g)).toHaveLength(1)
    expect(made.svg.match(/ fill="url\(#run-fill\)"/g)).toHaveLength(3)
  })
})

describe.each(Object.entries(SAID_BY))('%s of a drawing whose pictures run', (_, said) => {
  it('says once that each gradient is one colour, however many shapes wear the picture', async () => {
    expect(await said(threeThatRun(21))).toBe(ONE_COLOUR)
  })

  it('says nothing of a drawing in which no picture runs', async () => {
    expect(await said(drawingOfPicture(TILE_ART, 3))).toBe('')
  })

  it('says nothing where the body is in a colour of the person’s', async () => {
    expect(await said(threeThatRun(22, { fill: '#22aa55' }))).toBe('')
  })

  it.each([
    ['mono', 'body', 23],
    ['mono', 'detail', 24],
    ['outline', 'body', 25],
    ['outline', 'detail', 26],
  ] as const)('says nothing of a picture in "%s" whose %s runs', async (iconMode, on, disc) => {
    expect(await said(drawingOfPicture(tileThatRuns(disc, on).text, 3, { iconMode }))).toBe('')
  })
})
