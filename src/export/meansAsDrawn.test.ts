import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { edgeLook, strokeWidth, twoLines } from '../scene/edges/look'
import { buildGlb } from './glb'
import { renderSvg } from './svg'
import { withFileReader } from './testing/glbFile'

/**
 * The files that are drawn by their own code (the SVG and the pages drawn like it, and the 3D model file) draw
 * a connector by its style and its route. What a connector means is not part of either: the pair of lines of
 * the stage (src/scene/edges/look.ts, `twoLines`) is asked by the stage alone.
 */

/** An account, a role and a ledger with two connectors, bent and straight. */
function drawing(): ArchDocument {
  const doc = createDocument('who trusts whom')
  const layer = doc.layers[0].id
  doc.nodes.account = createNode({ id: 'account', x: 0, z: 0, layerId: layer, label: 'Audit account' })
  doc.nodes.role = createNode({ id: 'role', x: 320, z: 180, layerId: layer, label: 'Billing role' })
  doc.nodes.ledger = createNode({ id: 'ledger', x: 640, z: 180, layerId: layer, label: 'Ledger' })
  doc.edges.trusts = createEdge({ id: 'trusts', source: 'account', target: 'role', label: 'may assume' })
  doc.edges.reads = createEdge({ id: 'reads', source: 'role', target: 'ledger', style: { dash: 'dotted' } })
  return doc
}

/** The same drawing with the word on its first connector. */
function withTheWord(doc: ArchDocument): ArchDocument {
  return { ...doc, edges: { ...doc.edges, trusts: { ...doc.edges.trusts, means: 'trusts' } } }
}

describe('a connector that means trusts in the files drawn by their own code', () => {
  withFileReader()

  it('is drawn as the same connector without the word: the SVG and the 3D model file are the same bytes', async () => {
    const plain = drawing()
    const said = withTheWord(plain)
    expect(twoLines(said.edges.trusts, said.edges.trusts.style.width)).not.toBeNull()
    expect(renderSvg(said).svg).toBe(renderSvg(plain).svg)
    const bytes = async (doc: ArchDocument) => new Uint8Array(await (await buildGlb(doc, { base: false, sheets: false })).arrayBuffer())
    const model = await bytes(said)
    expect(model.length).toBeGreaterThan(1000)
    expect(model).toEqual(await bytes(plain))
  })

  it('reads of the stage what the word does not turn: the look of the line and the width of its stroke', () => {
    const plain = drawing()
    const { trusts } = withTheWord(plain).edges
    for (const state of [{ selected: false, hovered: false }, { selected: true, hovered: false }]) expect(edgeLook(trusts, '#0f2440', state)).toEqual(edgeLook(plain.edges.trusts, '#0f2440', state))
    expect(strokeWidth(trusts.style.dash, edgeLook(trusts, '#0f2440', { selected: false, hovered: false }).width)).toBe(trusts.style.width)
  })
})
