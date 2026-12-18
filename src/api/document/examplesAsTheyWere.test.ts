import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { designDocument, documentHtml, documentMarkdown } from '.'

/**
 * The design document of every example, as Markdown and as HTML without its pictures, held to the letter
 * against the file beside this one. A change that is meant to move what a document says writes the file anew
 * (`vitest run -u` on this file) and shows in its diff which documents it moved.
 */

/** The examples that this row walks: those the file was written from. An example that is added later is held by its own rows. */
const WALKED = (
  'agent-platform-2027 ticket-to-pull-request review-bottleneck emails-filtered alarm-at-night agentcore-on-aws ticket-in-three-phases ' +
  'built-the-old-way built-the-fast-lane workflow-3d dev-workflow factory-pack ai-software-factory abstract-one-station abstract-factory ' +
  'open-factory-ticket-line open-factory-page-line whiteboard-workflow layered-system event-pipeline when-an-event-fails release-in-steps ' +
  'threats-and-fixes threats-in-layers c4-three-levels c4-deployment c4-in-layers five-loops inner-loop failed-run review-by-risk ' +
  'from-production line-to-finish tiny kitchen art-test loops loops-nested loops-play loops-two-flows loops-through'
).split(' ')

const MADE = '2026-11-27T04:00:00.000Z'

/** A text as its length and sixteen letters that change with any letter of it. */
function said(text: string): string {
  return `${text.length} ${createHash('sha256').update(text).digest('hex').slice(0, 16)}`
}

/** One line for the Markdown of the example's document and one for its HTML. */
function linesOf(id: string): string[] {
  const document = designDocument(loadSample(id) as ArchDocument, { made: MADE })
  return [`${id}/markdown ${said(documentMarkdown(document))}`, `${id}/html ${said(documentHtml(document))}`]
}

describe('the design documents of the examples', () => {
  it('every document is written to the letter as the file beside this row says', async () => {
    const known = new Set(SAMPLES.map(({ id }) => id))
    const lines = WALKED.filter((walked) => known.has(walked)).flatMap(linesOf)
    expect(lines.length).toBeGreaterThan(WALKED.length)
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./examplesAsTheyWere.txt')
  })
})
