import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { explanationOf } from '../model/explanation'
import { blocksOfMarks, marksOfBlocks } from '../model/explanationMarks'
import { PNG } from '../model/testing/pictures'
import type { ArchDocument, ExplanationBlock, NodeItem } from '../model/types'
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

describe('an explanation of a person that holds one thing a hand alone lays', () => {
  const BY_HAND = 'a person changes such an explanation by hand, with "Edit the explanation\u2026".'
  const ALONE: ReadonlyArray<{ holds: string; blocks: ExplanationBlock[] }> = [
    { holds: 'only a video', blocks: [{ block: 'video', id: ID, name: 'How the line drains' }] },
    { holds: 'only a link', blocks: [{ block: 'text', runs: [{ text: 'the runbook', link: 'https://example.com/runbook' }] }] },
    { holds: 'only a picture', blocks: [{ block: 'picture', src: PNG, alt: 'The gate' }] },
  ]
  const code = (doc: ArchDocument): NodeItem => Object.values(doc.nodes).find((node) => node.label === 'Code') as NodeItem

  function explained(blocks: ExplanationBlock[]): ArchDocument {
    const doc = structuredClone(applyOps(createDocument('Video trial'), [{ op: 'addShape', concept: 'step', label: 'Code' }]).doc)
    doc.explanations = { x7: { id: 'x7', blocks } }
    code(doc).explainedBy = 'x7'
    return doc
  }

  function refusal(doc: ArchDocument, ops: unknown[]): string | null {
    try {
      applyOps(doc, ops)
    } catch (error) {
      return (error as Error).message
    }
    return null
  }

  it('null takes it off with the one warning, which names a link, a picture or a video', () => {
    for (const { holds, blocks } of ALONE) {
      const doc = explained(blocks)
      const taken = applyOps(doc, [{ op: 'updateShape', shape: 'Code', explanation: null }])
      expect(code(taken.doc).explainedBy, holds).toBeUndefined()
      expect(taken.warnings, holds).toEqual([`ops[0] (updateShape): "explanation": took off an explanation that held a link, a picture or a video, which an operation cannot write back: "Code" (${code(doc).id}).`])
    }
  })

  it('words are refused with the one refusal, which names a link, a picture or a video', () => {
    for (const { holds, blocks } of ALONE) {
      const doc = explained(blocks)
      expect(refusal(doc, [{ op: 'updateShape', shape: 'Code', explanation: 'Writes the change.' }]), holds).toBe(
        `ops[0] (updateShape): "explanation" would replace an explanation that holds a link, a picture or a video, which an operation cannot write: "Code" (${code(doc).id}). Leave it out of this operation: ${BY_HAND}`,
      )
    }
  })
})
