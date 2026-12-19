import { beforeEach, describe, expect, it, vi } from 'vitest'
import { withSankeysSettled } from '../geometry/sankeySettle'
import { createEdge, createNode } from '../model/defaults'
import { sankeyOf } from '../model/sankey'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { OpError } from './fields'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST } from './ops'
import { barsOfSankeys } from './sankeyBarsAmong'

/**
 * How often a batch walks the connectors of a diagram to see which shapes are bars of a Sankey: once while one
 * `updateShape` follows another, so moving plain shapes beside a Sankey costs what it costs without one.
 * Counted by the calls, never by a clock.
 */

vi.mock('./sankeyBarsAmong', async (original) => {
  const actual = await original<typeof import('./sankeyBarsAmong')>()
  return { ...actual, barsOfSankeys: vi.fn(actual.barsOfSankeys) }
})

const walked = vi.mocked(barsOfSankeys)

beforeEach(() => {
  walked.mockClear()
})

const SHAPES = 400

/** The budget, a Sankey of nine bars and eight bands, beside plain shapes joined by so many plain connectors. */
function beside(connectors: number, doc: ArchDocument = withSankeysSettled(undefined, budget())): ArchDocument {
  const layerId = doc.layers[0].id
  for (let at = 0; at < SHAPES; at++) doc.nodes[`crate${at}`] = createNode({ id: `crate${at}`, layerId, x: 6000 + (at % 20) * 200, z: 6000 + Math.floor(at / 20) * 200, label: `Crate ${at}` })
  for (let at = 0; at < connectors; at++) doc.edges[`rope${at}`] = createEdge({ id: `rope${at}`, source: `crate${at % SHAPES}`, target: `crate${(at * 7 + 1 + Math.floor(at / SHAPES)) % SHAPES}` })
  return doc
}

/** So many `updateShape`, each of a plain shape, each to a place of its own. */
const moves = (count: number) => Array.from({ length: count }, (_, at) => ({ op: 'updateShape', shape: `crate${at % SHAPES}`, position: { x: 6000 + (at % 20) * 200 + 10 + Math.floor(at / SHAPES), z: 6000 + Math.floor((at % SHAPES) / 20) * 200 + 10 } }))

describe('which shapes are bars of a Sankey, in a batch of updateShape', () => {
  it('is asked once for 3,400 moves of plain shapes beside 10,008 connectors, and the batch is carried out', () => {
    const start = beside(10_000)
    expect(Object.keys(start.edges)).toHaveLength(10_008)
    walked.mockClear()
    const { doc, results } = applyOps(start, moves(3400))
    expect(walked).toHaveBeenCalledTimes(1)
    expect(results).toHaveLength(3400)
    expect(doc.nodes.crate5.position).toEqual({ x: 6000 + 5 * 200 + 10 + 8, z: 6010 })
    expect(sankeyOf(doc, 'sk1')).toEqual(sankeyOf(start, 'sk1'))
  })

  it('is asked once for 900 moves of plain shapes beside 39,998 connectors, and the batch is carried out', () => {
    const start = beside(39_990)
    expect(Object.keys(start.edges)).toHaveLength(39_998)
    walked.mockClear()
    const { results } = applyOps(start, moves(900))
    expect(walked).toHaveBeenCalledTimes(1)
    expect(results).toHaveLength(900)
  })

  it('is asked once for 10,000 moves, all that a batch holds, beside 10,008 connectors', () => {
    const start = beside(10_000)
    walked.mockClear()
    expect(applyOps(start, moves(10_000)).results).toHaveLength(10_000)
    expect(walked).toHaveBeenCalledTimes(1)
  })

  it('is asked again after an operation that is no updateShape, which may make a bar', () => {
    const start = beside(50)
    walked.mockClear()
    const { doc, results } = applyOps(start, [
      { op: 'updateShape', shape: 'crate1', position: { x: 6210, z: 6010 } },
      { op: 'updateShape', shape: 'crate2', position: { x: 6410, z: 6010 } },
      { op: 'setSankey', sankey: 'sk1', links: [{ from: 'Budget', to: 'Barn', value: 4 }] },
      { op: 'updateShape', shape: 'Barn', size: { height: 44 } },
      { op: 'updateShape', shape: 'crate4', position: { x: 6810, z: 6010 } },
    ])
    expect(walked).toHaveBeenCalledTimes(2)
    expect(Object.values(sankeyOf(doc, 'sk1')!.hand ?? {})).toEqual([{ height: 44 }])
    expect(results[3].say).toBe('"Barn", a bar of the Sankey sk1, stands by hand now: 44 tall.')
    expect(results[4].say).toBeUndefined()
  })

  it('is not asked in a diagram without a Sankey', () => {
    const start = beside(50)
    for (const id of Object.keys(start.edges)) if (start.edges[id].sankey !== undefined) delete start.edges[id]
    delete start.sankeys
    walked.mockClear()
    applyOps(start, moves(40))
    expect(walked).not.toHaveBeenCalled()
  })

  it('is not asked by an updateShape that says no place, size, turn or lift', () => {
    const start = beside(50)
    walked.mockClear()
    applyOps(start, [{ op: 'updateShape', shape: 'crate1', label: 'Chest' }, { op: 'updateShape', shape: 'Rent', label: 'Lease' }])
    expect(walked).not.toHaveBeenCalled()
  })

  it('still tells the walk for each operation that places a bar: the batch that the budget refused is refused at the same operation', () => {
    const refusedAt = (doc: ArchDocument): number => {
      const rent = doc.nodes.Rent.position
      try {
        applyOps(doc, Array.from({ length: 10_000 }, (_, at) => ({ op: 'updateShape', shape: 'Rent', position: { x: rent.x + 40 + (at % 2), z: rent.z } })))
      } catch (error) {
        return error instanceof OpError ? error.index : -2
      }
      return -1
    }
    // What a placement tells beside 10,008 connectors and 409 shapes: the walk (3 a connector), four readings
    // (10 a shape and a connector) and the two layouts (170 for each of the 8 bands), then one reading and one
    // laying more (85 a band), since the bars are laid for the operation that follows; the first walk of the
    // batch is the walk of its first operation, before which the bars are laid once too.
    const laid = 10 * (10_008 + 409) + 85 * 8
    const each = 3 * 10_008 + 4 * 10 * (10_008 + 409) + 170 * 8 + laid
    const at = refusedAt(beside(10_000))
    expect(at).toBeGreaterThan(0)
    expect(at).toBe(Math.floor((BATCH_LAYOUT_WORK_AT_MOST - laid) / each))
    expect(walked).toHaveBeenCalledTimes(1)
  })
})

describe('the refusal of an unknown field of updateShape', () => {
  it('lists the fields in one order beside a Sankey and without one', () => {
    const said = (doc: ArchDocument): string => {
      try {
        applyOps(doc, [{ op: 'updateShape', shape: 'crate1', position: { x: 1, z: 1 }, colr: 'red' }])
      } catch (error) {
        return error instanceof OpError ? error.message : String(error)
      }
      return 'carried out'
    }
    const without = beside(10)
    for (const id of Object.keys(without.edges)) if (without.edges[id].sankey !== undefined) delete without.edges[id]
    delete without.sankeys
    const refusal = said(beside(10))
    expect(refusal).toContain('Fields here: "shapes", "shape", ')
    expect(refusal).toBe(said(without))
  })
})
