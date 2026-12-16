import { beforeEach, describe, expect, it } from 'vitest'
import { flattenToRoot } from '../model/diagrams'
import { createWhatIf } from '../model/factory'
import type { ArchDocument, EdgeRef, NodeRef, RunSummary, RunTotals, ScenarioChange, WhatIf } from '../model/types'
import { KEPT_RUNS_LIMIT, useDoc } from './docStore'

const s = () => useDoc.getState()
const scenarios = () => s().doc.factory?.scenarios ?? []

/** A line of three shapes, a → b → c, and the ids of everything in it. */
function line() {
  const layerId = s().doc.layers[0].id
  const a = s().addNode({ layerId, label: 'A', x: 0, z: 0 })
  const b = s().addNode({ layerId, label: 'B', x: 300, z: 0 })
  const c = s().addNode({ layerId, label: 'C', x: 600, z: 0 })
  const ab = s().addEdge({ source: a, target: b }) as string
  const bc = s().addEdge({ source: b, target: c }) as string
  return { a, b, c, ab, bc }
}

const TOTALS: RunTotals = {
  started: 1,
  done: 1,
  failed: 0,
  dropped: 0,
  open: 0,
  leadTime: { typical: 60, slow: 60 },
  time: { working: 60, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 },
  escaped: 0,
  cost: 1,
  tokens: 1000,
  costPerDone: 1,
  peopleTime: 0,
  touches: 0,
  laps: 0,
  bottleneck: null,
}

const summary = (id: string): RunSummary => ({
  id,
  name: id,
  scenarioId: 'builtin:day',
  scenarioName: 'A working day',
  keptAt: '2026-11-23T01:00:00.000Z',
  seed: 1,
  asDrawn: false,
  basis: 'x',
  totals: TOTALS,
  stations: {},
  checks: [],
  version: 2,
  part: 'load',
})

beforeEach(() => {
  s().newDocument('Test')
})

describe('run properties of shapes and connectors', () => {
  it('merges a patch field by field and keeps nothing that is back at its default', () => {
    const { a, ab } = line()
    expect(s().doc.nodes[a].factory).toBeUndefined()
    s().updateNode(a, { factory: { workers: 6, takes: 300 } })
    s().updateNode(a, { factory: { takes: 600, outcomes: { passed: 0.8, failed: 0.2 } } })
    expect(s().doc.nodes[a].factory).toEqual({ workers: 6, takes: 600, outcomes: { passed: 0.8, failed: 0.2 } })
    // A map is replaced whole, never merged.
    s().updateNode(a, { factory: { outcomes: { approved: 1 } } })
    expect(s().doc.nodes[a].factory?.outcomes).toEqual({ approved: 1 })
    // A field given as undefined goes back to its default; a bag with nothing in it is not kept.
    s().updateNode(a, { factory: { workers: undefined, takes: undefined, outcomes: undefined } })
    expect(s().doc.nodes[a].factory).toBeUndefined()
    expect('factory' in s().doc.nodes[a]).toBe(false)

    s().updateEdge(ab, { factory: { role: 'call', times: 8 } })
    expect(s().doc.edges[ab].factory).toEqual({ role: 'call', times: 8 })
    s().updateEdge(ab, { factory: { role: undefined, times: undefined } })
    expect('factory' in s().doc.edges[ab]).toBe(false)
  })

  it('is one undo step like any other edit', () => {
    const { a } = line()
    const before = s().past.length
    s().updateNode(a, { factory: { workers: 2 } })
    expect(s().past.length).toBe(before + 1)
    s().undo()
    expect(s().doc.nodes[a].factory).toBeUndefined()
  })
})

describe('scenarios', () => {
  it('a document has no factory part until something is put in it', () => {
    line()
    expect(s().doc.factory).toBeUndefined()
    const id = s().addScenario({ name: 'Ticket to pull request' })
    expect(scenarios().map((x) => x.id)).toEqual([id])
    expect(s().doc.factory).toMatchObject({ kinds: [], kept: [], office: { from: 9, to: 17, weekends: false } })
    expect(scenarios()[0]).toMatchObject({ name: 'Ticket to pull request', load: 'one', steps: [], starts: [], changes: [], expects: [] })
  })

  it('adds at an index, moves, updates by fields and by a recipe, removes; each is one undo step', () => {
    const first = s().addScenario({ name: 'First' })
    const second = s().addScenario({ name: 'Second' })
    const zero = s().addScenario({ name: 'Zero' }, 0)
    expect(scenarios().map((x) => x.name)).toEqual(['Zero', 'First', 'Second'])
    s().moveScenario(zero, 2)
    expect(scenarios().map((x) => x.name)).toEqual(['First', 'Second', 'Zero'])
    s().moveScenario(zero, 99)
    expect(scenarios().map((x) => x.name)).toEqual(['First', 'Second', 'Zero'])

    const before = s().past.length
    s().updateScenario(first, { name: 'Renamed', load: 'stream' })
    s().updateScenario(first, (draft) => {
      draft.steps.push({ id: 'st1', hops: [], say: 'Nothing moves yet.' })
      // An id is for good.
      ;(draft as { id: string }).id = 'other'
    })
    expect(s().past.length).toBe(before + 2)
    expect(scenarios()[0]).toMatchObject({ id: first, name: 'Renamed', load: 'stream' })
    expect(scenarios()[0].steps).toHaveLength(1)
    s().undo()
    expect(scenarios()[0].steps).toHaveLength(0)

    s().removeScenario(second)
    expect(scenarios().map((x) => x.name)).toEqual(['Renamed', 'Zero'])
    s().undo()
    expect(scenarios().map((x) => x.name)).toEqual(['Renamed', 'Second', 'Zero'])
    // Nothing happens, and no undo step is made, for a scenario that is not there.
    const steps = s().past.length
    s().updateScenario('nope', { name: 'x' })
    s().removeScenario('nope')
    s().moveScenario('nope', 0)
    expect(s().past.length).toBe(steps)
  })

  it('duplicates a scenario of the document after the original, and a built-in one into the document', () => {
    const id = s().addScenario({ name: 'Story', steps: [{ id: 'st1', hops: [], say: 'One.' }] })
    s().addScenario({ name: 'Last' })
    const copy = s().duplicateScenario(id) as string
    expect(scenarios().map((x) => x.name)).toEqual(['Story', 'Story copy', 'Last'])
    expect(copy).not.toBe(id)
    expect(scenarios()[1].steps[0].say).toBe('One.')
    expect(scenarios()[1].steps[0].id).not.toBe('st1')
    const again = s().duplicateScenario(id) as string
    expect(scenarios().find((x) => x.id === again)?.name).toBe('Story copy 2')

    const day = s().duplicateScenario('builtin:day') as string
    const made = scenarios().find((x) => x.id === day)
    expect(made).toMatchObject({ name: 'A working day', load: 'stream' })
    expect(day.startsWith('builtin:')).toBe(false)
    expect(scenarios()[scenarios().length - 1].id).toBe(day)
    expect(s().duplicateScenario('nope')).toBeNull()
  })

  it('what is deleted from the drawing goes out of the scenarios in the same undo step', () => {
    const { a, b, ab, bc } = line()
    const id = s().addScenario({
      name: 'Told',
      starts: [{ at: { node: a }, when: 0 }],
      steps: [
        { id: 'st1', hops: [{ edge: ab }], say: 'A hands it to B.' },
        { id: 'st2', hops: [{ edge: bc }], say: 'B hands it to C.', at: { node: b } },
      ],
      changes: [
        { target: { node: b }, set: { workers: 3 } },
        { target: { edge: bc }, set: { share: 0.5 } },
        { target: { concept: 'reviewer' }, set: { workers: 6 } },
      ],
      expects: [{ measure: 'waiting', at: { node: b }, is: 'under', value: 60 }],
    })
    const before = s().past.length
    // Removing B takes both of its connectors with it.
    s().removeNodes([b])
    expect(s().past.length).toBe(before + 1)
    const told = scenarios().find((x) => x.id === id)!
    expect(told.starts).toHaveLength(1)
    // A step that loses its last hop keeps its caption: words a person wrote are never deleted behind their back.
    expect(told.steps).toEqual([
      { id: 'st1', hops: [], say: 'A hands it to B.' },
      { id: 'st2', hops: [], say: 'B hands it to C.' },
    ])
    expect(told.changes).toEqual([{ target: { concept: 'reviewer' }, set: { workers: 6 } }])
    expect(told.expects).toEqual([])
    s().undo()
    const back = scenarios().find((x) => x.id === id)!
    expect(back.steps[0].hops).toEqual([{ edge: ab }])
    expect(back.changes).toHaveLength(3)
    expect(back.expects).toHaveLength(1)
    // Moving a shape leaves the scenarios, the very same objects, alone.
    const kept = s().doc.factory
    s().updateNode(a, { position: { x: 40 } })
    expect(s().doc.factory).toBe(kept)
  })

  it('opening the diagram inside a shape is not a deletion', () => {
    const { a, ab } = line()
    s().addScenario({ name: 'Told', steps: [{ id: 'st1', hops: [{ edge: ab }], say: 'Goes on.' }] })
    s().createSubDiagram(a)
    expect(s().enterDiagram(a)).toBe(true)
    // The stage now holds another diagram: none of the main diagram's connectors are on it.
    expect(s().doc.edges[ab]).toBeUndefined()
    const inner = s().addNode({ layerId: s().doc.layers[0].id, label: 'Inside' })
    s().removeNodes([inner])
    expect(scenarios()[0].steps[0].hops).toEqual([{ edge: ab }])
    s().exitDiagram()
    expect(scenarios()[0].steps[0].hops).toEqual([{ edge: ab }])
  })
})

describe('what-ifs, and what undo does with them (docs/design/ai-factory-spec.md, 3.4)', () => {
  const whatIfs = (id: string) => scenarios().find((x) => x.id === id)?.whatIfs

  it('setWhatIf adds one, and replaces the one with that id; each is one undo step, and redo brings it back', () => {
    const { b } = line()
    const id = s().addScenario({ name: 'Told' })
    const first = createWhatIf({ name: 'A second reviewer', changes: [{ target: { node: b }, set: { workers: 2 } }] })
    const second = createWhatIf({ name: 'A slower model', changes: [{ target: { node: b }, set: { takes: 600 } }] })
    const before = s().past.length
    s().setWhatIf(id, first)
    s().setWhatIf(id, second)
    expect(s().past.length).toBe(before + 2)
    expect(whatIfs(id)).toEqual([first, second])
    const changed: WhatIf = { ...first, changes: [{ target: { node: b }, set: { workers: 3 } }] }
    s().setWhatIf(id, changed)
    expect(s().past.length).toBe(before + 3)
    expect(whatIfs(id)).toEqual([changed, second])
    s().undo()
    expect(whatIfs(id)).toEqual([first, second])
    s().undo()
    expect(whatIfs(id)).toEqual([first])
    s().undo()
    expect(whatIfs(id)).toBeUndefined()
    s().redo()
    expect(whatIfs(id)).toEqual([first])
    s().redo()
    s().redo()
    expect(whatIfs(id)).toEqual([changed, second])
    expect(s().future).toHaveLength(0)
  })

  it('removeWhatIf is one undo step, and redo takes it away again', () => {
    const { b } = line()
    const id = s().addScenario({ name: 'Told' })
    const whatIf = createWhatIf({ name: 'A second reviewer', changes: [{ target: { node: b }, set: { workers: 2 } }] })
    s().setWhatIf(id, whatIf)
    const before = s().past.length
    s().removeWhatIf(id, whatIf.id)
    expect(s().past.length).toBe(before + 1)
    expect(whatIfs(id)).toBeUndefined()
    s().undo()
    expect(whatIfs(id)).toEqual([whatIf])
    s().redo()
    expect(whatIfs(id)).toBeUndefined()
  })

  it('a held arrow on a what-if’s number is one step, however many values it passed', () => {
    const { b } = line()
    const id = s().addScenario({ name: 'Told' })
    const whatIf = createWhatIf({ name: 'More reviewers', changes: [{ target: { node: b }, set: { workers: 2 } }] })
    s().setWhatIf(id, whatIf)
    const before = s().past.length
    s().begin()
    for (const workers of [3, 4, 5, 6]) s().setWhatIf(id, { ...whatIf, changes: [{ target: { node: b }, set: { workers } }] })
    // The stage follows the number while the key is held…
    expect(whatIfs(id)?.[0].changes[0].set).toEqual({ workers: 6 })
    expect(s().past.length).toBe(before)
    s().commit()
    // …and letting go makes the one step.
    expect(s().past.length).toBe(before + 1)
    s().undo()
    expect(whatIfs(id)).toEqual([whatIf])
    s().redo()
    expect(whatIfs(id)?.[0].changes[0].set).toEqual({ workers: 6 })
    // A gesture that is given up leaves no step and the what-if as it was.
    s().undo()
    s().begin()
    s().setWhatIf(id, { ...whatIf, changes: [{ target: { node: b }, set: { workers: 9 } }] })
    s().cancel()
    expect(whatIfs(id)).toEqual([whatIf])
    expect(s().past.length).toBe(before)
  })

  /** A line with a diagram inside B (two shapes and a connector), seen from the main diagram. */
  function lineWithInside() {
    const ids = line()
    s().updateNode(ids.a, { concept: 'agent' })
    const inside = s().createSubDiagram(ids.b) as string
    s().enterDiagram(ids.b)
    const layerId = s().doc.layers[0].id
    const x = s().addNode({ layerId, label: 'X', concept: 'agent' })
    const y = s().addNode({ layerId, label: 'Y' })
    const xy = s().addEdge({ source: x, target: y }) as string
    s().exitDiagram()
    return { ...ids, inside, x, y, xy }
  }
  /** The run properties of a shape or a connector of the diagram inside, wherever the document keeps that diagram. */
  const innerFactory = (inside: string, kind: 'nodes' | 'edges', id: string) =>
    (s().doc.openDiagramId === inside ? s().doc : s().doc.diagrams![inside])[kind][id].factory

  it('adoptWhatIf writes every change into what it names, in every diagram, removes the what-if, and is ONE undo step', () => {
    const { a, b, c, bc, inside, x, y, xy } = lineWithInside()
    const id = s().addScenario({ name: 'Told' })
    const other = createWhatIf({ name: 'Another', changes: [{ target: { node: c }, set: { takes: 5 } }] })
    const whatIf = createWhatIf({
      name: 'Everything at once',
      changes: [
        { target: { node: b }, set: { workers: 2 } },
        { target: { edge: bc }, set: { share: 30 } },
        { target: { node: y, diagram: inside }, set: { takes: 90 } },
        { target: { edge: xy, diagram: inside }, set: { share: 70 } },
        { target: { concept: 'agent' }, set: { workers: 4 } },
      ],
    })
    s().setWhatIf(id, other)
    s().setWhatIf(id, whatIf)
    const drawn = s().doc
    const before = s().past.length

    s().adoptWhatIf(id, whatIf.id)
    expect(s().past.length).toBe(before + 1)
    expect(s().doc.nodes[b].factory).toEqual({ workers: 2 })
    expect(s().doc.edges[bc].factory).toEqual({ share: 30 })
    // Inside the shape too: one shape and one connector by name, and the agent in there by its concept.
    expect(innerFactory(inside, 'nodes', y)).toEqual({ takes: 90 })
    expect(innerFactory(inside, 'edges', xy)).toEqual({ share: 70 })
    expect(innerFactory(inside, 'nodes', x)).toEqual({ workers: 4 })
    expect(s().doc.nodes[a].factory).toEqual({ workers: 4 })
    expect(s().doc.nodes[c].factory).toBeUndefined()
    expect(whatIfs(id)).toEqual([other])

    s().undo()
    // The what-if is back in its place and every shape is as it was, inside shapes too: the very document.
    expect(s().doc).toBe(drawn)
    expect(whatIfs(id)).toEqual([other, whatIf])
    expect(innerFactory(inside, 'nodes', y)).toBeUndefined()
    expect(s().past.length).toBe(before)
    s().redo()
    expect(innerFactory(inside, 'nodes', y)).toEqual({ takes: 90 })
    expect(whatIfs(id)).toEqual([other])
  })

  it('adopts the same way while the diagram inside is the one on the stage', () => {
    const { a, b, inside, x, y } = lineWithInside()
    const id = s().addScenario({ name: 'Told' })
    const whatIf = createWhatIf({
      name: 'From inside',
      changes: [
        { target: { node: b }, set: { workers: 2 } },
        { target: { node: y, diagram: inside }, set: { takes: 90 } },
        { target: { concept: 'agent' }, set: { workers: 4 } },
      ],
    })
    s().setWhatIf(id, whatIf)
    s().enterDiagram(b)
    const before = s().past.length
    s().adoptWhatIf(id, whatIf.id)
    expect(s().past.length).toBe(before + 1)
    expect(s().doc.nodes[y].factory).toEqual({ takes: 90 })
    expect(s().doc.nodes[x].factory).toEqual({ workers: 4 })
    s().exitDiagram()
    expect(s().doc.nodes[b].factory).toEqual({ workers: 2 })
    expect(s().doc.nodes[a].factory).toEqual({ workers: 4 })
    expect(whatIfs(id)).toBeUndefined()
  })

  it('a shape or a connector that is removed leaves every what-if and every step’s `shows` in the same edit, and undo brings all of it back', () => {
    const { a, b, c, ab, bc } = line()
    const id = s().addScenario({
      name: 'Part by part',
      steps: [
        { id: 'st1', hops: [], say: 'The agents.', shows: [{ node: a }, { node: b }] },
        { id: 'st2', hops: [], say: 'Where it ends.', shows: [{ node: c }] },
      ],
    })
    const other = s().addScenario({ name: 'Another', steps: [{ id: 'st3', hops: [], say: 'All of it.', shows: [{ node: b }, { node: c }] }] })
    const shape = createWhatIf({
      name: 'About the shapes',
      changes: [
        { target: { node: b }, set: { workers: 2 } },
        { target: { node: c }, set: { takes: 60 } },
      ],
    })
    const connector = createWhatIf({ name: 'About a connector', changes: [{ target: { edge: ab }, set: { share: 30 } }] })
    s().setWhatIf(id, shape)
    s().setWhatIf(id, connector)
    s().setWhatIf(other, createWhatIf({ name: 'Elsewhere', changes: [{ target: { edge: bc }, set: { share: 60 } }] }))
    const whole = s().doc.factory
    const before = s().past.length

    // A connector alone: only the what-if that names it loses a change. It keeps its name.
    s().removeEdges([ab])
    expect(s().past.length).toBe(before + 1)
    expect(whatIfs(id)).toEqual([shape, { ...connector, changes: [] }])
    expect(scenarios().find((x) => x.id === id)?.steps[0].shows).toEqual([{ node: a }, { node: b }])
    s().undo()
    expect(s().doc.factory).toBe(whole)

    // A shape, which takes its connectors with it: out of both scenarios' what-ifs and out of every step's `shows`.
    s().removeNodes([b])
    expect(s().past.length).toBe(before + 1)
    expect(whatIfs(id)).toEqual([
      { ...shape, changes: [{ target: { node: c }, set: { takes: 60 } }] },
      { ...connector, changes: [] },
    ])
    expect(whatIfs(other)?.[0].changes).toEqual([])
    expect(scenarios().find((x) => x.id === id)?.steps.map((step) => step.shows)).toEqual([[{ node: a }], [{ node: c }]])
    expect(scenarios().find((x) => x.id === other)?.steps[0].shows).toEqual([{ node: c }])
    // A step that loses the last shape it shows has no list any more; its caption stays.
    s().removeNodes([c])
    expect(scenarios().find((x) => x.id === id)?.steps[1]).toEqual({ id: 'st2', hops: [], say: 'Where it ends.' })
    s().undo()
    s().undo()
    expect(s().doc.factory).toBe(whole)
    expect(s().doc.nodes[b]).toBeDefined()
    expect(s().doc.edges[ab]).toBeDefined()
  })

  it('a diagram that no shape opens any more takes what was inside out of every what-if and `shows`', () => {
    const { b, c, inside, y, xy } = lineWithInside()
    const whatIf = createWhatIf({
      name: 'Inside and outside',
      changes: [
        { target: { node: y, diagram: inside }, set: { takes: 90 } },
        { target: { edge: xy, diagram: inside }, set: { share: 70 } },
        { target: { node: c }, set: { workers: 2 } },
      ],
    })
    const id = s().addScenario({
      name: 'Told',
      steps: [{ id: 'st1', hops: [], say: 'Inside.', shows: [{ node: y, diagram: inside }, { node: c }] }],
      whatIfs: [whatIf],
    })
    // A scenario that is added with what-ifs keeps them (the second check of the model found them dropped).
    expect(whatIfs(id)).toEqual([whatIf])
    const whole = s().doc.factory
    // B is turned back into a plain shape: the diagram inside it goes, since nothing else opens it.
    s().linkSubDiagram([b], null)
    expect(s().doc.diagrams?.[inside]).toBeUndefined()
    expect(whatIfs(id)?.[0].changes).toEqual([{ target: { node: c }, set: { workers: 2 } }])
    expect(scenarios().find((x) => x.id === id)?.steps[0].shows).toEqual([{ node: c }])
    s().undo()
    expect(s().doc.factory).toBe(whole)
    expect(s().doc.diagrams?.[inside]).toBeDefined()
  })

  /** A scenario that names the inside of B (a hop, a caption's place, `shows`, a what-if's changes) and C outside. */
  function toldInside(ids: { c: string; inside: string; y: string; xy: string }) {
    const { c, inside, y, xy } = ids
    const whatIf = createWhatIf({
      name: 'Inside and outside',
      changes: [
        { target: { node: y, diagram: inside }, set: { takes: 90 } },
        { target: { edge: xy, diagram: inside }, set: { share: 70 } },
        { target: { node: c }, set: { workers: 2 } },
      ],
    })
    const id = s().addScenario({
      name: 'Told',
      steps: [
        { id: 'st1', hops: [{ edge: xy, diagram: inside }], say: 'Inside.', shows: [{ node: y, diagram: inside }, { node: c }] },
        { id: 'st2', hops: [], say: 'Here.', at: { node: y, diagram: inside } },
      ],
      whatIfs: [whatIf],
    })
    return { id, whatIf }
  }
  /** What the scenario still says of the inside of B, as text. */
  const saysOfInside = (id: string, inside: string) => {
    const scenario = scenarios().find((x) => x.id === id)
    const said = JSON.stringify([scenario?.steps, scenario?.whatIfs])
    return said.includes(`"diagram":"${inside}"`)
  }

  it('a shape that opens a diagram is deleted: what was said of its inside goes in the same edit, and one undo brings it back', () => {
    const ids = lineWithInside()
    const { b, c, inside } = ids
    const { id, whatIf } = toldInside(ids)
    const whole = s().doc.factory
    const before = s().past.length
    // What Delete, Cut and the quick action call. The document keeps the diagram (B pasted back opens it again).
    s().removeNodes([b])
    expect(s().past.length).toBe(before + 1)
    expect(s().doc.diagrams?.[inside]).toBeDefined()
    expect(saysOfInside(id, inside)).toBe(false)
    expect(whatIfs(id)).toEqual([{ ...whatIf, changes: [{ target: { node: c }, set: { workers: 2 } }] }])
    expect(scenarios().find((x) => x.id === id)?.steps).toEqual([
      { id: 'st1', hops: [], say: 'Inside.', shows: [{ node: c }] },
      { id: 'st2', hops: [], say: 'Here.' },
    ])
    s().undo()
    expect(s().doc.factory).toBe(whole)
    expect(s().doc.nodes[b].explodesTo).toBe(inside)
    s().redo()
    expect(saysOfInside(id, inside)).toBe(false)
    s().undo()

    // The layer it stands on is deleted with it: the same.
    const upper = s().addLayer({ name: 'Upper' })
    s().moveNodesToLayer([b], upper)
    const moved = s().doc.factory
    s().removeLayer(upper)
    expect(s().doc.nodes[b]).toBeUndefined()
    expect(saysOfInside(id, inside)).toBe(false)
    s().undo()
    expect(s().doc.factory).toBe(moved)
  })

  it('while another shape still opens the diagram nothing said of its inside goes; with the last one it does, further in too', () => {
    const ids = lineWithInside()
    const { a, b, c, inside, y } = ids
    // A opens the same diagram as B, and Y inside opens a diagram of its own.
    s().linkSubDiagram([a], inside)
    s().enterDiagram(b)
    const deeper = s().createSubDiagram(y) as string
    s().enterDiagram(y)
    const z = s().addNode({ layerId: s().doc.layers[0].id, label: 'Z' })
    s().exitDiagram()
    s().exitDiagram()
    const { id } = toldInside(ids)
    s().setWhatIf(id, createWhatIf({ name: 'Further in', changes: [{ target: { node: z, diagram: deeper }, set: { takes: 5 } }] }))
    const whole = s().doc.factory

    s().removeNodes([b])
    expect(s().doc.factory).toBe(whole)
    s().removeNodes([a])
    expect(saysOfInside(id, inside)).toBe(false)
    expect(saysOfInside(id, deeper)).toBe(false)
    expect(whatIfs(id)?.map((one) => one.changes)).toEqual([[{ target: { node: c }, set: { workers: 2 } }], []])
    s().undo()
    expect(s().doc.factory).toBe(whole)
  })

  it('deleting a shape inside the open diagram leaves alone what is said of the diagrams underneath', () => {
    const ids = lineWithInside()
    const { b, c, inside, x } = ids
    const { id, whatIf } = toldInside(ids)
    s().enterDiagram(b)
    // X is inside B, the diagram on the stage; it opens nothing. B's diagram is open and so still reached.
    s().removeNodes([x])
    expect(whatIfs(id)).toEqual([{ ...whatIf, changes: [whatIf.changes[0], { target: { node: c }, set: { workers: 2 } }] }])
    expect(saysOfInside(id, inside)).toBe(true)
    s().exitDiagram()
  })

  it('whatever the store’s own edits remove, and through undo and redo, no scenario names what cannot be reached: the document another tab is sent is clean', () => {
    const ids = lineWithInside()
    const { a, b, c, ab, x } = ids
    const { id } = toldInside(ids)
    s().setWhatIf(id, createWhatIf({ name: 'Outside', changes: [{ target: { node: a }, set: { workers: 2 } }, { target: { edge: ab }, set: { share: 10 } }] }))
    s().updateScenario(id, { starts: [{ at: { node: a }, when: 0 }], changes: [{ target: { node: x, diagram: ids.inside }, set: { takes: 5 } }] })
    /** Every reference of every scenario to a shape or a connector that no way from the main diagram leads to. */
    const unreached = (): string[] => {
      const doc = flattenToRoot(s().doc)
      type Content = Pick<ArchDocument, 'nodes' | 'edges'>
      const reached = new Map<string | null, Content>([[null, doc]])
      const walk = (content: Content): void => {
        for (const node of Object.values(content.nodes)) {
          const sub = node.explodesTo ? doc.diagrams?.[node.explodesTo] : undefined
          if (!sub || reached.has(sub.id)) continue
          reached.set(sub.id, sub)
          walk(sub)
        }
      }
      walk(doc)
      const missing: string[] = []
      const shape = (ref: NodeRef | undefined): void => {
        if (ref && !reached.get(ref.diagram ?? null)?.nodes[ref.node]) missing.push(JSON.stringify(ref))
      }
      const connector = (ref: EdgeRef): void => {
        if (!reached.get(ref.diagram ?? null)?.edges[ref.edge]) missing.push(JSON.stringify(ref))
      }
      const target = (change: ScenarioChange): void => {
        if ('node' in change.target) shape(change.target)
        else if ('edge' in change.target) connector(change.target)
      }
      for (const scenario of scenarios()) {
        scenario.starts.forEach((start) => shape(start.at))
        scenario.changes.forEach(target)
        for (const whatIf of scenario.whatIfs ?? []) whatIf.changes.forEach(target)
        for (const step of scenario.steps) {
          step.hops.forEach((hop) => connector({ edge: hop.edge, diagram: hop.diagram }))
          shape(step.at)
          for (const ref of step.shows ?? []) shape(ref)
        }
      }
      return missing
    }
    expect(unreached()).toEqual([])
    const edits: Array<() => void> = [
      () => s().removeEdges([ab]),
      () => {
        s().enterDiagram(b)
        s().removeNodes([x])
        s().exitDiagram()
      },
      () => s().removeNodes([a]),
      () => s().removeNodes([b]),
      () => s().removeNodes([c]),
    ]
    const before = s().past.length
    for (const edit of edits) {
      edit()
      expect(unreached()).toEqual([])
    }
    expect(s().past.length).toBe(before + edits.length)
    for (let i = 0; i < edits.length; i++) {
      s().undo()
      expect(unreached()).toEqual([])
    }
    for (let i = 0; i < edits.length; i++) {
      s().redo()
      expect(unreached()).toEqual([])
    }
    // What is left names nothing of the drawing: the words a person wrote stay.
    expect(scenarios().find((one) => one.id === id)?.steps.map((step) => step.say)).toEqual(['Inside.', 'Here.'])
  })

  it('no what-if names a shape that is gone after an undo takes the shape away', () => {
    const { a } = line()
    const id = s().addScenario({ name: 'Told' })
    const added = s().addNode({ layerId: s().doc.layers[0].id, label: 'Added' })
    // The what-if is made after the shape: undoing back past the shape undoes the what-if's change first.
    s().setWhatIf(id, createWhatIf({ name: 'Two', changes: [{ target: { node: added }, set: { workers: 2 } }, { target: { node: a }, set: { workers: 3 } }] }))
    s().undo()
    s().undo()
    expect(s().doc.nodes[added]).toBeUndefined()
    const named = scenarios().flatMap((x) => x.whatIfs ?? []).flatMap((w) => w.changes).map((change) => change.target)
    expect(named.every((target) => !('node' in target) || s().doc.nodes[target.node])).toBe(true)
  })
})

describe('kinds of work, office hours, kept runs', () => {
  it('adds a kind, replaces it by id, and removing it puts what named it back to the default', () => {
    const { a, ab, bc } = line()
    s().setWorkKind({ id: 'tax-form', name: 'tax form', color: '#ffe58a', glyph: 'file-text' })
    s().setWorkKind({ id: 'tax-form', name: 'tax return', color: '#ffe58a', glyph: 'file-text' })
    expect(s().doc.factory?.kinds).toEqual([{ id: 'tax-form', name: 'tax return', color: '#ffe58a', glyph: 'file-text' }])
    s().updateEdge(ab, { factory: { carries: 'tax-form', share: 0.5 } })
    // A connector that takes only tax forms would take no work at all once there is no such kind.
    s().updateEdge(bc, { factory: { only: 'tax-form' } })
    s().updateNode(a, { factory: { makes: 'tax-form' } })
    const scenario = s().addScenario({
      starts: [{ at: { node: a }, when: 0, kind: 'tax-form' }],
      changes: [
        { target: { node: a }, set: { makes: 'tax-form', workers: 2 } },
        { target: { edge: ab }, set: { carries: 'tax-form' } },
        { target: { edge: bc }, set: { only: 'tax-form', share: 40 } },
      ],
    })
    const whatIf = createWhatIf({
      name: 'Everything is a tax form',
      changes: [
        { target: { node: a }, set: { makes: 'tax-form', takes: 30 } },
        { target: { edge: ab }, set: { carries: 'tax-form' } },
        { target: { edge: bc }, set: { only: 'tax-form' } },
        { target: { node: a }, set: { makes: 'task' } },
        { target: { edge: bc }, set: { only: 'task' } },
      ],
    })
    const onlyThat = createWhatIf({ name: 'Only tax forms go on', changes: [{ target: { edge: bc }, set: { only: 'tax-form' } }] })
    s().setWhatIf(scenario, whatIf)
    s().setWhatIf(scenario, onlyThat)
    const before = s().past.length
    s().removeWorkKind('tax-form')
    expect(s().past.length).toBe(before + 1)
    expect(s().doc.factory?.kinds).toEqual([])
    // A change no longer sets the kind, and one that set nothing else is taken out.
    expect(scenarios().find((x) => x.id === scenario)?.changes).toEqual([
      { target: { node: a }, set: { workers: 2 } },
      { target: { edge: bc }, set: { share: 40 } },
    ])
    // A what-if's changes too: a kind that is gone is set by nothing, and another kind is left alone. A what-if
    // that loses its last change stays, under its name.
    expect(scenarios().find((x) => x.id === scenario)?.whatIfs).toEqual([
      {
        ...whatIf,
        changes: [
          { target: { node: a }, set: { takes: 30 } },
          { target: { node: a }, set: { makes: 'task' } },
          { target: { edge: bc }, set: { only: 'task' } },
        ],
      },
      { ...onlyThat, changes: [] },
    ])
    expect(s().doc.edges[ab].factory).toEqual({ share: 0.5 })
    expect(s().doc.edges[bc].factory).toBeUndefined()
    expect(s().doc.nodes[a].factory).toBeUndefined()
    expect(scenarios().find((x) => x.id === scenario)?.starts).toEqual([{ at: { node: a }, when: 0 }])
    // Nothing in the document names the kind any more.
    expect(JSON.stringify(s().doc)).not.toContain('tax-form')
    s().undo()
    expect(s().doc.edges[ab].factory).toEqual({ carries: 'tax-form', share: 0.5 })
    expect(s().doc.edges[bc].factory).toEqual({ only: 'tax-form' })
    expect(scenarios().find((x) => x.id === scenario)?.whatIfs).toEqual([whatIf, onlyThat])
  })

  it('removing a kind inside a shape’s diagram too, and a change that was empty before stays as it was', () => {
    const { a, b, ab } = line()
    s().setWorkKind({ id: 'tax-form', name: 'tax form', color: '#ffe58a', glyph: 'file-text' })
    s().createSubDiagram(b)
    s().enterDiagram(b)
    const layerId = s().doc.layers[0].id
    const x = s().addNode({ layerId, label: 'X' })
    const y = s().addNode({ layerId, label: 'Y' })
    const xy = s().addEdge({ source: x, target: y }) as string
    s().updateEdge(xy, { factory: { only: 'tax-form' } })
    s().exitDiagram()
    const scenario = s().addScenario({ changes: [{ target: { node: a }, set: {} }, { target: { edge: ab }, set: { only: 'tax-form' } }] })
    s().removeWorkKind('tax-form')
    expect(scenarios().find((one) => one.id === scenario)?.changes).toEqual([{ target: { node: a }, set: {} }])
    s().enterDiagram(b)
    expect(s().doc.edges[xy].factory).toBeUndefined()
    s().exitDiagram()
  })

  it('sets the office hours', () => {
    s().updateFactory({ office: { from: 8, to: 18, weekends: true } })
    expect(s().doc.factory?.office).toEqual({ from: 8, to: 18, weekends: true })
  })

  it('keeps runs without making undo steps, the newest twenty', () => {
    const before = s().past.length
    for (let i = 0; i < KEPT_RUNS_LIMIT + 3; i++) s().keepRun(summary(`r${i}`))
    expect(s().past.length).toBe(before)
    const kept = s().doc.factory?.kept ?? []
    expect(kept).toHaveLength(KEPT_RUNS_LIMIT)
    expect(kept[0].id).toBe('r3')
    expect(kept[kept.length - 1].id).toBe(`r${KEPT_RUNS_LIMIT + 2}`)
    // Keeping a run again replaces it; it does not appear twice.
    s().keepRun({ ...summary('r5'), name: 'Again' })
    expect((s().doc.factory?.kept ?? []).filter((run) => run.id === 'r5')).toHaveLength(1)
    s().removeKeptRun('r5')
    expect((s().doc.factory?.kept ?? []).some((run) => run.id === 'r5')).toBe(false)
    expect(s().past.length).toBe(before)
  })

  it('a gesture in which a run was kept and nothing else differs is one step, and the run stays kept', () => {
    const { a } = line()
    const [steps, x] = [s().past.length, s().doc.nodes[a].position.x]
    s().begin()
    s().updateNode(a, { position: { x: x + 40 } })
    s().keepRun(summary('in mid drag'))
    s().updateNode(a, { position: { x } })
    s().commit()
    expect(s().past.length).toBe(steps + 1)
    expect((s().doc.factory?.kept ?? []).map((run) => run.id)).toEqual(['in mid drag'])
  })

  it('undo and redo do not take a kept run away or bring one back', () => {
    const { a } = line()
    s().updateNode(a, { factory: { workers: 2 } })
    s().keepRun(summary('baseline'))
    const names = () => (s().doc.factory?.kept ?? []).map((run) => run.id)
    // The design change is taken back; what was seen stays.
    s().undo()
    expect(s().doc.nodes[a].factory).toBeUndefined()
    expect(names()).toEqual(['baseline'])
    s().keepRun(summary('after the undo'))
    s().redo()
    expect(s().doc.nodes[a].factory).toEqual({ workers: 2 })
    expect(names()).toEqual(['baseline', 'after the undo'])
    s().removeKeptRun('baseline')
    s().undo()
    expect(names()).toEqual(['after the undo'])
  })
})
