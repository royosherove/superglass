import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { factoryOf } from '../../model/factory'
import type { Scenario, ScenarioChange, WhatIf } from '../../model/types'
import { loadSample } from '../../samples/index'
import { readFactory } from '../engine'
import { factory, factoryDoc } from '../engine/testkit'
import { changedShape, groundOf } from './ground'
import * as waits from './index'

/**
 * The fingerprint of a round's ground (ai-factory-toc.md, T9.4): one writer for the
 * runtime's trail, the view's notes of what was kept, the reader of the trail and the server's trail.
 */
describe('the ground of a round (groundOf)', () => {
  it('is empty for a scenario with no changes of its own', () => {
    expect(groundOf({ changes: [] })).toBe('')
    // A scenario that came through a file that left the list out says the same.
    expect(groundOf({} as Pick<Scenario, 'changes'>)).toBe('')
    expect(groundOf({ changes: null } as unknown as Pick<Scenario, 'changes'>)).toBe('')
  })

  it('is the JSON of the scenario’s own changes otherwise, without their words and with the keys in one order', () => {
    const a = groundOf({ changes: [{ target: { node: 'd' }, set: { takes: 900, workers: 2 }, from: 10, say: 'Review takes longer' }] })
    expect(a).toBe('[{"from":10,"set":{"takes":900,"workers":2},"target":{"node":"d"}}]')
    // Said in other words, and written by another file in another order of keys: the same ground.
    const b = groundOf({ changes: [{ say: 'Said otherwise', from: 10, set: { workers: 2, takes: 900 }, target: { node: 'd' } }] })
    expect(b).toBe(a)
    // With no words at all, and with a key that says nothing.
    expect(groundOf({ changes: [{ target: { node: 'd' }, set: { takes: 900, workers: 2 }, from: 10, until: undefined }] })).toBe(a)
    // It is JSON: the changes can be read back from it.
    expect(JSON.parse(a)).toEqual([{ from: 10, set: { takes: 900, workers: 2 }, target: { node: 'd' } }])
  })

  it('tells what a run would tell apart: another number, another shape, another moment, a connector, a concept', () => {
    const base: ScenarioChange = { target: { node: 'd' }, set: { takes: 900 } }
    const ground = groundOf({ changes: [base] })
    const others: ScenarioChange[] = [
      { target: { node: 'd' }, set: { takes: 901 } },
      { target: { node: 'e' }, set: { takes: 900 } },
      { target: { node: 'd', diagram: 'inner' }, set: { takes: 900 } },
      { target: { node: 'd' }, set: { takes: 900 }, from: 60 },
      { target: { node: 'd' }, set: { takes: 900 }, until: 60 },
      { target: { edge: 'd' }, set: { takes: 900 } },
      { target: { concept: 'd' }, set: { takes: 900 } },
      { target: { node: 'd' }, set: { takes: 900, workers: 1 } },
    ]
    const all = [ground, ...others.map((change) => groundOf({ changes: [change] }))]
    expect(new Set(all).size).toBe(all.length)
    expect(all.every((one) => one !== '')).toBe(true)
  })

  it('keeps the order of the changes: a later change wins over an earlier one', () => {
    const two: ScenarioChange[] = [
      { target: { node: 'd' }, set: { takes: 1 } },
      { target: { node: 'd' }, set: { takes: 2 } },
    ]
    expect(groundOf({ changes: two })).toBe('[{"set":{"takes":1},"target":{"node":"d"}},{"set":{"takes":2},"target":{"node":"d"}}]')
    expect(groundOf({ changes: [...two].reverse() })).not.toBe(groundOf({ changes: two }))
    // One change more is another ground, and the same list asked twice is the same text.
    expect(groundOf({ changes: [two[0]] })).not.toBe(groundOf({ changes: two }))
    expect(groundOf({ changes: two })).toBe(groundOf({ changes: two }))
  })

  it('is passed on by the folder’s index, and is the one the runtime passes on', async () => {
    expect(waits.groundOf).toBe(groundOf)
  })
})

/**
 * The one shape a what-if changes: what a row of a trail says of its what-if
 * (`TriedRun.at`), with one reading for the runtime's rows and the server's. Tried on graphs the engine reads
 * from documents: a small factory whose agent has a diagram inside, one whose diagram two shapes share, and the
 * example "Review becomes the bottleneck" as it ships.
 */
describe('the one shape a what-if changes (changedShape)', () => {
  /** A source, an agent with a diagram inside (a plan, then the writing) and a review. */
  const small = () => {
    const doc = factoryDoc(
      [
        { id: 'src', role: 'source' },
        { id: 'agent', takes: 20, inside: 'in' },
        { id: 'review', takes: 60 },
      ],
      [
        { id: 'e1', from: 'src', to: 'agent' },
        { id: 'e2', from: 'agent', to: 'review' },
      ],
      { in: { shapes: [{ id: 'plan', takes: 5 }, { id: 'write', takes: 10 }], connectors: [{ id: 'i1', from: 'plan', to: 'write' }] } },
    )
    // The one agent of the drawing is of the catalogue's concept "agent".
    doc.nodes.agent.concept = 'agent'
    return readFactory(doc)
  }
  const whatIf = (...changes: ScenarioChange[]): Pick<WhatIf, 'changes'> => ({ changes })

  it('is the station of the shape every change of the what-if names', () => {
    const graph = small()
    expect(changedShape(whatIf({ target: { node: 'review' }, set: { workers: 6 } }), graph)).toBe('review')
    expect(changedShape(whatIf({ target: { node: 'agent' }, set: { takes: 10 } }), graph)).toBe('agent')
    // Several changes of one shape, each in its own words and for its own hours: still that one shape.
    expect(
      changedShape(
        whatIf(
          { target: { node: 'review' }, set: { workers: 6 }, say: 'Six reviewers' },
          { target: { node: 'review' }, set: { takes: 30 }, from: 3600, say: 'And twice as fast after an hour' },
          { target: { node: 'review' }, set: {} },
        ),
        graph,
      ),
    ).toBe('review')
    // A whole what-if may be handed in: nothing but its changes is read.
    const six: WhatIf = { id: 'six', name: 'Six reviewers', changes: [{ target: { node: 'review' }, set: { workers: 6 } }] }
    expect(changedShape(six, graph)).toBe('review')
  })

  it('is the station as the drawing knows it for a shape inside another shape', () => {
    const graph = small()
    expect([...graph.stations.keys()].sort()).toEqual(['agent', 'agent/plan', 'agent/write', 'review', 'src'])
    expect(changedShape(whatIf({ target: { node: 'plan', diagram: 'in' }, set: { takes: 1 } }), graph)).toBe('agent/plan')
    // The same name with no diagram is a shape of the main diagram, and there is none: no shape.
    expect(changedShape(whatIf({ target: { node: 'plan' }, set: { takes: 1 } }), graph)).toBeUndefined()
    // And a shape of the main diagram is not found in the diagram inside.
    expect(changedShape(whatIf({ target: { node: 'review', diagram: 'in' }, set: { takes: 1 } }), graph)).toBeUndefined()
    // The doorway and a shape inside it are two shapes.
    expect(changedShape(whatIf({ target: { node: 'agent' }, set: { takes: 1 } }, { target: { node: 'plan', diagram: 'in' }, set: { takes: 1 } }), graph)).toBeUndefined()
  })

  it('is none for no what-if and for a what-if that changes nothing', () => {
    const graph = small()
    expect(changedShape(null, graph)).toBeUndefined()
    expect(changedShape(undefined, graph)).toBeUndefined()
    expect(changedShape(whatIf(), graph)).toBeUndefined()
    // A what-if that came through a file that left the list out.
    expect(changedShape({} as Pick<WhatIf, 'changes'>, graph)).toBeUndefined()
    expect(changedShape({ changes: [{ set: {} }] } as unknown as Pick<WhatIf, 'changes'>, graph)).toBeUndefined()
  })

  it('is none for changes of two shapes, in either order', () => {
    const graph = small()
    const a: ScenarioChange = { target: { node: 'agent' }, set: { takes: 10 } }
    const b: ScenarioChange = { target: { node: 'review' }, set: { workers: 6 } }
    expect(changedShape(whatIf(a, b), graph)).toBeUndefined()
    expect(changedShape(whatIf(b, a), graph)).toBeUndefined()
    expect(changedShape(whatIf(b, b, a), graph)).toBeUndefined()
  })

  it('is none where any change is of a connector or of every shape of a concept', () => {
    const graph = small()
    expect(changedShape(whatIf({ target: { edge: 'e2' }, set: {} }), graph)).toBeUndefined()
    // A concept that one shape alone has is still every shape of a concept: the next agent drawn changes with it.
    expect([...graph.stations.values()].filter((station) => station.concept === 'agent').map((station) => station.id)).toEqual(['agent'])
    expect(changedShape(whatIf({ target: { concept: 'agent' }, set: { takes: 10 } }), graph)).toBeUndefined()
    // Beside a change of one shape, before it or after it.
    const one: ScenarioChange = { target: { node: 'review' }, set: { workers: 6 } }
    expect(changedShape(whatIf(one, { target: { edge: 'e2' }, set: {} }), graph)).toBeUndefined()
    expect(changedShape(whatIf({ target: { concept: 'agent' }, set: { takes: 10 } }, one), graph)).toBeUndefined()
  })

  it('is none for a shape that is not in the drawing, alone or beside one that is', () => {
    const graph = small()
    expect(changedShape(whatIf({ target: { node: 'nowhere' }, set: { takes: 10 } }), graph)).toBeUndefined()
    expect(changedShape(whatIf({ target: { node: 'review' }, set: { workers: 6 } }, { target: { node: 'nowhere' }, set: { takes: 10 } }), graph)).toBeUndefined()
    // A drawing with no shapes at all.
    expect(changedShape(whatIf({ target: { node: 'review' }, set: { workers: 6 } }), factory([], []))).toBeUndefined()
  })

  it('is none for a shape of a diagram that several shapes share: it is several stations', () => {
    const shared = factory(
      [
        { id: 'src', role: 'source' },
        { id: 'one', inside: 'in' },
        { id: 'two', inside: 'in' },
      ],
      [
        { id: 'e1', from: 'src', to: 'one' },
        { id: 'e2', from: 'one', to: 'two' },
      ],
      { in: { shapes: [{ id: 'plan', takes: 5 }], connectors: [] } },
    )
    expect([...shared.stations.values()].filter((station) => station.nodeId === 'plan').map((station) => station.id).sort()).toEqual(['one/plan', 'two/plan'])
    expect(changedShape(whatIf({ target: { node: 'plan', diagram: 'in' }, set: { takes: 1 } }), shared)).toBeUndefined()
    // The two doorways are each one station.
    expect(changedShape(whatIf({ target: { node: 'two' }, set: { takes: 1 } }), shared)).toBe('two')
  })

  it('names the shape of each what-if of "Review becomes the bottleneck" as it ships', () => {
    const doc = loadSample('review-bottleneck', CLASSIC_THEME)
    if (!doc) throw new Error('The example did not load')
    const graph = readFactory(doc)
    const busyWeek = factoryOf(doc).scenarios.find((one) => one.name === 'One pull request in a busy week')
    if (!busyWeek) throw new Error('The example has no busy week')
    const named = (busyWeek.whatIfs ?? []).map((one) => {
      const at = changedShape(one, graph)
      return [one.name, at === undefined ? null : (graph.stations.get(at)?.label ?? at)]
    })
    expect(named).toEqual([
      ['Six reviewers', 'Reviewers'],
      ['Reviewer agents take the routine ones', 'Risk router'],
      ['Two agents at once', 'Coding agents'],
      ['Nothing goes to people first', 'Risk router'],
    ])
    // Two of them together change two shapes.
    const [six, , two] = busyWeek.whatIfs ?? []
    expect(changedShape({ changes: [...six.changes, ...two.changes] }, graph)).toBeUndefined()
  })

  it('is passed on by the folder’s index', () => {
    expect(waits.changedShape).toBe(changedShape)
  })
})
