import { beforeEach, describe, expect, it } from 'vitest'
import { shapesNamed } from '../api/testing/large'
import { LIMITS } from '../model/validate'
import { useDoc } from './docStore'
import { stands } from './stands'

const s = () => useDoc.getState()
const POSE = { position: [0, 10, 10], target: [0, 0, 0], projection: 'perspective', zoom: 1 } as const

beforeEach(() => s().newDocument('Shop'))

describe('the id that an adder of the store handed back', () => {
  it('stands where its shape, its layer or its saved view was made', () => {
    const layer = s().addLayer({ where: 'above' })
    const shape = s().addNode({ layerId: layer, x: 0, z: 0 })
    const view = s().saveView('Front', { ...POSE, position: [...POSE.position], target: [...POSE.target] })

    expect([layer, shape, view].map(stands)).toEqual([true, true, true])
  })

  it('does not stand where the drawing took no shape more', () => {
    s().setDocument(shapesNamed(LIMITS.nodes, 'a'))

    expect(stands(s().addNode({ layerId: s().doc.layers[0].id, x: 0, z: 0 }))).toBe(false)
  })

  it('does not stand once its shape is removed, nor for a name of the table itself', () => {
    const shape = s().addNode({ layerId: s().doc.layers[0].id, x: 0, z: 0 })
    s().removeNodes([shape])

    expect([shape, 'constructor'].map(stands)).toEqual([false, false])
  })
})
