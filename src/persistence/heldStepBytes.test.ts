import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { parseDocument, serializeDocument } from '../model/validate'

/** What a file says of who holds a human step is text under a name: a row that the panel offers adds nothing to it. */
describe('a human step that says who holds it', () => {
  const doc = createDocument('A fire drill')
  doc.id = 'drill'
  const step = createNode({ id: 'n_ring', layerId: doc.layers[0].id, concept: 'human-step', label: 'Ring the night desk' })
  step.factory = { facts: { owner: 'Night desk', tracker: 'The drill sheet', Owner: 'an older line', 'on call': 'yes' } }
  doc.nodes[step.id] = step

  it('is written with its facts as they were typed, in their order', () => {
    expect(serializeDocument(doc, { compact: true })).toContain('"facts":{"owner":"Night desk","tracker":"The drill sheet","Owner":"an older line","on call":"yes"}')
  })

  it('reads with nothing repaired and is saved again as the same bytes', () => {
    const text = serializeDocument(doc)
    const read = parseDocument(JSON.parse(text))
    expect(read.warnings).toEqual([])
    expect(serializeDocument(read.doc)).toBe(text)
  })
})
