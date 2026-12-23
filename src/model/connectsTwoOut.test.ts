import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from './defaults'
import type { NewNodeInput } from './defaults'
import { connectDefaults, linkRoleByRule, looksAsMade, relookDefaults } from './factory'
import type { ArchDocument, EdgeFlow, EdgeItem, NodeItem } from './types'

/** A shape as the fixture names it: what it is made from and, where it says so itself, what it stores of a run. */
type Shapes = Record<string, Partial<NewNodeInput> & Pick<NodeItem, 'factory'>>

/** A drawing made shape by shape, and one connector `joint` between two of them as a maker hands it to `connectDefaults`. */
function harbour(shapes: Shapes, from: string, to: string, more: Partial<EdgeItem> = {}): { doc: ArchDocument; joint: EdgeItem } {
  const doc = createDocument()
  for (const [id, { factory, ...input }] of Object.entries(shapes)) doc.nodes[id] = { ...createNode({ id, layerId: doc.layers[0].id, ...input }), ...(factory ? { factory } : {}) }
  const joint: EdgeItem = { ...createEdge({ id: 'joint', source: from, target: to }), ...more }
  doc.edges.joint = joint
  return { doc, joint }
}

/** The drawing with what `connectDefaults` answered laid over the connector, as every maker lays it. */
function laid(doc: ArchDocument, joint: EdgeItem): { doc: ArchDocument; joint: EdgeItem } {
  const made: EdgeItem = { ...joint, ...connectDefaults(doc, joint) }
  return { doc: { ...doc, edges: { ...doc.edges, joint: made } }, joint: made }
}

const RELATION_LOOK = { dash: 'dotted', arrowStart: 'none', arrowEnd: 'none' }
const OFF = { enabled: false } as EdgeFlow

/** Pairs of shapes that both stay out of a run, by each way a shape says so. */
const BOTH_OUT: [string, Shapes][] = [
  ['two shapes of a pack whose shapes take no part', { gull: { concept: 'threat-actor' }, reef: { concept: 'threat-asset' } }],
  ['a note and a zone', { gull: { kind: 'note' }, reef: { kind: 'zone' } }],
  ['a shape that stores that it takes no part and a picture', { gull: { concept: 'agent', factory: { role: 'none' } }, reef: { kind: 'art' } }],
]

describe('a connector made between two shapes that both stay out of a run', () => {
  it.each(BOTH_OUT)('%s: it looks like a relation and nothing is said of its data flow, so it carries as every new connector does', (_, shapes) => {
    const { doc, joint } = harbour(shapes, 'gull', 'reef')
    const made = connectDefaults(doc, joint)
    expect(made.style).toMatchObject(RELATION_LOOK)
    expect('flow' in made, 'no data flow is stored').toBe(false)
  })

  it.each(BOTH_OUT)('%s: it is a relation in a run by its ends before it gets its look and after', (_, shapes) => {
    const before = harbour(shapes, 'gull', 'reef')
    const after = laid(before.doc, before.joint)
    expect(linkRoleByRule(before.doc, before.joint)).toEqual({ role: 'link', rule: 'noPart' })
    expect(linkRoleByRule(after.doc, after.joint)).toEqual({ role: 'link', rule: 'noPart' })
  })

  it('keeps a data flow that was given: one given as off stays off, and a speed and a weight stay as given', () => {
    const shapes = BOTH_OUT[0][1]
    const off = harbour(shapes, 'gull', 'reef', { flow: OFF })
    expect(connectDefaults(off.doc, off.joint).flow).toEqual(OFF)
    const tuned = { enabled: true, speed: 90, weight: 3 } as EdgeFlow
    const on = harbour(shapes, 'gull', 'reef', { flow: tuned })
    expect(connectDefaults(on.doc, on.joint).flow).toEqual(tuned)
  })

  it('still looks as it was made, and takes the look of a hand-off with its data flow on once both shapes take part', () => {
    const drawn = harbour({ gull: { concept: 'agent', factory: { role: 'none' } }, reef: { concept: 'agent', factory: { role: 'none' } } }, 'gull', 'reef')
    const before = laid(drawn.doc, drawn.joint)
    expect(looksAsMade(before.joint, 'link')).toBe(true)
    const { factory: _gull, ...gull } = before.doc.nodes.gull
    const { factory: _reef, ...reef } = before.doc.nodes.reef
    const after: ArchDocument = { ...before.doc, nodes: { gull, reef } }
    const relooked = relookDefaults(before.doc, after)
    expect(relooked.joint.style).toMatchObject({ dash: 'solid', arrowStart: 'none', arrowEnd: 'arrow' })
    expect(relooked.joint.flow?.enabled).not.toBe(false)
  })
})

describe('every other relation and every use is made with its data flow off', () => {
  const made = (shapes: Shapes, from: string, to: string, more: Partial<EdgeItem> = {}) => {
    const { doc, joint } = harbour(shapes, from, to, more)
    return { ...connectDefaults(doc, joint), read: linkRoleByRule(doc, joint) }
  }

  it.each<[string, Shapes, string, string]>([
    ['a note at a shape that takes part', { gull: { kind: 'note' }, reef: { concept: 'agent' } }, 'gull', 'reef'],
    ['a shape that takes part at a zone', { gull: { concept: 'agent' }, reef: { kind: 'zone' } }, 'gull', 'reef'],
    ['a shape that stays out, joined to itself', { gull: { concept: 'threat-actor' } }, 'gull', 'gull'],
  ])('%s', (_, shapes, from, to) => {
    const { style, flow, read } = made(shapes, from, to)
    expect(read.role).toBe('link')
    expect(style).toMatchObject(RELATION_LOOK)
    expect(flow).toEqual(OFF)
  })

  it('a use of a computer', () => {
    const { flow, read } = made({ gull: { concept: 'agent' }, reef: { concept: 'computer' } }, 'gull', 'reef')
    expect(read).toEqual({ role: 'uses', rule: 'lent' })
    expect(flow).toEqual(OFF)
  })

  it('a connector between two shapes that stay out which says what it means', () => {
    const { flow, read } = made(BOTH_OUT[0][1], 'gull', 'reef', { means: 'trusts' })
    expect(read).toEqual({ role: 'link', rule: 'means' })
    expect(flow).toEqual(OFF)
  })

  it('a connector between two shapes that stay out on which a relation is stored', () => {
    const { style, flow } = made(BOTH_OUT[0][1], 'gull', 'reef', { factory: { role: 'link' } })
    expect(style).toMatchObject(RELATION_LOOK)
    expect(flow).toEqual(OFF)
  })
})
