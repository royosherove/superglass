import { describe, expect, it } from 'vitest'
import { adviseFactory } from '../factory/advice'
import { readFactory } from '../factory/engine'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

/**
 * The word of the start as the advice reads it: `startPoint: true` on the shape that only stands in as the
 * start takes the finding that nothing starts work off the list, as the press of a person does, and no other.
 */

const codes = (doc: ArchDocument): string[] => adviseFactory(doc, readFactory(doc)).map((finding) => finding.code)

describe('a start point that an operation writes', () => {
  const relay = applyOps(createDocument('Relay'), [
    { op: 'addShape', id: 'chief', concept: 'chief-of-staff', label: 'Chief' },
    { op: 'addShape', id: 'coder', concept: 'ephemeral-agent', label: 'Coder' },
    { op: 'connect', from: 'chief', to: 'coder' },
  ]).doc

  it('takes the one finding that nothing starts work off the list, and no other finding', () => {
    const started = applyOps(relay, [{ op: 'updateShape', shape: 'chief', startPoint: true }]).doc
    expect(codes(relay).filter((code) => code === 'noSource')).toHaveLength(1)
    expect(codes(started)).toEqual(codes(relay).filter((code) => code !== 'noSource'))
  })

  it.each([false, null])('leaves the list as it was where %s is sent', (word) => {
    expect(codes(applyOps(relay, [{ op: 'updateShape', shape: 'chief', startPoint: word }]).doc)).toEqual(codes(relay))
  })
})
