import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { refusal } from './testing/refusal'

/** A field that has more than one form shows them, as they are sent, where what was sent is none of them. */

const bakery = (): ArchDocument =>
  applyOps(createDocument('Bakery'), [
    { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven' },
    { op: 'createSubDiagram', shape: 'oven' },
  ]).doc

const OF_THE_CANVAS = ' A gradient: "backgroundFrom": "#12355b", "backgroundTo": "#f4a261". Leave "background" out.'
const OF_A_SHAPE = ' A gradient: "fillFrom": "#12355b", "fillTo": "#f4a261". Leave "style.fill" out.'
const NONE_INSIDE = ' A gradient is of the whole drawing: a sub-diagram has one colour.'
/** What agents send for a gradient where one colour stands. */
const ASKED = [{ from: '#12355b', to: '#f4a261' }, ['#12355b', '#f4a261'], 'linear-gradient(#12355b, #f4a261)', 'Gradient']

describe('a gradient asked for where one colour stands', () => {
  it.each(ASKED)('background: %j', (background) => {
    const said = refusal(bakery(), { op: 'setSettings', background })
    expect(said).toMatch(/^ops\[0\] \(setSettings\): "background" must be a colour like "#3d6dff" or one of "blueprint"/)
    expect(said.endsWith(OF_THE_CANVAS)).toBe(true)
  })

  it.each(ASKED)('the background of a sub-diagram: %j', (background) => {
    const [diagram] = Object.keys(bakery().diagrams ?? {})
    expect(refusal(bakery(), { op: 'setSettings', diagram, background }).endsWith(NONE_INSIDE)).toBe(true)
  })

  it.each(ASKED)('the fill of a shape: %j', (fill) => {
    expect(refusal(bakery(), { op: 'updateShape', shape: 'oven', style: { fill } }).endsWith(OF_A_SHAPE)).toBe(true)
    expect(refusal(bakery(), { op: 'updateWhere', shapes: {}, set: { style: { fill } } }).endsWith(OF_A_SHAPE.replace('"style.fill"', '"set.style.fill"'))).toBe(true)
  })

  it('the form that is shown is taken as it stands', () => {
    const { doc } = applyOps(bakery(), [
      { op: 'setSettings', ...JSON.parse(`{${OF_THE_CANVAS.slice(' A gradient: '.length, OF_THE_CANVAS.indexOf('. Leave'))}}`) },
      { op: 'updateShape', shape: 'oven', style: JSON.parse(`{${OF_A_SHAPE.slice(' A gradient: '.length, OF_A_SHAPE.indexOf('. Leave'))}}`) },
    ])
    expect([doc.settings.backgroundFrom, doc.settings.backgroundTo]).toEqual(['#12355b', '#f4a261'])
    expect([doc.nodes.oven.style.fillFrom, doc.nodes.oven.style.fillTo]).toEqual(['#12355b', '#f4a261'])
  })

  it('a word that is no colour and asks for no gradient is told of none', () => {
    expect(refusal(bakery(), { op: 'setSettings', background: 'auto' })).not.toContain('gradient')
    expect(refusal(bakery(), { op: 'setSettings', background: 7 })).not.toContain('gradient')
    expect(refusal(bakery(), { op: 'updateShape', shape: 'oven', style: { fill: 'beige' } })).not.toContain('gradient')
  })

  it('a colour that takes no gradient is told of none', () => {
    expect(refusal(bakery(), { op: 'updateShape', shape: 'oven', style: { stroke: ASKED[0] } })).not.toContain('A gradient')
    expect(refusal(bakery(), { op: 'updateWhere', shapes: { fill: ASKED[0] }, set: { locked: true } })).not.toContain('A gradient')
  })
})

describe('a position that is none', () => {
  it('of a new shape: a point or "auto"', () => {
    expect(refusal(bakery(), { op: 'addShape', kind: 'box', position: [10, 20] })).toBe('ops[0] (addShape): "position" must be { "x": number, "z": number } or "auto", not a list.')
  })

  it('of a shape that stands: either number of a point, or both', () => {
    expect(refusal(bakery(), { op: 'updateShape', shape: 'oven', position: 'auto' })).toBe('ops[0] (updateShape): "position" must be { "x": number, "z": number } (either or both), not "auto".')
  })
})
