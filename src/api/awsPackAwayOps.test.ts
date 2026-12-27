import { describe, expect, it, vi } from 'vitest'

// The model reads the pack of AWS through the door of the packs: here the door hands no table of rows and no
// list of resource types, and everything else of the packs is as it is.
vi.mock('../packs/shipped', async (original) => ({
  ...(await original<typeof import('../packs/shipped')>()),
  shippedTable: () => undefined,
  shippedResourceTypes: () => undefined,
}))

describe('an operation on a drawing with shapes of the pack of AWS, in a copy that does not hold that pack', () => {
  it('moves another shape and leaves every id of the pack in the drawing', async () => {
    const { createDocument, createNode } = await import('../model/defaults')
    const { parseDocument, serializeDocument } = await import('../model/validate')
    const { applyOps } = await import('./ops')
    const made = createDocument('Made mill')
    const layerId = made.groundLayerId
    made.nodes.n_loom = { ...createNode({ id: 'n_loom', kind: 'roundedBox', label: 'Loom', layerId }), concept: 'aws-made-loom' }
    made.nodes.n_heddle = { ...createNode({ id: 'n_heddle', kind: 'box', label: 'Heddle', layerId, x: 400 }), concept: 'Mill::Loom::Heddle' }
    made.nodes.n_cart = createNode({ id: 'n_cart', concept: 'service', label: 'Cart', layerId, x: 800 })
    const before = parseDocument(serializeDocument(made)).doc

    const { doc } = applyOps(before, [{ op: 'updateShape', shape: 'n_cart', position: { x: 1200, z: 400 } }])

    expect(doc.nodes.n_cart.position).toEqual({ x: 1200, z: 400 })
    expect([doc.nodes.n_loom.concept, doc.nodes.n_heddle.concept]).toEqual(['aws-made-loom', 'Mill::Loom::Heddle'])
    expect(serializeDocument(doc).split('"aws-made-loom"')).toHaveLength(2)
  })
})
