import { beforeEach, describe, expect, it, vi } from 'vitest'
import { blocksOfMarks } from '../model/explanationMarks'
import { findItems } from './find'
import { indexItems } from './items'
import { drawingOf, SAID } from './testkit'

vi.mock('../model/explanationMarks', async (original) => {
  const real = await original<typeof import('../model/explanationMarks')>()
  return { ...real, blocksOfMarks: vi.fn(real.blocksOfMarks) }
})

/** How often the reader of marks was asked. */
const asked = (): number => vi.mocked(blocksOfMarks).mock.calls.length

/** A drawing of so many sticky notes that are small documents, each with words of its own. */
function documentNotes(count: number): ReturnType<typeof drawingOf> {
  const doc = drawingOf(Array.from({ length: count }, (_, n) => ({ id: `n${n}`, kind: 'note' as const, label: `# Counted ${n}\n\nHolds a **marbled** wombat` })))
  for (const node of Object.values(doc.nodes)) node.labelAs = 'markdown'
  return doc
}

beforeEach(() => {
  vi.mocked(blocksOfMarks).mockClear()
})

describe('the finder over 500 notes that are small documents', () => {
  it('asks the reader of marks once a note, and not again at any key of a search nor for a note that did not change', () => {
    const doc = documentNotes(500)
    let index = indexItems(doc, SAID)
    const afterTheFirst = asked()
    const options = { limit: 20, away: () => false }
    const typed = 'marbled wombat'
    for (let keys = 1; keys <= typed.length; keys++) {
      // A key of the search: the window gathers the items of the document it has and answers the typing.
      index = indexItems(doc, SAID)
      expect(findItems(index, typed.slice(0, keys), options).total).toBe(500)
    }
    doc.nodes.n7 = { ...doc.nodes.n7, label: '# Changed\n\nHolds a **marbled** wombat still' }
    expect(findItems(indexItems(doc, SAID), typed, options).total).toBe(500)
    expect([afterTheFirst, asked()]).toEqual([500, 501])
  })
})
