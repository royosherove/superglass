import { describe, expect, it } from 'vitest'
import { applyOps, createFromOps } from '../api/ops'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { rebaseUnsaved } from './rebase'

/**
 * A change that was not saved yet, and a newer version with no place for it: a drawing made anew under the same
 * id has other shapes and layers. The person's version is then a step of Undo of its own, before the newer one.
 */

const BATCH = [
  { op: 'addShape', kind: 'box', id: 'oven', label: 'Oven', position: { x: 0, z: 0 } },
  { op: 'addShape', kind: 'box', id: 'shelf', label: 'Shelf', position: { x: 400, z: 0 } },
  { op: 'connect', from: 'oven', to: 'shelf' },
]
const ANEW = [
  { op: 'addLayer', id: 'l_shop', name: 'Shop' },
  { op: 'addShape', kind: 'box', id: 'oven', label: 'Stone oven', position: { x: 0, z: 0 }, layer: 'Shop' },
  { op: 'addShape', kind: 'box', id: 'till', label: 'Till', position: { x: 400, z: 0 }, layer: 'Shop' },
]
/** A drawing as the page reads it from its file: every version has the id of the one document. */
const inFile = (ops: unknown[]): ArchDocument => parseDocument(JSON.parse(serializeDocument({ ...createFromOps('Bakery', ops).doc, id: 'd_bakery' }))).doc
const changed = (doc: ArchDocument, op: unknown): ArchDocument => applyOps(doc, [op]).doc

const synced = inFile(BATCH)
const theirs = inFile(ANEW)
const older = changed(synced, { op: 'updateShape', shape: 'oven', label: 'Before' })

describe('rebaseUnsaved, where the newer version has no place for a change', () => {
  it.each([
    ['a shape that it does not have was moved', { op: 'updateShape', shape: 'shelf', position: { x: 440, z: 40 } }],
    ['a connector that it does not have was labelled', { op: 'updateConnector', connector: 'e1', label: 'fills' }],
    ['a layer that it does not have was renamed', { op: 'updateLayer', layer: 'Layer 1', name: 'Kitchen' }],
    ['a shape was added on a layer that it does not have', { op: 'addShape', kind: 'box', id: 'mine', label: 'Mine', position: { x: 0, z: 400 } }],
  ])('%s: the newer version is on the stage, one Undo brings the person’s own back', (_what, op) => {
    const live = changed(synced, op)
    const out = rebaseUnsaved([older, synced], synced, live, theirs)!
    expect(out.doc).toBe(theirs)
    expect(out.past).toEqual([older, synced, live])
    expect(out.past[2]).toBe(live)
  })

  it('keeps every step that was not saved, in its order', () => {
    const first = changed(synced, { op: 'updateShape', shape: 'shelf', position: { x: 440, z: 40 } })
    const live = changed(first, { op: 'updateShape', shape: 'oven', position: { x: 40, z: 40 } })
    const out = rebaseUnsaved([synced, first], synced, live, theirs)!
    expect(out.past.slice(0, 4)).toEqual([synced, first, live, theirs])
    expect(out.doc.nodes.oven).toMatchObject({ label: 'Stone oven', position: { x: 40, z: 40 } })
  })

  it('lays no such step where everything found its place', () => {
    const live = changed(synced, { op: 'updateShape', shape: 'oven', position: { x: 40, z: 40 } })
    const out = rebaseUnsaved([synced], synced, live, theirs)!
    expect(out.past).toEqual([synced, theirs])
  })
})
