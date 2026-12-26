import { describe, expect, it } from 'vitest'
import { OPS } from './vocabulary'

/**
 * The start point and the end point of a shape (`startPoint`, `endPoint`) in the help of the three operations
 * that take them: what true and false do, what null does in an update, and which shapes take neither.
 */

const help = Object.fromEntries(OPS.map((doc) => [doc.op, doc]))
const NEW_SHAPE = 'startPoint and endPoint (true: a run starts, or ends, at this shape; false: none does, whatever the drawing reads; not for a text or a note)'
const UPDATE = 'startPoint and endPoint (as in addShape; null takes the word off; among several shapes a text or a note is left and counted)'

describe('the two points of a shape in the help of the operations', () => {
  it.each(['addShape', 'updateShape'])('%s lists both fields', (op) => {
    expect(help[op].fields).toEqual(expect.arrayContaining(['startPoint', 'endPoint']))
  })

  it('addShape says what true and false do, and that a text and a note take neither', () => {
    expect(help.addShape.signature).toContain(`, ${NEW_SHAPE}, `)
  })

  it('updateShape says what null does, and what becomes of a text or a note among several', () => {
    expect(help.updateShape.signature).toContain(`, ${UPDATE}, `)
  })

  it('updateWhere names both among what "set" takes for shapes, behind the layer', () => {
    expect(help.updateWhere.signature).toMatch(/set! \(shapes: [^;]*\baccountId, layer, startPoint, endPoint, phase\b/)
  })

  it('each clause is 240 letters at the most', () => {
    expect(Math.max(NEW_SHAPE.length, UPDATE.length)).toBeLessThanOrEqual(240)
  })
})
