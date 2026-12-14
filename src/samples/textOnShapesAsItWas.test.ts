import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createNode, KINDS } from '../model/defaults'
import { SHAPE_TEXT_SIZE, withShapeTextSize } from '../model/textSize'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from './index'

/**
 * Every example as a file while no drawing says a size for the text on its shapes, and a new shape of every
 * kind: held to the letter against the file beside this one. A change that is meant to move one of these
 * writes the file anew (`vitest run -u` on this file) and shows in its diff which examples it moved.
 */

/** The examples that these rows walk: those the file was written from. An example that is added later is held by its own rows. */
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

/** The file of a drawing with what is made by chance said plainly: the id of the drawing, and the id of each layer by the place of the layer. */
function steady(doc: ArchDocument): string {
  return doc.layers.reduce((all, layer, at) => all.replaceAll(`"${layer.id}"`, `"layer ${at}"`), serializeDocument(doc).replaceAll(`"${doc.id}"`, '"the drawing"'))
}

/** The walked examples that this build has, each as it is loaded. */
function examples(): Array<readonly [id: string, doc: ArchDocument]> {
  const known = new Set(SAMPLES.map(({ id }) => id))
  return WALKED.filter((id) => known.has(id)).map((id) => [id, loadSample(id) as ArchDocument] as const)
}

/** Every settings object of a file: the drawing's own. */
const settingsKeys = (doc: ArchDocument): string[] => Object.keys(JSON.parse(serializeDocument(doc)).settings)

describe('the examples while no drawing says a size for the text on its shapes', () => {
  it('every example is written as the file beside this row says, and so is a new shape of every kind that says nothing of its look', async () => {
    const lines = examples().map(([id, doc]) => `${id}/file ${said(steady(doc))}`)
    expect(lines.length).toBeGreaterThan(WALKED.length / 2)
    for (const kind of Object.keys(KINDS) as Array<keyof typeof KINDS>) lines.push(`new shape/${kind} ${JSON.stringify(createNode({ id: 'n', kind, layerId: 'l' }).style)}`)
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./textOnShapesAsItWas.txt')
  })

  it('every example read from its file and written again gives the same file, and no example says a size for the text on its shapes', () => {
    for (const [id, doc] of examples()) {
      const text = serializeDocument(doc)
      const { doc: read, warnings } = parseDocument(JSON.parse(text))
      expect([id, warnings, serializeDocument(read) === text]).toEqual([id, [], true])
      expect(settingsKeys(doc), id).not.toContain('shapeFontSize')
    }
  })

  it('every example at 20 and back at the usual number is written as it was written before, and every text on its shapes was larger between', () => {
    for (const [id, doc] of examples()) {
      const larger = withShapeTextSize(doc, 20)
      const back = withShapeTextSize(larger, SHAPE_TEXT_SIZE)
      expect([id, serializeDocument(back) === serializeDocument(doc)]).toEqual([id, true])
      expect([id, Object.values(larger.nodes).every((node) => node.style.fontSize > doc.nodes[node.id].style.fontSize)]).toEqual([id, true])
      expect(settingsKeys(larger).slice(-2), id).toEqual(['shapeFontSize', 'sim'])
    }
  })
})
