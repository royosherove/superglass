import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from './defaults'
import { shapeTest } from './shapeFilter'
import type { ShapeFilter } from './shapeFilter'
import type { ArchDocument, NodeItem } from './types'

/*
 * The filter's word `does`: who does the work at a shape, as a run reads it. What every other field of a filter
 * matches is held by src/model/shapeFilter.test.ts.
 */

/**
 * Seven shapes on one layer: Coder (an agent), Ask a person (a step of an agent's), Approver (a person's gate),
 * Tests (run by code), Orders DB (a system), the zone Vault (it takes no part in a run) and Idle agent, an agent
 * that somebody left out of runs.
 */
function staffed(): ArchDocument {
  const doc = createDocument('Staffed')
  const layerId = doc.groundLayerId
  const add = (node: NodeItem): void => {
    doc.nodes[node.id] = node
  }
  add(createNode({ id: 'coder', concept: 'ephemeral-agent', label: 'Coder', layerId, x: 0, z: 0 }))
  add(createNode({ id: 'ask', concept: 'ask-person', label: 'Ask a person', layerId, x: 400, z: 0 }))
  add(createNode({ id: 'approver', concept: 'approval-gate', label: 'Approver', layerId, x: 800, z: 0 }))
  add(createNode({ id: 'tests', concept: 'unit-tests', label: 'Tests', layerId, x: 1200, z: 0 }))
  add(createNode({ id: 'orders', concept: 'database', label: 'Orders DB', layerId, x: 1600, z: 0 }))
  add(createNode({ id: 'vault', kind: 'zone', label: 'Vault', layerId, x: 0, z: 800, size: { width: 600, depth: 400 } }))
  add({ ...createNode({ id: 'idle', concept: 'ephemeral-agent', label: 'Idle agent', layerId, x: 2000, z: 0 }), factory: { role: 'none' } })
  return doc
}

const shapesOf = (filter: ShapeFilter): string[] => {
  const doc = staffed()
  return Object.values(doc.nodes)
    .filter(shapeTest(doc, filter))
    .map((node) => node.id)
}

describe('the word "does" of a shape filter', () => {
  it.each<[string, ShapeFilter, string[]]>([
    ['an agent: every shape an agent works, a step of an agent\'s among them', { does: ['agent'] }, ['coder', 'ask']],
    ['a person', { does: ['person'] }, ['approver']],
    ['code', { does: ['code'] }, ['tests']],
    ['a system', { does: ['system'] }, ['orders']],
    ['any of a list', { does: ['person', 'code'] }, ['approver', 'tests']],
    ['one written alone, as an operation may hand it over', { does: 'agent' }, ['coder', 'ask']],
    ['with another field: both must hold', { does: ['agent'], not: { family: ['Agent processes'] } }, ['coder']],
    ['left out by "not": the shapes nobody works are among the rest', { not: { does: ['agent'] } }, ['approver', 'tests', 'orders', 'vault', 'idle']],
  ])('names the shapes worked by %s', (_what, filter, shapes) => {
    expect(shapesOf(filter)).toEqual(shapes)
  })

  it('names no shape that takes no part in a run, whoever would work it: a zone, and an agent left out of runs', () => {
    expect(shapesOf({ does: ['agent', 'code', 'person', 'system'] })).not.toEqual(expect.arrayContaining(['vault', 'idle']))
  })
})
