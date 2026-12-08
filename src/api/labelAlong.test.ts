import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { OpError } from './fields'
import { applyOps } from './ops'
import type { Op } from './ops'

/**
 * Where a connector's label stands along its line, for a script (`EdgeItem.labelAlong`, a share of the line from
 * 0 at its start to 1 at its end): `connect` and `updateConnector` write it, null gives
 * the place back to the router, and the operation's answer reads it back.
 */

function blank(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return doc
}

const TWO: Op[] = [
  { op: 'addShape', label: 'Alpha' },
  { op: 'addShape', label: 'Beta' },
]

/** Two shapes and the connector e1 "calls" from the first to the second; with `along`, its label at that place. */
function drawn(along?: number): ArchDocument {
  return applyOps(blank(), [...TWO, { op: 'connect', from: 'Alpha', to: 'Beta', label: 'calls', ...(along === undefined ? {} : { labelAlong: along }) }]).doc
}

function refusal(ops: unknown[], from: ArchDocument = drawn()): string {
  try {
    applyOps(from, ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  throw new Error('the ops were applied, but should have been refused')
}

describe('where a label stands along its line: connect', () => {
  it('puts the label of a new connector there, and the answer reads the place back', () => {
    const made = applyOps(blank(), [...TWO, { op: 'connect', from: 'Alpha', to: 'Beta', label: 'calls', labelAlong: 0.25 }])
    expect(made.doc.edges.e1).toMatchObject({ label: 'calls', labelAlong: 0.25 })
    expect(made.results[2]).toEqual({ op: 'connect', id: 'e1', labelAlong: 0.25 })
    expect(made.warnings).toEqual([])
  })

  it('leaves the place to the router where none is given, and says nothing of it', () => {
    const made = applyOps(blank(), [...TWO, { op: 'connect', from: 'Alpha', to: 'Beta', label: 'calls' }])
    expect('labelAlong' in made.doc.edges.e1).toBe(false)
    expect(made.results[2]).toEqual({ op: 'connect', id: 'e1' })
    // null is no place either, as for every field of connect.
    expect('labelAlong' in applyOps(blank(), [...TWO, { op: 'connect', from: 'Alpha', to: 'Beta', label: 'calls', labelAlong: null } as unknown as Op]).doc.edges.e1).toBe(false)
  })

  it('takes the two ends of the line, and stores five decimals as the app does', () => {
    expect(drawn(0).edges.e1.labelAlong).toBe(0)
    expect(drawn(1).edges.e1.labelAlong).toBe(1)
    expect(drawn(1 / 3).edges.e1.labelAlong).toBe(0.33333)
  })

  it('refuses a place with no label to put there', () => {
    expect(refusal([...TWO, { op: 'connect', from: 'Alpha', to: 'Beta', labelAlong: 0.25 }], blank())).toBe(
      'ops[2] (connect): "labelAlong" says where a connector\'s label stands along its line, and this connector has no label. Give "label" as well, or leave "labelAlong" out.',
    )
    expect(refusal([...TWO, { op: 'connect', from: 'Alpha', to: 'Beta', label: '  ', labelAlong: 0.25 }], blank())).toContain('this connector has no label')
  })

  it('refuses a number out of range, and what is no number, saying what is allowed', () => {
    expect(refusal([...TWO, { op: 'connect', from: 'Alpha', to: 'Beta', label: 'calls', labelAlong: -0.1 }], blank())).toBe('ops[2] (connect): "labelAlong" must be between 0 and 1, not -0.1.')
    expect(refusal([...TWO, { op: 'connect', from: 'Alpha', to: 'Beta', label: 'calls', labelAlong: 'middle' }], blank())).toBe('ops[2] (connect): "labelAlong" must be a number, not "middle".')
  })
})

describe('where a label stands along its line: updateConnector', () => {
  it('puts the label there, alone or with a new text, and the answer reads the place back', () => {
    const put = applyOps(drawn(), [{ op: 'updateConnector', connector: 'e1', labelAlong: 0.7 }])
    expect(put.doc.edges.e1).toMatchObject({ label: 'calls', labelAlong: 0.7 })
    expect(put.results[0]).toEqual({ op: 'updateConnector', id: 'e1', labelAlong: 0.7 })
    const both = applyOps(drawn(0.7), [{ op: 'updateConnector', connector: { from: 'Alpha', to: 'Beta' }, label: 'reads', labelAlong: 0.2 }])
    expect(both.doc.edges.e1).toMatchObject({ label: 'reads', labelAlong: 0.2 })
    expect(both.results[0]).toEqual({ op: 'updateConnector', id: 'e1', labelAlong: 0.2 })
  })

  it('null gives the place back to the router, as a person’s drag back does: the key goes', () => {
    const back = applyOps(drawn(0.25), [{ op: 'updateConnector', connector: 'e1', labelAlong: null }])
    expect('labelAlong' in back.doc.edges.e1).toBe(false)
    expect(back.doc.edges.e1.label).toBe('calls')
    expect(back.results[0]).toEqual({ op: 'updateConnector', id: 'e1' })
    // On a label that had no place of its own it changes nothing.
    expect('labelAlong' in applyOps(drawn(), [{ op: 'updateConnector', connector: 'e1', labelAlong: null }]).doc.edges.e1).toBe(false)
  })

  it('leaves the place where it is when the operation does not name it, and says nothing of it', () => {
    const recoloured = applyOps(drawn(0.25), [{ op: 'updateConnector', connector: 'e1', label: 'reads', routing: 'curved', style: { color: 'red' } }])
    expect(recoloured.doc.edges.e1).toMatchObject({ label: 'reads', labelAlong: 0.25 })
    expect(recoloured.results[0]).toEqual({ op: 'updateConnector', id: 'e1' })
  })

  it('an emptied text forgets the place, as the app does, and a place given with it is refused', () => {
    const emptied = applyOps(drawn(0.25), [{ op: 'updateConnector', connector: 'e1', label: '' }])
    expect('labelAlong' in emptied.doc.edges.e1).toBe(false)
    expect(emptied.results[0]).toEqual({ op: 'updateConnector', id: 'e1' })
    expect(refusal([{ op: 'updateConnector', connector: 'e1', label: '', labelAlong: 0.5 }], drawn(0.25))).toBe(
      'ops[0] (updateConnector): "labelAlong" says where a connector\'s label stands along its line, and e1 has no label. Give "label" as well, or leave "labelAlong" out.',
    )
  })

  it('a text of spaces is no text: it forgets the place, as an emptied one does', () => {
    const blanked = applyOps(drawn(0.25), [{ op: 'updateConnector', connector: 'e1', label: '   ' }]).doc.edges.e1
    expect('labelAlong' in blanked).toBe(false)
  })

  it('refuses a place for a connector with no label, and takes it with the label in the same operation', () => {
    const bare = applyOps(drawn(), [{ op: 'updateConnector', connector: 'e1', label: '' }]).doc
    expect(refusal([{ op: 'updateConnector', connector: 'e1', labelAlong: 0.25 }], bare)).toContain('and e1 has no label. Give "label" as well, or leave "labelAlong" out.')
    expect(applyOps(bare, [{ op: 'updateConnector', connector: 'e1', label: 'asks', labelAlong: 0.25 }]).doc.edges.e1).toMatchObject({ label: 'asks', labelAlong: 0.25 })
  })

  it('refuses a number out of range, and what is no number, saying what is allowed', () => {
    expect(refusal([{ op: 'updateConnector', connector: 'e1', labelAlong: 1.4 }])).toBe('ops[0] (updateConnector): "labelAlong" must be between 0 and 1, not 1.4.')
    expect(refusal([{ op: 'updateConnector', connector: 'e1', labelAlong: '50%' }])).toBe('ops[0] (updateConnector): "labelAlong" must be a number, not "50%".')
    // A refused batch changes nothing.
    const doc = drawn(0.25)
    expect(() => applyOps(doc, [{ op: 'updateConnector', connector: 'e1', labelAlong: 2 } as Op])).toThrow(OpError)
    expect(doc.edges.e1.labelAlong).toBe(0.25)
  })

  it('a reverse keeps the label where it stands and the answer reads the turned place back', () => {
    const turned = applyOps(drawn(0.25), [{ op: 'updateConnector', connector: 'e1', reverse: true }])
    expect(turned.doc.edges.e1.labelAlong).toBe(0.75)
    expect(turned.results[0]).toEqual({ op: 'updateConnector', id: 'e1', labelAlong: 0.75 })
    // A place given with the reverse is of the connector as it was: a quarter from the old start.
    const both = applyOps(drawn(), [{ op: 'updateConnector', connector: 'e1', labelAlong: 0.25, reverse: true }])
    expect(both.doc.edges.e1.labelAlong).toBe(0.75)
    expect(both.results[0]).toEqual({ op: 'updateConnector', id: 'e1', labelAlong: 0.75 })
    // A label with no place of its own gets none, and the answer says none.
    expect(applyOps(drawn(), [{ op: 'updateConnector', connector: 'e1', reverse: true }]).results[0]).toEqual({ op: 'updateConnector', id: 'e1' })
  })

  it('makes a file the app reads with no repair, the place after the label', () => {
    const text = serializeDocument(applyOps(drawn(), [{ op: 'updateConnector', connector: 'e1', labelAlong: 0.4 }]).doc)
    const read = parseDocument(JSON.parse(text))
    expect(read.warnings).toEqual([])
    expect(read.doc.edges.e1.labelAlong).toBe(0.4)
    expect(Object.keys(JSON.parse(text).edges.e1).slice(0, 6)).toEqual(['id', 'source', 'target', 'routing', 'label', 'labelAlong'])
  })

  it('is said of one connector: a rule does not set it', () => {
    expect(refusal([{ op: 'updateWhere', connectors: {}, set: { labelAlong: 0.25 } }])).toContain('unknown field "set.labelAlong"')
  })
})
