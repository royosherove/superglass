import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from './defaults'
import { SIM_FIELDS } from './simRow'
import { parseDocument } from './validate'

/**
 * What a shape's file may say of a shape's data flow is written in a file that loads no table (./simRow.ts), so
 * its bounds are held here against the ones a drawing is held to: a file can say of a shape what a drawing can
 * store on one.
 */
describe("the settings of a data flow that a shape's file can say", () => {
  it('hold each number to the bound the validator limits a drawing to', () => {
    const doc = createDocument()
    const node = createNode({ layerId: doc.groundLayerId, sim: { rate: Number.MAX_VALUE, delay: Number.MAX_VALUE } })
    doc.nodes[node.id] = node
    expect(parseDocument(JSON.parse(JSON.stringify(doc))).doc.nodes[node.id].sim).toEqual({ rate: SIM_FIELDS.rate.most, delay: SIM_FIELDS.delay.most })
  })
})
