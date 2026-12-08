import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import type { Op } from './ops'

/*
 * The filter's word `does` through an operation: `updateWhere` takes it, as it takes every field of the one
 * filter, and refuses a doer that is none in the sentence of the reader.
 */

function staffed(): ArchDocument {
  const ops: Op[] = [
    { op: 'addShape', label: 'Coder', concept: 'ephemeral-agent' },
    { op: 'addShape', label: 'Approver', concept: 'approval-gate' },
    { op: 'addShape', label: 'Orders DB', concept: 'database' },
  ]
  return applyOps(createDocument('Staffed'), ops).doc
}

const lockedBy = (shapes: object): string[] => {
  const { doc } = applyOps(staffed(), [{ op: 'updateWhere', shapes, set: { locked: true } } as Op])
  return Object.values(doc.nodes)
    .filter((node) => node.locked)
    .map((node) => node.label)
}

describe('updateWhere with the word "does"', () => {
  it('changes the shapes that an agent works, and no other', () => {
    expect(lockedBy({ does: 'agent' })).toEqual(['Coder'])
  })

  it('reads a doer whatever its case, and a list as any of them', () => {
    expect(lockedBy({ does: ['Person', 'SYSTEM'] })).toEqual(['Approver', 'Orders DB'])
  })

  it('refuses a doer that is none, with the four there are', () => {
    expect(() => lockedBy({ does: 'robot' })).toThrow('"shapes.does" "robot" is not one of "agent", "code", "person", "system".')
  })
})
