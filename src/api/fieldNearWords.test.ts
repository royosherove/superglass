import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { refusal } from './testing/refusal'

/** A field that is guessed by a near word is refused with the name that it has. */

const bakery = (): ArchDocument =>
  applyOps(createDocument('Bakery'), [
    { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven' },
    { op: 'addShape', id: 'shelf', kind: 'box', label: 'Shelf' },
    { op: 'connect', id: 'way', from: 'oven', to: 'shelf' },
  ]).doc
const SET = { locked: true }
const FAMILY = 'A section of the catalogue is "family" in a rule for shapes.'
const COLOUR = 'The colour of a shape is "fill", that of a connector "color".'
const IN_A_PART = 'In a part it is "colour".'
const box = (more: object) => ({ is: 'box', at: [0, 5, 0], size: [10, 10, 10], ...more })
const loaf = (...parts: object[]) => ({ op: 'addShape', parts: { superglass: 'shape/1', parts } })

describe('a near word leads to the name of the field', () => {
  it.each([
    ['shapes.group', { group: 'People' }],
    ['shapes.not.group', { not: { group: 'People' } }],
  ])('%s: "family"', (path, shapes) => {
    expect(refusal(bakery(), { op: 'updateWhere', shapes, set: SET })).toContain(`unknown field "${path}". ${FAMILY} Fields here: `)
  })

  it('the name that it leads to is taken', () => {
    expect(refusal(bakery(), { op: 'updateWhere', shapes: { family: 'People' }, set: SET })).toBe('not refused')
    expect(refusal(bakery(), loaf(box({ colour: '#d01c1f' })))).toBe('not refused')
  })

  it.each([
    ['style.color', { op: 'updateShape', shape: 'oven', style: { color: '#d01c1f' } }],
    ['set.style.color', { op: 'updateWhere', shapes: {}, set: { style: { color: '#d01c1f' } } }],
    ['shapes.color', { op: 'updateWhere', shapes: { color: 'red' }, set: SET }],
  ])('%s: the names of the two colours', (path, op) => {
    expect(refusal(bakery(), op)).toContain(`unknown field "${path}". ${COLOUR} Fields here: `)
  })

  it('color beside the ends of a connector: the places that take one', () => {
    expect(refusal(bakery(), { op: 'connect', from: 'oven', to: 'shelf', color: 'red' })).toContain('unknown field "color". Did you mean "style.color" or "flow.color"? Write "style": { "color": … }.')
  })

  it('"color" in a part, a new figure and one that stands: "colour"', () => {
    const said = `part 1: "color" is not part of a box. A box has "is", "at", "size", "turn", "colour", "opacity" and "bevel". ${IN_A_PART}`
    expect(refusal(bakery(), loaf(box({ color: '#d01c1f' })))).toContain(said)
    const { doc, results } = applyOps(bakery(), [loaf(box({}))])
    expect(refusal(doc, { ...loaf(box({ color: '#d01c1f' })), op: 'updateShape', shape: results[0].id })).toContain(said)
  })

  it('any other field of a part has the sentence of before', () => {
    expect(refusal(bakery(), loaf(box({ paint: 'red' })))).not.toContain(IN_A_PART)
    expect(refusal(bakery(), loaf(box({ note: 'crust' })))).not.toContain('explanation')
  })
})
