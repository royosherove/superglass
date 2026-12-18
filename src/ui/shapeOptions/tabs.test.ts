import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { budget, withSankeyOf } from '../../model/testing/sankeys'
import type { NodeItem } from '../../model/types'
import { CONNECTOR_PART } from '../inspector/connectorParts'
import { PART, PART_TITLE } from '../inspector/partNames'
import { AMOUNTS } from '../sankeySheet/words'
import { CONNECTOR_HEAD_PARTS, CONNECTOR_OPTION_TABS, connectorTabsShown, HEAD_PARTS, OPTION_TABS, tabOf, tabsShown } from './tabs'

describe('the tabs of a shape\'s options', () => {
  it('hold every part of the list once: over the tabs or on one tab', () => {
    const held = [...HEAD_PARTS, ...OPTION_TABS.flatMap((row) => row.parts)]
    expect([...held].sort()).toEqual(Object.values(PART).sort())
  })

  it('hold every part of the list of what a connector has once, too', () => {
    const held = [...CONNECTOR_HEAD_PARTS, ...CONNECTOR_OPTION_TABS.flatMap((row) => row.parts)]
    expect([...held].sort()).toEqual(Object.values(CONNECTOR_PART).sort())
  })

  it('say which tab holds a part, and none for the part over them', () => {
    expect(tabOf(PART.about)).toBe('about')
    expect(tabOf(PART.placement)).toBe('place')
    expect(tabOf(PART.name)).toBeUndefined()
  })

  it('"What it needs" is a tab of its own, the first, for a slot, in both interfaces; a shape that is no slot has no such tab', () => {
    const doc = createDocument('Slots')
    const layerId = doc.layers[0].id
    const slot: NodeItem = { ...createNode({ id: 'slot', layerId, label: 'Merge gate' }), factory: { facts: { is: 'gate-merge' } } }
    const plain = createNode({ id: 'plain', layerId, label: 'A box' })
    doc.nodes = { slot, plain }
    const tabs = (node: NodeItem, factory: boolean) => tabsShown({ nodes: [node], ids: [node.id], factory, together: false }, doc)
    for (const factory of [true, false]) {
      expect(tabs(slot, factory)[0], String(factory)).toEqual({ id: 'needs', title: PART_TITLE.needs, parts: [{ id: PART.needs, heading: null }] })
      expect(tabs(plain, factory).map((tab) => tab.id), String(factory)).not.toContain('needs')
    }
    expect(tabOf(PART.needs)).toBe('needs')
  })

  it('"Amounts" is a tab of its own, the first, for one bar of a Sankey, for several bars of one Sankey and for one band, in both interfaces; bars of two Sankeys have no such tab', () => {
    const doc = withSankeyOf(budget(), [['Mill', 'Flour', 40]], 'sk2')
    const bars = (ids: string[], factory: boolean) => tabsShown({ nodes: ids.map((id) => doc.nodes[id]), ids, factory, together: false }, doc)
    const band = (factory: boolean) => connectorTabsShown({ edges: [doc.edges['e-Salary-Budget']], ids: ['e-Salary-Budget'], factory, together: false }, doc)
    for (const factory of [true, false]) {
      expect(bars(['Budget'], factory)[0], String(factory)).toEqual({ id: 'amounts', title: AMOUNTS, parts: [{ id: PART.amounts, heading: null }] })
      expect(band(factory)[0], String(factory)).toEqual({ id: 'amounts', title: AMOUNTS, parts: [{ id: CONNECTOR_PART.amounts, heading: null }] })
      expect(bars(['Budget', 'Rent'], factory)[0], String(factory)).toEqual(bars(['Budget'], factory)[0])
      expect(bars(['Budget', 'Mill'], factory).map((tab) => tab.id), String(factory)).not.toContain('amounts')
    }
    expect(tabOf(PART.amounts)).toBe('amounts')
  })
})
