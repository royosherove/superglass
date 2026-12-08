import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { factoryDoc } from '../factory/engine/testkit'
import { resolveNodeFactory } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { carryOver } from './rebase'

/**
 * A loop's logic said by an operation on the server, under a person's work that was not sent yet: the merge
 * goes field by field as for every other field of a connector, and what the newer version removed is not
 * brought back.
 */

/** Work starts at "Start", comes to "Tests" (passed or failed), which wears the loop "round", and goes on to "Merge". */
function plain(): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'start', label: 'Start', role: 'source', by: 'system' },
      { id: 'tests', label: 'Tests', takes: 60, outcomes: { passed: 0.5, failed: 0.5 } },
      { id: 'merge', label: 'Merge', takes: 60 },
    ],
    [
      { id: 'in', from: 'start', to: 'tests' },
      { id: 'onward', from: 'tests', to: 'merge' },
    ],
  )
  return applyOps(doc, [{ op: 'connect', from: 'tests', to: 'tests', id: 'round' }]).doc
}

const says = (doc: ArchDocument, logic: 'while' | 'recursive' | null): ArchDocument => applyOps(doc, [{ op: 'updateConnector', connector: 'round', logic }]).doc

/** A person's unsent change of a document, as the store leaves one: new objects on the way to what changed. */
function person(doc: ArchDocument, change: (copy: ArchDocument) => void): ArchDocument {
  const copy = structuredClone(doc)
  change(copy)
  return copy
}

describe('a loop\'s logic by an operation, merged under a person\'s unsent work', () => {
  it('the operation\'s "while" leaves the "When" and the weight that the person set by hand, and their number of laps', () => {
    const base = plain()
    const mine = person(base, (copy) => {
      copy.edges.round.factory = { role: 'flow', on: 'passed', share: 5 }
      copy.nodes.tests.factory = { ...copy.nodes.tests.factory, laps: 7 }
    })
    const merged = carryOver(base, mine, says(base, 'while'))!
    expect(merged.edges.round).toMatchObject({ logic: 'while', factory: { role: 'flow', on: 'passed', share: 5 } })
    expect(resolveNodeFactory(merged, merged.nodes.tests).laps).toBe(7)
  })

  it('the person\'s own word wins over the operation\'s, and the hand-off that "while" laid stays under it', () => {
    const base = plain()
    const merged = carryOver(base, person(base, (copy) => void (copy.edges.round.logic = 'recursive')), says(base, 'while'))!
    expect(merged.edges.round).toMatchObject({ logic: 'recursive', label: 'failed', factory: { role: 'flow', on: 'failed' } })
  })

  it('where the operation\'s null took the hand-off and the word off, a person\'s unsent "When", weight or word on them goes with them', () => {
    const base = says(plain(), 'while')
    const theirs = says(base, null)
    for (const change of [
      (copy: ArchDocument) => void (copy.edges.round.factory = { ...copy.edges.round.factory, on: 'passed' }),
      (copy: ArchDocument) => void (copy.edges.round.factory = { ...copy.edges.round.factory, share: 9 }),
      (copy: ArchDocument) => void (copy.edges.round.logic = 'recursive'),
    ]) {
      const merged = carryOver(base, person(base, change), theirs)!
      expect(merged.edges.round.factory).toBeUndefined()
      expect(merged.edges.round.logic).toBeUndefined()
      expect(resolveNodeFactory(merged, merged.nodes.tests).laps).toBe(3)
    }
  })
})
