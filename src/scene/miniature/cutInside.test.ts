import type { Mesh } from 'three'
import { describe, expect, it } from 'vitest'
import * as glb from '../../export/glb'
import { createDocument, createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { createModelMaker } from './make'

const SIZE = { width: 200, depth: 120 }
const CUT = 40

describe('the small model of a diagram inside whose box says cut corners', () => {
  it('ends the body of that box at the line across each corner, where its round twin reaches past it', async () => {
    const doc = createDocument('Workshop')
    const inner = newSubDiagram('Inside the lathe', 'g_lathe')
    const layerId = inner.layers[0].id
    inner.nodes.n_chuck = createNode({ id: 'n_chuck', layerId, kind: 'box', label: 'Chuck', size: SIZE, style: { radius: CUT, corner: 'cut' } })
    inner.nodes.n_spindle = createNode({ id: 'n_spindle', layerId, kind: 'box', x: 400, label: 'Spindle', size: SIZE, style: { radius: CUT } })
    doc.diagrams = { [inner.id]: inner }
    doc.nodes.n_lathe = { ...createNode({ id: 'n_lathe', layerId: doc.layers[0].id, label: 'Lathe' }), explodesTo: inner.id }

    const model = await createModelMaker(async () => glb).make(doc, inner.id)
    if (!model) throw new Error('no model of the diagram inside')
    /** How far the body of a shape reaches past the line across its corners, in the units of the diagram. */
    const pastLine = (name: string): number => {
      const at = (model.group.getObjectByName(`${name} shape`) as Mesh).geometry.getAttribute('position')
      let most = -Infinity
      for (let i = 0; i < at.count; i++) {
        const along = (Math.abs(at.getX(i)) + Math.abs(at.getZ(i))) / glb.GLB_SCALE
        most = Math.max(most, (along - (SIZE.width / 2 + SIZE.depth / 2 - CUT)) * Math.SQRT1_2)
      }
      return most
    }
    expect(Math.abs(pastLine('Chuck'))).toBeLessThanOrEqual(0.01)
    expect(pastLine('Spindle')).toBeGreaterThan(CUT * 0.25)
    model.dispose()
  })
})
