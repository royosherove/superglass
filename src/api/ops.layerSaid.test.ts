import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

/**
 * The name of a layer in the refusal of a label that several shapes share is a stranger's words in an answer
 * that an agent and a terminal read: it is said as a message says any name, sixty units of it at the most, on
 * one line, with every mark that no person sees written out.
 */

const of = (...units: number[]): string => String.fromCharCode(...units)

/** Marks that a file keeps in a name and no person sees: a turn of the line's direction, a mark of no width and a tag letter. */
const TURN = of(0x202e)
const NO_WIDTH = of(0x200b)
const TAG = of(0xdb40, 0xdc41)

/** Two shapes with the label Twin, one on each of two layers; `names` are the layers' names as a file may hold them. */
function twinsOn(names: readonly [string, string]): ArchDocument {
  const doc = applyOps(createDocument('Test'), [
    { op: 'addLayer', id: 'upper', name: 'Upper' },
    { op: 'addShape', id: 'a', label: 'Twin' },
    { op: 'addShape', id: 'b', label: 'Twin', layer: 'upper' },
    { op: 'addShape', id: 'c', label: 'Other' },
  ]).doc
  doc.layers.forEach((layer, place) => (layer.name = names[place]))
  return doc
}

function refusal(doc: ArchDocument, op: Record<string, unknown>): string {
  try {
    applyOps(doc, [op])
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

const BY_LABEL: Record<string, Record<string, unknown>> = {
  connect: { op: 'connect', from: 'Twin', to: 'c' },
  updateShape: { op: 'updateShape', shape: 'Twin', lift: 5 },
}

describe('the layer of each shape in the refusal of a label that several shapes share', () => {
  for (const [name, op] of Object.entries(BY_LABEL)) {
    it(`has its unseen marks written out, by ${name}`, () => {
      const said = refusal(twinsOn([`Pay${TURN}ments${NO_WIDTH}`, `Tag${TAG}ged`]), op)
      expect(said).toContain('(a on layer "Pay\\u202ements\\u200b", b on layer "Tag\\udb40\\udc41ged"). Use the id, or give each an "id" of its own when you add it.')
      for (const mark of [TURN, NO_WIDTH, TAG]) expect(said).not.toContain(mark)
    })

    it(`is sixty units of its name at the most, on one line, by ${name}`, () => {
      const said = refusal(twinsOn(['L'.repeat(200), `Two${of(0x2028)}lines "quoted"`]), op)
      expect(said).toContain(`(a on layer "${'L'.repeat(60)}…", b on layer "Two\\u2028lines \\"quoted\\""). Use the id, or give each an "id" of its own when you add it.`)
      expect(said).not.toMatch(/[\n\r\u2028\u2029]/)
    })
  }

  it('reads to the letter for a name of sixty units or fewer with no such mark', () => {
    const name = 'N'.repeat(60)
    expect(refusal(twinsOn(['Layer 1', name]), BY_LABEL.connect)).toBe(
      `ops[0] (connect): "from" "Twin" is ambiguous: 2 shapes in the diagram have that label (a on layer "Layer 1", b on layer "${name}"). Use the id, or give each an "id" of its own when you add it.`,
    )
  })
})
