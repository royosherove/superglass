import { describe, expect, it } from 'vitest'
import { everyContent } from '../model/factory'
import { docAsOf, phasesOf } from '../model/phases'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { clone, FULL } from './testing/documents'

/**
 * A drawing in which no shape says what it is from a later phase on is to the letter what it was: every example
 * of the app and the test document that leaves nothing out.
 */

const DRAWINGS: Array<[name: string, drawing: () => ArchDocument]> = [
  ...SAMPLES.map(({ id }): [string, () => ArchDocument] => [`the example ${id}`, () => loadSample(id) as ArchDocument]),
  ['the test document that leaves nothing out', () => parseDocument(clone(FULL)).doc],
]

describe('a drawing whose shapes are one shape in every phase', () => {
  it.each(DRAWINGS)('%s: no shape holds the key, its text says none and reads back as written, and as of each phase its shapes are the very same', (_name, drawing) => {
    const doc = drawing()
    for (const content of everyContent(doc)) for (const shape of Object.values(content.nodes)) expect(Object.hasOwn(shape, 'later')).toBe(false)
    const text = serializeDocument(doc)
    expect(text).not.toContain('"later"')
    const read = parseDocument(text)
    expect([read.warnings, read.repairs]).toEqual([[], 0])
    expect(serializeDocument(read.doc)).toBe(text)
    const phases = phasesOf(doc)
    phases.forEach((phase, at) => {
      // A phase that changes a number hands back copies of its shapes, each with the number laid on it.
      if (phases.slice(0, at + 1).some((upTo) => (upTo.changes?.length ?? 0) > 0)) return
      const asOf = docAsOf(doc, phase.id)
      const held = everyContent(doc)
      everyContent(asOf).forEach((content, index) => {
        for (const shape of Object.values(content.nodes)) expect(shape).toBe(held[index].nodes[shape.id])
      })
    })
  })
})
