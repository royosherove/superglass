import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, EdgeItem } from '../model/types'
import { serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { refusal } from './testing/refusal'

/** null and nought for `bow` on a connector that still says a bend and that no Sankey draws: the bend goes, and the answer speaks of a connector. */

/** A dairy of three bars; the band from Herd to Dairy is bent. */
const DAIRY = applyOps(createDocument('Dairy'), [
  { op: 'setSankey', links: [{ from: 'Herd', to: 'Dairy', value: 90 }, { from: 'Dairy', to: 'Cheese', value: 55 }] },
  { op: 'updateConnector', connector: { from: 'Herd', to: 'Dairy' }, bow: 15.004 },
]).doc
const BAND = Object.values(DAIRY.edges).find((edge) => edge.bow !== undefined) as EdgeItem
const edge = (doc: ArchDocument): EdgeItem => doc.edges[BAND.id]
/** The bent band after its end was turned to its own start: the connector keeps its bend, and no Sankey draws it. */
const TO_ITSELF = applyOps(DAIRY, [{ op: 'updateConnector', connector: BAND.id, to: 'Herd' }]).doc
const SENTENCE = `Took the bend of 15 off the connector ${BAND.id}: no Sankey draws this connector, so the bend was not drawn.`

describe('the bend of a connector that no Sankey draws', () => {
  it('the state: a connector from a shape to itself that still says the bend of the band it was', () => {
    expect(edge(TO_ITSELF).source.nodeId).toBe(edge(TO_ITSELF).target.nodeId)
    expect(edge(TO_ITSELF).bow).toBe(15.004)
  })

  it.each([null, 0])('bow %j takes the bend off and says it of a connector: neither of a band nor that it is straight again', (bow) => {
    const { doc, results } = applyOps(TO_ITSELF, [{ op: 'updateConnector', connector: BAND.id, bow }])
    expect(results[0].say).toContain(SENTENCE)
    expect(results[0].say).not.toMatch(/\bband\b|straight again/i)
    expect(edge(doc).bow).toBeUndefined()
    expect(serializeDocument(doc)).not.toContain('"bow"')
  })

  it('in one operation, to its own start with bow null beside: the same sentence', () => {
    const { doc, results } = applyOps(DAIRY, [{ op: 'updateConnector', connector: BAND.id, to: 'Herd', bow: null }])
    expect(results[0].say).toContain(SENTENCE)
    expect(results[0].say).not.toContain('straight again')
    expect(edge(doc).bow).toBeUndefined()
    expect(serializeDocument(doc)).not.toContain('"bow"')
  })

  it('a band proper says its own sentence to the letter', () => {
    const { doc, results } = applyOps(DAIRY, [{ op: 'updateConnector', connector: BAND.id, bow: null }])
    expect(results[0].say).toContain(`The band ${BAND.id} is straight again: its bend of 15 is taken off.`)
    expect(results[0].say).not.toContain('Took the bend')
    expect(edge(doc).bow).toBeUndefined()
  })

  it('a bend on that connector is refused as before', () => {
    expect(refusal(TO_ITSELF, { op: 'updateConnector', connector: BAND.id, bow: 7 })).toBe(`ops[0] (updateConnector): "bow" bends a band of a Sankey, and ${BAND.id} is none: leave "bow" out, or make it a band with "value".`)
    expect(edge(TO_ITSELF).bow).toBe(15.004)
  })

  it('turned back to its bar the connector is the band with its bend, and null straightens it in the sentence of a band', () => {
    const back = applyOps(TO_ITSELF, [{ op: 'updateConnector', connector: BAND.id, to: 'Dairy' }]).doc
    expect(edge(back).bow).toBe(15.004)
    expect(applyOps(back, [{ op: 'updateConnector', connector: BAND.id, bow: null }]).results[0].say).toContain(`The band ${BAND.id} is straight again`)
  })
})
