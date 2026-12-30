import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { checkReport, describeCheck } from './check'
import { checkSteps } from './checkBound'

/** The check says how many pairs of connectors cross as one note of a diagram: it is no finding. The words are of a made-up bicycle shop. */

/** One connector from the desk on the left to the counter on the right, and so many from a shelf at the back to a bench at the front, straight across it. */
function shop(across: number): ArchDocument {
  const doc = createDocument('Bicycle shop')
  const layerId = doc.layers[0].id
  const add = (id: ID, label: string, x: number, z: number): void => void (doc.nodes[id] = createNode({ id, kind: 'box', label, layerId, x, z }))
  add('desk', 'Desk', 0, 400)
  add('counter', 'Counter', 1200, 400)
  doc.edges.e = createEdge({ id: 'e', source: 'desk', target: 'counter' })
  for (let at = 0; at < across; at++) {
    add(`shelf${at}`, `Shelf ${at + 1}`, 300 + at * 300, 0)
    add(`bench${at}`, `Bench ${at + 1}`, 300 + at * 300, 800)
    doc.edges[`e${at}`] = createEdge({ id: `e${at}`, source: `shelf${at}`, target: `bench${at}` })
  }
  return doc
}

const notes = (doc: ArchDocument) => (checkReport(doc).notes ?? []).filter((note) => note.kind === 'crossings')

describe('the note of connectors that cross', () => {
  it('says nothing where none cross', () => {
    expect(notes(shop(0))).toEqual([])
    expect(notes(createDocument('Bicycle shop'))).toEqual([])
  })

  it('counts the pairs in one sentence', () => {
    expect(notes(shop(1))).toEqual([{ kind: 'crossings', message: '1 pair of connectors crosses.', shapes: [] }])
    expect(notes(shop(3))).toEqual([{ kind: 'crossings', message: '3 pairs of connectors cross.', shapes: [] }])
  })

  it('is no finding, and stands in the text among what is noted', () => {
    const bare = checkReport(shop(1))
    expect(bare.checked[0].findings).toBe(bare.findings.length)
    expect(describeCheck(bare)).toContain('Noted, nothing to fix:\n- 1 pair of connectors crosses.\n')
  })

  it('says the diagram inside a shape that it is of', () => {
    const doc = shop(0)
    const { layers, groundLayerId, nodes, edges } = shop(1)
    doc.diagrams = { g1: { id: 'g1', name: 'Workshop', layers, groundLayerId, nodes, edges, views: [] } }
    doc.nodes.desk.explodesTo = 'g1'
    expect(notes(doc).map((note) => note.diagram)).toEqual(['g1'])
  })

  it('tells its walk to the steps of the check', () => {
    const steps = checkSteps()
    checkReport(shop(3), {}, steps)
    const alone = checkSteps()
    checkReport(shop(0), {}, alone)
    expect(steps.taken).toBeGreaterThan(alone.taken)
  })
})
