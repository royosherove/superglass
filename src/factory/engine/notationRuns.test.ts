import { describe, expect, it } from 'vitest'
import { conceptById, createDocument, createNode, KINDS } from '../../model/defaults'
import { everyContent, scenariosOf } from '../../model/factory'
import type { ArchDocument } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { readFactory } from './graph'
import { simulate } from './simulate'

/** The same drawing with each ready-made shape turned to a shape with no part of its own in a run. */
function written(doc: ArchDocument, as: string): ArchDocument {
  const turned = structuredClone(doc)
  for (const { nodes } of everyContent(turned)) {
    for (const node of Object.values(nodes)) {
      if (node.concept === undefined) continue
      node.was = node.concept
      node.concept = as
    }
  }
  return turned
}

describe('a drawing that was turned to a notation, in a run', () => {
  it('is read as the drawing it was, on every example', () => {
    let read = 0
    for (const { id } of SAMPLES) {
      const doc = loadSample(id) as ArchDocument
      const [was, now] = [readFactory(doc), readFactory(written(doc, 'threat-process'))]
      expect([...now.stations.values()], id).toEqual([...was.stations.values()])
      read += was.stations.size
    }
    expect(read).toBeGreaterThan(0)
  })

  it('calls a shape with no name of its own by what it was', () => {
    const doc = createDocument('Bakery')
    doc.nodes.shelf = createNode({ id: 'shelf', concept: 'database', layerId: 'l', label: ' ' })
    doc.nodes.tin = { ...createNode({ id: 'tin', concept: 'c4-database', layerId: 'l', label: ' ' }), was: { kind: 'cylinder' } }
    const { stations } = readFactory(written(doc, 'threat-data-store'))
    expect(stations.get('shelf')?.label).toBe(conceptById('database')!.name)
    expect(readFactory(doc).stations.get('tin')?.label).toBe(KINDS.cylinder.label)
  })

  it('runs its first scenario to the same end', () => {
    const doc = loadSample('ticket-to-pull-request') as ArchDocument
    const [scenario] = scenariosOf(doc)
    const [was, now] = [doc, written(doc, 'threat-process')].map((drawing) => simulate(readFactory(drawing), scenario))
    expect(now.totals).toEqual(was.totals)
    expect(now.items.length).toBeGreaterThan(0)
  })
})
