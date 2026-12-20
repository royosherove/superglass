// @vitest-environment jsdom
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { hearingWhatIsLeftOut } from '../art/drawn'
import { createDocument, createNode } from '../model/defaults'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { buildFlatDiagram } from './flat/build'
import { hex } from './flat/pptxSlide'
import { buildPptx } from './pptx'
import { slideObjects } from './testing/filesRead'
import { exampleWithFramesAway, exampleWithFramesLarger } from './testing/sankeyLarger'
import { walksForABar } from './testing/sankeyCounted'

/*
 * A Sankey on a slide: each band is a free-form shape of the outline that the stage draws, in the colour halfway
 * along its blend (a slide blends no two colours along a shape, and the export says so once), and the words
 * beside a bar are text.
 */

/** The examples of the tab Sankey. */
const EXAMPLES = ['household-budget', 'energy-balance', 'shop-funnel', 'agent-run-tokens']

const said = (...points: number[]): string => String.fromCodePoint(...points)

/** A name that is markup and more: angle brackets round a letter, an ampersand, both quotes, a backslash and round brackets. */
const MARKS = said(0x3c, 0x62, 0x3e, 0x26, 0x22, 0x27, 0x5c, 0x28, 0x29)

const ONE_COLOUR = 'Each band of a Sankey has one colour in this file: slides cannot blend two colours along a band.'

/** The bands of the flat drawing that a deck is made of. */
const bandsOf = (doc: ArchDocument) => buildFlatDiagram(doc, { bands: true, lines: 'exact' }).layers.flatMap((layer) => layer.bands ?? [])

/** The slide that shows the diagram, read as XML: a slide that is not well-formed fails the row. */
async function slideOf(doc: ArchDocument): Promise<Document> {
  const zip = await JSZip.loadAsync(await (await buildPptx(doc)).arrayBuffer())
  const slide = new DOMParser().parseFromString((await zip.file('ppt/slides/slide2.xml')?.async('string')) ?? '', 'application/xml')
  expect(slide.querySelector('parsererror')).toBeNull()
  return slide
}

/** The names of the free-form shapes on each slide of a deck after its title, a slide for each entry. */
async function freeFormsOnSlides(doc: ArchDocument): Promise<string[][]> {
  const zip = await JSZip.loadAsync(await (await buildPptx(doc, { perLayer: false })).arrayBuffer())
  const slides = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name) && name !== 'ppt/slides/slide1.xml')
  return Promise.all(
    slides.map(async (name) => {
      const xml = (await zip.file(name)?.async('string')) ?? ''
      return [...xml.matchAll(/<p:sp>.*?<\/p:sp>/gs)].flatMap(([object]) => (object.includes('<a:custGeom>') ? [/<p:cNvPr id="\d+" name="([^"]*)"/.exec(object)?.[1] ?? ''] : []))
    }),
  )
}

describe('a Sankey in a deck of slides', () => {
  it.each(EXAMPLES)('%s: a free-form shape for each band in the colour halfway along it, as strong as the band, and no line where a band is', async (id) => {
    const doc = loadSample(id) as ArchDocument
    const bands = bandsOf(doc)
    const objects = await slideObjects(doc)
    expect(bands.length).toBeGreaterThan(3)
    for (const band of bands) {
      const named = objects.filter((object) => object.name === band.name)
      expect(named.length).toBe(bands.filter((other) => other.name === band.name).length)
      const drawn = named.filter((object) => object.xml.includes(`<a:srgbClr val="${hex(band.blend?.[2] ?? band.colour.from)}">`))
      expect(drawn.length).toBeGreaterThan(0)
      for (const object of drawn) {
        expect(object.xml).toContain('<a:custGeom>')
        expect(object.xml).not.toContain('<a:gradFill')
        expect(object.xml.includes('<a:alpha val="')).toBe(band.opacity < 1)
        expect(object.box.maxX - object.box.minX).toBeGreaterThan(0)
      }
    }
  })

  it.each(EXAMPLES)('%s: the name and the amount of each bar are text beside it', async (id) => {
    const doc = loadSample(id) as ArchDocument
    const lines = buildFlatDiagram(doc, { bands: true }).layers.flatMap((layer) => (layer.barWords ?? []).flatMap((words) => words.lines.map((line) => line.text)))
    const texts = [...(await slideOf(doc)).getElementsByTagName('a:t')].map((text) => text.textContent)
    expect(lines.length).toBeGreaterThan(3)
    for (const line of lines) expect(texts.filter((text) => text === line).length).toBeGreaterThanOrEqual(lines.filter((other) => other === line).length)
  })

  it('walks the list of shapes no oftener for more bars', async () => {
    expect(await walksForABar(buildPptx)).toBe(0)
  })

  it('writes a name that is markup as text and as the name of its band alone', async () => {
    const doc = budget()
    doc.nodes.Salary.label = MARKS
    const slide = await slideOf(doc)
    expect(slide.getElementsByTagName('b').length).toBe(0)
    expect([...slide.getElementsByTagName('a:t')].map((text) => text.textContent)).toContain(MARKS)
    expect([...slide.getElementsByTagName('p:cNvPr')].map((named) => named.getAttribute('name'))).toContain(`${MARKS} to Budget`)
  })

  it.each(EXAMPLES)('%s with its frame eight times as large: the slides of its parts draw every band between them', async (id) => {
    const doc = exampleWithFramesLarger(id, 8)
    const names = bandsOf(doc).map((band) => band.name)
    const slides = await freeFormsOnSlides(doc)
    expect(slides.length).toBeGreaterThan(2)
    const onParts = slides.slice(1).flat()
    for (const name of names) expect(onParts).toContain(name)
    expect((await hearingWhatIsLeftOut(() => buildPptx(doc))).leftOut).toBe(ONE_COLOUR)
  })

  it('says how many bands lie on no slide, and says no colour of bands that no slide draws', async () => {
    const doc = exampleWithFramesAway('household-budget', 20_000)
    expect((await freeFormsOnSlides(doc)).flat()).toEqual([])
    const { leftOut } = await hearingWhatIsLeftOut(() => buildPptx(doc))
    expect(leftOut).toBe('12 bands of a Sankey are left out of this file: they lie away from the bars that they leave.')
  })

  it('says once after the export that each band has one colour, and nothing of a drawing with no Sankey', async () => {
    const { leftOut } = await hearingWhatIsLeftOut(() => buildPptx(loadSample('household-budget') as ArchDocument))
    expect(leftOut).toBe(ONE_COLOUR)
    const plain = createDocument('Plain')
    plain.nodes.one = createNode({ id: 'one', kind: 'box', layerId: plain.layers[0].id, label: 'One' })
    expect((await hearingWhatIsLeftOut(() => buildPptx(plain))).leftOut).toBe('')
  })
})
