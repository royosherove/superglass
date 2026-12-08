import { describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../factory/engine'
import type { ArchDocument, ID } from '../model/types'
import { loadSample } from '../samples'
import { pointsOf, takesPoint } from './points'
import type { Which } from './points'
import { fieldFor, pressOn, wordOn } from './press'
import { line, standIn } from './testing'

/**
 * A press of "Set start point" or "Remove start point" and of the end's two, on any shape, for one point or for
 * both: what becomes of each selected shape's field.
 */

/**
 * The press on those shapes in AI factory, laid on the document as the store lays it: a new `nodes` object and a
 * new object for every pressed shape. The model remembers a reading by those objects, so a word assigned to the
 * shape it has read already would be compared with the reading remembered before the press.
 */
function pressed(doc: ArchDocument, ids: readonly ID[], which: Which, byReading = true) {
  const press = pressOn(doc, byReading ? readFactory(doc) : null, byReading, ids, which)
  const nodes = { ...doc.nodes }
  for (const [id, said] of press.fields) nodes[id] = { ...nodes[id], ...wordOn(which, said) }
  doc.nodes = nodes
  return press
}
const said = (doc: ArchDocument, id: ID, which: Which): boolean | undefined => (which === 'start' ? doc.nodes[id].startPoint : doc.nodes[id].endPoint)
const isOne = (doc: ArchDocument, id: ID, which: Which): boolean => pointsOf(doc, readFactory(doc)).get(id)?.[which] != null

describe('the field after a press: absent wherever the drawing already reads what the person wants', () => {
  it.each([
    [true, false, true],
    [true, true, undefined],
    [false, true, false],
    [false, false, undefined],
  ])('wanted %s where the drawing reads %s: %s', (wanted, reads, after) => {
    expect(fieldFor(wanted, reads)).toBe(after)
  })
})

describe('one shape: the six cases of its field and the drawing’s reading', () => {
  // In the line Schedule > Agent > Publish the drawing reads the Schedule as a start and the Agent as none.
  const CASES: Array<[field: boolean | undefined, shape: ID, reads: string, sets: boolean, after: boolean | undefined]> = [
    [undefined, 'agent', 'no', true, true],
    [undefined, 'schedule', 'yes', false, false],
    [true, 'agent', 'no', false, undefined],
    [true, 'schedule', 'yes', false, false],
    [false, 'agent', 'no', true, true],
    [false, 'schedule', 'yes', true, undefined],
  ]
  it.each(CASES)('the field %s on %s, which the drawing reads as a start: %s', (field, shape, _reads, sets, after) => {
    const doc = line()
    if (field !== undefined) doc.nodes[shape].startPoint = field
    const press = pressed(doc, [shape], 'start')
    expect(press.sets).toBe(sets)
    expect(said(doc, shape, 'start')).toBe(after)
    expect(isOne(doc, shape, 'start')).toBe(sets)
    expect(press.stillRead).toBe(after === false ? 1 : 0)
  })

  it('the end’s press is the same function: “Publish”, an end by the reading, is taken off with false and comes back with no field', () => {
    const doc = line()
    expect(pressed(doc, ['publish'], 'end')).toMatchObject({ sets: false, stillRead: 1 })
    expect(doc.nodes.publish.endPoint).toBe(false)
    expect(pressed(doc, ['publish'], 'end').sets).toBe(true)
    expect(doc.nodes.publish.endPoint).toBeUndefined()
    expect(isOne(doc, 'publish', 'end')).toBe(true)
  })

  it('a shape can be both: the end’s press leaves the start’s word alone', () => {
    const doc = line()
    pressed(doc, ['agent'], 'start')
    pressed(doc, ['agent'], 'end')
    expect(pointsOf(doc, readFactory(doc)).get('agent')).toEqual({ start: 'said', end: 'said' })
  })
})

describe('the shape that stands in as the start', () => {
  it('set: true; the last shape of the line is then an end by the reading; remove: the field is gone, never false', () => {
    const doc = standIn()
    expect(pressed(doc, ['agent'], 'start').sets).toBe(true)
    expect(doc.nodes.agent.startPoint).toBe(true)
    expect(pointsOf(doc, readFactory(doc)).get('publish')).toEqual({ start: null, end: 'read' })
    expect(pressed(doc, ['agent'], 'start')).toMatchObject({ sets: false, stillRead: 0 })
    expect(doc.nodes.agent.startPoint).toBeUndefined()
    expect(pointsOf(doc, readFactory(doc)).size).toBe(0)
  })

  it('the end the drawing reads because of that word is removed with false while the word stands', () => {
    const doc = standIn()
    pressed(doc, ['agent'], 'start')
    expect(pressed(doc, ['publish'], 'end')).toMatchObject({ sets: false, stillRead: 1 })
    expect(doc.nodes.publish.endPoint).toBe(false)
    expect(isOne(doc, 'publish', 'end')).toBe(false)
  })
})

describe('several shapes', () => {
  it('a mixed selection SETS: the one the drawing reads as a start already is left with no field', () => {
    const doc = line()
    const press = pressed(doc, ['schedule', 'agent', 'publish'], 'start')
    expect(press.sets).toBe(true)
    expect([...press.fields]).toEqual([
      ['agent', true],
      ['publish', true],
    ])
    expect('startPoint' in doc.nodes.schedule).toBe(false)
  })

  it('a start by a person’s word in a mixed selection stays as it is', () => {
    const doc = line()
    doc.nodes.agent.startPoint = true
    expect([...pressed(doc, ['agent', 'publish'], 'start').fields.keys()]).toEqual(['publish'])
    expect(doc.nodes.agent.startPoint).toBe(true)
  })

  it('it removes only where every one is one, and counts those the drawing still reads as a start', () => {
    const doc = line()
    pressed(doc, ['schedule', 'agent', 'publish'], 'start')
    const press = pressed(doc, ['schedule', 'agent', 'publish'], 'start')
    expect(press).toMatchObject({ sets: false, stillRead: 1 })
    expect([doc.nodes.schedule.startPoint, doc.nodes.agent.startPoint, doc.nodes.publish.startPoint]).toEqual([false, undefined, undefined])
    expect(pointsOf(doc, readFactory(doc)).size).toBe(1)
  })
})

describe('in Basic, where the drawing reads nothing by itself', () => {
  it('a set writes true on every shape, a remove takes the field away, and nothing is said to be still read', () => {
    const doc = line()
    expect(pressed(doc, ['schedule', 'agent'], 'start', false).sets).toBe(true)
    expect([doc.nodes.schedule.startPoint, doc.nodes.agent.startPoint]).toEqual([true, true])
    expect(pressed(doc, ['schedule', 'agent'], 'start', false)).toMatchObject({ sets: false, stillRead: 0 })
    expect([doc.nodes.schedule.startPoint, doc.nodes.agent.startPoint]).toEqual([undefined, undefined])
  })

  it('a false laid in AI factory is no start there: a set writes true over it', () => {
    const doc = line()
    doc.nodes.schedule.startPoint = false
    pressed(doc, ['schedule'], 'start', false)
    expect(doc.nodes.schedule.startPoint).toBe(true)
  })
})

describe('a sign alone: no run reads a start point or an end point', () => {
  it.each(['agent-platform-2027', 'ai-software-factory', 'ticket-to-pull-request'])('%s: after forty presses every scenario’s whole run, the graph’s entries and its basis are what they were', (id) => {
    const doc = loadSample(id) as ArchDocument
    // Each answer is worked out on a document built anew, so that nothing of it is a reading remembered for an object of the other.
    const whole = (): { runs: string; entries: unknown; basis: unknown } => {
      const anew = structuredClone(doc)
      const graph = readFactory(anew)
      return { runs: JSON.stringify((anew.factory?.scenarios ?? []).map((scenario) => simulate(readFactory(anew), scenario))), entries: graph.entries, basis: graph.basis }
    }
    const before = whole()
    const shapes = Object.values(doc.nodes).filter(takesPoint).slice(0, 20)
    for (const shape of shapes) {
      pressed(doc, [shape.id], 'start')
      pressed(doc, [shape.id], 'end')
    }
    expect(shapes.length * 2).toBeGreaterThanOrEqual(Math.min(40, Object.values(doc.nodes).filter(takesPoint).length * 2))
    expect(Object.values(doc.nodes).some((node) => node.startPoint !== undefined && node.endPoint !== undefined)).toBe(true)
    expect(whole()).toEqual(before)
  })
})
