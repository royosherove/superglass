import { describe, expect, it } from 'vitest'
import { CONCEPTS } from '../model/defaults'
import { drawableConcepts } from './testThemes'

describe('the concepts that the test themes draw', () => {
  it('are none of the zones and none of the shapes that stay plain: no theme may draw a picture for one', () => {
    const left = CONCEPTS.filter((concept) => concept.kind === 'zone' || concept.plain)
    expect(left.filter((concept) => concept.plain).length).toBeGreaterThan(0)
    const drawn = new Set(drawableConcepts())
    expect(left.filter((concept) => drawn.has(concept))).toEqual([])
    expect(drawableConcepts().map((concept) => concept.id)).toEqual(expect.arrayContaining(['queue', 'agent']))
  })
})
