import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { subDiagramsOf } from '../model/diagrams'
import { homeLoopsOf } from '../model/homeLoop'
import type { ArchDocument, ID } from '../model/types'
import { serializeDocument } from '../model/validate'
import { twoFlowsAndALoop } from '../samples/testing'
import { expectSound } from './testing/documents'

/** The file of a drawing whose loop went into a new shape with its two shapes, and of the drawing after the shape was unwrapped. */

/** What the file of this drawing gives back: read with no repair, and written again as the very file. */
function readsBackTheSame(doc: ArchDocument): ArchDocument {
  const written = serializeDocument(doc)
  const read = expectSound(written)
  expect(read.warnings).toEqual([])
  expect(serializeDocument(read.doc)).toBe(written)
  return read.doc
}

describe('the file of a drawing whose loop travelled with its two shapes', () => {
  const start = twoFlowsAndALoop()
  const [loop] = homeLoopsOf(start)
  const wrapped = applyOps(start, [{ op: 'wrapShapes', shapes: ['Pack', 'Inspect'], label: 'Desk', id: 'n_desk' }]).doc

  it('after the wrap the loop is read back in the diagram inside the new shape, and nowhere else', () => {
    const read = readsBackTheSame(wrapped)
    expect(homeLoopsOf(read)).toEqual([])
    expect(homeLoopsOf(subDiagramsOf(read)[read.nodes.n_desk.explodesTo as ID])).toEqual([loop])
  })

  it('after the Unwrap the loop is read back in the diagram as it was', () => {
    const read = readsBackTheSame(applyOps(wrapped, [{ op: 'unwrapShape', shape: 'n_desk' }]).doc)
    expect(homeLoopsOf(read)).toEqual([loop])
    expect(read.diagrams).toBeUndefined()
  })

  it('a wrap that split the loop leaves a file without it', () => {
    const read = readsBackTheSame(applyOps(start, [{ op: 'wrapShapes', shapes: ['Pack', 'Ship'], label: 'Dock', id: 'n_dock' }]).doc)
    expect(homeLoopsOf(read)).toEqual([])
    expect(serializeDocument(read)).not.toContain(loop.id)
  })
})
