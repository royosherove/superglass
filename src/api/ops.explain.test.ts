import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { explainItems } from '../model/explanation'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'

/** A drawing of two shapes and a connector between them, each showing one of two explanations. */
function explained(): ArchDocument {
  const blank = createDocument('Test')
  blank.layers[0].id = 'l1'
  blank.groundLayerId = 'l1'
  const { doc } = applyOps(blank, [
    { op: 'addShape', label: 'Coding agent' },
    { op: 'addShape', label: 'Review agent' },
    { op: 'connect', from: 'Coding agent', to: 'Review agent' },
  ])
  const [first, second] = Object.keys(doc.nodes)
  explainItems(doc, doc, [first], Object.keys(doc.edges), { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: 'Writes the change.' }] }] })
  explainItems(doc, doc, [second], [], { id: 'x_2', blocks: [{ block: 'text', runs: [{ text: 'Reads it.' }] }] })
  return doc
}

describe('a batch of operations and the explanations a drawing holds', () => {
  it('what a delete leaves shown by nothing goes at the end of the batch: the file opens with no repair', () => {
    const { doc } = applyOps(explained(), [{ op: 'removeShape', shape: 'Review agent' }])
    expect(Object.keys(doc.explanations ?? {})).toEqual(['x_1'])
    const back = parseDocument(serializeDocument(doc))
    expect(back.repairs).toBe(0)
    expect(back.warnings).toEqual([])
    const none = applyOps(doc, [{ op: 'removeShape', shape: 'Coding agent' }]).doc
    expect('explanations' in none).toBe(false)
    expect(serializeDocument(none)).not.toContain('explanations')
  })

  it('a batch that removes nothing leaves the explanations as they were', () => {
    const before = explained()
    const { doc } = applyOps(before, [{ op: 'addShape', label: 'Queue' }])
    expect(doc.explanations).toEqual(before.explanations)
  })
})
