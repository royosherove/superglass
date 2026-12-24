import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { group } from '../../model/group'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { groupHeldNow, groupHeldOf } from './heldNow'

describe('what of a group a selection that is handed in holds', () => {
  afterEach(() => useUI.getState().clearSelection())

  it('is answered for that selection on the drawing as it stands, whatever the person holds', () => {
    const doc = createDocument('Racks')
    const layerId = doc.layers[0].id
    for (const id of ['rack-1', 'rack-2', 'rack-3']) doc.nodes[id] = createNode({ id, layerId, kind: 'box' })
    group(doc, ['rack-1', 'rack-2'], 'pair')
    useDoc.getState().setDocument(doc)
    useUI.getState().select({ nodeIds: ['rack-3'], edgeIds: [] })
    expect(groupHeldOf({ nodeIds: ['rack-1', 'rack-2'], edgeIds: [] })).toEqual({ kind: 'whole', shapes: 2, notSelected: 0 })
    expect(groupHeldOf({ nodeIds: ['rack-2', 'rack-3'], edgeIds: [] })).toBeNull()
    expect(groupHeldNow()).toBeNull()
    useUI.getState().select({ nodeIds: ['rack-1', 'rack-2'], edgeIds: [] })
    expect(groupHeldNow()).toEqual(groupHeldOf({ nodeIds: ['rack-2', 'rack-1'], edgeIds: [] }))
  })
})
