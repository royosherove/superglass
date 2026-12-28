import { describe, expect, it } from 'vitest'
import { OpError } from '../api/fields'
import { applyOps, OP_NAMES } from '../api/ops'
import { DEALT_FROM, dealtBy } from '../api/testing/dealtOperations'
import { flattenToRoot } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'

/**
 * WHAT AN OPERATION WRITES READS BACK THE SAME WHEN THE DRAWING IS SAVED AND OPENED AGAIN. Whoever sends an
 * operation is answered from the drawing in hand; what the file keeps must be that drawing: every field with the
 * value it has, none gone, none turned, and nothing for the reader to repair.
 *
 * The walk sends operations dealt by a seed, one after another, to one drawing for each seed, and reads the file
 * of the drawing after each of them. A seed that fails says the operation; a cure belongs where the operation
 * writes, never in the reader.
 */
const SEEDS = 60
const STEPS = 14

/** What an entry has as a file says it: no key with nothing in it. */
const asWritten = (doc: ArchDocument): unknown => JSON.parse(JSON.stringify(flattenToRoot(doc)))

describe('what an operation writes', () => {
  const taken = new Map<string, number>()

  it('reads back the same after each of the operations of every seed', () => {
    expect(readAgain(DEALT_FROM)).toMatchObject(READ_AS_WRITTEN)
    for (let seed = 0; seed < SEEDS; seed++) {
      const dealt = dealtBy(seed)
      let doc = DEALT_FROM
      for (let step = 0; step < STEPS; step++) {
        const op = dealt(doc)
        try {
          doc = applyOps(doc, [op]).doc
        } catch (error) {
          // An operation that is refused changes nothing.
          if (error instanceof OpError) continue
          throw error
        }
        taken.set(op.op, (taken.get(op.op) ?? 0) + 1)
        const { doc: read, ...how } = readAgain(doc)
        const where = `seed ${seed}, step ${step}: ${JSON.stringify(op).slice(0, 300)}`
        expect(how, where).toEqual(READ_AS_WRITTEN)
        expect(JSON.parse(JSON.stringify(read)), where).toEqual(asWritten(doc))
      }
    }
  })

  it('is held for every operation of the app: each of them is taken by the walk', () => {
    expect(OP_NAMES.filter((name) => !taken.has(name))).toEqual([])
  })
})
