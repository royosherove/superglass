import { describe, expect, it } from 'vitest'
import { withSankeysSettled } from '../geometry/sankeySettle'
import { createDocument } from '../model/defaults'
import { SANKEY_LIMITS, bandsOf, barsOf, sankeysOf } from '../model/sankey'
import { budget, withSankeyOf } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { refusal } from './testing/refusal'

/**
 * A band by the two operations of a connector: `value` on `connect` makes a band between two bars of one
 * Sankey, `value` on `updateConnector` changes the amount of a band, makes a connector between two bars a
 * band, or with null makes a band a plain connector; `back` marks the band of a ring that goes back.
 */

const said = (doc: ArchDocument, op: object): string | undefined => applyOps(doc, [op]).results[0].say

/** The budget with a shape that is no bar (`out`) and a second Sankey, `sk2`, from Left to Right. */
function budgetAndMore(): ArchDocument {
  const doc = withSankeyOf(budget(), [['Left', 'Right', 5]], 'sk2')
  return applyOps(doc, [{ op: 'addShape', label: 'Outside', id: 'out' }]).doc
}

describe('connect with a value', () => {
  it('makes a band between two bars of one Sankey, which the Sankey follows', () => {
    const { doc, results } = applyOps(budget(), [{ op: 'connect', from: 'Salary', to: 'Rent', value: 7, id: 'direct' }])
    expect(doc.edges.direct).toMatchObject({ value: 7, sankey: 'sk1' })
    expect(bandsOf(doc, 'sk1').at(-1)!.id).toBe('direct')
    expect(results[0].say).toBe('Connected "Salary" to "Rent" (direct). It is a band of the Sankey sk1 and carries 7.')
    expect(withSankeysSettled(undefined, doc)).toBe(doc)
  })

  it('says the amount with the unit of the Sankey', () => {
    const counted = applyOps(budget(), [{ op: 'setSankey', sankey: 'sk1', unit: '$' }]).doc
    expect(said(counted, { op: 'connect', from: 'Salary', to: 'Rent', value: 7, id: 'direct' })).toContain('It is a band of the Sankey sk1 and carries $7.')
  })

  it('is refused where the two shapes are not two bars of one Sankey, with the way to add a bar', () => {
    const start = budgetAndMore()
    const way = ' To add a bar, send { "op": "setSankey", "sankey": …, "links": [{ "from": …, "to": …, "value": … }] }.'
    const refused = (from: string, to: string): string => refusal(start, { op: 'connect', from, to, value: 1 }).replace('ops[0] (connect): ', '')
    expect(refused('Salary', 'out')).toBe(`"value" makes a band, and a band joins two bars of one Sankey: "Outside" is no bar of the Sankey sk1.${way}`)
    expect(refused('out', 'Salary')).toBe(`"value" makes a band, and a band joins two bars of one Sankey: "Outside" is no bar of the Sankey sk1.${way}`)
    expect(refused('Salary', 'Left')).toBe(`"value" makes a band, and a band joins two bars of one Sankey: "Salary" is a bar of sk1 and "Left" of sk2.${way}`)
    expect(refused('Salary', 'Salary')).toBe(`"value" makes a band, and a band joins two bars of one Sankey: both ends are "Salary".${way}`)
    const none = applyOps(createDocument(), [{ op: 'addShape', label: 'One', id: 'one' }, { op: 'addShape', label: 'Two', id: 'two' }]).doc
    expect(refusal(none, { op: 'connect', from: 'one', to: 'two', value: 1 })).toBe(`ops[0] (connect): "value" makes a band, and a band joins two bars of one Sankey: neither "One" nor "Two" is a bar of one.${way}`)
  })

  it('refuses an amount below nought, past the largest and that is no number', () => {
    for (const value of [-1, SANKEY_LIMITS.amount * 10, '7']) expect(refusal(budget(), { op: 'connect', from: 'Salary', to: 'Rent', value })).toContain('"value" must be')
  })

  it('refuses one band more than a Sankey holds', () => {
    const full = applyOps(createDocument(), [{ op: 'setSankey', links: Array.from({ length: SANKEY_LIMITS.bands }, (_, at) => ({ from: `A ${at % 50}`, to: `B ${at}`, value: 1 })) }]).doc
    const [from, , to] = barsOf(full, 'sk1').map((bar) => bar.id)
    expect(refusal(full, { op: 'connect', from, to, value: 1 })).toBe('ops[0] (connect): the Sankey sk1 holds 2000 bands, which is the most: no connector more can be a band of it.')
  })

  it('with back marks the band that goes back in its ring', () => {
    const { doc, results } = applyOps(budget(), [{ op: 'connect', from: 'Rent', to: 'Salary', value: 40, back: true, id: 'home' }])
    expect(doc.edges.home).toMatchObject({ value: 40, sankey: 'sk1', back: true })
    expect(Object.values(doc.edges).filter((edge) => edge.back).map((edge) => edge.id)).toEqual(['home'])
    expect(results[0].say).toBe('Connected "Rent" to "Salary" (home). It is a band of the Sankey sk1, carries 40 and goes back.')
  })

  it('refuses back on a band that closes no ring, and back without a value', () => {
    expect(refusal(budget(), { op: 'connect', from: 'Salary', to: 'Rent', value: 1, back: true })).toBe('ops[0] (connect): "back" marks the band that goes back in a ring, and this one closes none: no band leads from "Rent" back to "Salary".')
    expect(refusal(budget(), { op: 'connect', from: 'Rent', to: 'Salary', back: true })).toBe('ops[0] (connect): "back" marks a band of a Sankey: send "value" with it.')
    expect(applyOps(budget(), [{ op: 'connect', from: 'Salary', to: 'Rent', value: 1, back: false, id: 'direct' }]).doc.edges.direct).not.toHaveProperty('back')
  })
})

describe('updateConnector with a value', () => {
  it('gives a band its amount, which the Sankey follows, and says both amounts', () => {
    const start = withSankeysSettled(undefined, budget())
    const { doc, results } = applyOps(start, [{ op: 'updateConnector', connector: 'e-Budget-Rent', value: 60 }])
    expect(doc.edges['e-Budget-Rent'].value).toBe(60)
    expect(doc.nodes.Rent.size.depth).toBeGreaterThan(start.nodes.Rent.size.depth)
    expect(results[0].say).toBe('The band e-Budget-Rent carries 60 now, not 30.')
    expect(withSankeysSettled(undefined, doc)).toBe(doc)
    expect(said(doc, { op: 'updateConnector', connector: 'e-Budget-Rent', value: 60 })).toBeUndefined()
  })

  it('makes a connector between two bars of one Sankey a band', () => {
    const start = applyOps(budget(), [{ op: 'connect', from: 'Salary', to: 'Rent', id: 'direct' }]).doc
    expect(bandsOf(start, 'sk1')).toHaveLength(8)
    const { doc, results } = applyOps(start, [{ op: 'updateConnector', connector: 'direct', value: 7 }])
    expect(bandsOf(doc, 'sk1').at(-1)).toMatchObject({ id: 'direct', value: 7 })
    expect(results[0].say).toBe('The connector direct is a band of the Sankey sk1 now and carries 7.')
  })

  it('is refused on a connector that does not join two bars of one Sankey', () => {
    const start = applyOps(budgetAndMore(), [{ op: 'connect', from: 'out', to: 'Rent', id: 'aside' }]).doc
    expect(refusal(start, { op: 'updateConnector', connector: 'aside', value: 7 })).toContain('"value" makes a band, and a band joins two bars of one Sankey: "Outside" is no bar of the Sankey sk1.')
  })

  it('with null makes a band a plain connector: it says no amount and no Sankey, and the Sankey closes up', () => {
    const { doc, results } = applyOps(budget(), [{ op: 'updateConnector', connector: 'e-Budget-Rent', value: null }])
    for (const key of ['value', 'sankey', 'back']) expect(doc.edges['e-Budget-Rent']).not.toHaveProperty(key)
    expect(bandsOf(doc, 'sk1')).toHaveLength(7)
    expect(barsOf(doc, 'sk1').map((bar) => bar.id)).not.toContain('Rent')
    expect(results[0].say).toBe('The connector e-Budget-Rent is a plain connector now: it carried 30 for the Sankey sk1, which keeps 7 bands.')
    expect(said(doc, { op: 'updateConnector', connector: 'e-Budget-Rent', value: null })).toBeUndefined()
  })

  it('with null on the last band of a Sankey says that the Sankey is gone with it', () => {
    const one = applyOps(createDocument(), [{ op: 'setSankey', links: [{ from: 'A', to: 'B', value: 5 }], id: 'sk1' }]).doc
    const { doc, results } = applyOps(one, [{ op: 'updateConnector', connector: bandsOf(one, 'sk1')[0].id, value: null }])
    expect(sankeysOf(doc)).toEqual([])
    expect(doc).not.toHaveProperty('sankeys')
    expect(Object.keys(doc.nodes)).toHaveLength(2)
    expect(results[0].say).toMatch(/is a plain connector now: it carried 5 for the Sankey sk1, which has no band left and is gone\.$/)
  })

  it('with back marks the band of a ring that goes back, and takes the mark off', () => {
    const ring = applyOps(budget(), [{ op: 'connect', from: 'Rent', to: 'Salary', value: 1, id: 'home' }]).doc
    const marks = (doc: ArchDocument): string[] => Object.values(doc.edges).flatMap((edge) => (edge.back ? [edge.id] : []))
    expect(marks(ring)).toEqual(['home'])
    const turned = applyOps(ring, [{ op: 'updateConnector', connector: 'home', back: false }, { op: 'updateConnector', connector: 'e-Budget-Rent', back: true }])
    expect(marks(turned.doc)).toEqual(['e-Budget-Rent'])
    expect(turned.results.map((result) => result.say)).toEqual(['The band home goes back no more.', 'The band e-Budget-Rent goes back now.'])
    expect(marks(applyOps(turned.doc, [{ op: 'updateConnector', connector: 'e-Budget-Rent', back: null }]).doc)).toEqual(['home'])
  })

  it('refuses back on a band that closes no ring and on a connector that is no band', () => {
    const start = applyOps(budget(), [{ op: 'connect', from: 'Salary', to: 'Rent', id: 'direct' }]).doc
    expect(refusal(start, { op: 'updateConnector', connector: 'e-Budget-Rent', back: true })).toBe('ops[0] (updateConnector): "back" marks the band that goes back in a ring, and this one closes none: no band leads from "Rent" back to "Budget".')
    expect(refusal(start, { op: 'updateConnector', connector: 'direct', back: true })).toBe('ops[0] (updateConnector): "back" marks a band of a Sankey, and direct is none: send "value" with it.')
    expect(refusal(start, { op: 'updateConnector', connector: 'e-Budget-Rent', value: null, back: true })).toContain('"back" marks a band of a Sankey, and e-Budget-Rent is none')
  })
})
