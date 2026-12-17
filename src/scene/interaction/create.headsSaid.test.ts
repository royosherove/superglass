import { beforeEach, describe, expect, it } from 'vitest'
import { clearClipboard, copySelection, duplicateSelection, pasteText } from '../../commands/clipboard'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeItem, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { pickHeads } from '../../ui/inspector/edits'
import { takeLookOfRole } from '../../ui/connectors/look/roleLookModel'
import { setRole } from '../../ui/factory/build/actions'
import { connectShapes } from './create'

/**
 * An arrowhead that a person picked for a connector, on the page: it stays where one more connector makes the
 * first one read as another kind. A webhook source of the pack Open Factory takes no part in a run once a
 * connector leads from it to an automation: its other connectors read as relations then, dotted with no head.
 */
function load(): void {
  const doc: ArchDocument = createDocument('Hooks')
  const layerId = doc.layers[0].id
  for (const [id, concept, x] of [['hook', 'open-factory-webhook', 0], ['orders', 'service', 400], ['runs', 'open-factory-automation', 800]] as const) {
    doc.nodes[id] = createNode({ id, concept, x, z: 0, layerId })
  }
  useDoc.getState().setDocument(doc)
  useUI.setState({ appMode: 'factory', selection: { nodeIds: [], edgeIds: [] }, activeLayerId: layerId })
}

const store = () => useDoc.getState()
const edge = (id: ID): EdgeItem => store().doc.edges[id]
const heads = (id: ID) => [edge(id).style.arrowStart, edge(id).style.arrowEnd, edge(id).style.dash, edge(id).headsSaid]
const connect = (from: ID, to: ID): ID => connectShapes(from, to, 'auto', false)!

describe('an arrowhead that a person picked for a connector', () => {
  let first: ID
  beforeEach(() => {
    load()
    first = connect('hook', 'orders')
    expect(heads(first)).toEqual(['none', 'arrow', 'solid', undefined])
  })

  it('follows what the connector is read as where nobody picked it', () => {
    connect('hook', 'runs')
    expect(heads(first)).toEqual(['none', 'none', 'dotted', undefined])
  })

  it('stays where it was picked in the list or the bar of the connector, also the head that the connector had already', () => {
    pickHeads([first], { arrowEnd: 'arrow' })
    connect('hook', 'runs')
    expect(heads(first)).toEqual(['none', 'arrow', 'dotted', 'end'])
  })

  it('is one step to undo, and the step takes back the head and that it was picked', () => {
    const steps = store().past.length
    pickHeads([first], { arrowStart: 'dot' })
    expect(store().past.length).toBe(steps + 1)
    expect(heads(first)).toEqual(['dot', 'arrow', 'solid', 'start'])
    store().undo()
    expect(heads(first)).toEqual(['none', 'arrow', 'solid', undefined])
    expect('headsSaid' in edge(first)).toBe(false)
  })

  it('is the app’s again after "Look of its role"', () => {
    pickHeads([first], { arrowStart: 'arrow' })
    takeLookOfRole([first])
    expect(heads(first)).toEqual(['none', 'arrow', 'solid', undefined])
    expect('headsSaid' in edge(first)).toBe(false)
    connect('hook', 'runs')
    expect(heads(first)).toEqual(['none', 'none', 'dotted', undefined])
  })

  it('is the app’s again once a person says what the connector is: it gets the ends of that, and they follow', () => {
    pickHeads([first], { arrowEnd: 'dot' })
    expect(heads(first)).toEqual(['none', 'dot', 'solid', 'end'])
    const steps = store().past.length
    setRole([first], 'uses')
    expect(heads(first)).toEqual(['none', 'dot', 'dashed', undefined])
    expect('headsSaid' in edge(first)).toBe(false)
    expect(store().past.length).toBe(steps + 1)
    store().undo()
    expect(heads(first)).toEqual(['none', 'dot', 'solid', 'end'])
  })

  it('stays on a copy: a duplicate and a pasted copy keep it when their own webhook is given a connector to the automation', () => {
    pickHeads([first], { arrowEnd: 'arrow' })
    const original = new Set(Object.keys(store().doc.edges))
    const copies = (): EdgeItem[] => Object.values(store().doc.edges).filter((one) => !original.has(one.id))
    useUI.setState({ selection: { nodeIds: ['hook', 'orders'], edgeIds: [first] } })
    expect(duplicateSelection()).toBe(true)
    clearClipboard()
    useUI.setState({ selection: { nodeIds: ['hook', 'orders'], edgeIds: [first] } })
    expect(pasteText(copySelection()!)).toBe(true)
    expect(copies().map((copy) => copy.headsSaid)).toEqual(['end', 'end'])
    for (const copy of copies()) {
      connect(copy.source.nodeId, 'runs')
      expect(heads(copy.id)).toEqual(['none', 'arrow', 'dotted', 'end'])
    }
  })
})
