import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sankeyLayout } from '../geometry/sankeyLayout'
import { budget } from '../model/testing/sankeys'
import { applyOps } from './ops'

/**
 * How often a batch asks the layout of a Sankey: once at its end for a Sankey that it touched, however many of
 * its operations lay links between bars that stand. Counted by the calls, never by a clock.
 */

vi.mock('../geometry/sankeyLayout', async (original) => {
  const actual = await original<typeof import('../geometry/sankeyLayout')>()
  return { ...actual, sankeyLayout: vi.fn(actual.sankeyLayout) }
})

const asked = vi.mocked(sankeyLayout)

beforeEach(() => {
  asked.mockClear()
})

describe('the layout of a Sankey in a batch', () => {
  it('is asked once for 500 operations that lay links between the bars of one Sankey', () => {
    const start = budget()
    const ops = Array.from({ length: 500 }, (_, at) => ({
      op: 'setSankey',
      sankey: 'sk1',
      links: [{ from: 'Budget', to: 'Rent', value: at + 1 }, { from: 'Salary', to: 'Savings', value: at + 1, label: `Step ${at}`, color: 'green' }],
    }))
    asked.mockClear()
    const { doc } = applyOps(start, ops)
    expect(asked).toHaveBeenCalledTimes(1)
    expect(doc.edges['e-Budget-Rent'].value).toBe(500)
    expect(Object.values(doc.edges).find((edge) => edge.source.nodeId === 'Salary' && edge.target.nodeId === 'Savings')).toMatchObject({ value: 500, label: 'Step 499', sankey: 'sk1' })
  })

  it('is asked once more for each operation that adds a bar, which the layout places', () => {
    const start = budget()
    const ops = Array.from({ length: 5 }, (_, at) => ({ op: 'setSankey', sankey: 'sk1', links: [{ from: 'Budget', to: `New ${at}`, value: 1 }] }))
    asked.mockClear()
    applyOps(start, ops)
    expect(asked).toHaveBeenCalledTimes(6)
  })

  it('is asked once for 500 operations that give a band its amount', () => {
    const start = budget()
    const ops = Array.from({ length: 500 }, (_, at) => ({ op: 'updateConnector', connector: 'e-Budget-Rent', value: at + 1 }))
    asked.mockClear()
    expect(applyOps(start, ops).doc.edges['e-Budget-Rent'].value).toBe(500)
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('is asked for no operation that lays a line of the record, once more after each that gives a bar a column and is followed by another, and once more for each that sets an order', () => {
    const start = budget()
    asked.mockClear()
    applyOps(start, Array.from({ length: 20 }, (_, at) => ({ op: 'setSankey', sankey: 'sk1', fall: at, at: { x: at, z: 0 } })))
    expect(asked).toHaveBeenCalledTimes(1)
    asked.mockClear()
    // The layout reads the order of a column from where its bars stand: they are laid before the next operation.
    applyOps(start, Array.from({ length: 20 }, (_, at) => ({ op: 'setSankey', sankey: 'sk1', fall: at, columns: { Rent: 3 + (at % 2) } })))
    expect(asked).toHaveBeenCalledTimes(20)
    asked.mockClear()
    applyOps(start, [{ op: 'setSankey', sankey: 'sk1', order: ['Other', 'Salary'] }, { op: 'setSankey', sankey: 'sk1', order: 'tidy' }])
    expect(asked).toHaveBeenCalledTimes(3)
  })
})
