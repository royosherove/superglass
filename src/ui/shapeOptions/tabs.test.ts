import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { NodeItem } from '../../model/types'
import { CONNECTOR_PART } from '../inspector/connectorParts'
import { PART, PART_TITLE } from '../inspector/partNames'
import { CONNECTOR_HEAD_PARTS, CONNECTOR_OPTION_TABS, HEAD_PARTS, OPTION_TABS, tabOf, tabsShown } from './tabs'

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
})
