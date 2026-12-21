import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { checkDocument } from '../api/check'
import { subDiagramsOf } from '../model/diagrams'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument, EdgeItem } from '../model/types'
import { EDGE_LABEL, estimateLabel } from '../scene/edges/look'
import { loadSample, SAMPLES } from './index'

/**
 * Every example as it is checked and as the text on its lines is laid out while no drawing says a size for that
 * text: held to the letter against the file beside this one. A change that is meant to move one of these writes
 * the file anew (`vitest run -u` on this file) and shows in its diff which examples it moved. The SVG of every
 * example and the slides of its deck are held by src/export/examplesAsTheyWere.test.ts.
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

/** The block of a connector's text and the plate under it, as the stage reckons them before the text is measured. */
function textOf(edge: EdgeItem, doc: ArchDocument) {
  const block = estimateLabel(edge.label.trim(), connectorTextSize(edge, doc.settings))
  return { id: edge.id, block, plate: { halfWidth: block.width / 2 + EDGE_LABEL.padX, halfHeight: block.height / 2 + EDGE_LABEL.padY } }
}

/** The texts on the lines of one diagram: those of its connectors that say something. */
function textsOf(edges: Readonly<Record<string, EdgeItem>>, doc: ArchDocument) {
  return Object.values(edges).filter((edge) => edge.label.trim() !== '').map((edge) => textOf(edge, doc))
}

/** The lines of one example: what the check finds, and the texts on its lines and on those of each diagram inside it. */
function linesOf(id: string): string[] {
  const doc = loadSample(id) as ArchDocument
  const inner = Object.keys(subDiagramsOf(doc))
  const findings = checkDocument(doc)
  const texts = [...textsOf(doc.edges, doc), ...inner.flatMap((diagram) => textsOf(subDiagramsOf(doc)[diagram].edges, doc))]
  return [
    `${id}/check ${findings.length} ${said(steady(doc, JSON.stringify(findings)))}`,
    `${id}/texts ${texts.length} ${said(JSON.stringify(texts))}`,
  ]
}

describe('the examples while no drawing says a size for the text on its lines', () => {
  it('what the check finds and the block and the plate of every text on a line are as the file beside this row says', async () => {
    const known = new Set(SAMPLES.map(({ id }) => id))
    const lines: string[] = []
    for (const id of WALKED.filter((walked) => known.has(walked))) lines.push(...linesOf(id))
    expect(lines.length).toBeGreaterThan(WALKED.length)
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./textOnLinesAsItWas.txt')
  })
})
