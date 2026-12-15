// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { duplicateSelection } from './clipboard'
import { useDoc } from '../store/docStore'
import { doc, packRound, position, resetApp, select, ui } from './defs/testkit'

/**
 * Where a copy stands is one rule (../geometry/copyBeside.ts): Duplicate asks it for a person, and the
 * operation copyShapes asks it for an agent.
 */
describe('a copy made by an agent and a copy made by a person', () => {
  beforeEach(() => {
    resetApp()
  })

  it.each([[['a']], [['c']], [['a', 'b']], [['a', 'b', 'c']]])('of %j stand on the same places in the same drawing', (shapes) => {
    const byAgent = applyOps(doc(), [{ op: 'copyShapes', shapes }])
    select(shapes)
    expect(duplicateSelection()).toBe(true)
    const byPerson = ui().selection.nodeIds.map((id) => position(id))
    expect(byPerson).toHaveLength(shapes.length)
    expect(byAgent.results[0].ids?.map((id) => byAgent.doc.nodes[id].position)).toEqual(byPerson)
  })

  it('stand on the same free place in a drawing packed two deep all round, and not on the original', () => {
    useDoc.getState().updateNode('c', { position: { x: 480, z: 400 }, label: '' })
    packRound('c', 2)
    const byAgent = applyOps(doc(), [{ op: 'copyShapes', shapes: ['c'] }])
    select(['c'])
    duplicateSelection()
    const byPerson = position(ui().selection.nodeIds[0])
    expect(byPerson).toEqual({ x: 480 + 3 * (doc().nodes.c.size.width + 8), z: 400 })
    expect(byAgent.doc.nodes[byAgent.results[0].ids?.[0] ?? ''].position).toEqual(byPerson)
  })

  it('stand on the same places again and again: the second copy sees the first', () => {
    const twice = applyOps(doc(), [{ op: 'copyShapes', shapes: ['c'] }, { op: 'copyShapes', shapes: ['c'] }])
    const byPerson = [0, 1].map(() => {
      select(['c'])
      duplicateSelection()
      return position(ui().selection.nodeIds[0])
    })
    expect(twice.results.map((result) => twice.doc.nodes[result.ids?.[0] ?? ''].position)).toEqual(byPerson)
  })
})
