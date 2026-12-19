import { describe, expect, it } from 'vitest'
import { SANKEY_LIMITS } from '../model/sankey'
import { budget, sankeyRecord } from '../model/testing/sankeys'
import type { ArchDocument, EdgeItem } from '../model/types'
import { buildFragment, parseFragment, serializeFragment } from './fragment'
import type { ClipboardFragment } from './fragment'

/**
 * A copy carries the Sankeys of its bands: the record of each Sankey that a copied band names, and on each
 * band its amount and what it says of its Sankey. The text of a clipboard is the text of a stranger: a record
 * or a band that breaks a bound of the model is not taken, and a band without its record is a plain connector.
 */

const BARS = ['Salary', 'Budget', 'Other', 'Rent', 'Food', 'Travel', 'Savings', 'Fun', 'Spending']
const copyOf = (drawing: ArchDocument, bars: readonly string[] = BARS): ClipboardFragment => buildFragment(drawing, bars, drawing.layers[0].id)!
/** The text of a copy with what it says changed as a stranger would. */
const written = (drawing: ArchDocument, change: (said: Record<string, unknown>) => void): string => {
  const said = JSON.parse(serializeFragment(copyOf(drawing))) as Record<string, unknown>
  change(said)
  return JSON.stringify(said)
}
const bandsNaming = (fragment: ClipboardFragment | null): EdgeItem[] => (fragment?.edges ?? []).filter((edge) => edge.sankey !== undefined)

describe('a copy of bars with the bands between them', () => {
  it('carries the record of their Sankey, and each band its amount and its Sankey', () => {
    const fragment = copyOf(budget())
    expect(fragment.sankeyRecords).toEqual({ sk1: sankeyRecord() })
    expect(fragment.edges.map((edge) => [edge.sankey, edge.value])).toEqual([80, 20, 30, 10, 15, 25, 15, 5].map((value) => ['sk1', value]))
  })

  it('is read back as it was written: the record, the amounts, a band that goes back and a bend', () => {
    const drawing = budget()
    drawing.edges['e-Budget-Rent'] = { ...drawing.edges['e-Budget-Rent'], bow: 12 }
    drawing.edges['e-Budget-Food'] = { ...drawing.edges['e-Budget-Food'], back: true }
    const read = parseFragment(serializeFragment(copyOf(drawing)))!
    expect(read.sankeyRecords).toEqual({ sk1: sankeyRecord() })
    expect(read.edges.map((edge) => [edge.sankey, edge.value, edge.bow, edge.back])).toEqual(copyOf(drawing).edges.map((edge) => [edge.sankey, edge.value, edge.bow, edge.back]))
  })

  it('of some bars says the frame round those bars, and of what the record says by the ids of bars, the copied bars alone', () => {
    const drawing = budget()
    drawing.sankeys!.sk1 = { ...sankeyRecord(), columns: { Rent: 2, Salary: 0 }, hand: { Food: { z: 9 }, Other: { x: 4 } } }
    drawing.nodes.Rent.position = { ...drawing.nodes.Rent.position, x: 300, z: 40 }
    drawing.nodes.Food.position = { ...drawing.nodes.Food.position, x: 300, z: 140 }
    const { sk1 } = copyOf(drawing, ['Budget', 'Rent', 'Food']).sankeyRecords!
    expect(sk1.columns).toEqual({ Rent: 2 })
    expect(sk1.hand).toEqual({ Food: { z: 9 } })
    expect(sk1.along).toBeLessThan(sankeyRecord().along)
    expect(copyOf(drawing).sankeyRecords!.sk1).toEqual(drawing.sankeys!.sk1)
  })

  it('carries no record where no band is copied: one bar, or shapes that are no bars', () => {
    expect(copyOf(budget(), ['Rent']).sankeyRecords).toBeUndefined()
    expect(copyOf(budget(), ['Rent', 'Food']).sankeyRecords).toBeUndefined()
  })
})

describe('the text of a copy as a stranger may write it', () => {
  it('a band that names a Sankey of which the copy holds no record is a plain connector', () => {
    const read = parseFragment(written(budget(), (said) => delete said.sankeyRecords))
    expect(read?.edges).toHaveLength(8)
    expect(bandsNaming(read)).toEqual([])
    expect(read?.sankeyRecords).toBeUndefined()
  })

  it('a record that breaks a bound of the model is not taken, and its bands are plain connectors', () => {
    for (const broken of [{ along: 1e9 }, { at: { x: Number.MAX_VALUE, z: 0 } }, { style: 'x'.repeat(SANKEY_LIMITS.word + 1) }, { columns: { Rent: -1 } }, { unit: 'one\ntwo' }]) {
      const read = parseFragment(written(budget(), (said) => void (said.sankeyRecords = { sk1: { ...sankeyRecord(), ...broken } })))
      expect([read?.sankeyRecords, bandsNaming(read)]).toEqual([undefined, []])
    }
  })

  it('a record under another id than its own, and what is no record, is not taken', () => {
    for (const records of [{ sk7: sankeyRecord() }, { sk1: 'sk1' }, ['sk1'], 'sk1', 7, null]) {
      const read = parseFragment(written(budget(), (said) => void (said.sankeyRecords = records)))
      expect([read?.sankeyRecords, bandsNaming(read)]).toEqual([undefined, []])
    }
  })

  it('an amount that is no amount of a band makes a plain connector of it', () => {
    for (const value of [-1, SANKEY_LIMITS.amount * 10, 'much', null]) {
      const read = parseFragment(written(budget(), (said) => void ((said.edges as Array<Record<string, unknown>>)[0].value = value)))
      expect(bandsNaming(read)).toHaveLength(7)
      expect(read?.edges[0].value).toBeUndefined()
    }
  })

  it('takes no more records than a drawing holds Sankeys, and a record only where a band of the copy names it', () => {
    const many = Object.fromEntries(Array.from({ length: SANKEY_LIMITS.sankeys + 50 }, (_, at) => [`sk${at + 1}`, sankeyRecord(`sk${at + 1}`)]))
    const read = parseFragment(written(budget(), (said) => void (said.sankeyRecords = many)))
    expect(Object.keys(read?.sankeyRecords ?? {})).toEqual(['sk1'])
  })

  it('a record under a name that is a key of every object is an entry of the table of its own, and nothing else is changed', () => {
    const key = ['__proto', '__'].join('')
    const text = written(budget(), (said) => {
      for (const edge of said.edges as Array<Record<string, unknown>>) edge.sankey = key
    }).replace('"sankeyRecords":{"sk1":{"id":"sk1"', `"sankeyRecords":{"${key}":{"id":"${key}"`)
    const read = parseFragment(text)
    expect(bandsNaming(read)).toHaveLength(8)
    expect(Object.hasOwn(read?.sankeyRecords ?? {}, key)).toBe(true)
    expect(({} as Record<string, unknown>).along).toBeUndefined()
  })
})
