import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as Phases from '../model/phases'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { garden, gardenMoved } from './testing/glasshouse'

/*
 * The work of asking whether a shape that is put into a zone lies in it in every phase: how often an operation
 * asks the model for a shape as a phase draws it. The count is of what this folder asks; what the model asks of
 * itself is not in it.
 */

const asked = vi.hoisted(() => ({ times: 0 }))

vi.mock('../model/phases', async (importOriginal) => {
  const real = await importOriginal<typeof Phases>()
  const shapeAsOf: typeof real.shapeAsOf = (...of) => {
    asked.times++
    return real.shapeAsOf(...of)
  }
  return { ...real, shapeAsOf }
})

const SHAPES = 2_000

/** So many addShape into the beds, one batch, each shape at a spot that the operation finds: the beds are made wide enough to hold them all as they stand. */
function intoBeds(doc: ArchDocument): string[] {
  Object.assign(doc.nodes.n_beds.size, { width: 24_000, depth: 4_000 })
  return applyOps(doc, Array.from({ length: SHAPES }, (_, index) => ({ op: 'addShape', label: `Tray ${index}`, in: 'n_beds' }))).warnings
}

describe('2,000 addShape into one zone', () => {
  beforeEach(() => {
    asked.times = 0
  })

  it('ask for no shape as a phase draws it where the zone says nothing of later phases', () => {
    expect(intoBeds(garden()).filter((warning) => warning.includes('outside'))).toEqual([])
    expect(asked.times).toBe(0)
  })

  it('ask twice a later phase and a shape at the most where the zone is drawn elsewhere', () => {
    const doc = gardenMoved()
    expect(intoBeds(doc).filter((warning) => warning.includes('outside'))).toHaveLength(SHAPES)
    expect(asked.times).toBeLessThanOrEqual(2 * (doc.phases!.length - 1) * SHAPES)
    // The zone once a later phase, and each shape up to the first phase in which it lies outside: here the first.
    expect(asked.times).toBe(3 * SHAPES)
  })
})
