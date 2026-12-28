import { describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { accountIdLine, accountZoneConcepts, isAccountZone } from './accountId'
import { conceptById, createDocument, createNode } from './defaults'
import { nameAsDrawn } from './linkedDiagram'
import type { ArchDocument } from './types'

// A copy of the app that does not hold the pack of AWS, in every row of this file. What an account zone is with
// the pack is held by ./accountId.test.ts.
vi.mock('../packs/shipped', async (original) => (await import('../packs/testing/withoutAws')).withoutAws(await original()))

const ID = '123456789012'

/** A drawing with the AWS account "Payments" as a zone that says its id. */
function drawing(): ArchDocument {
  const doc = createDocument('Made mill')
  const zone = createNode({ id: 'n_account', kind: 'zone', label: 'Payments', layerId: doc.groundLayerId })
  doc.nodes.n_account = { ...zone, concept: 'aws-account', accountId: ID }
  return doc
}

describe('the AWS account of a drawing, in a copy without the pack of AWS', () => {
  it('is an account zone that shows its id', () => {
    const zone = drawing().nodes.n_account
    expect(conceptById('aws-account')).toBeUndefined()
    expect([isAccountZone(zone), accountIdLine(zone), nameAsDrawn(zone, new Map())]).toEqual([true, ID, `Payments\n${ID}`])
  })

  it('takes another id, and keeps it when it is moved', () => {
    const { doc } = applyOps(drawing(), [
      { op: 'updateShape', shape: 'n_account', accountId: 'acct-prod-0042' },
      { op: 'updateShape', shape: 'n_account', position: { x: 400, z: 0 } },
    ])
    expect(doc.nodes.n_account).toMatchObject({ concept: 'aws-account', accountId: 'acct-prod-0042' })
  })

  it('is not offered for a new shape, and no other id of the pack is one', () => {
    expect(accountZoneConcepts()).toEqual(['cloud-account'])
    expect(['aws-lambda', 'aws-organizations', 'aws-made-loom'].filter((concept) => isAccountZone({ concept }))).toEqual([])
  })
})
