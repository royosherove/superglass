import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { shapeThemeOf } from '../model/themes'
import type { NodeItem } from '../model/types'
import { applyBrand, connectorIntoBrand, layerIntoBrand } from './brand'
import { joinsLook } from './joins'
import { withKept } from './kept'
import { applyLook } from './palette'
import { brandOf, CRUMB } from './testing/brandsMadeUp'

const PLUM = '#4a1d3f'
const crumb = brandOf(CRUMB)

describe('what is made later in a drawing in a brand', () => {
  const { doc, kept } = applyBrand(createDocument('Bakery'), crumb)
  const settings = { ...doc.settings, brand: kept }
  const made = (input: Partial<Parameters<typeof createNode>[0]>): NodeItem => createNode({ id: 'new', layerId: doc.groundLayerId, theme: shapeThemeOf(doc), drawing: doc.settings, ...input })
  const asLaid = (node: NodeItem): NodeItem => applyBrand({ ...doc, nodes: { ...doc.nodes, new: node } }, crumb, kept).doc.nodes.new

  it.each([{ kind: 'box' as const }, { concept: 'database' }, { kind: 'zone' as const }, { kind: 'text' as const }, { kind: 'note' as const }])('a shape of $kind$concept is what the brand laid on the whole drawing makes of it', (input) => {
    const node = made(input)
    expect(joinsLook(node, settings)).toEqual(asLaid(node))
    expect(joinsLook(node, doc.settings)).toBe(node)
  })

  it('a colour that it was made in stays', () => {
    expect(joinsLook(made({ kind: 'box', style: { fill: '#ff6b63' } }), settings).style.fill).toBe('#ff6b63')
  })

  it('a connector and a layer join it too', () => {
    const edge = createEdge({ id: 'e', source: 'oven', target: 'flour' })
    expect(connectorIntoBrand(edge, settings).style.color).toBe(PLUM)
    expect(connectorIntoBrand(edge, doc.settings)).toBe(edge)
    const layer = createLayer('Upstairs', 3)
    expect(layerIntoBrand(layer, settings)).toMatchObject({ color: PLUM, solid: 1 })
    expect(layerIntoBrand(layer, doc.settings)).toBe(layer)
  })

  it('under a look a new shape is in the brand first, read against the canvas that the look replaced, and then in the look', () => {
    const turn = applyLook(doc, 'dark')
    const dark = { ...withKept(turn.doc.settings, turn.kept), brand: kept }
    const node = made({ concept: 'database' })
    const whole = applyLook({ ...doc, nodes: { new: joinsLook(node, settings) }, edges: {} }, 'dark').doc.nodes.new
    expect(joinsLook(node, dark)).toEqual(whole)
  })
})
