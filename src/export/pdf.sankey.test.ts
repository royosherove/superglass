// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hearingWhatIsLeftOut } from '../art/drawn'
import { sankeysOf } from '../model/sankey'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { bandsDrawn } from '../scene/sankey/bandArrays'
import { barWords } from '../scene/sankey/labelPlace'
import { buildFlatDiagram } from './flat/build'
import { buildPdf } from './pdf'
import { drawnInPdf } from './testing/pdfDrawn'
import { exampleWithFramesAway, exampleWithFramesLarger } from './testing/sankeyLarger'
import { walksForABar } from './testing/sankeyCounted'

/*
 * A Sankey in a PDF: the page is the text of the saved SVG handed to the converter, so a band is the outline
 * that the stage draws, in the blend of its two bars, and the words beside a bar are text.
 */

/** The examples of the tab Sankey. */
const EXAMPLES = ['household-budget', 'energy-balance', 'shop-funnel', 'agent-run-tokens']

const said = (...points: number[]): string => String.fromCodePoint(...points)

/** A name that is markup and the marks of a PDF's own strings: angle brackets round a letter, an ampersand, both quotes, a backslash and round brackets. */
const MARKS = said(0x3c, 0x62, 0x3e, 0x26, 0x22, 0x27, 0x5c, 0x28, 0x29)

afterEach(() => {
  vi.restoreAllMocks()
})

/** What the PDF of a drawing draws on the page of the open diagram, and that page as it was handed to the converter. */
async function pageOf(doc: ArchDocument): Promise<{ drawn: string; handed: Document }> {
  const parsed = vi.spyOn(DOMParser.prototype, 'parseFromString')
  const drawn = await drawnInPdf(doc)
  const pages = parsed.mock.results.map((result) => result.value as Document).filter((page) => page.documentElement?.nodeName === 'svg' && page.querySelector('g[data-layer-id]'))
  expect(pages.length).toBeGreaterThan(0)
  expect(drawn.replace(/[^\x20-\x7e\n]/g, '')).not.toMatch(/NaN|Infinity|undefined/)
  return { drawn, handed: pages[0] }
}

const timesDrawn = (drawn: string, operator: RegExp): number => drawn.match(operator)?.length ?? 0

describe('a Sankey in a PDF', () => {
  it.each(EXAMPLES)('%s: the outline of each band that the stage draws, a blend where its two bars differ, and no line where a band is', async (id) => {
    const doc = loadSample(id) as ArchDocument
    const { drawn, handed } = await pageOf(doc)
    const stage = sankeysOf(doc).flatMap((sankey) => bandsDrawn(doc, sankey.id))
    const bands = [...handed.querySelectorAll('g[data-band]')]
    expect(stage.length).toBeGreaterThan(3)
    expect(bands.map((band) => band.getAttribute('data-id')).toSorted()).toEqual(stage.map((band) => band.id).toSorted())
    for (const band of stage) expect(handed.querySelectorAll(`g[id^="connector-"][data-id="${band.id}"]`).length).toBe(0)
    // The converter paints a blend as a shading of its own: one for each band that turns from one colour to another.
    const blended = buildFlatDiagram(doc, { bands: true }).layers.flatMap((layer) => layer.bands ?? []).filter((band) => band.blend)
    expect(timesDrawn(drawn, / sh$/gm)).toBe(blended.length)
  })

  it.each(EXAMPLES)('%s with its frame eight times as large: each band is on the overview and on the page of one part', async (id) => {
    const doc = exampleWithFramesLarger(id, 8)
    const blended = buildFlatDiagram(doc, { bands: true }).layers.flatMap((layer) => layer.bands ?? []).filter((band) => band.blend)
    expect(blended.length).toBeGreaterThan(3)
    expect(timesDrawn(await drawnInPdf(doc), / sh$/gm)).toBe(blended.length * 2)
  })

  it('says how many bands lie on no page', async () => {
    const said = await hearingWhatIsLeftOut((tell) => buildPdf(exampleWithFramesAway('household-budget', 20_000), { tell }))
    expect(said.leftOut).toBe('12 bands of a Sankey are left out of this file: they lie away from the bars that they leave.')
    expect((await hearingWhatIsLeftOut((tell) => buildPdf(loadSample('household-budget') as ArchDocument, { tell }))).leftOut).toBe('')
  })

  it.each(EXAMPLES)('%s: the name and the amount of each bar are text beside it', async (id) => {
    const doc = loadSample(id) as ArchDocument
    const { drawn, handed } = await pageOf(doc)
    const lines = sankeysOf(doc).flatMap((sankey) => barWords(doc, sankey.id).filter((words) => words.fits).flatMap((words) => words.lines.map((line) => ({ bar: words.id, text: line.text }))))
    expect(lines.length).toBeGreaterThan(3)
    for (const { bar, text } of lines) expect([...handed.querySelectorAll(`g[data-words-for="${bar}"] text`)].map((line) => line.textContent)).toContain(text)
    expect(timesDrawn(drawn, /\bTj\b/g)).toBeGreaterThanOrEqual(lines.length)
  })

  it('walks the list of shapes no oftener for more bars', async () => {
    expect(await walksForABar(drawnInPdf)).toBe(0)
  })

  it('writes a name that is markup and the marks of a PDF string as text alone', async () => {
    const doc = budget()
    doc.nodes.Salary.label = MARKS
    const { drawn, handed } = await pageOf(doc)
    expect(handed.querySelectorAll('b').length).toBe(0)
    expect([...handed.querySelectorAll('g[data-words-for="Salary"] text')].map((line) => line.textContent)[0]).toBe(MARKS)
    expect(handed.querySelector('g[data-band][data-id="e-Salary-Budget"]')?.getAttribute('data-name')).toContain(MARKS)
    expect(timesDrawn(drawn, /\bTj\b/g)).toBeGreaterThan(0)
  })
})
