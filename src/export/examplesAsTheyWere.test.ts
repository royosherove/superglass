import { createHash } from 'node:crypto'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { officialArtReady } from '../art'
import { diagramAsDocument, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'

/**
 * Every example as an SVG and as slides, held to the letter against the file beside this one. A change that is
 * meant to move what an export draws writes the file anew (`vitest run -u` on this file) and shows in its diff
 * which drawings it moved.
 */

/** The examples that this row walks: those the file was written from. An example that is added later is held by its own rows. */
const WALKED = (
  'agent-platform-2027 ticket-to-pull-request review-bottleneck emails-filtered alarm-at-night agentcore-on-aws ticket-in-three-phases ' +
  'built-the-old-way built-the-fast-lane workflow-3d dev-workflow factory-pack ai-software-factory abstract-one-station abstract-factory ' +
  'open-factory-ticket-line open-factory-page-line whiteboard-workflow layered-system event-pipeline when-an-event-fails release-in-steps ' +
  'threats-and-fixes threats-in-layers c4-three-levels c4-deployment c4-in-layers five-loops inner-loop failed-run review-by-risk ' +
  'from-production line-to-finish tiny kitchen art-test loops loops-nested loops-play loops-two-flows loops-through'
).split(' ')

/** A text as its length and sixteen letters that change with any letter of it. */
function said(text: string): string {
  return `${text.length} ${createHash('sha256').update(text).digest('hex').slice(0, 16)}`
}

/** The XML of every slide of the deck, in the order of the slides. */
async function slidesOf(doc: ArchDocument): Promise<string[]> {
  const zip = await JSZip.loadAsync(await (await buildPptx(doc)).arrayBuffer())
  const names = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
  return Promise.all(names.map((_, at) => zip.file(`ppt/slides/slide${at + 1}.xml`)!.async('string')))
}

/** The SVG of a drawing. The id of a layer, which some examples make by chance, is said by the place of the layer. */
function svgOf(doc: ArchDocument): string {
  return doc.layers.reduce((svg, layer, at) => svg.replaceAll(`"${layer.id}"`, `"layer ${at}"`), renderSvg(doc).svg)
}

/** One line for the SVG of the example, one for the SVG of each diagram inside it, and one for the slides of its deck. */
async function linesOf(id: string): Promise<string[]> {
  const doc = loadSample(id) as ArchDocument
  // The artwork of a shape is loaded on demand: every drawing is written with its artwork there, whatever ran before.
  const within = Object.keys(subDiagramsOf(doc)).map((diagram) => [diagram, diagramAsDocument(doc, diagram) as ArchDocument] as const)
  for (const drawn of [doc, ...within.map(([, inner]) => inner)]) await officialArtReady(drawn)
  const inside = within.map(([diagram, inner]) => `${id}/inside/${diagram} ${said(svgOf(inner))}`)
  const slides = await slidesOf(doc)
  return [`${id}/drawing ${said(svgOf(doc))}`, ...inside, `${id}/slides ${slides.length} ${said(slides.join('\n'))}`]
}

describe('the examples as an SVG and as slides', () => {
  it('every drawing, every diagram inside it and every slide of its deck is written to the letter as the file beside this row says', async () => {
    const known = new Set(SAMPLES.map(({ id }) => id))
    const lines: string[] = []
    for (const id of WALKED.filter((walked) => known.has(walked))) lines.push(...(await linesOf(id)))
    expect(lines.length).toBeGreaterThan(WALKED.length * 2)
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./examplesAsTheyWere.txt')
  }, 240_000)
})
