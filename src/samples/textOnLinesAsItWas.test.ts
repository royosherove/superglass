import { createHash } from 'node:crypto'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { checkDocument } from '../api/check'
import { officialArtReady } from '../art'
import { buildPptx } from '../export/pptx'
import { renderSvg } from '../export/svg'
import { diagramAsDocument, subDiagramsOf } from '../model/diagrams'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument, EdgeItem } from '../model/types'
import { EDGE_LABEL, estimateLabel } from '../scene/edges/look'
import { loadSample, SAMPLES } from './index'

/**
 * Every example as it is drawn, exported and checked while no drawing says a size for the text on its lines:
 * held to the letter against the file beside this one. A change that is meant to move one of these writes the
 * file anew (`vitest run -u` on this file) and shows in its diff which examples it moved.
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

/** A text of a drawing with the id of each layer, which some examples make by chance, said by the place of the layer. */
function steady(doc: ArchDocument, text: string): string {
  return doc.layers.reduce((all, layer, at) => all.replaceAll(`"${layer.id}"`, `"layer ${at}"`), text)
}

/** The XML of every slide of the deck, in the order of the slides. */
async function slidesOf(doc: ArchDocument): Promise<string[]> {
  const zip = await JSZip.loadAsync(await (await buildPptx(doc)).arrayBuffer())
  const names = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
  return Promise.all(names.map((_, at) => zip.file(`ppt/slides/slide${at + 1}.xml`)!.async('string')))
}

/** The block of a connector's text and the plate under it, as the stage reckons them before the text is measured. */
function textOf(edge: EdgeItem, doc: ArchDocument) {
  const block = estimateLabel(edge.label.trim(), connectorTextSize(edge, doc.settings))
  return { id: edge.id, block, plate: { halfWidth: block.width / 2 + EDGE_LABEL.padX, halfHeight: block.height / 2 + EDGE_LABEL.padY } }
}

/** The texts on the lines of one diagram: those of its connectors that say something. */
function textsOf(edges: Readonly<Record<string, EdgeItem>>, doc: ArchDocument) {
  return Object.values(edges).filter((edge) => edge.label.trim() !== '').map((edge) => textOf(edge, doc))
}

/** The lines of one example: its SVG, the SVG of each diagram inside it, the slides of its deck, what the check finds and the texts on its lines. */
async function linesOf(id: string): Promise<string[]> {
  const doc = loadSample(id) as ArchDocument
  const svg = (drawing: ArchDocument) => said(steady(drawing, renderSvg(drawing).svg))
  const inner = Object.keys(subDiagramsOf(doc))
  // The artwork of a shape is loaded on demand: every drawing is written with its artwork there, whatever ran before.
  for (const drawn of [doc, ...inner.map((diagram) => diagramAsDocument(doc, diagram) as ArchDocument)]) await officialArtReady(drawn)
  const inside = inner.map((diagram) => `${id}/inside/${diagram} ${svg(diagramAsDocument(doc, diagram) as ArchDocument)}`)
  const slides = await slidesOf(doc)
  const findings = checkDocument(doc)
  const texts = [...textsOf(doc.edges, doc), ...inner.flatMap((diagram) => textsOf(subDiagramsOf(doc)[diagram].edges, doc))]
  return [
    `${id}/drawing ${svg(doc)}`,
    ...inside,
    `${id}/slides ${slides.length} ${said(slides.join('\n'))}`,
    `${id}/check ${findings.length} ${said(steady(doc, JSON.stringify(findings)))}`,
    `${id}/texts ${texts.length} ${said(JSON.stringify(texts))}`,
  ]
}

describe('the examples while no drawing says a size for the text on its lines', () => {
  it('every drawing and every diagram inside it as an SVG, every slide of its deck, what the check finds and the block and the plate of every text on a line are as the file beside this row says', async () => {
    const known = new Set(SAMPLES.map(({ id }) => id))
    const lines: string[] = []
    for (const id of WALKED.filter((walked) => known.has(walked))) lines.push(...(await linesOf(id)))
    expect(lines.length).toBeGreaterThan(WALKED.length * 4)
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./textOnLinesAsItWas.txt')
  }, 240_000)
})
