import { describe, expect, it } from 'vitest'
import { settledInto } from '../../../geometry/testing/sankeys'
import { createEdge, createNode } from '../../../model/defaults'
import { budget } from '../../../model/testing/sankeys'
import type { ArchDocument } from '../../../model/types'
import { planTidy, tidied } from './tidy'

/** A tidy passes the bands of a Sankey over: a band lies where its Sankey lays it, whatever its sides say. */

/** The budget as it lies once it is settled, and beside it two shapes joined by a plain connector through a bend point. */
function budgetAndPlain(): ArchDocument {
  const doc = settledInto(budget())
  const layerId = doc.layers[0].id
  const nodes = { ...doc.nodes, p: createNode({ id: 'p', layerId, x: 0, z: 900, label: 'P' }), q: createNode({ id: 'q', layerId, x: 400, z: 900, label: 'Q' }) }
  const plain = createEdge({ id: 'plain', source: 'p', target: 'q', waypoints: [{ x: 200, z: 1100 }] })
  return { ...doc, nodes, edges: { ...doc.edges, plain } }
}

describe('a tidy and the bands of a Sankey', () => {
  it.each([
    ['of the connectors that are pointed at', true],
    ['of the whole drawing', false],
  ])('leaves every band as it is in a tidy %s', (_, whole) => {
    const doc = settledInto(budget())
    const plan = planTidy(doc, Object.keys(doc.edges), whole)
    expect(plan.edges).toEqual({})
    expect(tidied(doc, plan)).toBe(doc)
  })

  it('still gives up the bend point of a plain connector that is tidied with the bands', () => {
    const doc = budgetAndPlain()
    const plan = planTidy(doc, Object.keys(doc.edges), true)
    expect(Object.keys(plan.edges)).toEqual(['plain'])
    expect(plan.edges.plain.waypoints).toBeUndefined()
  })
})
