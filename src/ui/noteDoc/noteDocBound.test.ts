import { describe, expect, it } from 'vitest'
import { LIMITS } from '../../model/validate'
import { withinBound } from './noteDocBound'

describe('what the field of a sticky note keeps of a text', () => {
  it('is the text whole up to the bound of a label, and says nothing was left out', () => {
    const full = 'n'.repeat(LIMITS.label)
    expect([withinBound(''), withinBound('# Plan'), withinBound(full)]).toEqual([
      { text: '', cut: false },
      { text: '# Plan', cut: false },
      { text: full, cut: false },
    ])
  })

  it('past the bound is cut at the bound, and says so', () => {
    const kept = withinBound(`${'n'.repeat(LIMITS.label)} and more`)
    expect([kept.text.length, kept.cut]).toEqual([LIMITS.label, true])
  })

  it('never keeps the first half alone of a character that is written as two', () => {
    // A face that smiles is two units: the bound falls between them.
    const face = String.fromCodePoint(0x1f600)
    const kept = withinBound(`${'n'.repeat(LIMITS.label - 1)}${face}more`)
    expect([kept.text, kept.cut]).toEqual(['n'.repeat(LIMITS.label - 1), true])
  })
})
