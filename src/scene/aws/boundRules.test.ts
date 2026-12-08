import { describe, expect, it } from 'vitest'
import { drawing, id, RUNTIME_ARN } from '../../aws/testkit'
import { nodeStandingTopY } from '../../model/geometry'
import { CORNER_SIZE } from '../handles/metrics'
import { boundShapes, signPlace, signShift, signSide } from './boundRules'

describe('the sign of a bound shape', () => {
  const doc = drawing({ agent: RUNTIME_ARN, tool: 'tool:orders', plain: null, wrong: 'orders' })

  it('is worn by every shape that stands for something, and by no other', () => {
    expect(boundShapes(doc).map((node) => node.id)).toEqual([id('agent'), id('tool')])
  })

  it('is not worn on a layer that is hidden', () => {
    const hidden = { ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: false })) }
    expect(boundShapes(hidden)).toEqual([])
  })

  it('grows smaller as the view zooms out, never larger than at 100%, and never too small to be told for a cloud', () => {
    expect(signSide(100)).toBe(18)
    expect(signSide(400)).toBe(18)
    expect(signSide(90)).toBe(16)
    expect(signSide(50)).toBe(14)
    expect(signSide(5)).toBe(14)
  })

  it('stands beside its corner, clear of the handle a selected shape wears on that corner', () => {
    for (const side of [signSide(5), signSide(90), signSide(100)]) expect(signShift(side) - side / 2).toBeGreaterThan(CORNER_SIZE / 2)
    expect(signShift(18)).toBe(16)
  })

  it('stands by the south-east corner of the shape, on its top, and turns with it', () => {
    const node = doc.nodes[id('agent')]
    const [x, y, z] = signPlace(doc, node)
    expect(x).toBeGreaterThan(node.position.x)
    expect(z).toBeGreaterThan(node.position.z)
    expect(y).toBe(nodeStandingTopY(doc, node))
    const turned = { ...node, rotation: 180 }
    const [tx, , tz] = signPlace(doc, turned)
    expect(tx).toBeCloseTo(2 * node.position.x - x)
    expect(tz).toBeCloseTo(2 * node.position.z - z)
  })
})
