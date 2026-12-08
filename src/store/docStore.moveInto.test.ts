import { beforeEach, describe, expect, it } from 'vitest'
import { applyMoveInto, readyMoveInto } from '../model/moveInto'
import type { ArchDocument, ID } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { ticketToPullRequest } from '../samples/factory/ticketToPullRequest'
import { useDoc } from './docStore'

const s = () => useDoc.getState()

/** The move as the door runs it: the plan on the document as it stands, then ONE recipe. */
function moveInto(ids: readonly ID[], target: ID): void {
  const ready = readyMoveInto(s().doc, ids, target)
  if (!ready) throw new Error('no plan')
  s().apply((d) => applyMoveInto(d as ArchDocument, d as ArchDocument, d.openDiagramId ?? null, ready.plan, ready.ids))
}

/** Every reference of the scenarios to a shape or a connector, as text: where it points and in which diagram. */
function references(doc: ArchDocument): string[] {
  const out: string[] = []
  const seen = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(seen)
    else if (value && typeof value === 'object') {
      const ref = value as { node?: unknown; edge?: unknown }
      if (typeof ref.node === 'string') out.push(`node ${ref.node}`)
      else if (typeof ref.edge === 'string') out.push(`edge ${ref.edge}`)
      else Object.values(value).forEach(seen)
    }
  }
  seen(doc.factory?.scenarios)
  return out
}

beforeEach(() => {
  s().setDocument(ticketToPullRequest('classic'))
})

describe('moving shapes into the diagram inside a shape, in the store', () => {
  it('is one undo step: undo gives the document back, the scenarios too, and redo the move', () => {
    const before = s().doc
    const steps = s().past.length
    moveInto(['n_pull_request'], 'n_ci')
    const after = s().doc
    expect(s().past.length).toBe(steps + 1)
    expect(after.nodes.n_pull_request).toBeUndefined()
    s().undo()
    expect(s().doc).toEqual(before)
    expect(s().doc.factory).toEqual(before.factory)
    s().redo()
    expect(s().doc).toEqual(after)
  })

  it('keeps every reference of the scenarios but the hops of the connector that was removed', () => {
    const before = references(s().doc)
    moveInto(['n_pull_request'], 'n_ci')
    const first = references(s().doc)
    expect(first).toEqual(before.filter((ref) => ref !== 'edge e_pull_request_to_ci'))
    expect(before.length - first.length).toBe(3)
    // Into the diagram that is there now: nothing is removed, so nothing is lost.
    moveInto(['n_reviewer_agent'], 'n_ci')
    expect(references(s().doc)).toEqual(first)
    const read = parseDocument(serializeDocument(s().doc))
    expect(read.warnings).toEqual([])
    expect(read.doc).toEqual(s().doc)
  })

  it('does the same inside an open diagram, and the diagram above keeps where its connector led', () => {
    moveInto(['n_pull_request', 'n_reviewer_agent'], 'n_ci')
    const start = s().doc
    expect(s().enterDiagram('n_ci')).toBe(true)
    const before = s().doc
    const steps = s().past.length
    moveInto(['n_pull_request'], 'n_reviewer_agent')
    expect(s().past.length).toBe(steps + 1)
    const made = s().doc.nodes.n_reviewer_agent.explodesTo as ID
    expect(Object.keys(s().doc.diagrams?.[made]?.nodes ?? {})).toEqual(['n_pull_request'])
    // One level deep: the end of the diagram above that said "Pull request" says the shape that holds it now.
    expect(s().doc.trail?.[0].edges.e_agent_to_pull_request.target).toMatchObject({ nodeId: 'n_ci', inside: 'n_reviewer_agent' })
    s().undo()
    expect(s().doc).toEqual(before)
    s().exitDiagram()
    expect(s().doc.edges).toEqual(start.edges)
  })
})
