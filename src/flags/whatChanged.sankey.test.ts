import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import { BUDGET } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { whatChanged } from './whatChanged'
import { changeSaid } from './words'

/* What the flags hear of a Sankey: a turned amount by its own word, a band as a band. The budget as an agent makes it: e1 goes from "Salary" to "Budget". */

const links = BUDGET.map(([from, to, value]) => ({ from, to, value }))
const made = (): ArchDocument => applyOps(createDocument('Budget'), [{ op: 'setSankey', unit: '$', links }]).doc
const laidOnto = (doc: ArchDocument, link: { from: string; to: string; value: number }): ArchDocument => applyOps(doc, [{ op: 'setSankey', sankey: 'sk1', links: [link] }]).doc
const connectors = (before: ArchDocument, after: ArchDocument) => whatChanged(before, after).filter((changed) => changed.kind === 'connector')

describe('what changed of a Sankey', () => {
  it('tells a turned amount of the band that carries it alone: the slots that the layout writes into the other bands are no change of theirs', () => {
    const before = made()
    const told = connectors(before, laidOnto(before, { from: 'Salary', to: 'Budget', value: 90 }))
    expect(told).toEqual([expect.objectContaining({ id: 'e1', how: 'changed', which: ['amount'], band: true, name: 'Salary to Budget' })])
    expect(changeSaid(told[0], 'an agent', 'here')).toMatch(/^The band .Salary to Budget. was given another amount by an agent\.$/)
  })

  it('tells a band that is new, and one that is gone, as a band', () => {
    const before = made()
    const after = laidOnto(before, { from: 'Budget', to: 'Pets', value: 4 })
    expect(connectors(before, after)).toEqual([expect.objectContaining({ id: 'e9', how: 'added', band: true })])
    expect(changeSaid(connectors(before, after)[0], 'an agent', 'here')).toMatch(/^The band .Budget to Pets. was added by an agent\.$/)
    // A band between two bars that stay: gone, it is told for itself (one that went with its bar is the removal of that bar).
    const more = laidOnto(before, { from: 'Salary', to: 'Rent', value: 4 })
    expect(connectors(more, before)).toEqual([expect.objectContaining({ id: 'e9', how: 'removed', band: true, name: 'Salary to Rent' })])
  })

  it('still tells a plain connector whose ends were set by hand as rerouted, with no word of a band', () => {
    const before = applyOps(createDocument('Plain'), [{ op: 'addShape', label: 'A', id: 'nA' }, { op: 'addShape', label: 'B', id: 'nB', position: { x: 300, z: 0 } }, { op: 'connect', from: 'nA', to: 'nB', id: 'eAB' }]).doc
    const after = applyOps(before, [{ op: 'updateConnector', connector: 'eAB', fromSide: 's' }]).doc
    expect(connectors(before, after)).toEqual([expect.objectContaining({ id: 'eAB', which: ['route'] })])
    expect(connectors(before, after)[0]).not.toHaveProperty('band')
  })
})
