import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { takesEndFrom } from './takesEnd'

/** A box in a zone that stands in a larger zone, a zone and a box beside them, and a box on a locked layer. */
function drawing(): ArchDocument {
  const doc = createDocument('t')
  const layerId = doc.layers[0].id
  const locked = createLayer('Locked', 1, 'locked')
  locked.locked = true
  doc.layers.push(locked)
  for (const node of [
    createNode({ id: 'outer', layerId, kind: 'zone', x: 0, z: 0, size: { width: 800, depth: 600 } }),
    createNode({ id: 'inner', layerId, kind: 'zone', x: 0, z: 0, size: { width: 300, depth: 200 } }),
    createNode({ id: 'beside', layerId, kind: 'zone', x: 900, z: 0, size: { width: 300, depth: 200 } }),
    createNode({ id: 'box', layerId, kind: 'box', x: 40, z: 20 }),
    createNode({ id: 'free', layerId, kind: 'box', x: 900, z: 500 }),
    createNode({ id: 'still', layerId: locked.id, kind: 'box', x: 900, z: 800 }),
  ]) {
    doc.nodes[node.id] = node
  }
  return doc
}

const takers = (doc: ArchDocument, otherId: string) => Object.values(doc.nodes).filter(takesEndFrom(doc, otherId)).map((node) => node.id)

beforeEach(() => {
  useDoc.getState().setDocument(drawing())
  useUI.setState({ focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null })
})

describe('who takes the end of a connector', () => {
  it('from a shape outside every zone: every shape and every zone that reacts, the shape itself too', () => {
    const doc = useDoc.getState().doc
    expect(takers(doc, 'free')).toEqual(['outer', 'inner', 'beside', 'box', 'free'])
  })

  it('from a shape that stands in a zone: not that zone, nor a zone round it; a zone beside them takes it', () => {
    const doc = useDoc.getState().doc
    expect(takers(doc, 'box')).toEqual(['beside', 'box', 'free'])
  })

  it('from a zone: a zone that stands in it and a zone beside it, not the zone it stands in', () => {
    const doc = useDoc.getState().doc
    expect(takers(doc, 'inner')).toEqual(['inner', 'beside', 'box', 'free'])
    expect(takers(doc, 'outer')).toEqual(['outer', 'inner', 'beside', 'box', 'free'])
  })

  it('never a shape that "show only" has taken off the stage', () => {
    useUI.getState().showOnly(['box', 'free'])
    expect(takers(useDoc.getState().doc, 'free')).toEqual(['box', 'free'])
  })
})
