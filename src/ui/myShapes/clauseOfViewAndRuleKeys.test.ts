import { describe, expect, it } from 'vitest'
import { CARD_SAYS } from '../../extend/packs/card'
import { sentences } from '../../extend/packs/client'
import type { Pack } from '../../extend/packs/client'
import { readManifest } from '../../extend/packs/manifest'
import { packBrings } from './packs'

/** The one sentence of a pack whose small file names views and rules among what it brings, as the reader of the file says it. */
function saidOfTheKeys(): string {
  const read = readManifest(JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Tide tables', brings: { views: { contract: 1 }, rules: { contract: 1 } } }))
  if (!read.ok) throw new Error(`refused: ${read.faults.join(' ')}`)
  expect(read.said.left).toHaveLength(1)
  return read.said.left[0]
}

const rowOf = (left: string[]): Pack => ({ id: 'tide-tables', name: 'Tide tables', byHand: true, icons: [], shapes: [], mark: 'm1', left, faults: [] })

describe('the sentence of a pack that names views or rules, in the room of a row', () => {
  it('shows its first clause whole in the row of the pack: 80 characters at the most, and no mark of a cut', () => {
    const sentence = saidOfTheKeys()
    const clause = sentence.slice(0, sentence.indexOf(':'))
    expect(clause.length).toBeGreaterThan(0)
    expect(clause.length).toBeLessThanOrEqual(80)
    expect(packBrings(rowOf([sentence]))).toBe(`nothing taken: ${clause}`)
  })

  it('comes whole through the bound of a sentence on the page: 200 characters at the most', () => {
    const sentence = saidOfTheKeys()
    expect(sentence.length).toBeLessThanOrEqual(200)
    expect(sentences([sentence])).toEqual([sentence])
  })

  it('is no longer than the sentence of a folder of extension files at its longest count', () => {
    expect(saidOfTheKeys().length).toBeLessThanOrEqual(CARD_SAYS.extensionFiles(10_000).length)
  })
})
