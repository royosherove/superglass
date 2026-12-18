import { describe, expect, it } from 'vitest'
import { createEdge } from './defaults'

/** How high the target end of a new connector meets its shape, as the input of the connector says it (`NewEdgeInput.targetRise`). */
describe('a new connector made with a rise at its target', () => {
  it('has that rise at its target, beside the side and the place along it, and none at its source', () => {
    const edge = createEdge({ id: 'e', source: 'a', target: 'b', sourceSide: 'e', targetSide: 'w', targetOffset: 0.25, targetRise: 0.5 })
    expect(edge.target).toEqual({ nodeId: 'b', side: 'w', offset: 0.25, rise: 0.5 })
    expect(Object.keys(edge.source)).toEqual(['nodeId', 'side'])
  })

  it('without one it is the connector it was, key for key', () => {
    const edge = createEdge({ id: 'e', source: 'a', target: 'b', targetSide: 'w', targetOffset: 0.25 })
    expect(Object.keys(edge.target)).toEqual(['nodeId', 'side', 'offset'])
    expect(Object.keys(createEdge({ id: 'e', source: 'a', target: 'b' }).target)).toEqual(['nodeId', 'side'])
  })

  it('holds the rise to its bounds: over the top is the top, and the foot, less and what is no number leave no key', () => {
    expect(createEdge({ source: 'a', target: 'b', targetSide: 'w', targetRise: 3 }).target.rise).toBe(1)
    for (const targetRise of [0, -0.5, Number.NaN, undefined]) {
      expect('rise' in createEdge({ source: 'a', target: 'b', targetSide: 'w', targetRise }).target).toBe(false)
    }
  })
})
