import { beforeEach, describe, expect, it } from 'vitest'
import { checkScenario, readFactory, simulate } from '../factory/engine'
import type { Block, InsertHints } from '../model/block'
import { thereIn } from '../model/phases'
import type { ArchDocument, ID } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { blockDocument } from '../patterns/block'
import { loadSample } from '../samples'
import { useDoc } from './docStore'

const s = () => useDoc.getState()

/** A part of the app as a block, at its usual answers. */
function part(id: string): Block {
  const made = blockDocument(id)
  if ('refused' in made) throw new Error(made.refused)
  return { name: made.doc.name, doc: made.doc, ways: made.ways }
}

/** The engine's count, as the app hands it. */
const hints: InsertHints = {
  cannotHappen: (doc) => {
    const graph = readFactory(doc)
    return new Map((doc.factory?.scenarios ?? []).map((scenario) => [scenario.id, checkScenario(graph, scenario).filter((problem) => problem.code === 'stepCannotHappen').length]))
  },
}

const named = (doc: ArchDocument, name: string): ID => Object.values(doc.nodes).find((node) => node.label === name)?.id as ID
const into = (doc: ArchDocument, name: string): ID[] => Object.values(doc.edges).filter((edge) => edge.target.nodeId === named(doc, name)).map((edge) => edge.id)

beforeEach(() => {
  s().setDocument(loadSample('ticket-to-pull-request') as ArchDocument)
})

describe('insertBlock on "Ticket to merged pull request"', () => {
  it('puts Release gate between Reviewer and Main branch in one undo step, and Undo gives the document back deep-equal', () => {
    const before = s().doc
    const steps = before.factory?.scenarios.map((scenario) => scenario.steps.length)
    const undoable = s().past.length
    const [cut] = into(before, 'Main branch')
    const landed = s().insertBlock(part('release-gate'), { on: cut }, hints) as ID[]
    const after = s().doc
    expect(landed).toHaveLength(1)
    expect(s().past.length).toBe(undoable + 1)
    expect(after.edges[cut].target.nodeId).toBe(landed[0])
    expect(into(after, 'Main branch').map((id) => after.edges[id].source.nodeId)).toEqual(landed)
    // Both stories travelled the connector: each is told the gate's step and the step that goes on.
    expect(after.factory?.scenarios.map((scenario) => scenario.steps.length)).toEqual(steps?.map((count) => count + 2))
    expect([...(hints.cannotHappen?.(after).values() ?? [])]).toEqual(steps?.map(() => 0))
    expect(parseDocument(JSON.parse(serializeDocument(after))).warnings).toEqual([])

    s().undo()
    expect(s().doc).toEqual(before)
    s().redo()
    expect(s().doc).toEqual(after)
  })

  it('makes every piece of work of the load that reaches Main branch pass the gate first', () => {
    const [cut] = into(s().doc, 'Main branch')
    const [gate] = s().insertBlock(part('release-gate'), { on: cut }, hints) as ID[]
    const doc = s().doc
    const run = simulate(readFactory(doc), (doc.factory?.scenarios ?? [])[0], { part: 'load' })
    const workAt = (shape: ID): Set<number> => new Set(run.spans.filter((span) => span.at === shape).map((span) => span.item))
    const reached = workAt(named(doc, 'Main branch'))
    const passed = workAt(gate)
    expect(reached.size).toBeGreaterThan(50)
    expect([...reached].filter((item) => !passed.has(item))).toEqual([])
  })

  it('answers null and changes nothing where the block cannot land as asked', () => {
    const before = s().doc
    const undoable = s().past.length
    expect(s().insertBlock(part('tickets'), { after: named(before, 'Main branch') }, hints)).toBeNull()
    expect(s().doc).toBe(before)
    expect(s().past.length).toBe(undoable)
  })

  it('lands inside the diagram that is open, and Undo there gives it back', () => {
    const doc = s().doc
    const holder = s().wrapNodes([named(doc, 'Pull request'), named(doc, 'CI pipeline')], { kind: 'roundedBox', label: 'Checks' }) as ID
    expect(s().enterDiagram(holder)).toBe(true)
    const inside = s().doc
    const landed = s().insertBlock(part('release-gate'), { after: named(inside, 'Pull request') }, hints) as ID[]
    expect(landed).toHaveLength(1)
    expect(s().doc.openDiagramId).toBe(inside.openDiagramId)
    expect(Object.keys(s().doc.nodes)).toHaveLength(3)
    expect(Object.keys(s().doc.diagrams ?? {})).toEqual(Object.keys(inside.diagrams ?? {}))
    s().undo()
    expect(s().doc).toEqual(inside)
  })

  it('brings what lands in with the phase in hand, as any new shape comes in', () => {
    const planned = s().setPhases([{ name: 'Now' }, { name: 'Next' }])
    expect(planned.ok).toBe(true)
    const next = s().doc.phases?.[1].id as ID
    s().setPhaseForNew(next)
    const doc = s().doc
    const landed = s().insertBlock(part('deploy'), { after: named(doc, 'Main branch') }, hints) as ID[]
    s().setPhaseForNew(null)
    const after = s().doc
    expect(landed.map((id) => after.nodes[id].phase)).toEqual(landed.map(() => next))
    expect(Object.values(after.edges).filter((edge) => !doc.edges[edge.id]).map((edge) => edge.phase)).toEqual([next, next])
  })
})

describe('insertBlock with a phase in hand, on a connector that an earlier phase has too', () => {
  it('keeps the connector for the earlier phase, and one Undo gives the document back deep-equal', () => {
    s().setDocument(loadSample('ticket-in-three-phases') as ArchDocument)
    const before = s().doc
    const [today, pilot] = (before.phases ?? []).map((phase) => phase.id)
    const undoable = s().past.length
    s().setPhaseForNew(pilot)
    const landed = s().insertBlock(part('review'), { on: 'e_ticket_build' }, { ...hints, phase: pilot }) as ID[]
    s().setPhaseForNew(null)
    const after = s().doc
    expect(after.edges.e_ticket_build).toEqual({ ...before.edges.e_ticket_build, until: pilot })
    expect(Object.values(after.edges).filter((edge) => edge.source.nodeId === 'n_ticket' && landed.includes(edge.target.nodeId)).map((edge) => edge.phase)).toEqual([pilot])
    expect(thereIn(after, today, null)).toEqual(thereIn(before, today, null))
    expect(s().past.length).toBe(undoable + 1)
    s().undo()
    expect(s().doc).toEqual(before)
  })
})
