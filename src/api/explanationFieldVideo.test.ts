import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { explanationOf } from '../model/explanation'
import { blocksOfMarks, marksOfBlocks } from '../model/explanationMarks'
import type { ArchDocument, ExplanationBlock } from '../model/types'
import { heldByHandAlone, NO_LINK } from './explanationField'
import { applyOps } from './ops'

/**
 * An operation writes no video. A text that holds the line of one is kept as the words it was kept as before
 * videos were read, and nothing of it is a video in the dialog. Every name of a video here is made up.
 */

const ID = 'k3_Zq-7Lm0p'
const ADDRESSES = [
  `https://www.youtube.com/watch?v=${ID}`,
  `https://youtu.be/${ID}`,
  `https://www.youtube.com/embed/${ID}`,
  `https://www.youtube-nocookie.com/embed/${ID}`,
  `https://m.youtube.com/watch?v=${ID}&t=90`,
]
/** Twenty texts with the line of a video: alone, and among the lines of a paragraph, with and without a name of several words. */
const TEXTS: ReadonlyArray<{ written: string; kept: string }> = ADDRESSES.flatMap((address, n) => [
  { written: `![Talk ${n}](${address})`, kept: `Talk ${n} (${address})` },
  { written: `Watch this.\n![Talk ${n}](${address})\nThen go on.`, kept: `Watch this.\nTalk ${n} (${address})\nThen go on.` },
  { written: `![How the line drains, part ${n}](${address})`, kept: `How the line drains, part ${n} (${address})` },
  { written: `  ![Talk ${n}](${address})  `, kept: `Talk ${n} (${address})` },
])

function written(explanation: string): { blocks: ExplanationBlock[]; warnings: string[] } {
  const start: ArchDocument = applyOps(createDocument('Video trial'), [{ op: 'addShape', concept: 'step', label: 'Code' }]).doc
  const { doc, warnings } = applyOps(start, [{ op: 'updateShape', shape: 'Code', explanation }])
  const shape = Object.values(doc.nodes).find((node) => node.label === 'Code')
  return { blocks: explanationOf(doc, shape?.explainedBy)?.blocks ?? [], warnings }
}

describe('the line of a video in the text of an operation', () => {
  it('is kept as plain words and its address, to the letter, and is no video in the dialog', () => {
    expect(TEXTS).toHaveLength(20)
    for (const text of TEXTS) {
      const { blocks, warnings } = written(text.written)
      expect(blocks, text.written).toEqual([{ block: 'text', runs: [{ text: text.kept }] }])
      expect(warnings.join(' '), text.written).toContain(NO_LINK)
      expect(blocksOfMarks(marksOfBlocks(blocks)).blocks, text.written).toEqual(blocks)
    }
  })

  it('keeps a text that names a video by its bare address, as it is written', () => {
    const { blocks, warnings } = written(`Watch https://youtu.be/${ID} first.`)
    expect(blocks).toEqual([{ block: 'text', runs: [{ text: `Watch https://youtu.be/${ID} first.` }] }])
    expect(warnings).toEqual([])
  })

  it('counts a video among what a hand alone lays: an operation writes over none', () => {
    expect(heldByHandAlone([{ block: 'video', id: ID, name: '' }])).toBe(true)
    expect(heldByHandAlone([{ block: 'text', runs: [{ text: 'words' }] }])).toBe(false)
  })
})
