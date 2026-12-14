import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { createDocument, createEdge, createLayer } from '../model/defaults'
import { stageGapsOf, withStageGaps } from '../model/stageGaps'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { openAlong } from './glide'
import { carryOver, rebaseUnsaved } from './rebase'

function base(): ArchDocument {
  const doc = createDocument('Rebase')
  doc.id = 'd_rebase'
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return applyOps(doc, [
    { op: 'addShape', kind: 'roundedBox', label: 'A', position: { x: 0, z: 0 } },
    { op: 'addShape', kind: 'roundedBox', label: 'B', position: { x: 400, z: 0 } },
    { op: 'connect', from: 'A', to: 'B' },
  ]).doc
}

/** A version as it arrives from the server: read from text, so it shares no objects with the tab's own. */
function fromServer(doc: ArchDocument): ArchDocument {
  return parseDocument(JSON.parse(serializeDocument(doc))).doc
}

const ops = (doc: ArchDocument, list: unknown[]): ArchDocument => applyOps(doc, list).doc

describe('carryOver', () => {
  it('keeps what the agent added and what the person dragged', () => {
    const was = base()
    const mine = ops(was, [{ op: 'updateShape', shape: 'B', position: { x: 460, z: 30 } }])
    const theirs = fromServer(ops(was, [{ op: 'addShape', kind: 'box', label: 'Added by the agent', position: { x: 0, z: 400 } }]))
    const both = carryOver(was, mine, theirs) as ArchDocument
    expect(Object.values(both.nodes).map((n) => n.label)).toEqual(['A', 'B', 'Added by the agent'])
    expect(both.nodes.n2.position).toEqual({ x: 460, z: 30 })
    // What the person did not touch is the newer version's own object.
    expect(both.nodes.n1).toBe(theirs.nodes.n1)
    expect(both.nodes.n3).toBe(theirs.nodes.n3)
    expect(both.edges).toBe(theirs.edges)
    expect(parseDocument(JSON.parse(serializeDocument(both))).repairs).toBe(0)
  })

  it('is the newer version itself when the person changed nothing, or made the very same change', () => {
    const was = base()
    const theirs = fromServer(ops(was, [{ op: 'updateShape', shape: 'A', position: { x: 50, z: 0 } }]))
    expect(carryOver(was, was, theirs)).toBe(theirs)
    expect(carryOver(was, ops(was, [{ op: 'updateShape', shape: 'A', position: { x: 50, z: 0 } }]), theirs)).toBe(theirs)
  })

  it('puts changes to different fields of one shape together, and lets the person win where both changed the same', () => {
    const was = base()
    const mine = ops(was, [{ op: 'updateShape', shape: 'B', position: { x: 500, z: 0 } }])
    const theirs = fromServer(ops(was, [{ op: 'updateShape', shape: 'B', position: { x: 400, z: 300 }, style: { fill: '#ff0000' }, label: 'Orders' }]))
    const both = carryOver(was, mine, theirs) as ArchDocument
    expect(both.nodes.n2.label).toBe('Orders')
    expect(both.nodes.n2.style.fill).toBe('#ff0000')
    // The person moved it along x only; the agent moved it along z.
    expect(both.nodes.n2.position).toEqual({ x: 500, z: 300 })
    const clash = carryOver(was, ops(was, [{ op: 'updateShape', shape: 'B', position: { x: 500, z: 80 } }]), theirs) as ArchDocument
    expect(clash.nodes.n2.position).toEqual({ x: 500, z: 80 })
  })

  it('leaves removed what the agent removed, and drops what that leaves loose', () => {
    const was = base()
    // The person dragged B and joined B to a new shape of theirs; the agent removed B.
    const mine = ops(was, [
      { op: 'updateShape', shape: 'B', position: { x: 460, z: 30 } },
      { op: 'addShape', kind: 'box', label: 'Mine', id: 'mine', position: { x: 800, z: 0 } },
      { op: 'connect', from: 'B', to: 'Mine', id: 'mine-edge' },
    ])
    const theirs = fromServer(ops(was, [{ op: 'removeShape', shape: 'B' }]))
    const both = carryOver(was, mine, theirs) as ArchDocument
    expect(Object.keys(both.nodes)).toEqual(['n1', 'mine'])
    expect(Object.keys(both.edges)).toEqual([])
    expect(parseDocument(JSON.parse(serializeDocument(both))).repairs).toBe(0)
  })

  it('keeps a connector from a shape to itself that the person drew, and lets it go with its shape when the agent removed that', () => {
    const was = base()
    const loop = createEdge({ id: 'loop', source: 'n2', target: 'n2', sourceSide: 'e' })
    const mine: ArchDocument = { ...was, edges: { ...was.edges, loop } }
    const added = fromServer(ops(was, [{ op: 'addShape', kind: 'box', label: 'Added by the agent', position: { x: 0, z: 400 } }]))
    const both = carryOver(was, mine, added) as ArchDocument
    expect(both.edges.loop).toEqual(loop)
    expect(Object.values(both.nodes).map((n) => n.label)).toEqual(['A', 'B', 'Added by the agent'])
    expect(parseDocument(JSON.parse(serializeDocument(both))).repairs).toBe(0)
    const removed = fromServer(ops(was, [{ op: 'removeShape', shape: 'B' }]))
    expect(Object.keys((carryOver(was, mine, removed) as ArchDocument).edges)).toEqual([])
  })

  it('makes a loop that nobody drew where the person moved one end of a connector and the agent the other onto the same shape, until one undo', () => {
    const was = ops(base(), [{ op: 'addShape', kind: 'roundedBox', label: 'C', position: { x: 800, z: 0 } }])
    const [id] = Object.keys(was.edges)
    const mine = ops(was, [{ op: 'updateConnector', connector: id, to: 'C' }])
    const theirs = fromServer(ops(was, [{ op: 'updateConnector', connector: id, from: 'C' }]))
    const both = carryOver(was, mine, theirs) as ArchDocument
    expect(both.edges[id]).toMatchObject({ source: { nodeId: 'n3' }, target: { nodeId: 'n3' } })
    expect(parseDocument(JSON.parse(serializeDocument(both))).repairs).toBe(0)
    // One undo goes back to the agent's version, where the connector joins two shapes.
    const { past, doc } = rebaseUnsaved([was], was, mine, theirs) as { past: ArchDocument[]; doc: ArchDocument }
    expect(doc.edges[id]).toMatchObject({ source: { nodeId: 'n3' }, target: { nodeId: 'n3' } })
    expect(past).toEqual([was, theirs])
    expect(theirs.edges[id]).toMatchObject({ source: { nodeId: 'n3' }, target: { nodeId: 'n2' } })
  })

  it('keeps removed what the person removed, unless the agent changed it meanwhile', () => {
    const was = base()
    const mine = ops(was, [{ op: 'removeShape', shape: 'B' }])
    const added = fromServer(ops(was, [{ op: 'addShape', kind: 'box', label: 'C', position: { x: 0, z: 400 } }]))
    expect(Object.keys((carryOver(was, mine, added) as ArchDocument).nodes)).toEqual(['n1', 'n3'])
    expect(Object.keys((carryOver(was, mine, added) as ArchDocument).edges)).toEqual([])
    const renamed = fromServer(ops(was, [{ op: 'updateShape', shape: 'B', label: 'Kept' }]))
    const both = carryOver(was, mine, renamed) as ArchDocument
    expect(both.nodes.n2.label).toBe('Kept')
    // Its connector was removed with it by the person and not touched by the agent: it stays removed.
    expect(Object.keys(both.edges)).toEqual([])
  })

  it('puts layers together one by one: a layer the agent added and a layer the person renamed both stay', () => {
    const was = base()
    const mine = ops(was, [{ op: 'updateLayer', layer: 'l1', name: 'Ground floor' }])
    const theirs = fromServer(ops(was, [{ op: 'addLayer', name: 'Above' }, { op: 'addShape', kind: 'box', label: 'Up', layer: 'Above' }]))
    const both = carryOver(was, mine, theirs) as ArchDocument
    expect(both.layers.map((l) => l.name)).toEqual(['Ground floor', 'Above'])
    expect(both.nodes.n3.layerId).toBe(both.layers[1].id)
    expect(parseDocument(JSON.parse(serializeDocument(both))).repairs).toBe(0)
  })

  it('works inside an open inner diagram, and refuses versions that show different diagrams', () => {
    const was = openAlong(ops(base(), [{ op: 'createSubDiagram', shape: 'A', name: 'Inside A' }, { op: 'addShape', kind: 'box', label: 'Inner', diagram: 'g1', position: { x: 0, z: 0 } }]), ['n1'])
    expect(was.openDiagramId).toBe('g1')
    const inner = Object.keys(was.nodes)[0]
    const mine: ArchDocument = { ...was, nodes: { ...was.nodes, [inner]: { ...was.nodes[inner], position: { x: 90, z: 10 } } } }
    const newer = ops(was, [{ op: 'addShape', kind: 'box', label: 'By the agent', diagram: 'g1', position: { x: 300, z: 0 } }, { op: 'addShape', kind: 'box', label: 'Outside', position: { x: 0, z: 600 } }])
    const theirs = openAlong(fromServer(newer), ['n1'])
    const both = carryOver(was, mine, theirs) as ArchDocument
    expect(both.openDiagramId).toBe('g1')
    expect(Object.values(both.nodes).map((n) => n.label)).toEqual(['Inner', 'By the agent'])
    expect(both.nodes[inner].position).toEqual({ x: 90, z: 10 })
    // The diagram underneath is the newer version's, with what the agent added there.
    expect(Object.values(both.trail?.[0].nodes ?? {}).map((n) => n.label)).toContain('Outside')
    expect(carryOver(was, mine, fromServer(newer))).toBeNull()
    expect(carryOver(was, mine, { ...theirs, id: 'd_other' })).toBeNull()
  })
})

describe('rebaseUnsaved', () => {
  it('puts the newer version into the history before the unsaved steps, each redone on top of it', () => {
    const synced = base()
    const older = ops(synced, [{ op: 'updateShape', shape: 'A', label: 'Before' }])
    const step1 = ops(synced, [{ op: 'updateShape', shape: 'B', position: { x: 420, z: 0 } }])
    const live = ops(step1, [{ op: 'updateShape', shape: 'B', position: { x: 440, z: 0 } }])
    const theirs = fromServer(ops(synced, [{ op: 'addShape', kind: 'box', label: 'Added by the agent', position: { x: 0, z: 400 } }]))
    const out = rebaseUnsaved([older, synced, step1], synced, live, theirs)
    expect(out).not.toBeNull()
    const { past, doc } = out as { past: ArchDocument[]; doc: ArchDocument }
    // Undo, step by step: the second nudge, the first nudge, then what the agent did, then what was before.
    expect(past.length).toBe(4)
    expect(past[0]).toBe(older)
    expect(past[1]).toBe(synced)
    expect(past[2]).toBe(theirs)
    expect(past[3].nodes.n2.position.x).toBe(420)
    expect(Object.keys(past[3].nodes)).toEqual(['n1', 'n2', 'n3'])
    expect(doc.nodes.n2.position.x).toBe(440)
    expect(Object.keys(doc.nodes)).toEqual(['n1', 'n2', 'n3'])
  })

  it('a drag that was dropped is one step on top of the newer version', () => {
    const synced = base()
    const dropped = ops(synced, [{ op: 'updateShape', shape: 'B', position: { x: 480, z: 40 } }])
    const theirs = fromServer(ops(synced, [{ op: 'addShape', kind: 'box', label: 'Added by the agent', position: { x: 0, z: 400 } }]))
    const out = rebaseUnsaved([synced], synced, dropped, theirs) as { past: ArchDocument[]; doc: ArchDocument }
    expect(out.past).toEqual([synced, theirs])
    expect(out.past[1]).toBe(theirs)
    expect(out.doc.nodes.n2.position).toEqual({ x: 480, z: 40 })
    expect(out.doc.nodes.n3.label).toBe('Added by the agent')
  })

  it('has nothing to do when nothing is unsaved, when the person stepped back past the saved version, or when a step shows another diagram', () => {
    const synced = base()
    const theirs = fromServer(ops(synced, [{ op: 'addShape', kind: 'box', label: 'C' }]))
    expect(rebaseUnsaved([], synced, synced, theirs)).toBeNull()
    const earlier = ops(synced, [{ op: 'updateShape', shape: 'A', label: 'Earlier' }])
    expect(rebaseUnsaved([], synced, earlier, theirs)).toBeNull()
    const live = ops(synced, [{ op: 'updateShape', shape: 'B', position: { x: 440, z: 0 } }])
    const elsewhere = openAlong(ops(synced, [{ op: 'createSubDiagram', shape: 'A' }]), ['n1'])
    expect(rebaseUnsaved([synced, elsewhere], synced, live, theirs)).toBeNull()
    // The very change that arrived was the person's own: nothing is left to keep.
    const same = fromServer(live)
    expect(rebaseUnsaved([synced], synced, live, same)).toBeNull()
  })

  it('finds the version of the file in the history where it stands there with room under its layers, and takes room alone for no work of the person', () => {
    const synced: ArchDocument = { ...base(), layers: [...base().layers, createLayer('Upper', 1, 'upper')] }
    const withRoom = withStageGaps(synced, { upper: 120 })
    expect(withRoom).not.toBe(synced)
    expect(stageGapsOf(withRoom).upper).toBe(120)
    const live = ops(synced, [{ op: 'updateShape', shape: 'B', position: { x: 440, z: 0 } }])
    const theirs = fromServer(ops(synced, [{ op: 'addShape', kind: 'box', label: 'Added by the agent', position: { x: 0, z: 400 } }]))

    const out = rebaseUnsaved([withRoom], synced, live, theirs)
    expect(out?.past).toEqual([withRoom, theirs])
    expect(out?.past[0]).toBe(withRoom)
    expect(out?.doc.nodes.n2.position.x).toBe(440)
    expect(Object.keys(out?.doc.nodes ?? {})).toEqual(['n1', 'n2', 'n3'])

    expect(rebaseUnsaved([synced], synced, withRoom, theirs)).toBeNull()
  })
})
