import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { problems } from '../persistence/testing/documents'
import { bodyModel, bodyParts } from '../solid/body'
import { LEGO_PERSON } from '../solid/testing/figures'
import { partsOf } from '../solid/testing/partsOf'
import { addEntry, entry } from './table'

const HASH = 'cd'.repeat(32)

/** A drawing with one stored 3D model, twice as tall as wide, and a shape that stands by it. */
function withModel(): ArchDocument {
  const doc = createDocument('With a model')
  const stored = addEntry(undefined, entry('tower.stl.solid', { type: 'application/octet-stream', bytes: 32 + 18 * 12, hash: HASH }, { solid: { triangles: 12, box: [0.5, 0.25, 1], plain: true } }))!
  doc.files = stored.files
  const shape = createNode({ kind: 'art', layerId: doc.groundLayerId, label: 'Tower', size: { width: 80, depth: 160, height: 160 } })
  doc.nodes[shape.id] = { ...shape, file: stored.id }
  return doc
}

const reread = (doc: ArchDocument) => parseDocument(JSON.parse(serializeDocument(doc)))

describe('a shape that stands by a stored 3D model, saved and opened', () => {
  it('is still an artwork shape with its file after it was saved and opened twice, with nothing to repair', () => {
    const doc = withModel()
    const once = reread(doc)
    const twice = reread(once.doc)
    expect([once.warnings, twice.warnings]).toEqual([[], []])
    for (const read of [once.doc, twice.doc]) {
      const [shape] = Object.values(read.nodes)
      expect(shape).toMatchObject({ kind: 'art', label: 'Tower', file: 'f1', size: { width: 80, depth: 160, height: 160 } })
      expect(bodyModel(shape, read.files)).toBe(read.files?.f1)
    }
    expect(twice.doc).toEqual(once.doc)
  })

  it('is taken by the judge of saved documents', () => {
    expect(problems(reread(withModel()).doc)).toEqual([])
  })

  it('is its model\'s base where the file says no size', () => {
    const saved = JSON.parse(serializeDocument(withModel())) as { nodes: Record<string, { size?: unknown }> }
    for (const shape of Object.values(saved.nodes)) delete shape.size
    const [shape] = Object.values(parseDocument(saved).doc.nodes)
    expect(shape.size).toEqual({ width: 80, depth: 160, height: 160 })
  })

  it('is a figure of parts where it has parts beside the file: parts win', () => {
    const doc = withModel()
    const [shape] = Object.values(doc.nodes)
    shape.parts = partsOf(LEGO_PERSON)
    const [read] = Object.values(reread(doc).doc.nodes)
    expect(bodyParts(read)).not.toBeNull()
    expect(bodyModel(read, doc.files)).toBeNull()
  })

  it('leaves artwork beside the model undrawn, and says so', () => {
    const doc = withModel()
    const [shape] = Object.values(doc.nodes)
    shape.art = 'classic/agent'
    const { doc: read, warnings } = reread(doc)
    expect(Object.values(read.nodes)[0]).toMatchObject({ kind: 'art', file: 'f1' })
    expect(Object.values(read.nodes)[0].art).toBeUndefined()
    expect(warnings.join(' ')).toContain('"art" is not drawn beside a 3D model; ignored.')
  })

  it('opens with a size a shape may have where its entry says a box next to nothing and the file says no size', () => {
    const saved = JSON.parse(serializeDocument(withModel())) as { nodes: Record<string, { size?: unknown }>; files: Record<string, { solid: { box: number[] } }> }
    for (const shape of Object.values(saved.nodes)) delete shape.size
    saved.files.f1.solid.box = [1e-310, 1e-310, 1e-310]
    // The text a file is: 1e-310 survives it.
    const [shape] = Object.values(parseDocument(JSON.parse(JSON.stringify(saved))).doc.nodes)
    for (const side of Object.values(shape.size)) {
      expect(side).toBeGreaterThanOrEqual(1)
      expect(side).toBeLessThanOrEqual(100_000)
    }
  })

  it('is a rounded box, as it always was, where its file is no model', () => {
    const doc = withModel()
    delete doc.files!.f1.solid
    const { doc: read, warnings } = reread(doc)
    expect(Object.values(read.nodes)[0]).toMatchObject({ kind: 'roundedBox' })
    expect(warnings.join(' ')).toContain('drew it as a rounded box instead')
  })
})
