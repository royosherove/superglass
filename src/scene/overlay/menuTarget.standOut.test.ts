import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { pointedAt } from './menuTarget'
import { mountFakeStage } from './testing/fakeStage'

/** A long press or a right click finds what stands out, and nothing of what stands back meanwhile. */

const store = () => useDoc.getState()
const startUi = useUI.getState()
let a = ''
let b = ''
let edge = ''

beforeEach(() => {
  store().newDocument('Test')
  const layerId = store().doc.layers[0].id
  // Two 160 × 80 boxes, one pixel a world unit, the origin at pixel (400, 300): a around (400, 300), b around (700, 300).
  a = store().addNode({ layerId, x: 0, z: 0 })
  b = store().addNode({ layerId, x: 300, z: 0 })
  edge = store().addEdge({ source: a, target: b })!
  mountFakeStage({ hovered: 0 })
})

afterEach(() => {
  bridge.store = null
  useUI.setState(startUi, true)
})

describe('what is at a point of the stage, while some things stand out', () => {
  it('is a shape that stands out, and never one that stands back or a connector that does', () => {
    expect(pointedAt({ x: 400, y: 300 }).nodeId).toBe(a)
    expect(pointedAt({ x: 550, y: 300 }).edgeId).toBe(edge)
    useUI.getState().setStandOut({ nodeIds: [a, b], edgeIds: [] })
    expect(pointedAt({ x: 400, y: 300 }).nodeId).toBe(a)
    expect(pointedAt({ x: 550, y: 300 }).edgeId).toBeNull()
    useUI.getState().setStandOut({ nodeIds: [b], edgeIds: [edge] })
    expect(pointedAt({ x: 400, y: 300 }).nodeId).toBeNull()
    expect(pointedAt({ x: 550, y: 300 }).edgeId).toBe(edge)
    expect(pointedAt({ x: 700, y: 300 }).nodeId).toBe(b)
  })
})
