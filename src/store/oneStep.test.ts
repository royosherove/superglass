import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { useDoc } from './docStore'
import { inOneStep } from './oneStep'

const store = () => useDoc.getState()
const called = (): string[] => Object.values(store().doc.nodes).map((node) => node.label).sort()
const add = (label: string): string => store().addNode({ kind: 'roundedBox', label, layerId: store().doc.layers[0].id, x: 0, z: 0 })

beforeEach(() => store().setDocument(createDocument('Sluice')))

describe('several changes as one undo step', () => {
  it('gives back what the change gives, and one undo takes all of it back', () => {
    const wheel = inOneStep(() => (add('Gate'), add('Wheel')))
    expect(store().doc.nodes[wheel].label).toBe('Wheel')
    expect([called(), store().past.length, store().inGesture()]).toEqual([['Gate', 'Wheel'], 1, false])
    store().undo()
    expect(called()).toEqual([])
  })

  it('joins a gesture that is open and leaves its end to whoever opened it', () => {
    store().begin()
    add('Gate')
    inOneStep(() => add('Wheel'))
    expect([store().inGesture(), store().past.length]).toEqual([true, 0])
    store().commit()
    expect([called(), store().past.length]).toEqual([['Gate', 'Wheel'], 1])
  })

  it('closes its step where the change throws after it wrote: what was written is one step', () => {
    expect(() =>
      inOneStep(() => {
        add('Gate')
        throw new Error('The wheel is stuck.')
      }),
    ).toThrow('The wheel is stuck.')
    expect([called(), store().past.length, store().inGesture()]).toEqual([['Gate'], 1, false])
  })
})
