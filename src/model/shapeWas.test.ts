import { describe, expect, it } from 'vitest'
import { becomeConcept, becomeOutline, changeKind, promptLeavesWithConcept, turnBack } from './become'
import { layCopies } from './copy'
import { conceptById, createDocument, createNode } from './defaults'
import { shapeThemeOf } from './themes'
import type { NodeItem, ShapeWas } from './types'

/**
 * What a shape was before its drawing was turned to a notation (`was`): it goes when the shape is given another
 * concept or an outline, a copy keeps it, and a shape turns back by it (./become.ts).
 */

const theme = shapeThemeOf(createDocument())
const spec = (concept: string) => conceptById(concept)!
const container = (was: ShapeWas, over: Partial<NodeItem> = {}): NodeItem => ({ ...createNode({ concept: 'c4-container', theme, layerId: 'layer', label: 'Till' }), was, ...over })

describe('a shape that says what it was turns back', () => {
  it('is the ready-made shape that it was, as a new one of that sort, under its own name', () => {
    const shape = container('database')
    expect(turnBack(theme, shape)).toBe(true)
    expect(shape).toEqual({ ...createNode({ concept: 'database', theme, layerId: 'layer', label: 'Till' }), id: shape.id })
  })

  it('is the plain outline that it was, with no ready-made shape', () => {
    const shape = container({ kind: 'cylinder' })
    turnBack(theme, shape)
    expect(shape).toEqual({ ...createNode({ kind: 'cylinder', layerId: 'layer', label: 'Till' }), id: shape.id })
  })

  it('keeps a size and a colour that somebody set, and the data flow', () => {
    const shape = container('service', { sim: { role: 'source', rate: 3 } })
    shape.size.width = 333
    shape.style.fill = '#123456'
    turnBack(theme, shape)
    expect(shape).toMatchObject({ concept: 'service', label: 'Till', size: { width: 333 }, style: { fill: '#123456' }, sim: { role: 'source', rate: 3 } })
  })

  it('keeps a size and a colour that somebody set to what the notation starts with, where it says which', () => {
    const { size, style } = createNode({ concept: 'c4-container', theme, layerId: 'layer' })
    const shape = container({ concept: 'database', set: ['width', 'fill'] })
    turnBack(theme, shape)
    const fresh = createNode({ concept: 'database', theme, layerId: 'layer' })
    expect(shape.size).toEqual({ ...fresh.size, width: size.width })
    expect(shape.style).toEqual({ ...fresh.style, fill: style.fill })
    const outline = container({ kind: 'cylinder', set: ['depth'] })
    turnBack(theme, outline)
    expect(outline).toMatchObject({ kind: 'cylinder', size: { depth: size.depth } })
  })

  it('keeps a name that is the usual one of the shape that it is', () => {
    const shape = container('service', { label: spec('c4-container').label })
    turnBack(theme, shape)
    expect(shape.label).toBe(spec('c4-container').label)
  })

  it('stays as it is where it says nothing, and where nobody knows what it was', () => {
    const plain = createNode({ concept: 'c4-container', theme, layerId: 'layer' })
    const before = structuredClone(plain)
    expect(turnBack(theme, plain)).toBe(false)
    expect(plain).toEqual(before)
    const lost = container('nobody-knows-this')
    expect(turnBack(theme, lost)).toBe(false)
    expect(lost.concept).toBe('c4-container')
  })
})

describe('what a shape was goes when it is given another sort', () => {
  it('goes with another concept, and the shape becomes what the shape that it was would have', () => {
    const shape = container('service', { label: spec('service').label })
    becomeConcept(theme, shape, spec('database'))
    expect(shape).toEqual({ ...createNode({ concept: 'database', theme, layerId: 'layer' }), id: shape.id })
  })

  it('stays where the concept given is the one it has', () => {
    const shape = container('service')
    becomeConcept(theme, shape, spec('c4-container'))
    expect(shape.was).toBe('service')
  })

  it('goes with a plain outline and where the concept is taken off', () => {
    const outline = container('service')
    becomeOutline(outline, 'diamond')
    expect(outline.was).toBeUndefined()
    const cleared = container('service')
    promptLeavesWithConcept(cleared)
    expect(cleared.was).toBeUndefined()
  })

  it('stays where only the outline changes under the same concept', () => {
    const shape = container('service')
    changeKind(theme, shape, 'diamond')
    expect(shape).toMatchObject({ kind: 'diamond', concept: 'c4-container', was: 'service' })
  })
})

describe('a copy of such a shape', () => {
  it('says what it was as its original does', () => {
    const doc = createDocument()
    const layerId = doc.groundLayerId
    const [first, second] = [container('service', { layerId }), container({ kind: 'person' }, { layerId })]
    let made = 0
    const { nodeIds } = layCopies(doc, doc, { nodes: [first, second], edges: [] }, { fallbackLayerId: layerId, inHand: null, id: (prefix) => `${prefix}${++made}` })
    expect(nodeIds.map((id) => doc.nodes[id].was)).toEqual(['service', { kind: 'person' }])
  })
})
