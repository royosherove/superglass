import { describe, expect, it } from 'vitest'
import { findItems } from './find'
import { indexItems } from './items'
import { drawingOf, SAID } from './testkit'

/** A sticky note whose document holds a block of code, among the items that Find reads. The line of code is a made-up tally of crates. */

const FENCE = '`'.repeat(3)

describe('a sticky note with a block of code among the items', () => {
  const doc = drawingOf([{ id: 'n', kind: 'note', label: `Stock\n\n${FENCE}ledger\nplums = **4**\n${FENCE}` }])
  doc.nodes.n.labelAs = 'markdown'
  const index = indexItems(doc, SAID)
  const found = (words: string): string[] => findItems(index, words, { limit: 10, away: () => false }).rows.map((row) => row.item.id)

  it('is named by the lines of the block as plain words, without the fences', () => {
    expect(index.items[0].name).toBe('Stock plums = **4**')
  })

  it('is found by a word that stands inside the block, and not by the word after the opening fence', () => {
    expect([found('plums'), found('ledger')]).toEqual([['n'], []])
  })
})
