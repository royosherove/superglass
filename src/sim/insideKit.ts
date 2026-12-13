import { contentOf, subDiagramsOf, trailOf } from '../model/diagrams'
import type { ArchDocument, ID } from '../model/types'
import { docOf } from './testkit'

/** For tests of the flow in a diagram inside a shape: documents with a diagram above the open one. */

/** `outer` with its shape `via` opening `inner` as the diagram `id`. */
export function opening(outer: ArchDocument, via: ID, inner: ArchDocument, id: ID): ArchDocument {
  outer.diagrams = { ...subDiagramsOf(outer), ...subDiagramsOf(inner), [id]: { ...contentOf(inner), id, name: id } }
  outer.nodes[via].explodesTo = id
  return outer
}

/** The document with the diagram inside `via` on the stage, as the store opens it. */
export function entered(doc: ArchDocument, via: ID): ArchDocument {
  const target = doc.nodes[via].explodesTo as ID
  const frame = { ...contentOf(doc), diagramId: doc.openDiagramId ?? null, viaNodeId: via }
  return { ...doc, ...contentOf(subDiagramsOf(doc)[target]), openDiagramId: target, trail: [...trailOf(doc), frame] }
}

/** A and B each send to V, and V to Z. Inside V: S sends to T, and so does each shape of `alsoStart`. */
export function twoAbove(alsoStart: readonly ID[] = []): ArchDocument {
  const inner = docOf(
    [{ id: 's', label: 'S' }, ...alsoStart.map((id) => ({ id, label: id.toUpperCase() })), { id: 't', label: 'T' }],
    [{ id: 'st', source: 's', target: 't' }, ...alsoStart.map((id) => ({ id: `${id}t`, source: id, target: 't' }))],
  )
  const outer = docOf(
    [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'v', label: 'V' }, { id: 'z', label: 'Z' }],
    [
      { id: 'av', source: 'a', target: 'v' },
      { id: 'bv', source: 'b', target: 'v' },
      { id: 'vz', source: 'v', target: 'z' },
    ],
  )
  return opening(outer, 'v', inner, 'inside')
}
