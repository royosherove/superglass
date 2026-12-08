import { describe, expect, it } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { createDocument } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { checkDiagram, legsOf, SHARED_MIN, sharedLength } from './check'
import { applyOps, createFromOps } from './ops'
import { chooseSides } from './reroute'

function diagram(ops: readonly unknown[]): ArchDocument {
  const doc = createDocument('Sides')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return applyOps(doc, ops).doc
}

/** How much of a line the routes of two connectors share, as they are drawn. */
function shared(doc: ArchDocument, a: ID, b: ID): number {
  const routes = getRoutes(doc)
  const legs = (id: ID) => legsOf(routes.get(id)?.points ?? [])
  return sharedLength(legs(a), legs(b))
}

describe('chooseSides', () => {
  it('after a layout no connector comes round a corner into a shape along the line on which another leaves it', () => {
    // A chain of twelve steps on the middle one of three layers folds into two rows, with "Report" straight
    // below "Intake". "Mobile app", one layer down and a little to the right of Intake, cannot come in from
    // below; coming in by Intake's east side it would lie on the first stretch of "Intake > Validate" and read
    // as one arrow with a head at each end. The same goes for "Archive > Archive store" where "Notify > Archive"
    // arrives.
    const steps = ['Intake', 'Validate', 'Normalise', 'Enrich', 'Classify', 'Score', 'Route', 'Approve', 'Fulfil', 'Notify', 'Archive', 'Report']
    const { doc } = createFromOps('Folded chain', [
      { op: 'addLayer', name: 'Clients' },
      { op: 'addLayer', name: 'Pipeline' },
      { op: 'addLayer', name: 'Stores' },
      { op: 'addShape', concept: 'service', label: 'Web app', layer: 'Clients' },
      { op: 'addShape', concept: 'service', label: 'Mobile app', layer: 'Clients' },
      ...steps.map((label) => ({ op: 'addShape', concept: 'step', label, layer: 'Pipeline' })),
      { op: 'addShape', concept: 'database', label: 'Orders DB', layer: 'Stores' },
      { op: 'addShape', concept: 'queue', label: 'Events', layer: 'Stores' },
      { op: 'addShape', concept: 'database', label: 'Archive store', layer: 'Stores' },
      ...steps.slice(1).map((label, i) => ({ op: 'connect', from: steps[i], to: label })),
      { op: 'connect', from: 'Web app', to: 'Intake' },
      { op: 'connect', from: 'Mobile app', to: 'Intake' },
      { op: 'connect', from: 'Enrich', to: 'Orders DB' },
      { op: 'connect', from: 'Route', to: 'Events' },
      { op: 'connect', from: 'Archive', to: 'Archive store' },
      { op: 'layout', force: true },
    ])
    const edges = Object.values(doc.edges)
    const name = (id: ID): string => doc.nodes[id].label
    const meetings: string[] = []
    for (const arriving of edges) {
      for (const leaving of edges) {
        if (arriving === leaving || arriving.target.nodeId !== leaving.source.nodeId || arriving.source.nodeId === leaving.target.nodeId) continue
        if (shared(doc, arriving.id, leaving.id) >= SHARED_MIN) meetings.push(`${name(arriving.source.nodeId)} > ${name(arriving.target.nodeId)} on ${name(leaving.source.nodeId)} > ${name(leaving.target.nodeId)}`)
      }
    }
    expect(meetings).toEqual([])
    // The chain itself stays straight: its connectors keep their automatic sides.
    expect(doc.edges.e1.source.side).toBe('auto')
    expect(doc.edges.e1.target.side).toBe('auto')
    expect(checkDiagram(doc)).toEqual([])
  })

  it('leaves alone two connectors between the same two shapes, there and back', () => {
    const doc = diagram([
      { op: 'addShape', kind: 'roundedBox', label: 'Client', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'Server', position: { x: 400, z: 0 } },
      { op: 'connect', from: 'Client', to: 'Server' },
      { op: 'connect', from: 'Server', to: 'Client' },
    ])
    expect(chooseSides(doc, doc)).toEqual([])
  })

  it('leaves alone connectors that arrive at one shape along one line: a bracket', () => {
    const doc = diagram([
      { op: 'addShape', kind: 'roundedBox', label: 'Hub', position: { x: 400, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'Above', position: { x: 0, z: -200 } },
      { op: 'addShape', kind: 'roundedBox', label: 'Below', position: { x: 0, z: 200 } },
      { op: 'connect', from: 'Above', to: 'Hub' },
      { op: 'connect', from: 'Below', to: 'Hub' },
    ])
    expect(chooseSides(doc, doc)).toEqual([])
  })
})
