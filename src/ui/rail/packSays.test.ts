import { describe, expect, it } from 'vitest'
import { CONCEPTS } from '../../model/defaults'
import { factoryFamilies } from './families'
import { barPacks, packGroups } from './packGroups'
import type { PackGroup } from './packGroups'
import { packSentence, packSentenceWithCount } from './packSays'

const PACKS = packGroups()
const MADE_UP: PackGroup = { group: 'Made up', pack: 'made-up', about: 'Three shapes for a test.', concepts: CONCEPTS.slice(0, 3) }

describe('what a pack says where a person meets it', () => {
  it('is its own sentence, and with its count the sentence and then how many shapes it has', () => {
    expect(packSentence(MADE_UP)).toBe('Three shapes for a test.')
    expect(packSentenceWithCount(MADE_UP)).toBe('Three shapes for a test. 3 shapes.')
  })

  it('is said of each of the 24 packs that ship shapes, in the Library and on the left bar alike', () => {
    expect(PACKS).toHaveLength(24)
    for (const pack of [...PACKS, ...barPacks()]) {
      expect(packSentence(pack), pack.group).toBe(pack.about)
      expect(packSentenceWithCount(pack), pack.group).toBe(`${pack.about} ${pack.concepts.length} shapes.`)
    }
  })

  it('reads as two sentences for each of them: its own ends as a sentence, and none ships a single shape', () => {
    for (const pack of PACKS) {
      expect(pack.about, pack.group).toMatch(/[.!?]$/)
      expect(pack.concepts.length, pack.group).toBeGreaterThan(1)
    }
  })

  it('is nothing for a category, which has no sentence', () => {
    for (const family of factoryFamilies()) {
      expect([packSentence(family), packSentenceWithCount(family)], family.group).toEqual([undefined, undefined])
    }
  })
})
