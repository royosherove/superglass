// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { hearingWhatADocumentLeavesOut, hearingWhatAPreviewLeavesOut, hearingWhatIsLeftOut } from '../art/drawn'
import { anExportUnderWay } from '../art/testing/exportUnderWay'
import { applyLook } from '../look/palette'
import { withCanvasRun } from '../model/fillRun'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import type { PageBackground } from './flat/deck'
import { drawingOfPicture, tileThatRuns } from './flat/runByHand.testkit'
import { nestedDocument } from './flat/testDiagrams'
import { buildModel } from './glb'
import { buildPdf } from './pdf'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'
import { runs, vat, vats } from './testing/boxesThatRun'
import { CHALK, onACanvasThatRuns, onTheMiddle, PINE, withSettings } from './testing/canvasThatRuns'
import { FILES_AS_MADE } from './testing/filesAsMade'
import { withFileReader } from './testing/glbFile'

/*
 * A file that draws no gradient shows a canvas that runs from one colour into another in its one colour, the
 * middle, and says so once, in the hearing of whoever makes the export: in the one sentence that it says of the
 * gradient of a picture and of a fill. The file itself is the file of the same drawing on a canvas in that colour.
 */

const IN_THIS_FILE = 'Each gradient is one colour in this file: the colour at its middle.'
const IN_THIS_PREVIEW = 'Each gradient is one colour in this preview: the colour at its middle.'

/** What each kind of file says after it was made of a drawing, on the page colour that is asked for. */
const SAID_BY: Record<string, (doc: ArchDocument, background?: PageBackground) => Promise<string>> = {
  'a deck': async (doc, background) => (await hearingWhatIsLeftOut(() => buildPptx(doc, { background }))).leftOut,
  'a PDF': async (doc, background) => (await hearingWhatIsLeftOut((tell) => buildPdf(doc, { tell, background }))).leftOut,
  'the preview of a PDF or of slides': async (doc, background) => (await hearingWhatAPreviewLeavesOut(async (tell) => renderSvg(doc, { tell, background, pictures: 'one-colour' }))).leftOut,
}

/** What a 3D model says after it was made of a drawing. */
const modelSays = async (doc: ArchDocument, base?: boolean): Promise<string> => (await hearingWhatIsLeftOut(async () => buildModel(doc, { base }).dispose())).leftOut

/** Two vats in one colour on a canvas that runs. */
const CANVAS_ALONE = onACanvasThatRuns(vats(2))

/** Three vats whose fill runs beside three shapes of one picture whose body runs, on a canvas that runs: another `disc` for another picture. */
function everythingRuns(disc: number): ArchDocument {
  const doc = drawingOfPicture(tileThatRuns(disc, 'body').text, 3)
  for (let n = 1; n <= 3; n++) doc.nodes[`v${n}`] = { ...runs(vat(doc, n)), position: { x: n * 240, z: 400 } }
  return onACanvasThatRuns(doc)
}

/** Drawings whose canvas says a run that no file tells of. */
const SAYS_NOTHING: Record<string, ArchDocument> = {
  'a canvas in one colour': onTheMiddle(vats(2)),
  'a background that was chosen after the run': withSettings(CANVAS_ALONE, { background: '#2f8f5b' }),
  'two ends alike': { ...vats(2), settings: withCanvasRun(vats(2).settings, { from: CHALK, to: CHALK }) },
  'one end alone': withSettings(onTheMiddle(vats(2)), { backgroundTo: CHALK }),
}

describe.each(Object.entries(SAID_BY))('%s of a drawing whose canvas runs', (name, said) => {
  const sentence = name.startsWith('the preview') ? IN_THIS_PREVIEW : IN_THIS_FILE

  it('says once that each gradient is one colour, of the canvas alone', async () => {
    expect(await said(CANVAS_ALONE)).toBe(sentence)
  })

  it('says it once for the canvas, several fills and several pictures together', async () => {
    expect(await said(everythingRuns(27))).toBe(sentence)
  })

  it('says it of a canvas that wears a picture too', async () => {
    expect(await said(withSettings(CANVAS_ALONE, { backgroundPicture: 'p1', backgroundPictureTile: 80 }))).toBe(sentence)
  })

  it('says it where the page colour that was asked for is the middle', async () => {
    expect(await said(CANVAS_ALONE, CANVAS_ALONE.settings.background)).toBe(sentence)
  })

  it.each([null, 'transparent', 'light', 'dark', '#6a4c93'] as const)('says nothing on the page %j: whoever chose it sees what was chosen', async (background) => {
    expect(await said(CANVAS_ALONE, background)).toBe('')
  })

  it.each(Object.entries(SAYS_NOTHING))('says nothing of %s', async (_what, doc) => {
    expect(await said(doc)).toBe('')
  })

  it('says nothing under a look whose ground is not the middle, and says it again when the drawing is as drawn', async () => {
    const dark = applyLook(CANVAS_ALONE, 'dark')
    expect(dark.doc.settings.background).not.toBe(CANVAS_ALONE.settings.background)
    expect(await said(dark.doc)).toBe('')
    expect(await said(applyLook(dark.doc, 'none', dark.kept).doc)).toBe(sentence)
  })
})

describe('a 3D model of a drawing whose canvas runs', () => {
  it('says once that each gradient is one colour, of the canvas alone and of the canvas with fills and pictures', async () => {
    expect(await modelSays(CANVAS_ALONE)).toBe(IN_THIS_FILE)
    expect(await modelSays(everythingRuns(28))).toBe(IN_THIS_FILE)
  })

  it('says it where the background is the middle written in three digits', async () => {
    expect(await modelSays(withSettings(vats(2), { background: '#111', backgroundFrom: '#000', backgroundTo: '#222' }))).toBe(IN_THIS_FILE)
  })

  it('says nothing without its base plate, and nothing where no layer is in sight', async () => {
    expect(await modelSays(CANVAS_ALONE, false)).toBe('')
    const hidden: ArchDocument = { ...CANVAS_ALONE, layers: CANVAS_ALONE.layers.map((layer) => ({ ...layer, visible: false })) }
    expect(await modelSays(hidden)).toBe('')
  })

  it.each(Object.entries(SAYS_NOTHING))('says nothing of %s', async (_what, doc) => {
    expect(await modelSays(doc)).toBe('')
  })

  it('says nothing under a look whose ground is not the middle, and says it again when the drawing is as drawn', async () => {
    const dark = applyLook(CANVAS_ALONE, 'dark')
    expect(await modelSays(dark.doc)).toBe('')
    expect(await modelSays(applyLook(dark.doc, 'none', dark.kept).doc)).toBe(IN_THIS_FILE)
  })
})

describe('an export that is under way while a 3D model is made', () => {
  it('hears of the canvas of that model as it hears of a fill of it: once, in the one sentence', async () => {
    const ofTheCanvas = anExportUnderWay()
    buildModel(CANVAS_ALONE).dispose()
    expect(await ofTheCanvas.made()).toBe(IN_THIS_FILE)
    const ofAFill = anExportUnderWay()
    buildModel(vats(2, runs)).dispose()
    expect(await ofAFill.made()).toBe(IN_THIS_FILE)
  })

  it('hears nothing of a model that is made without its base plate of a drawing in which no fill runs', async () => {
    const underWay = anExportUnderWay()
    buildModel(CANVAS_ALONE, { base: false }).dispose()
    expect(await underWay.made()).toBe('')
  })
})

describe('a saved SVG file of a drawing whose canvas runs', () => {
  it('says nothing: its page draws the run', async () => {
    const { leftOut } = await hearingWhatADocumentLeavesOut(async (tell) => renderSvg(everythingRuns(29), { tell }))
    expect(leftOut).toBe('')
  })
})

describe('what a file says beside the canvas', () => {
  const BANDS = 'Each band of a Sankey has one colour in this file: slides cannot blend two colours along a band.'

  /** An example whose bands a deck tells of, each by its id. */
  const budget = (): ArchDocument => loadSample('household-budget') as ArchDocument

  it('a deck of a Sankey says of its bands what it said, and then of the gradients once', async () => {
    expect(await SAID_BY['a deck'](onTheMiddle(budget()))).toBe(BANDS)
    expect(await SAID_BY['a deck'](onACanvasThatRuns(budget()))).toBe(`${BANDS} ${IN_THIS_FILE}`)
  })

  it('a deck of a Sankey beside a fill that runs says the same with the canvas as without', async () => {
    const withAVat = (doc: ArchDocument): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, v9: { ...runs(vat(doc, 9)), position: { x: 0, z: 900 } } } })
    expect(await SAID_BY['a deck'](onACanvasThatRuns(withAVat(budget())))).toBe(await SAID_BY['a deck'](onTheMiddle(withAVat(budget()))))
    expect(await SAID_BY['a deck'](onACanvasThatRuns(withAVat(budget())))).toBe(`${BANDS} ${IN_THIS_FILE}`)
  })

  it('a deck and a PDF of a drawing with diagrams inside say it once, whatever the number of their pages', async () => {
    const nested = onACanvasThatRuns(nestedDocument())
    expect(Object.keys(nested.diagrams ?? {})).toHaveLength(2)
    expect(await SAID_BY['a deck'](nested)).toBe(IN_THIS_FILE)
    expect(await SAID_BY['a PDF'](nested)).toBe(IN_THIS_FILE)
  })
})

/** The one file that draws the run of the canvas: what it holds of it stands in ./pageRunsInSvg.test.ts. */
const DRAWS_THE_RUN = 'a saved SVG'

describe.each(Object.entries(FILES_AS_MADE))('%s of a drawing whose canvas runs', (name, asMade) => {
  withFileReader()
  const drawsNoRun = name !== DRAWS_THE_RUN

  /** Two vats on a canvas in the middle colour, and the same drawing with the words of the run: one drawing but for those words. */
  const ONE_COLOUR = onTheMiddle(vats(2))
  const RUNS = onACanvasThatRuns(ONE_COLOUR)

  it.runIf(drawsNoRun)('is the file of the same drawing without the three words', async () => {
    expect(RUNS.settings.background).toBe(ONE_COLOUR.settings.background)
    const file = await asMade(RUNS)
    expect(JSON.stringify(file).length).toBeGreaterThan(1000)
    expect(file).toEqual(await asMade(ONE_COLOUR))
  })

  const LONG = 'a'.repeat(201)

  /** Words that lay no run on any canvas. */
  const LAY_NO_RUN: [string, object][] = [
    ['a number', { backgroundFrom: PINE, backgroundTo: 7 }],
    ['a list', { backgroundFrom: [PINE], backgroundTo: CHALK }],
    ['an object', { backgroundFrom: PINE, backgroundTo: { color: CHALK } }],
    ['true', { backgroundFrom: true, backgroundTo: CHALK }],
    ['the name of a stock colour', { backgroundFrom: PINE, backgroundTo: 'gold' }],
    ['201 letters', { backgroundFrom: PINE, backgroundTo: LONG }],
    ['a name that every object has', { backgroundFrom: PINE, backgroundTo: '__proto__' }],
    ['a direction with no ends', { backgroundDirection: 'left' }],
  ]

  /** Two good ends beside a direction that is none of the four: the canvas runs downward, and a file that draws no run is the file without the words. */
  const RUN_DOWNWARD: [string, object][] = [
    ['a direction word that this build does not know', { backgroundFrom: PINE, backgroundTo: CHALK, backgroundDirection: 'spiral' }],
    ['a direction that is a name of every object', { backgroundFrom: PINE, backgroundTo: CHALK, backgroundDirection: 'constructor' }],
  ]

  it.each(drawsNoRun ? [...LAY_NO_RUN, ...RUN_DOWNWARD] : LAY_NO_RUN)('is made of settings built in memory whose words are %s, and is the file without them', async (_what, words) => {
    expect(await asMade(withSettings(ONE_COLOUR, words))).toEqual(await asMade(ONE_COLOUR))
  })
})
