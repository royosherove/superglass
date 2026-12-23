import { describe, expect, it } from 'vitest'
import { withSankeysSettled } from '../geometry/sankeySettle'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

/**
 * A Sankey after a batch of operations: the document that a batch answers holds its bars and bands as its
 * amounts say, as the page does after every edit.
 */

/** The budget as a drawing holds it: settled, with no shape snapped to a grid by an operation. */
function settledBudget(): ArchDocument {
  const doc = budget()
  doc.settings.snapToGrid = false
  return withSankeysSettled(undefined, doc)
}

describe('a Sankey after a batch of operations', () => {
  it('settles a Sankey that the drawing held unsettled', () => {
    const { doc } = applyOps(budget(), [{ op: 'updateShape', shape: 'Budget', label: 'All of it' }])
    expect([doc.nodes.Budget.size.depth, doc.nodes.Salary.size.depth, doc.nodes.Spending.size.depth]).toEqual([340, 272, 17])
    expect(doc.nodes.Budget.label).toBe('All of it')
  })

  it('lets the bars follow a band that a batch removes', () => {
    const was = settledBudget()
    const { doc } = applyOps(was, [{ op: 'removeConnector', connector: 'e-Budget-Rent' }])
    expect(doc.nodes.Budget.size.depth).toBeGreaterThan(was.nodes.Budget.size.depth)
    expect(doc.nodes.Rent.size).toEqual(was.nodes.Rent.size)
    expect(withSankeysSettled(undefined, doc)).toBe(doc)
  })

  it('leaves the record out when a batch removes the last band', () => {
    const was = settledBudget()
    const { doc } = applyOps(was, Object.keys(was.edges).map((connector) => ({ op: 'removeConnector', connector })))
    expect('sankeys' in doc).toBe(false)
    expect(Object.keys(doc.nodes)).toHaveLength(9)
  })

  it('changes the order where a batch moves one bar across the flow, and holds one moved along it by hand', () => {
    const was = settledBudget()
    const { doc } = applyOps(was, [
      { op: 'updateShape', shape: 'Rent', position: { z: was.nodes.Spending.position.z + 50 } },
      { op: 'updateShape', shape: 'Salary', position: { x: was.nodes.Salary.position.x - 70 } },
    ])
    expect(doc.nodes.Rent.position.z).toBeGreaterThan(doc.nodes.Spending.position.z)
    // With Rent at the foot of its column Budget lies 9.6 lower and Salary beside it, where its band runs level: Salary is held there, 9.6 from its place in the even stack.
    expect(doc.nodes.Salary.position).toEqual({ x: was.nodes.Salary.position.x - 70, z: was.nodes.Salary.position.z + 9.6 })
    expect(doc.sankeys!.sk1.hand).toEqual({ Salary: { x: -70, z: 9.6 } })
  })

  it('carries the frame where a batch moves every bar by the same step', () => {
    const was = settledBudget()
    const { doc } = applyOps(was, Object.values(was.nodes).map((bar) => ({ op: 'updateShape', shape: bar.id, position: { x: bar.position.x + 60 } })))
    expect(doc.sankeys!.sk1.at).toEqual({ x: 60, z: 0 })
    expect(doc.nodes.Budget.position.x).toBe(was.nodes.Budget.position.x + 60)
  })
})
