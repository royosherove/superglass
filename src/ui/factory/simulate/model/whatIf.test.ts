import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../../../../factory/engine'
import { DAY, factoryDoc, HOUR, scenario as scenarioOf } from '../../../../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../../../factory/engine/testkit'
import type { FactoryGraph } from '../../../../factory/engine/types'
import { scenariosOf } from '../../../../model/factory'
import type { ID, Scenario, ScenarioChange } from '../../../../model/types'
import { parseDocument, serializeDocument } from '../../../../model/validate'
import { loadSample } from '../../../../samples'
import { useDoc } from '../../../../store/docStore'
import {
  addWhatIf,
  adoptPatches,
  changedBy,
  deleteWhatIf,
  duplicateWhatIf,
  edgeRefOf,
  followDrawing,
  holdsExactly,
  inForce,
  isSkipped,
  keepInScenario,
  linkOf,
  loadFactor,
  markWhatIf,
  nodeRefOf,
  pushAnswer,
  removeChange,
  renameWhatIf,
  resetTargets,
  skipSet,
  sourcesOf,
  stationsOf,
  tryChange,
  WHAT_IF_LIMITS,
  whatIfOf,
  whatIfsOf,
  writePush,
} from './whatIf'
import type { Target, WhatIf } from './whatIf'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { describeChange, fieldWords, whatIfLines } from './words'

type Shape = ShapeSpec & { concept?: string }

function graphOf(shapes: readonly Shape[], connectors: readonly ConnectorSpec[]): FactoryGraph {
  const doc = factoryDoc(
    shapes.map(({ concept: _concept, ...rest }) => rest),
    connectors,
  )
  for (const shape of shapes) if (shape.concept) doc.nodes[shape.id].concept = shape.concept
  return readFactory(doc)
}

/** Two sources, an agent that calls a model, a pipeline, two reviewers of one concept, an end. */
const graph = graphOf(
  [
    { id: 'chat', label: 'Chat message', role: 'source', every: 1800, varies: 1 },
    { id: 'hook', label: 'Webhook', role: 'source', every: 1800, varies: 1, z: 200 },
    { id: 'manual', label: 'Manual run', role: 'source', every: 0, z: 400 },
    { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 600, cost: 0.9 },
    { id: 'bedrock', label: 'Bedrock', by: 'system', workers: 8, takes: 6, cost: 0.03 },
    { id: 'ci', label: 'CI pipeline', by: 'code', workers: 4, takes: 600, outcomes: { passed: 0.8, failed: 0.2 } },
    { id: 'reviewer', label: 'Reviewer', concept: 'reviewer', by: 'person', workers: 1, takes: 1200, hours: 'office', outcomes: { approved: 0.8, changed: 0.2 } },
    { id: 'second', label: 'Second reviewer', concept: 'reviewer', by: 'person', workers: 1, takes: 1200, hours: 'office' },
    { id: 'main', label: 'Main branch' },
  ],
  [
    { id: 'e1', from: 'chat', to: 'agent' },
    { id: 'e1b', from: 'hook', to: 'agent' },
    { id: 'e1c', from: 'manual', to: 'agent' },
    { id: 'e2', from: 'agent', to: 'ci' },
    { id: 'e3', from: 'ci', to: 'reviewer' },
    { id: 'e3b', from: 'ci', to: 'second' },
    { id: 'e4', from: 'reviewer', to: 'main' },
    { id: 'c1', from: 'agent', to: 'bedrock', role: 'call', times: 4 },
  ],
)

const reviewer: Target = { node: 'reviewer' }
const agent: Target = { node: 'agent' }
const bedrock: Target = { node: 'bedrock' }
const call: Target = { edge: 'c1' }

const week = (input: Parameters<typeof scenarioOf>[0] = {}): Scenario => scenarioOf({ name: 'A working week', load: 'stream', clock: { lasts: 5 * DAY }, ...input })

/** One edit of a scenario as the document store makes it: on a draft. Returns the scenario after it and what the edit returned. */
function edit<T>(scenario: Scenario, recipe: (draft: Scenario) => T): [Scenario, T] {
  let result: T | undefined
  const next = produce(scenario, (draft) => {
    result = recipe(draft)
  })
  return [next, result as T]
}

const only = (scenario: Scenario): WhatIf => {
  expect(whatIfsOf(scenario)).toHaveLength(1)
  return whatIfsOf(scenario)[0]
}

/**
 * One press of "Double the work that arrives" that writes, as the session makes it (../session.ts, `push`): what
 * the model answers, written into the scenario. Returns the scenario after it and the what-if it wrote. A press
 * that writes nothing is asked of `pushAnswer` itself.
 */
function pressed(scenario: Scenario, of: FactoryGraph, onStage: ID | null): [Scenario, ID] {
  const answer = pushAnswer(scenario, of, onStage)
  if (!('write' in answer)) throw new Error(`the press writes nothing: ${JSON.stringify(answer)}`)
  return edit(scenario, (draft) => writePush(draft, answer.write, of))
}

describe('where what-ifs are kept', () => {
  it('reads a scenario that has none as the same empty list every time', () => {
    const a = week()
    expect(whatIfsOf(a)).toEqual([])
    expect(whatIfsOf(a)).toBe(whatIfsOf(week()))
    expect(whatIfOf(a, null)).toBeNull()
    expect(whatIfOf(a, 'w_nothing')).toBeNull()
  })

  it('keeps them in the scenario, with ids of their own, and changes nothing else of it', () => {
    const before = week({ changes: [{ target: bedrock, set: { takes: 12 } }] })
    const [after, id] = edit(before, (draft) => addWhatIf(draft, { name: 'A second reviewer', about: 'One more at the gate.', changes: [{ target: reviewer, set: { workers: 2 } }] }, graph))
    expect(id).toMatch(/^w_/)
    expect(whatIfsOf(after)).toEqual([{ id, name: 'A second reviewer', about: 'One more at the gate.', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }])
    expect(whatIfOf(after, id)?.name).toBe('A second reviewer')
    expect(after.changes).toEqual(before.changes)
    expect(whatIfsOf(before)).toEqual([])
  })

  it('holds changes for the whole run: a start or an end is left out', () => {
    const [after] = edit(week(), (draft) => addWhatIf(draft, { changes: [{ target: reviewer, set: { workers: 2 }, from: HOUR, until: 2 * HOUR, say: 'A second pair of eyes' }] }, graph))
    expect(only(after).changes).toEqual([{ target: { node: 'reviewer' }, set: { workers: 2 }, say: 'A second pair of eyes' }])
  })

  it('shares nothing with what it was made from', () => {
    const changes: ScenarioChange[] = [{ target: { node: 'ci' }, set: { outcomes: { passed: 0.6, failed: 0.4 } } }]
    const [after] = edit(week(), (draft) => addWhatIf(draft, { changes }, graph))
    expect(only(after).changes[0]).not.toBe(changes[0])
    expect(only(after).changes[0].set).not.toBe(changes[0].set)
  })

  it('keeps inside what a file keeps: 24 what-ifs, 40 changes in each, a name of 60 characters', () => {
    let scenario = week()
    for (let i = 0; i < WHAT_IF_LIMITS.whatIfs; i++) [scenario] = edit(scenario, (draft) => addWhatIf(draft, { name: `What-if ${i}` }, graph))
    const [full, id] = edit(scenario, (draft) => addWhatIf(draft, { name: 'One too many' }, graph))
    expect(id).toBe('')
    expect(whatIfsOf(full)).toHaveLength(24)
    expect(edit(full, (draft) => duplicateWhatIf(draft, whatIfsOf(full)[0].id))[1]).toBeNull()
    expect(edit(full, (draft) => tryChange(draft, null, reviewer, { workers: 2 }, graph))[1]).toBe('')

    const many = Array.from({ length: 50 }, (_, i): ScenarioChange => ({ target: { node: `n${i}` }, set: { workers: 2 } }))
    const [long] = edit(week(), (draft) => addWhatIf(draft, { name: 'x'.repeat(80), changes: many }, graph))
    expect(only(long).changes).toHaveLength(40)
    expect(only(long).name).toHaveLength(60)
  })
})

describe('in the document', () => {
  const shapes: Shape[] = [
    { id: 'chat', label: 'Chat message', role: 'source', every: 1800 },
    { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 600 },
    { id: 'bedrock', label: 'Bedrock', by: 'system', workers: 8, takes: 6 },
  ]
  const connectors: ConnectorSpec[] = [
    { id: 'e1', from: 'chat', to: 'agent' },
    { id: 'c1', from: 'agent', to: 'bedrock', role: 'call' },
  ]
  const open = (): { id: ID; scenario: () => Scenario; graph: () => FactoryGraph } => {
    useDoc.getState().setDocument(factoryDoc(shapes, connectors))
    const id = useDoc.getState().addScenario({ name: 'A working week', load: 'stream', clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 1 } })
    return {
      id,
      scenario: () => scenariosOf(useDoc.getState().doc).find((one) => one.id === id) as Scenario,
      graph: () => readFactory(useDoc.getState().doc),
    }
  }

  it('is changed inside the document store’s own edit, and one undo takes the edit back', () => {
    const { id, scenario, graph } = open()
    let made = ''
    useDoc.getState().updateScenario(id, (draft) => {
      made = tryChange(draft, null, agent, { workers: 2 }, graph())
    })
    expect(whatIfsOf(scenario()).map((whatIf) => whatIf.name)).toEqual(['Coding agent: 2 at once'])
    useDoc.getState().updateScenario(id, (draft) => {
      tryChange(draft, made, bedrock, { takes: 18 }, graph())
    })
    expect(only(scenario()).name).toBe('Coding agent: 2 at once and 1 more')
    useDoc.getState().undo()
    expect(only(scenario()).name).toBe('Coding agent: 2 at once')
    useDoc.getState().undo()
    expect(whatIfsOf(scenario())).toEqual([])
    useDoc.getState().redo()
    expect(only(scenario()).id).toBe(made)
  })

  it('rule 3 in the store: a number set back to what is drawn leaves the what-if, which stays and says "Nothing in it yet."; each edit is one undo step', () => {
    const { id, scenario, graph } = open()
    let made = ''
    const steps = (): number => useDoc.getState().past.length
    const before = steps()
    useDoc.getState().updateScenario(id, (draft) => {
      made = tryChange(draft, null, agent, { workers: 2 }, graph())
    })
    expect(steps()).toBe(before + 1)
    useDoc.getState().updateScenario(id, (draft) => {
      tryChange(draft, made, agent, { workers: 1 }, graph())
    })
    expect(steps()).toBe(before + 2)
    expect(only(scenario()).id).toBe(made)
    expect(only(scenario()).changes).toEqual([])
    expect(whatIfLines(only(scenario()), graph())).toEqual(['Nothing in it yet.'])
    useDoc.getState().undo()
    expect(only(scenario()).changes).toEqual([{ target: agent, set: { workers: 2 } }])
  })

  it('rule 8, writing a what-if into the drawing: the store’s own action writes what `adoptPatches` says and removes the what-if, in one undo step', () => {
    const { id, scenario, graph } = open()
    let made = ''
    useDoc.getState().updateScenario(id, (draft) => {
      made = tryChange(draft, null, agent, { workers: 2 }, graph())
      tryChange(draft, made, { edge: 'c1' }, { parks: true }, graph())
    })
    const patches = adoptPatches(only(scenario()), graph())
    expect(patches.nodes).toEqual([{ at: { node: 'agent' }, factory: { workers: 2 } }])
    expect(patches.edges).toEqual([{ at: { edge: 'c1' }, factory: { parks: true } }])
    const steps = useDoc.getState().past.length
    useDoc.getState().adoptWhatIf(id, made)
    expect(useDoc.getState().past.length).toBe(steps + 1)
    const drawn = useDoc.getState().doc
    for (const { at, factory } of patches.nodes) expect(drawn.nodes[at.node].factory).toMatchObject(factory)
    for (const { at, factory } of patches.edges) expect(drawn.edges[at.edge].factory).toMatchObject(factory)
    expect(whatIfsOf(scenario())).toEqual([])
    expect(readFactory(drawn).stations.get('agent')?.workers).toBe(2)
    // One undo: the drawing is as it was and the what-if is back.
    useDoc.getState().undo()
    expect(only(scenario()).id).toBe(made)
    expect(readFactory(useDoc.getState().doc).stations.get('agent')?.workers).toBe(1)
  })

  it('is written to a file and read back as it was', () => {
    const { id, scenario, graph } = open()
    useDoc.getState().updateScenario(id, (draft) => {
      const made = tryChange(draft, null, agent, { workers: 2 }, graph())
      tryChange(draft, made, { edge: 'c1' }, { parks: true }, graph())
      const twice = pushAnswer(draft, graph(), null)
      if ('write' in twice) writePush(draft, twice.write, graph())
      addWhatIf(draft, { name: 'x'.repeat(60), about: 'As long a name as a file keeps.' }, graph())
    })
    const before = whatIfsOf(scenario())
    expect(before.map((whatIf) => whatIf.name)).toEqual(['Coding agent: 2 at once and 1 more', 'Twice the work', 'x'.repeat(60)])
    const read = parseDocument(JSON.parse(serializeDocument(useDoc.getState().doc)))
    expect(read.warnings).toEqual([])
    const after = scenariosOf(read.doc).find((one) => one.id === id) as Scenario
    expect(whatIfsOf(after)).toEqual(before)
  })

  it('leaves a scenario whose last what-if is deleted with no list, as a file keeps it', () => {
    const [first, id] = edit(week(), (draft) => addWhatIf(draft, { name: 'A' }, graph))
    expect('whatIfs' in first).toBe(true)
    const [second] = edit(first, (draft) => deleteWhatIf(draft, id))
    expect('whatIfs' in second).toBe(false)
    expect(whatIfsOf(second)).toBe(whatIfsOf(week()))
    // An edit that makes nothing writes nothing.
    const quiet = week()
    expect(edit(quiet, (draft) => tryChange(draft, null, reviewer, { workers: 1 }, graph))[0]).toBe(quiet)
    const [held, w] = edit(week(), (draft) => tryChange(draft, null, reviewer, { workers: 2 }, graph))
    expect(edit(held, (draft) => tryChange(draft, w, agent, { workers: 1 }, graph))[0]).toBe(held)
    expect(edit(held, (draft) => tryChange(draft, w, reviewer, { workers: 2 }, graph))[0]).toBe(held)
    expect(edit(held, (draft) => resetTargets(draft, w, [agent], graph))[0]).toBe(held)
    expect(edit(held, (draft) => renameWhatIf(draft, w, 'Reviewer: 2 at once'))[0]).toBe(held)
  })
})

describe('rule 1: an edit with no what-if on the stage makes one', () => {
  it('makes a what-if, names it by its change and returns its id', () => {
    const [after, id] = edit(week(), (draft) => tryChange(draft, null, reviewer, { workers: 2 }, graph))
    const made = only(after)
    expect(made.id).toBe(id)
    expect(made.name).toBe('Reviewer: 2 at once')
    expect(made.changes).toEqual([{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    expect(after.changes).toEqual([])
  })

  it('makes nothing for an edit that changes nothing', () => {
    const [after, id] = edit(week(), (draft) => tryChange(draft, null, reviewer, { workers: 1 }, graph))
    expect(id).toBe('')
    expect(whatIfsOf(after)).toEqual([])
  })

  it('makes one for an id the scenario does not have', () => {
    const [after, id] = edit(week(), (draft) => tryChange(draft, 'w_gone', reviewer, { workers: 2 }, graph))
    expect(only(after).id).toBe(id)
  })
})

describe('rule 2: an edit with a what-if on the stage joins it, or changes the number it holds', () => {
  it('changes the number the what-if already holds for the shape', () => {
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, agent, { workers: 2 }, graph))
    const [second, same] = edit(first, (draft) => tryChange(draft, id, agent, { workers: 3 }, graph))
    expect(same).toBe(id)
    expect(only(second).changes).toEqual([{ target: { node: 'agent' }, set: { workers: 3 } }])
    expect(only(second).name).toBe('Coding agent: 3 at once')
  })

  it('adds another number of the same shape to the same change', () => {
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, agent, { workers: 2 }, graph))
    const [second] = edit(first, (draft) => tryChange(draft, id, agent, { takes: 300 }, graph))
    expect(only(second).changes).toEqual([{ target: { node: 'agent' }, set: { workers: 2, takes: 300 } }])
  })

  it('adds a change for another shape or connector after the ones it has', () => {
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, reviewer, { workers: 2 }, graph))
    const [second] = edit(first, (draft) => tryChange(draft, id, bedrock, { takes: 18 }, graph))
    const [third] = edit(second, (draft) => tryChange(draft, id, call, { times: 8 }, graph))
    expect(whatIfLines(only(third), graph)).toEqual(['Reviewer: 2 at once (drawn: 1)', 'Bedrock: takes 18 s (drawn: 6 s)', 'Coding agent to Bedrock: 8 in one visit (drawn: 4)'])
    // The first one keeps its place when its number changes.
    const [fourth] = edit(third, (draft) => tryChange(draft, id, reviewer, { workers: 3 }, graph))
    expect(whatIfLines(only(fourth), graph)[0]).toBe('Reviewer: 3 at once (drawn: 1)')
  })

  it('makes a change for each of several shapes in one edit of the scenario (rule 5)', () => {
    const [after] = edit(week(), (draft) => {
      const id = tryChange(draft, null, reviewer, { workers: 2 }, graph)
      tryChange(draft, id, { node: 'second' }, { workers: 2 }, graph)
    })
    expect(only(after).changes).toHaveLength(2)
    expect(only(after).name).toBe('Reviewer: 2 at once and 1 more')
  })

  it('folds several changes on one shape, as an agent may have written them, into one', () => {
    const [first, id] = edit(week(), (draft) => addWhatIf(draft, { name: 'Tried', changes: [{ target: agent, set: { workers: 2 } }, { target: bedrock, set: { takes: 18 } }, { target: agent, set: { takes: 300 } }] }, graph))
    const [second] = edit(first, (draft) => tryChange(draft, id, agent, { workers: 4 }, graph))
    expect(only(second).changes).toEqual([
      { target: { node: 'agent' }, set: { workers: 4, takes: 300 } },
      { target: { node: 'bedrock' }, set: { takes: 18 } },
    ])
  })
})

describe('rule 3: a number set back to what holds without the what-if leaves it', () => {
  it('leaves when it is what is drawn; the what-if stays and says "Nothing in it yet."', () => {
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, agent, { workers: 2 }, graph))
    const [second] = edit(first, (draft) => tryChange(draft, id, agent, { workers: 1 }, graph))
    expect(only(second).id).toBe(id)
    expect(only(second).changes).toEqual([])
    expect(whatIfLines(only(second), graph)).toEqual(['Nothing in it yet.'])
  })

  it('takes one number out and leaves the others of the shape', () => {
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, agent, { workers: 2, takes: 300 }, graph))
    const [second] = edit(first, (draft) => tryChange(draft, id, agent, { workers: 1 }, graph))
    expect(only(second).changes).toEqual([{ target: { node: 'agent' }, set: { takes: 300 } }])
  })

  it('compares with the scenario’s own change from the start, not with the drawing', () => {
    const own = week({ changes: [{ target: reviewer, set: { workers: 3 } }] })
    // 3 is what holds without a what-if: nothing to try.
    expect(edit(own, (draft) => tryChange(draft, null, reviewer, { workers: 3 }, graph))[1]).toBe('')
    // 1 is what is drawn, and it is different from what holds: it stays.
    const [after, id] = edit(own, (draft) => tryChange(draft, null, reviewer, { workers: 1 }, graph))
    expect(only(after).changes).toEqual([{ target: { node: 'reviewer' }, set: { workers: 1 } }])
    const [back] = edit(after, (draft) => tryChange(draft, id, reviewer, { workers: 3 }, graph))
    expect(only(back).changes).toEqual([])
  })

  it('compares with a change the scenario makes on the shape’s concept', () => {
    const own = week({ changes: [{ target: { concept: 'reviewer' }, set: { workers: 2 } }] })
    expect(edit(own, (draft) => tryChange(draft, null, reviewer, { workers: 2 }, graph))[1]).toBe('')
    expect(edit(own, (draft) => tryChange(draft, null, reviewer, { workers: 1 }, graph))[1]).not.toBe('')
  })

  it('lets the drawn number leave also when a fault of the scenario touches it for a while', () => {
    const own = week({ changes: [{ target: reviewer, set: { workers: 5 }, from: HOUR, until: 2 * HOUR }] })
    // The drawn number with no what-if: nothing to try, and nothing that would cancel the fault behind it.
    expect(edit(own, (draft) => tryChange(draft, null, reviewer, { workers: 1 }, graph))[1]).toBe('')
    const [after, id] = edit(own, (draft) => tryChange(draft, null, reviewer, { workers: 2 }, graph))
    expect(only(after).changes).toEqual([{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    const [back] = edit(after, (draft) => tryChange(draft, id, reviewer, { workers: 1 }, graph))
    expect(only(back).changes).toEqual([])
    expect(whatIfLines(only(back), graph)).toEqual(['Nothing in it yet.'])
    // The fault's own number is not what holds for the whole run: it stays in the what-if.
    const [same] = edit(after, (draft) => tryChange(draft, id, reviewer, { workers: 5 }, graph))
    expect(only(same).changes).toEqual([{ target: { node: 'reviewer' }, set: { workers: 5 } }])
  })

  it('keeps a number that only another change of the same what-if would otherwise change', () => {
    const [first, id] = edit(week(), (draft) => addWhatIf(draft, { name: 'More reviewers', changes: [{ target: { concept: 'reviewer' }, set: { workers: 3 } }] }, graph))
    // The drawn number, but the what-if's change on the concept says 3: 1 has to be held to hold.
    const [second] = edit(first, (draft) => tryChange(draft, id, reviewer, { workers: 1 }, graph))
    expect(only(second).changes).toEqual([
      { target: { concept: 'reviewer' }, set: { workers: 3 } },
      { target: { node: 'reviewer' }, set: { workers: 1 } },
    ])
    expect(inForce(graph, second, only(second), reviewer, 'workers')?.value).toBe(1)
    expect(inForce(graph, second, only(second), { node: 'second' }, 'workers')?.value).toBe(3)
    // And 3 is what the concept's change gives anyway: the shape's own change leaves.
    const [third] = edit(second, (draft) => tryChange(draft, id, reviewer, { workers: 3 }, graph))
    expect(only(third).changes).toEqual([{ target: { concept: 'reviewer' }, set: { workers: 3 } }])
  })

  it('compares outcomes name by name, in their order', () => {
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, { node: 'ci' }, { outcomes: { passed: 0.6, failed: 0.4 } }, graph))
    expect(only(first).changes).toHaveLength(1)
    const [second] = edit(first, (draft) => tryChange(draft, id, { node: 'ci' }, { outcomes: { passed: 0.8, failed: 0.2 } }, graph))
    expect(only(second).changes).toEqual([])
    // The same shares with failed first is another thing: the first outcome is the main one.
    const [third] = edit(second, (draft) => tryChange(draft, id, { node: 'ci' }, { outcomes: { failed: 0.2, passed: 0.8 } }, graph))
    expect(only(third).changes).toHaveLength(1)
  })
})

describe('rule 6: the name it gets by itself', () => {
  it('follows its changes for as long as it is still that name', () => {
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, reviewer, { workers: 2 }, graph))
    const [second] = edit(first, (draft) => tryChange(draft, id, bedrock, { takes: 18 }, graph))
    expect(only(second).name).toBe('Reviewer: 2 at once and 1 more')
    const [third] = edit(second, (draft) => removeChange(draft, id, 0, graph))
    expect(only(third).name).toBe('Bedrock: takes 18 s')
    const [fourth] = edit(third, (draft) => resetTargets(draft, id, [bedrock], graph))
    expect(only(fourth).name).toBe('New what-if')
    const [fifth] = edit(fourth, (draft) => tryChange(draft, id, agent, { workers: 2 }, graph))
    expect(only(fifth).name).toBe('Coding agent: 2 at once')
  })

  it('never replaces a name a person typed', () => {
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, reviewer, { workers: 2 }, graph))
    const [second] = edit(first, (draft) => renameWhatIf(draft, id, '  A second reviewer  '))
    expect(only(second).name).toBe('A second reviewer')
    const [third] = edit(second, (draft) => tryChange(draft, id, bedrock, { takes: 18 }, graph))
    expect(only(third).name).toBe('A second reviewer')
    const [fourth] = edit(third, (draft) => renameWhatIf(draft, id, '   '))
    expect(only(fourth).name).toBe('A second reviewer')
    const [fifth] = edit(fourth, (draft) => renameWhatIf(draft, id, 'y'.repeat(70)))
    expect(only(fifth).name).toHaveLength(60)
  })

  it('leaves the name a ready-made what-if brought', () => {
    const [first, id] = edit(week(), (draft) => addWhatIf(draft, { name: 'No human review', changes: [{ target: reviewer, set: skipSet(stationsOf(graph, reviewer)[0]) }] }, graph))
    const [second] = edit(first, (draft) => tryChange(draft, id, bedrock, { takes: 18 }, graph))
    expect(only(second).name).toBe('No human review')
  })

  it('names a what-if made with no name by its changes, and an empty one "New what-if"', () => {
    const [a] = edit(week(), (draft) => addWhatIf(draft, { changes: [{ target: bedrock, set: { takes: 18 } }] }, graph))
    expect(only(a).name).toBe('Bedrock: takes 18 s')
    const [b] = edit(week(), (draft) => addWhatIf(draft, {}, graph))
    expect(only(b).name).toBe('New what-if')
    expect(only(b).changes).toEqual([])
  })
})

describe('rule 8: the number in force', () => {
  const own = week({
    changes: [
      { target: bedrock, set: { takes: 12 } },
      { target: reviewer, set: { hours: 'closed' }, from: DAY, until: 2 * DAY },
    ],
  })
  const whatIf: WhatIf = { id: 'w', name: 'Tried', changes: [{ target: reviewer, set: { workers: 2 } }, { target: call, set: { parks: true } }] }

  it('is the what-if’s, else the scenario’s own change in force at the playhead, else what is drawn', () => {
    expect(inForce(graph, own, whatIf, reviewer, 'workers')).toEqual({ value: 2, from: 'whatIf', drawn: 1 })
    expect(inForce(graph, own, null, reviewer, 'workers')).toEqual({ value: 1, from: 'drawn', drawn: 1 })
    expect(inForce(graph, own, whatIf, bedrock, 'takes')).toEqual({ value: 12, from: 'scenario', drawn: 6 })
    expect(inForce(graph, own, whatIf, agent, 'takes')).toEqual({ value: 600, from: 'drawn', drawn: 600 })
    expect(inForce(graph, own, whatIf, call, 'parks')).toEqual({ value: true, from: 'whatIf', drawn: false })
    expect(inForce(graph, own, null, call, 'times')).toEqual({ value: 4, from: 'drawn', drawn: 4 })
  })

  it('reads a change of the scenario for a while only while it is in force', () => {
    expect(inForce(graph, own, whatIf, reviewer, 'hours')).toEqual({ value: 'office', from: 'drawn', drawn: 'office' })
    expect(inForce(graph, own, whatIf, reviewer, 'hours', DAY + HOUR)).toEqual({ value: 'closed', from: 'scenario', drawn: 'office' })
    expect(inForce(graph, own, whatIf, reviewer, 'hours', 2 * DAY)).toEqual({ value: 'office', from: 'drawn', drawn: 'office' })
  })

  it('reads the share of the first outcome as the card shows it', () => {
    expect(inForce(graph, own, null, { node: 'ci' }, 'outcome')).toEqual({ value: 0.8, from: 'drawn', drawn: 0.8 })
    const flaky: WhatIf = { id: 'f', name: 'Flaky', changes: [{ target: { node: 'ci' }, set: { outcomes: { passed: 0.6, failed: 0.4 } } }] }
    expect(inForce(graph, own, flaky, { node: 'ci' }, 'outcome')).toEqual({ value: 0.6, from: 'whatIf', drawn: 0.8 })
    expect(inForce(graph, own, flaky, { node: 'ci' }, 'outcomes')?.value).toEqual({ passed: 0.6, failed: 0.4 })
  })

  it('reads a change on a concept for every shape of it, and the later change first', () => {
    const both: WhatIf = { id: 'b', name: 'Both', changes: [{ target: { concept: 'reviewer' }, set: { workers: 3 } }, { target: reviewer, set: { workers: 5 } }] }
    expect(inForce(graph, week(), both, reviewer, 'workers')?.value).toBe(5)
    expect(inForce(graph, week(), both, { node: 'second' }, 'workers')?.value).toBe(3)
  })

  it('is null for a shape or connector that is gone', () => {
    expect(inForce(graph, own, whatIf, { node: 'nobody' }, 'workers')).toBeNull()
    expect(inForce(graph, own, whatIf, { edge: 'nothing' }, 'share')).toBeNull()
  })
})

describe('rule 9: skip it', () => {
  const station = stationsOf(graph, reviewer)[0]

  it('sets exactly what the design lists, with the shape’s first outcome', () => {
    expect(skipSet(station)).toEqual({ by: 'code', workers: 0, takes: 0, varies: 0, hours: 'always', outcomes: { approved: 1 }, cost: 0, costPerHour: 0, tokens: 0, fails: 0, catches: 0 })
    expect(skipSet(stationsOf(graph, agent)[0]).outcomes).toEqual({})
    expect(isSkipped(skipSet(station))).toBe(true)
  })

  it('is kept whole, though some of its numbers are what is drawn', () => {
    // CI pipeline is by code, all hours and free as drawn: the set must still read as "skipped".
    const ci = stationsOf(graph, { node: 'ci' })[0]
    const [after] = edit(week(), (draft) => tryChange(draft, null, { node: 'ci' }, skipSet(ci), graph))
    expect(isSkipped(only(after).changes[0].set)).toBe(true)
    expect(only(after).name).toBe('CI pipeline is skipped')
  })

  it('replaces what the what-if held for the shape, and the next number replaces it', () => {
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, reviewer, { workers: 2, takes: 600 }, graph))
    const [second] = edit(first, (draft) => tryChange(draft, id, reviewer, skipSet(station), graph))
    expect(only(second).changes).toEqual([{ target: { node: 'reviewer' }, set: skipSet(station) }])
    expect(describeChange(only(second).changes[0], graph)).toBe('Reviewer is skipped')
    const [third] = edit(second, (draft) => tryChange(draft, id, reviewer, { workers: 2 }, graph))
    expect(only(third).changes).toEqual([{ target: { node: 'reviewer' }, set: { workers: 2 } }])
  })

  it('is taken back by resetting the shape', () => {
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, reviewer, skipSet(station), graph))
    const [second] = edit(first, (draft) => resetTargets(draft, id, [reviewer, agent], graph))
    expect(only(second).changes).toEqual([])
    expect(only(second).name).toBe('New what-if')
  })
})

describe('rule 11, until the model does it: a change whose shape is gone', () => {
  const stale: WhatIf = { id: 'w', name: 'Stale', changes: [{ target: { node: 'nobody' }, set: { workers: 2 } }, { target: { edge: 'nothing' }, set: { parks: true } }, { target: bedrock, set: { takes: 18 } }] }

  it('is in force nowhere, lights nothing and is left out of an adoption', () => {
    expect(inForce(graph, week(), stale, { node: 'nobody' }, 'workers')).toBeNull()
    expect(changedBy(stale, graph)).toEqual({ stations: ['bedrock'], links: [] })
    const patches = adoptPatches(stale, graph)
    expect(patches.nodes).toEqual([{ at: { node: 'bedrock' }, factory: { takes: 18 } }])
    expect(patches.edges).toEqual([])
    // The toast says what was written, and counts nothing that is gone.
    expect(patches.say).toBe('Written into the drawing: Bedrock: takes 18 s.')
    const gone: WhatIf = { id: 'w', name: 'Gone', changes: stale.changes.slice(0, 2) }
    expect(adoptPatches(gone, graph)).toEqual({ nodes: [], edges: [], say: 'Nothing was written: this what-if changes nothing that is in the drawing.' })
  })

  it('is said as a shape that is gone', () => {
    expect(whatIfLines(stale, graph)).toEqual(['(a shape that is gone): 2 at once', '(a connector that is gone): frees its place while it waits', 'Bedrock: takes 18 s (drawn: 6 s)'])
  })
})

describe('rule 12: a what-if is written into the drawing', () => {
  it('gives the patch for the shape and the toast of the design', () => {
    const whatIf: WhatIf = { id: 'w', name: 'Coding agent: 2 at once', changes: [{ target: agent, set: { workers: 2 } }] }
    expect(adoptPatches(whatIf, graph)).toEqual({ nodes: [{ at: { node: 'agent' }, factory: { workers: 2 } }], edges: [], say: 'Written into the drawing: Coding agent is now 2 at once.' })
  })

  it('writes a change on a concept to every shape of that concept, and a connector’s to the connector', () => {
    const whatIf: WhatIf = {
      id: 'w',
      name: 'More',
      changes: [
        { target: { concept: 'reviewer' }, set: { workers: 2 } },
        { target: reviewer, set: { takes: 600 } },
        { target: call, set: { parks: true } },
      ],
    }
    const patches = adoptPatches(whatIf, graph)
    expect(patches.nodes).toEqual([
      { at: { node: 'reviewer' }, factory: { workers: 2, takes: 600 } },
      { at: { node: 'second' }, factory: { workers: 2 } },
    ])
    expect(patches.edges).toEqual([{ at: { edge: 'c1' }, factory: { parks: true } }])
    expect(patches.say).toBe('Written into the drawing: Every Reviewer: 2 at once and 2 more.')
  })

  it('writes a skipped shape whole', () => {
    const skip = skipSet(stationsOf(graph, reviewer)[0])
    const patches = adoptPatches({ id: 'w', name: 'x', changes: [{ target: reviewer, set: skip }] }, graph)
    expect(patches.nodes).toEqual([{ at: { node: 'reviewer' }, factory: skip }])
    expect(patches.say).toBe('Written into the drawing: Reviewer is skipped.')
  })

  it('says so when there is nothing to write', () => {
    const patches = adoptPatches({ id: 'w', name: 'Empty', changes: [] }, graph)
    expect(patches).toEqual({ nodes: [], edges: [], say: 'Nothing was written: this what-if changes nothing that is in the drawing.' })
  })

  it('names a shape of a diagram inside another by that diagram, once', () => {
    const doc = factoryDoc(
      [
        { id: 'src', role: 'source', every: 600 },
        { id: 'one', inside: 'inner' },
        { id: 'two', inside: 'inner' },
      ],
      [
        { id: 'e1', from: 'src', to: 'one' },
        { id: 'e2', from: 'one', to: 'two' },
      ],
      { inner: { shapes: [{ id: 'in', role: 'source' }, { id: 'step', label: 'Step', takes: 5, workers: 1 }], connectors: [{ id: 'ie', from: 'in', to: 'step' }] } },
    )
    const nested = readFactory(doc)
    const step = stationsOf(nested, { node: 'step', diagram: 'inner' })[0]
    expect(nodeRefOf(step)).toEqual({ node: 'step', diagram: 'inner' })
    expect(edgeRefOf(linkOf(nested, { edge: 'ie', diagram: 'inner' })!)).toEqual({ edge: 'ie', diagram: 'inner' })
    const whatIf: WhatIf = { id: 'w', name: 'x', changes: [{ target: nodeRefOf(step), set: { workers: 2 } }] }
    expect(adoptPatches(whatIf, nested).nodes).toEqual([{ at: { node: 'step', diagram: 'inner' }, factory: { workers: 2 } }])
    expect(changedBy(whatIf, nested).stations).toEqual(['one/step', 'two/step'])
  })
})

describe('rule 13: keep its changes in the scenario', () => {
  it('moves the changes into the scenario’s own and the what-if is gone', () => {
    const [first, id] = edit(week(), (draft) => addWhatIf(draft, { name: 'Tried', changes: [{ target: reviewer, set: { workers: 2 } }, { target: call, set: { parks: true } }] }, graph))
    const [second] = edit(first, (draft) => keepInScenario(draft, id))
    expect(second.changes).toEqual([
      { target: { node: 'reviewer' }, set: { workers: 2 } },
      { target: { edge: 'c1' }, set: { parks: true } },
    ])
    expect(whatIfsOf(second)).toEqual([])
  })

  it('leaves the other what-ifs, which are then tried in the new situation', () => {
    const [first, a] = edit(week(), (draft) => tryChange(draft, null, reviewer, { workers: 2 }, graph))
    const [second, b] = edit(first, (draft) => tryChange(draft, null, reviewer, { workers: 3 }, graph))
    const [third] = edit(second, (draft) => keepInScenario(draft, a))
    expect(whatIfsOf(third).map((whatIf) => whatIf.id)).toEqual([b])
    expect(inForce(graph, third, null, reviewer, 'workers')).toEqual({ value: 2, from: 'scenario', drawn: 1 })
    expect(inForce(graph, third, whatIfOf(third, b), reviewer, 'workers')).toEqual({ value: 3, from: 'whatIf', drawn: 1 })
  })

  it('puts them before the scenario’s changes for a while, so a fault still wins while it is in force', () => {
    const fault: ScenarioChange = { target: reviewer, set: { hours: 'closed' }, from: DAY, until: 2 * DAY }
    const [first, id] = edit(week({ changes: [{ target: bedrock, set: { takes: 12 } }, fault] }), (draft) => tryChange(draft, null, reviewer, { hours: 'always' }, graph))
    const [second] = edit(first, (draft) => keepInScenario(draft, id))
    expect(second.changes).toEqual([{ target: { node: 'bedrock' }, set: { takes: 12 } }, { target: { node: 'reviewer' }, set: { hours: 'always' } }, fault])
    expect(inForce(graph, second, null, reviewer, 'hours', DAY + HOUR)?.value).toBe('closed')
    expect(inForce(graph, second, null, reviewer, 'hours', 0)?.value).toBe('always')
  })

  it('replaces what the scenario already said for the whole run about the same number', () => {
    const [first, id] = edit(week({ changes: [{ target: reviewer, set: { workers: 2, takes: 600 } }] }), (draft) => tryChange(draft, null, reviewer, { workers: 4 }, graph))
    const [second] = edit(first, (draft) => keepInScenario(draft, id))
    expect(second.changes).toEqual([
      { target: { node: 'reviewer' }, set: { takes: 600 } },
      { target: { node: 'reviewer' }, set: { workers: 4 } },
    ])
  })

  it('does nothing when the scenario would hold more changes than a file keeps', () => {
    const many = Array.from({ length: 100 }, (_, i): ScenarioChange => ({ target: { node: `n${i}` }, set: { workers: 2 } }))
    const [first, id] = edit(week({ changes: many }), (draft) => tryChange(draft, null, reviewer, { workers: 2 }, graph))
    const [second] = edit(first, (draft) => keepInScenario(draft, id))
    expect(second.changes).toHaveLength(100)
    expect(whatIfsOf(second)).toHaveLength(1)
  })
})

describe('rule 14: duplicate, and the rest of the menu', () => {
  it('copies it with "copy" after its name, right after it, sharing nothing', () => {
    const [first, a] = edit(week(), (draft) => tryChange(draft, null, call, { parks: true }, graph))
    const [second] = edit(first, (draft) => addWhatIf(draft, { name: 'Last' }, graph))
    const [third, copy] = edit(second, (draft) => duplicateWhatIf(draft, a))
    expect(whatIfsOf(third).map((whatIf) => whatIf.name)).toEqual(['Coding agent frees its place while it asks Bedrock', 'Coding agent frees its place while it asks Bedrock copy', 'Last'])
    expect(copy).not.toBe(a)
    // The copy takes a second change and the original does not; the copy's name is its own now and stays.
    const [fourth] = edit(third, (draft) => tryChange(draft, copy as ID, reviewer, { workers: 2 }, graph))
    expect(whatIfOf(fourth, a)?.changes).toHaveLength(1)
    expect(whatIfOf(fourth, copy)?.changes).toHaveLength(2)
    expect(whatIfOf(fourth, copy)?.name).toBe('Coding agent frees its place while it asks Bedrock copy')
    expect(edit(fourth, (draft) => duplicateWhatIf(draft, 'w_nothing'))[1]).toBeNull()
  })

  it('keeps a copy’s name inside 60 characters', () => {
    const [first, id] = edit(week(), (draft) => addWhatIf(draft, { name: 'z'.repeat(60) }, graph))
    const [second, copy] = edit(first, (draft) => duplicateWhatIf(draft, id))
    expect(whatIfOf(second, copy)?.name).toBe(`${'z'.repeat(55)} copy`)
  })

  it('deletes one and leaves the others', () => {
    const [first, a] = edit(week(), (draft) => addWhatIf(draft, { name: 'A' }, graph))
    const [second] = edit(first, (draft) => addWhatIf(draft, { name: 'B' }, graph))
    const [third] = edit(second, (draft) => deleteWhatIf(draft, a))
    expect(whatIfsOf(third).map((whatIf) => whatIf.name)).toEqual(['B'])
    expect(edit(third, (draft) => deleteWhatIf(draft, 'w_nothing'))[0]).toBe(third)
  })

  it('takes one change out by its place, and nothing for a place that is not there', () => {
    const [first, id] = edit(week(), (draft) => addWhatIf(draft, { name: 'Tried', changes: [{ target: reviewer, set: { workers: 2 } }, { target: bedrock, set: { takes: 18 } }] }, graph))
    const [second] = edit(first, (draft) => removeChange(draft, id, 1, graph))
    expect(only(second).changes).toEqual([{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    expect(edit(second, (draft) => removeChange(draft, id, 5, graph))[0]).toBe(second)
  })

  it('says which shapes and connectors a what-if changes', () => {
    const whatIf: WhatIf = { id: 'w', name: 'x', changes: [{ target: { concept: 'reviewer' }, set: { workers: 2 } }, { target: reviewer, set: { takes: 5 } }, { target: call, set: { parks: true } }] }
    expect(changedBy(whatIf, graph)).toEqual({ stations: ['reviewer', 'second'], links: ['c1'] })
  })
})

describe('4.6: double the work that arrives', () => {
  it('knows the sources that send work, in reading order', () => {
    expect(sourcesOf(graph).map((station) => station.label)).toEqual(['Chat message', 'Webhook', 'Manual run'])
  })

  it('makes "Twice the work": half the gap at each source that sends; bursts and the scenario’s own are untouched', () => {
    const before = week({ starts: [{ at: { node: 'chat' }, when: 0, count: 50 }] })
    const [after, id] = pressed(before, graph, null)
    const made = only(after)
    expect(made.id).toBe(id)
    expect(made.name).toBe('Twice the work')
    // Manual run sends only when asked: there is nothing to halve.
    expect(made.changes).toEqual([
      { target: { node: 'chat' }, set: { every: 900 } },
      { target: { node: 'hook' }, set: { every: 900 } },
    ])
    expect(after.starts).toEqual(before.starts)
    expect(after.changes).toEqual([])
    expect(loadFactor(made, after, graph)).toBe(2)
  })

  it('doubles the what-if it made where it stands, from none to 64 times the work; the name follows, and at 64 nothing is written', () => {
    let scenario = week()
    const names: string[] = []
    const factors: Array<number | null> = []
    const ids = new Set<string>()
    let onStage: string | null = null
    for (let i = 0; i < 6; i++) {
      const [next, id] = pressed(scenario, graph, onStage)
      scenario = next
      onStage = id
      ids.add(id)
      names.push(only(scenario).name)
      factors.push(loadFactor(only(scenario), scenario, graph))
    }
    expect(names).toEqual(['Twice the work', '4 times the work', '8 times the work', '16 times the work', '32 times the work', '64 times the work'])
    expect(factors).toEqual([2, 4, 8, 16, 32, 64])
    expect(ids.size).toBe(1)
    expect(only(scenario).changes).toEqual([
      { target: { node: 'chat' }, set: { every: 1800 / 64 } },
      { target: { node: 'hook' }, set: { every: 1800 / 64 } },
    ])
    expect(pushAnswer(scenario, graph, onStage)).toEqual({ no: 'most' })
  })

  it('writes nothing where twice the work on the stage would be more than 64 times the scenario’s: no load that is less than double', () => {
    const storm: ScenarioChange[] = [{ target: { node: 'chat' }, set: { every: 1800 / 48 } }, { target: { node: 'hook' }, set: { every: 1800 / 48 } }]
    const [far, id] = edit(week(), (draft) => addWhatIf(draft, { name: 'A storm', changes: storm }, graph))
    expect(loadFactor(only(far), far, graph)).toBe(48)
    expect(pushAnswer(far, graph, id)).toEqual({ no: 'most' })
  })

  it('doubles what is on the stage: from “No what-if” a what-if that already sends twice the work is the answer as it is, whatever its name', () => {
    // The reference example's case: a what-if a person named, of twice the work. A press from the scenario itself wrote four times the work under that name.
    const [named, id] = edit(week(), (draft) => addWhatIf(draft, { name: 'Twice the tickets', changes: [{ target: { node: 'chat' }, set: { every: 900 } }, { target: { node: 'hook' }, set: { every: 900 } }] }, graph))
    expect(pushAnswer(named, graph, null)).toEqual({ show: id })
  })

  it('leaves a what-if a person named as it is: the doubled work is a what-if of its own, named by what it sends, and that one is doubled where it stands', () => {
    const [first, id] = pressed(week(), graph, null)
    const [named] = edit(first, (draft) => renameWhatIf(draft, id, 'Black Friday'))
    const [second, made] = pressed(named, graph, id)
    expect(made).not.toBe(id)
    expect(whatIfsOf(second).map((whatIf) => [whatIf.name, loadFactor(whatIf, second, graph)])).toEqual([['Black Friday', 2], ['4 times the work', 4]])
    expect(whatIfOf(second, id)).toBe(whatIfOf(named, id))
    const [third, again] = pressed(second, graph, made)
    expect(again).toBe(made)
    expect(whatIfsOf(third).map((whatIf) => [whatIf.name, loadFactor(whatIf, third, graph)])).toEqual([['Black Friday', 2], ['8 times the work', 8]])
  })

  it('over “Half the work” the answer is the scenario itself: “No what-if” sends twice that, and nothing is written', () => {
    const half: ScenarioChange[] = [{ target: { node: 'chat' }, set: { every: 3600 } }, { target: { node: 'hook' }, set: { every: 3600 } }]
    const [first, id] = edit(week(), (draft) => addWhatIf(draft, { name: 'Half the work', changes: half }, graph))
    expect(pushAnswer(first, graph, id)).toEqual({ show: null })
    // From “No what-if” it is no load to double: “Twice the work” is made beside it.
    const [second] = pressed(first, graph, null)
    expect(whatIfsOf(second).map((whatIf) => whatIf.name)).toEqual(['Half the work', 'Twice the work'])
  })

  it('over a what-if that sends less than twice the work, made on the card, the answer is a what-if of its own at half its gaps', () => {
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, { node: 'chat' }, { every: 1200 }, graph))
    const [card] = edit(first, (draft) => tryChange(draft, id, { node: 'hook' }, { every: 1200 }, graph))
    expect(loadFactor(only(card), card, graph)).toBe(1.5)
    const [after, made] = pressed(card, graph, id)
    expect(whatIfOf(after, id)).toBe(whatIfOf(card, id))
    expect(whatIfOf(after, made)?.name).toBe('3 times the work')
    expect(whatIfOf(after, made)?.changes).toEqual([
      { target: { node: 'chat' }, set: { every: 600 } },
      { target: { node: 'hook' }, set: { every: 600 } },
    ])
  })

  it('halves the gap each source has on the stage, whatever else the what-if there holds; what it holds beside its load is not carried over', () => {
    // One source three times as often, the other as the scenario has it, and a second agent.
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, { node: 'chat' }, { every: 600 }, graph))
    const [mixed] = edit(first, (draft) => tryChange(draft, id, agent, { workers: 2 }, graph))
    const [after, made] = pressed(mixed, graph, id)
    expect(whatIfOf(after, id)).toBe(whatIfOf(mixed, id))
    expect(whatIfOf(after, made)?.changes).toEqual([
      { target: { node: 'chat' }, set: { every: 300 } },
      { target: { node: 'hook' }, set: { every: 900 } },
    ])
    // No common factor: such a load has no name of its own, and its first change says it.
    expect(whatIfOf(after, made)?.name).toBe('Chat message: starts work every 5 min and 1 more')
  })

  it('from “No what-if” makes “Twice the work” beside a what-if that sends four times the work, and leaves that one alone', () => {
    const [twice, id] = pressed(week(), graph, null)
    const [four] = pressed(twice, graph, id)
    const [again, made] = pressed(four, graph, null)
    expect(made).not.toBe(id)
    expect(whatIfsOf(again).map((whatIf) => [whatIf.name, loadFactor(whatIf, again, graph)])).toEqual([['4 times the work', 4], ['Twice the work', 2]])
  })

  it('begins from the scenario when the what-if on the stage holds no load: twice the work, not twice a what-if elsewhere', () => {
    const [twice, load] = pressed(week(), graph, null)
    const [four] = pressed(twice, graph, load)
    const [withAgent, other] = edit(four, (draft) => tryChange(draft, null, agent, { workers: 2 }, graph))
    const [after, made] = pressed(withAgent, graph, other)
    expect(whatIfOf(after, made)?.name).toBe('Twice the work')
    expect(whatIfOf(after, load)?.name).toBe('4 times the work')
    expect(whatIfOf(after, other)).toBe(whatIfOf(withAgent, other))
  })

  it('halves the gap in force in the scenario, not the drawn one (walk 1, steps 6 and 8)', () => {
    const [first, id] = pressed(week(), graph, null)
    const [second] = edit(first, (draft) => keepInScenario(draft, id))
    expect(second.changes.map((change) => describeChange(change, graph))).toEqual(['Chat message: starts work every 15 min (drawn: every 30 min)', 'Webhook: starts work every 15 min (drawn: every 30 min)'])
    expect(whatIfsOf(second)).toEqual([])
    const [third] = pressed(second, graph, null)
    expect(only(third).name).toBe('Twice the work')
    expect(only(third).changes.map((change) => change.set)).toEqual([{ every: 450 }, { every: 450 }])
    expect(loadFactor(only(third), third, graph)).toBe(2)
  })

  it('tells a load what-if from any other', () => {
    const scenario = week()
    const of = (changes: ScenarioChange[]): number | null => loadFactor({ id: 'w', name: 'x', changes }, scenario, graph)
    expect(of([])).toBeNull()
    expect(of([{ target: { node: 'chat' }, set: { every: 900 } }])).toBeNull() // not every source
    expect(of([{ target: { node: 'chat' }, set: { every: 900 } }, { target: { node: 'hook' }, set: { every: 450 } }])).toBeNull() // no common factor
    expect(of([{ target: { node: 'chat' }, set: { every: 900 } }, { target: { node: 'hook' }, set: { every: 900 } }, { target: reviewer, set: { workers: 2 } }])).toBeNull()
    expect(of([{ target: { node: 'chat' }, set: { every: 900, varies: 0 } }, { target: { node: 'hook' }, set: { every: 900 } }])).toBeNull()
    expect(of([{ target: { node: 'chat' }, set: { every: 3600 } }, { target: { node: 'hook' }, set: { every: 3600 } }])).toBe(0.5) // "Half the work"
    expect(of([{ target: { node: 'chat' }, set: { every: 180 } }, { target: { node: 'hook' }, set: { every: 180 } }])).toBe(10)
    expect(of([{ target: { node: 'chat' }, set: { every: 0 } }, { target: { node: 'hook' }, set: { every: 0 } }])).toBeNull()
  })

  it('writes nothing when no source sends work, in the scenario or on the stage', () => {
    const quiet = graphOf([{ id: 'a', role: 'source', every: 0 }, { id: 'b' }], [{ id: 'e', from: 'a', to: 'b' }])
    expect(pushAnswer(week(), quiet, null)).toEqual({ no: 'silent' })
    const stopped: ScenarioChange[] = [{ target: { node: 'chat' }, set: { every: 0 } }, { target: { node: 'hook' }, set: { every: 0 } }]
    const [still, id] = edit(week(), (draft) => addWhatIf(draft, { name: 'Nothing arrives', changes: stopped }, graph))
    expect(pushAnswer(still, graph, id)).toEqual({ no: 'silent' })
  })
})

describe('walk 1, steps 5 to 8, as data on the example "AI software factory"', () => {
  const doc = loadSample('ai-software-factory')
  if (!doc) throw new Error('the sample is gone')
  const sample = readFactory(doc)
  const coding = [...sample.stations.values()].find((station) => station.parent === null && station.label === 'Coding agent')
  if (!coding) throw new Error('no Coding agent')
  const codingAgent = nodeRefOf(coding)
  /** "Chat message: starts work every 30 min (drawn: every 1 h)": a source sending twice as often, in the words of rule 6, from what is drawn. */
  const twiceAsOften = (source: { label: string; every: number }): string => `${source.label}: ${fieldWords('every', source.every / 2)} (drawn: ${fieldWords('every', source.every, true)})`

  it('step 5: one what-if "Twice the work" that halves the gap at each source; bursts untouched', () => {
    const before = week({ starts: [{ at: nodeRefOf(sourcesOf(sample)[0]), when: 0, count: 50 }] })
    const [after, id] = pressed(before, sample, null)
    const made = only(after)
    expect(made.id).toBe(id)
    expect(made.name).toBe('Twice the work')
    // Walk 1, step 6 lists three: Product is a source by its concept, but no hand-off leaves it (the core's rule 17).
    expect(sourcesOf(sample).map((source) => source.label)).toEqual(['Chat message', 'Webhook', 'Schedule'])
    expect(made.changes).toHaveLength(3)
    for (const source of sourcesOf(sample)) {
      const now = inForce(sample, after, made, nodeRefOf(source), 'every')
      expect(now, source.label).toEqual({ value: source.every / 2, from: 'whatIf', drawn: source.every })
    }
    // Each line reads from the drawing: how often the example's sources send is the example's to tune (7.4).
    expect(whatIfLines(made, sample)).toEqual(sourcesOf(sample).map(twiceAsOften))
    expect(after.starts).toEqual(before.starts)
    expect(loadFactor(made, after, sample)).toBe(2)
  })

  it('step 6: its changes become the scenario’s own, and the what-if is gone', () => {
    const [pushed, id] = pressed(week(), sample, null)
    const moved = only(pushed).changes
    const [kept] = edit(pushed, (draft) => keepInScenario(draft, id))
    expect(kept.changes).toEqual(moved)
    expect(whatIfsOf(kept)).toEqual([])
    expect(kept.changes.map((change) => describeChange(change, sample))).toEqual(sourcesOf(sample).map(twiceAsOften))
  })

  it('step 7: the first edit makes "Coding agent: 2 at once", the second changes the number, the drawn number empties it', () => {
    expect(coding.workers).toBe(1)
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, codingAgent, { workers: 2 }, sample))
    expect(only(first).name).toBe('Coding agent: 2 at once')
    const [second] = edit(first, (draft) => tryChange(draft, id, codingAgent, { workers: 3 }, sample))
    expect(only(second).changes).toEqual([{ target: codingAgent, set: { workers: 3 } }])
    const [third] = edit(second, (draft) => tryChange(draft, id, codingAgent, { workers: 2 }, sample))
    expect(only(third).name).toBe('Coding agent: 2 at once')
    const [fourth] = edit(third, (draft) => tryChange(draft, id, codingAgent, { workers: 1 }, sample))
    expect(only(fourth).id).toBe(id)
    expect(only(fourth).changes).toEqual([])
    expect(whatIfLines(only(fourth), sample)).toEqual(['Nothing in it yet.'])
  })

  it('step 8: the patch sets workers: 2 on that shape, and says so', () => {
    const [first] = edit(week(), (draft) => tryChange(draft, null, codingAgent, { workers: 2 }, sample))
    expect(adoptPatches(only(first), sample)).toEqual({ nodes: [{ at: codingAgent, factory: { workers: 2 } }], edges: [], say: 'Written into the drawing: Coding agent is now 2 at once.' })
  })
})

describe('an edit that is not taken says so', () => {
  it('returns nothing for a shape or connector that is not in the diagram, and makes no what-if of it', () => {
    const [after, id] = edit(week(), (draft) => tryChange(draft, null, { node: 'gone' }, { workers: 2 }, graph))
    expect(id).toBe('')
    expect(whatIfsOf(after)).toEqual([])
    expect(edit(week(), (draft) => tryChange(draft, null, { edge: 'gone' }, { parks: true }, graph))[1]).toBe('')
    // Into a what-if that is there: it holds what it held.
    const [first, held] = edit(week(), (draft) => tryChange(draft, null, reviewer, { workers: 2 }, graph))
    const [second, none] = edit(first, (draft) => tryChange(draft, held, { node: 'gone' }, { workers: 2 }, graph))
    expect(none).toBe('')
    expect(only(second)).toEqual(only(first))
  })

  it('returns nothing for the forty-first change, and the id for a number of a shape it already holds', () => {
    const shapes: Shape[] = [{ id: 'src', role: 'source', every: 600 }, ...Array.from({ length: 41 }, (_, i): Shape => ({ id: `n${i}`, label: `N${i}`, workers: 1, takes: 60 }))]
    const wide = graphOf(shapes, [{ id: 'e', from: 'src', to: 'n0' }])
    let scenario = week()
    let id: ID | null = null
    for (let i = 0; i < 40; i++) [scenario, id] = edit(scenario, (draft) => tryChange(draft, id, { node: `n${i}` }, { workers: 2 }, wide))
    expect(only(scenario).changes).toHaveLength(WHAT_IF_LIMITS.changes)
    const [full, dropped] = edit(scenario, (draft) => tryChange(draft, id, { node: 'n40' }, { workers: 2 }, wide))
    expect(dropped).toBe('')
    expect(only(full)).toEqual(only(scenario))
    const [changed, taken] = edit(full, (draft) => tryChange(draft, id, { node: 'n7' }, { workers: 3 }, wide))
    expect(taken).toBe(id)
    expect(only(changed).changes[7]).toEqual({ target: { node: 'n7' }, set: { workers: 3 } })
  })

  it('keeps to what a file keeps', () => {
    expect(WHAT_IF_LIMITS).toEqual({ whatIfs: FACTORY_LIMITS.whatIfs, changes: FACTORY_LIMITS.whatIfChanges, name: FACTORY_LIMITS.whatIfName })
  })
})

describe('4.6 with a storm kept in the scenario, and with only what is listed', () => {
  const one = graphOf(
    [
      { id: 'tickets', label: 'Ticket', role: 'source', every: 600 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 300 },
    ],
    [{ id: 'e1', from: 'tickets', to: 'agent' }],
  )
  const tickets: Target = { node: 'tickets' }

  it('pushes a source whose rate a fault changes for a while: half the gap it has for the whole run', () => {
    const storm = week({ changes: [{ target: tickets, set: { every: 60 }, from: HOUR, until: HOUR + 900 }] })
    const [after, id] = pressed(storm, one, null)
    expect(id).not.toBe('')
    expect(only(after).name).toBe('Twice the work')
    expect(only(after).changes).toEqual([{ target: { node: 'tickets' }, set: { every: 300 } }])
    expect(loadFactor(only(after), after, one)).toBe(2)
    // The storm is the scenario's own still.
    expect(after.changes).toEqual(storm.changes)
    const [again] = pressed(after, one, id)
    expect(only(again).name).toBe('4 times the work')
    expect(only(again).changes).toEqual([{ target: { node: 'tickets' }, set: { every: 150 } }])
  })

  it('writes nothing for a scenario that sends only what is listed: the bursts are all that arrives', () => {
    const listed = week({ load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }] })
    expect(pushAnswer(listed, one, null)).toEqual({ no: 'listed' })
  })
})

describe('the sources that send work of their own are the ones the engine sends from (3.2, a)', () => {
  const day = scenarioOf({ name: 'A day and a night', load: 'stream', clock: { lasts: DAY } })
  /** How many pieces of work a day starts, as drawn and with these changes. */
  const started = (of: FactoryGraph, changes: ScenarioChange[] = []): number => simulate(of, day, { extra: { changes } }).totals.started

  it('leaves out a shape that starts work by default and that no hand-off leaves: the engine sends nothing from it', () => {
    const doc = factoryDoc(
      [
        { id: 'chat', label: 'Chat message', role: 'source', every: 1800 },
        { id: 'hook', label: 'Webhook', every: 3600, z: 200 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 600 },
        { id: 'docs', label: 'Docs' },
      ],
      [
        { id: 'e1', from: 'chat', to: 'agent' },
        { id: 'r1', from: 'hook', to: 'docs', role: 'link' },
      ],
    )
    // A source by what it is made from, with no role stored (the kit stores one for every shape it draws).
    doc.nodes.hook.concept = 'webhook'
    delete doc.nodes.hook.factory?.role
    const lone = readFactory(doc)
    expect(lone.stations.get('hook')?.role).toBe('source')
    expect(lone.entries).toEqual(['chat'])
    expect(sourcesOf(lone).map((source) => source.label)).toEqual(['Chat message'])
    const [after] = pressed(week(), lone, null)
    expect(whatIfLines(only(after), lone)).toEqual(['Chat message: starts work every 15 min (drawn: every 30 min)'])
    // Twice the work is twice what the engine starts.
    const twice = started(lone, only(after).changes) / started(lone)
    expect(twice).toBeGreaterThan(1.8)
    expect(twice).toBeLessThan(2.2)
  })

  it('takes a shape somebody made a source though no hand-off leaves it: the engine sends from it', () => {
    const lone = graphOf(
      [
        { id: 'chat', label: 'Chat message', role: 'source', every: 1800 },
        { id: 'product', label: 'Product', role: 'source', every: 3600, z: 200 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 600 },
        { id: 'docs', label: 'Docs' },
      ],
      [
        { id: 'e1', from: 'chat', to: 'agent' },
        { id: 'r1', from: 'product', to: 'docs', role: 'link' },
      ],
    )
    expect(lone.entries).toEqual(['chat', 'product'])
    expect(sourcesOf(lone).map((source) => source.label)).toEqual(['Chat message', 'Product'])
    const [after] = pressed(week(), lone, null)
    expect(whatIfLines(only(after), lone)).toEqual(['Chat message: starts work every 15 min (drawn: every 30 min)', 'Product: starts work every 30 min (drawn: every hour)'])
    expect(loadFactor(only(after), after, lone)).toBe(2)
    // No source the engine sends from is left out: twice the work is twice what starts.
    const twice = started(lone, only(after).changes) / started(lone)
    expect(twice).toBeGreaterThan(1.8)
    expect(twice).toBeLessThan(2.2)
  })

  it('takes the shape that stands in as the start where nothing starts work', () => {
    const single = graphOf([{ id: 'step', label: 'Only step', takes: 60 }], [])
    expect(single.entries).toEqual(['step'])
    expect(sourcesOf(single).map((source) => source.label)).toEqual(['Only step'])
    const [after] = pressed(week(), single, null)
    expect(only(after).name).toBe('Twice the work')
    expect(only(after).changes).toEqual([{ target: { node: 'step' }, set: { every: sourcesOf(single)[0].every / 2 } }])
    const twice = started(single, only(after).changes) / started(single)
    expect(twice).toBeGreaterThan(1.8)
    expect(twice).toBeLessThan(2.2)
  })
})

describe('4.6 and rule 6: the name of a load what-if says the load it holds, whichever way it was made', () => {
  const one = graphOf(
    [
      { id: 'tickets', label: 'New ticket', role: 'source', every: 600 },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 300 },
    ],
    [{ id: 'e1', from: 'tickets', to: 'agent' }],
  )
  const tickets: Target = { node: 'tickets' }

  it('a what-if made on the card is left as it is: the doubled work is “4 times the work” beside it, and that one is doubled where it stands', () => {
    // The card's "Twice as often" on the one source of a diagram: a load what-if, named by rule 6.
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, tickets, { every: 300 }, one))
    expect(only(first).name).toBe('New ticket: starts work every 5 min')
    expect(loadFactor(only(first), first, one)).toBe(2)
    const [second, made] = pressed(first, one, id)
    expect(whatIfsOf(second).map((whatIf) => [whatIf.name, whatIf.changes])).toEqual([
      ['New ticket: starts work every 5 min', [{ target: { node: 'tickets' }, set: { every: 300 } }]],
      ['4 times the work', [{ target: { node: 'tickets' }, set: { every: 150 } }]],
    ])
    const [third, again] = pressed(second, one, made)
    expect(again).toBe(made)
    expect(whatIfsOf(third).map((whatIf) => whatIf.name)).toEqual(['New ticket: starts work every 5 min', '8 times the work'])
  })

  it('the same with every source changed by hand: “… and 1 more” stays, and “4 times the work” is made beside it', () => {
    const [first, id] = edit(week(), (draft) => tryChange(draft, null, { node: 'chat' }, { every: 900 }, graph))
    const [second] = edit(first, (draft) => tryChange(draft, id, { node: 'hook' }, { every: 900 }, graph))
    expect(only(second).name).toBe('Chat message: starts work every 15 min and 1 more')
    const [third, made] = pressed(second, graph, id)
    expect(whatIfsOf(third).map((whatIf) => whatIf.name)).toEqual(['Chat message: starts work every 15 min and 1 more', '4 times the work'])
    expect(whatIfOf(third, made)?.changes.map((change) => change.set)).toEqual([{ every: 450 }, { every: 450 }])
  })

  it('an edit of the card follows the name a press gave: the new load, or the change in words when the load has no name', () => {
    const [first, id] = pressed(week(), one, null)
    expect(only(first).name).toBe('Twice the work')
    const [second] = edit(first, (draft) => tryChange(draft, id, tickets, { every: 150 }, one))
    expect(only(second).name).toBe('4 times the work')
    // Two and a half times the work is no name: the change says itself.
    const [third] = edit(second, (draft) => tryChange(draft, id, tickets, { every: 240 }, one))
    expect(only(third).name).toBe('New ticket: starts work every 4 min')
    // It holds a number a person set on the card now: a press leaves it, and the doubled work is a load with a name again.
    const [fourth, made] = pressed(third, one, id)
    expect(made).not.toBe(id)
    expect(whatIfsOf(fourth).map((whatIf) => whatIf.name)).toEqual(['New ticket: starts work every 4 min', '5 times the work'])
    // An edit that writes nothing leaves the name where it is.
    expect(edit(first, (draft) => tryChange(draft, id, tickets, { every: 300 }, one))[0]).toBe(first)
  })

  it('a load what-if emptied by hand is not named for a load any more', () => {
    const [first, id] = pressed(week(), one, null)
    const [second] = edit(first, (draft) => tryChange(draft, id, tickets, { every: 600 }, one))
    expect(only(second).changes).toEqual([])
    expect(only(second).name).toBe('New what-if')
    const [third] = edit(first, (draft) => resetTargets(draft, id, [tickets], one))
    expect(only(third).name).toBe('New what-if')
    const [fourth] = edit(first, (draft) => removeChange(draft, id, 0, one))
    expect(only(fourth).name).toBe('New what-if')
  })

  it('with more in it than a load the name stays, and so does a name a person typed', () => {
    const [first, id] = pressed(week(), one, null)
    const [second] = edit(first, (draft) => tryChange(draft, id, { node: 'agent' }, { workers: 2 }, one))
    expect(only(second).name).toBe('Twice the work')
    expect(only(second).changes).toHaveLength(2)
    const [named] = edit(first, (draft) => renameWhatIf(draft, id, 'Black Friday'))
    const [edited] = edit(named, (draft) => tryChange(draft, id, tickets, { every: 150 }, one))
    expect(only(edited).name).toBe('Black Friday')
    expect(loadFactor(only(edited), edited, one)).toBe(4)
  })
})

describe('rule 6 when the drawing changes under a what-if', () => {
  const shapes: Shape[] = [
    { id: 'chat', label: 'Chat message', role: 'source', every: 1800 },
    { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 600 },
    { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, hours: 'office' },
    { id: 'bedrock', label: 'Bedrock', by: 'system', workers: 8, takes: 6 },
  ]
  const connectors: ConnectorSpec[] = [
    { id: 'e1', from: 'chat', to: 'agent' },
    { id: 'e2', from: 'agent', to: 'reviewer' },
    { id: 'c1', from: 'agent', to: 'bedrock', role: 'call' },
  ]
  const open = (): { id: ID; scenario: () => Scenario; graph: () => FactoryGraph } => {
    useDoc.getState().setDocument(factoryDoc(shapes, connectors))
    const id = useDoc.getState().addScenario({ name: 'A working week', load: 'stream', clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 1 } })
    return {
      id,
      scenario: () => scenariosOf(useDoc.getState().doc).find((one) => one.id === id) as Scenario,
      graph: () => readFactory(useDoc.getState().doc),
    }
  }

  it('a shape of the first change is deleted: the name it got by itself follows, in the same undo step', () => {
    const { id, scenario, graph: now } = open()
    let w = ''
    useDoc.getState().updateScenario(id, (draft) => {
      w = tryChange(draft, null, { node: 'reviewer' }, { workers: 2 }, now())
      tryChange(draft, w, { node: 'bedrock' }, { takes: 18 }, now())
    })
    expect(only(scenario()).name).toBe('Reviewer: 2 at once and 1 more')
    const before = scenario()
    const graphBefore = now()
    useDoc.getState().begin()
    useDoc.getState().removeNodes(['reviewer'])
    useDoc.getState().updateScenario(id, (draft) => void followDrawing(draft, before, graphBefore, now()))
    useDoc.getState().commit()
    expect(only(scenario())).toEqual({ id: w, name: 'Bedrock: takes 18 s', changes: [{ target: { node: 'bedrock' }, set: { takes: 18 } }] })
    // And it goes on following.
    useDoc.getState().updateScenario(id, (draft) => void tryChange(draft, w, { node: 'agent' }, { workers: 3 }, now()))
    expect(only(scenario()).name).toBe('Bedrock: takes 18 s and 1 more')
    useDoc.getState().undo()
    useDoc.getState().undo()
    expect(only(scenario()).name).toBe('Reviewer: 2 at once and 1 more')
    expect(only(scenario()).changes).toHaveLength(2)
  })

  it('a shape is renamed: the name follows, and the next edit keeps following', () => {
    const { id, scenario, graph: now } = open()
    let w = ''
    useDoc.getState().updateScenario(id, (draft) => {
      w = tryChange(draft, null, { node: 'reviewer' }, { workers: 2 }, now())
    })
    const before = scenario()
    const graphBefore = now()
    useDoc.getState().begin()
    useDoc.getState().updateNode('reviewer', { label: 'Senior reviewer' })
    useDoc.getState().updateScenario(id, (draft) => void followDrawing(draft, before, graphBefore, now()))
    useDoc.getState().commit()
    expect(only(scenario()).name).toBe('Senior reviewer: 2 at once')
    useDoc.getState().updateScenario(id, (draft) => void tryChange(draft, w, { node: 'reviewer' }, { workers: 3 }, now()))
    expect(only(scenario()).name).toBe('Senior reviewer: 3 at once')
    useDoc.getState().undo()
    useDoc.getState().undo()
    expect(only(scenario()).name).toBe('Reviewer: 2 at once')
  })

  it('never moves a name a person typed, nor the name a ready-made what-if brought', () => {
    const typed = week({
      whatIfs: [
        { id: 'w1', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] },
        { id: 'w2', name: 'Reviewer: 2 at once', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] },
      ],
    })
    const was = graphOf(shapes, connectors)
    const renamed = graphOf(
      shapes.map((shape) => (shape.id === 'reviewer' ? { ...shape, label: 'Senior reviewer' } : shape)),
      connectors,
    )
    const [after, moved] = edit(typed, (draft) => followDrawing(draft, typed, was, renamed))
    expect(moved).toBe(true)
    expect(whatIfsOf(after).map((whatIf) => whatIf.name)).toEqual(['A second reviewer', 'Senior reviewer: 2 at once'])
    // Nothing changed under it: nothing is written.
    const [same, none] = edit(typed, (draft) => followDrawing(draft, typed, was, was))
    expect(none).toBe(false)
    expect(same).toBe(typed)
    // A what-if left with no change by a delete is a new one by name.
    const gone = graphOf(
      shapes.filter((shape) => shape.id !== 'reviewer'),
      connectors.filter((connector) => connector.to !== 'reviewer'),
    )
    const emptied = produce(typed, (draft) => {
      for (const whatIf of draft.whatIfs ?? []) whatIf.changes = []
    })
    const [left] = edit(emptied, (draft) => followDrawing(draft, typed, was, gone))
    expect(whatIfsOf(left).map((whatIf) => whatIf.name)).toEqual(['A second reviewer', 'New what-if'])
    expect(whatIfLines(whatIfsOf(left)[1], gone)).toEqual(['Nothing in it yet.'])
  })
})

describe('a what-if and the thing to try that made it (ai-factory-toc.md, T5.4 and T9.7)', () => {
  const two: ScenarioChange[] = [{ target: { node: 'reviewer' }, set: { workers: 2 } }]

  it('a what-if made with a thing to try carries it, as a file keeps it; what is no id is left out', () => {
    const made = produce(week(), (draft) => {
      addWhatIf(draft, { name: 'One more at once', play: 'oneMore', changes: two }, graph)
      addWhatIf(draft, { changes: two, play: 'not an id!' }, graph)
      addWhatIf(draft, { changes: two, play: 'constructor' }, graph)
      addWhatIf(draft, { changes: two }, graph)
    })
    expect(whatIfsOf(made).map((whatIf) => whatIf.play)).toEqual(['oneMore', undefined, undefined, undefined])
    expect(whatIfsOf(made)[0]).toEqual({ id: expect.any(String), name: 'One more at once', play: 'oneMore', changes: two })
    for (const whatIf of whatIfsOf(made).slice(1)) expect('play' in whatIf).toBe(false)
  })

  it('marking a what-if gives it a name that no longer follows its changes, and the thing to try; nothing asked leaves it as it is', () => {
    let id = ''
    const made = produce(week(), (draft) => {
      id = addWhatIf(draft, { changes: two }, graph)
    })
    expect(whatIfOf(made, id)?.name).toBe('Reviewer: 2 at once')
    const marked = produce(made, (draft) => {
      markWhatIf(draft, id, { name: '  Open when   work is waiting ', play: 'allHours' })
      tryChange(draft, id, { node: 'reviewer' }, { workers: 3 }, graph)
    })
    expect(whatIfOf(marked, id)).toEqual({ id, name: 'Open when work is waiting', play: 'allHours', changes: [{ target: { node: 'reviewer' }, set: { workers: 3 } }] })
    expect(produce(made, (draft) => markWhatIf(draft, id, {}))).toBe(made)
    expect(produce(made, (draft) => markWhatIf(draft, id, { name: '   ', play: '' }))).toBe(made)
    expect(produce(made, (draft) => markWhatIf(draft, 'gone', { name: 'A name' }))).toBe(made)
  })

  it('holds exactly these changes: the same shapes and connectors with the same numbers, whatever their order', () => {
    const whatIf: WhatIf = { id: 'w', name: 'Two things', changes: [{ target: { node: 'reviewer' }, set: { workers: 2, hours: 'always' } }, { target: { node: 'agent' }, set: { workers: 3 } }] }
    expect(holdsExactly(whatIf, [{ target: { node: 'agent' }, set: { workers: 3 } }, { target: { node: 'reviewer' }, set: { hours: 'always', workers: 2 } }], graph)).toBe(true)
    // Split over two changes of the same shape, it is the same what-if.
    expect(holdsExactly(whatIf, [{ target: { node: 'reviewer' }, set: { workers: 2 } }, { target: { node: 'agent' }, set: { workers: 3 } }, { target: { node: 'reviewer' }, set: { hours: 'always' } }], graph)).toBe(true)
    // One number off, one change more, one change fewer, nothing at all: not the same.
    expect(holdsExactly(whatIf, [{ target: { node: 'reviewer' }, set: { workers: 3, hours: 'always' } }, { target: { node: 'agent' }, set: { workers: 3 } }], graph)).toBe(false)
    expect(holdsExactly(whatIf, [...whatIf.changes, { target: { node: 'bedrock' }, set: { workers: 16 } }], graph)).toBe(false)
    expect(holdsExactly(whatIf, [whatIf.changes[0]], graph)).toBe(false)
    expect(holdsExactly(whatIf, [{ target: { node: 'reviewer' }, set: { workers: 2 } }, { target: { node: 'agent' }, set: { workers: 3 } }], graph)).toBe(false)
    expect(holdsExactly({ id: 'e', name: 'Empty', changes: [] }, [], graph)).toBe(false)
  })

  it('a change of a concept counts for every shape of it; a change for a while is none of a what-if\'s', () => {
    const both: WhatIf = { id: 'w', name: 'A second reviewer', changes: [{ target: { concept: 'reviewer' }, set: { workers: 2 } }] }
    expect(holdsExactly(both, [{ target: { node: 'reviewer' }, set: { workers: 2 } }, { target: { node: 'second' }, set: { workers: 2 } }], graph)).toBe(true)
    expect(holdsExactly(both, [{ target: { concept: 'reviewer' }, set: { workers: 2 } }], graph)).toBe(true)
    expect(holdsExactly(both, [{ target: { node: 'reviewer' }, set: { workers: 2 } }], graph)).toBe(false)
    expect(holdsExactly(both, [{ target: { concept: 'reviewer' }, set: { workers: 2 }, from: 0, until: HOUR }], graph)).toBe(false)
  })
})
