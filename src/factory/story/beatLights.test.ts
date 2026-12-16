import { describe, expect, it } from 'vitest'
import type { Beat } from '../engine/types'
import { shapesHeld, workOf } from './beatLights'

const beat = (over: Partial<Beat>): Beat => ({ index: 0, steps: ['s1'], title: '', say: '', start: 0, end: 1, scope: '', nodes: [], edges: [], moves: [], ...over })

describe('a beat whose steps light shapes and connectors beside the work', () => {
  const plain = beat({ nodes: ['a', 'b'], edges: ['ab'] })
  const lit = beat({ nodes: ['a', 'b', 'far'], edges: ['ab', 'cd'], lights: { nodes: ['far'], edges: ['cd'], ends: [['c', 'd']] } })

  it('workOf: what the work alone touches; the lists of the beat itself where its steps light nothing more', () => {
    expect(workOf(lit)).toEqual({ nodes: ['a', 'b'], edges: ['ab'] })
    expect(workOf(plain).nodes).toBe(plain.nodes)
    expect(workOf(plain).edges).toBe(plain.edges)
    // A caption with nothing moving that lights a connector: the work touches nothing.
    expect(workOf(beat({ edges: ['cd'], lights: { nodes: [], edges: ['cd'], ends: [['c', 'd']] } }))).toEqual({ nodes: [], edges: [] })
  })

  it('shapesHeld: the shapes a camera keeps in the picture are the lit ones and the two ends of each lit connector; the list of the beat itself without lights', () => {
    expect(shapesHeld(lit)).toEqual(['a', 'b', 'far', 'c', 'd'])
    expect(shapesHeld(plain)).toBe(plain.nodes)
    // Each once: an end that the work touches or that is lit by itself is not held twice.
    expect(shapesHeld(beat({ nodes: ['a', 'b', 'far'], edges: ['ab', 'bf'], lights: { nodes: ['far'], edges: ['bf'], ends: [['b', 'far']] } }))).toEqual(['a', 'b', 'far'])
  })

  it('shapesHeld: what the lights add is held only while it is drawn, a lit connector with both its ends; what the work touches is held as before', () => {
    const without = (...gone: string[]) => (id: string): boolean => !gone.includes(id)
    expect(shapesHeld(lit, without('far'))).toEqual(['a', 'b', 'c', 'd'])
    // A connector with an end that is not drawn is not drawn: its other end is not held for it.
    expect(shapesHeld(lit, without('d'))).toEqual(['a', 'b', 'far'])
    expect(shapesHeld(lit, without('c', 'far'))).toEqual(['a', 'b'])
    // The shapes of the work are never asked.
    expect(shapesHeld(lit, without('a', 'b'))).toEqual(['a', 'b', 'far', 'c', 'd'])
    expect(shapesHeld(plain, () => false)).toBe(plain.nodes)
  })
})
