import { describe, expect, it } from 'vitest'
import { createNode } from '../../../model/defaults'
import { drawing, storeys, wire } from '../../../model/testing/drawing'
import type { ArchDocument, ID } from '../../../model/types'
import { cardSays } from './cardSays'
import { worthACard } from './worthACard'

const worth = (doc: ArchDocument, shape: ID): boolean => worthACard(cardSays(doc, shape)!)

describe('whether a shape of an embedded diagram has a card', () => {
  it('has none where the card would say its name alone, which the shape shows itself', () => {
    expect(worth(drawing(['kiln', 'glaze'], []), 'kiln')).toBe(false)
  })

  it('has one for a kind, for a state, for a diagram inside and for a line in or out, each alone', () => {
    const doc = drawing(['kiln', 'glaze', 'fired', 'alone'], [wire('w', 'kiln', 'glaze')])
    doc.nodes.fired = { ...doc.nodes.fired, state: 'planned' }
    doc.nodes.door = createNode({ id: 'door', layerId: doc.layers[0].id, concept: 'gateway', label: 'Loading door' })
    expect(['kiln', 'glaze', 'fired', 'door', 'alone'].map((shape) => worth(doc, shape))).toEqual([true, true, true, true, false])
    expect([worth(storeys(), 'b'), worth(storeys(), 'a')]).toEqual([true, false])
  })

  it('has one for the words of a person alone, and none for words that show nothing', () => {
    const doc = drawing(['vat', 'rinse', 'rack'], [])
    const noWidth = String.fromCodePoint(0x200b)
    doc.explanations = {
      how: { id: 'how', blocks: [{ block: 'text', runs: [{ text: 'Stirred by hand.' }] }] },
      blank: { id: 'blank', blocks: [{ block: 'text', runs: [{ text: ` ${noWidth}\n ` }] }, { block: 'list', ordered: true, items: [[{ text: noWidth }]] }] },
    }
    doc.nodes.vat = { ...doc.nodes.vat, explainedBy: 'how' }
    doc.nodes.rinse = { ...doc.nodes.rinse, explainedBy: 'blank' }
    expect([worth(doc, 'vat'), worth(doc, 'rinse'), cardSays(doc, 'rinse')?.words, worth(doc, 'rack')]).toEqual([true, false, '', false])
  })
})
