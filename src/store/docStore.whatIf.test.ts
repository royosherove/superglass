import { beforeEach, describe, expect, it } from 'vitest'
import { BUILT_IN_SCENARIOS, createWhatIf } from '../model/factory'
import type { Scenario, WhatIf } from '../model/types'
import { useDoc } from './docStore'

/**
 * The what-if actions of the document store (docs/design/ai-factory-spec.md, 3.4): `setWhatIf`, `removeWhatIf`
 * and `adoptWhatIf`, each one step of undo.
 */

const s = () => useDoc.getState()
const scenario = (id: string): Scenario => {
  const found = s().doc.factory?.scenarios.find((one) => one.id === id)
  if (!found) throw new Error(`no scenario ${id}`)
  return found
}

/** Agent → Reviewer → Done, with a scenario of the document's own, and the ids of everything in it. */
function line() {
  const layerId = s().doc.layers[0].id
  const agent = s().addNode({ layerId, label: 'Agent', concept: 'agent', x: 0, z: 0 })
  const reviewer = s().addNode({ layerId, label: 'Reviewer', concept: 'reviewer', x: 300, z: 0 })
  const done = s().addNode({ layerId, label: 'Done', x: 600, z: 0 })
  const toReview = s().addEdge({ source: agent, target: reviewer }) as string
  const toDone = s().addEdge({ source: reviewer, target: done }) as string
  const id = s().addScenario({ name: 'A ticket' })
  return { agent, reviewer, done, toReview, toDone, id }
}

beforeEach(() => {
  s().newDocument('What-ifs')
})

describe('setWhatIf', () => {
  it('adds a what-if to a scenario that has none, then another after it', () => {
    const { id, reviewer } = line()
    expect('whatIfs' in scenario(id)).toBe(false)
    const second = createWhatIf({ name: 'A second reviewer', changes: [{ target: { node: reviewer }, set: { workers: 2 } }] })
    s().setWhatIf(id, second)
    expect(scenario(id).whatIfs).toEqual([second])
    const faster = createWhatIf({ name: 'A faster review', about: 'Half the time.', changes: [{ target: { node: reviewer }, set: { takes: 600 } }] })
    s().setWhatIf(id, faster)
    expect(scenario(id).whatIfs).toEqual([second, faster])
  })

  it('replaces the one with that id, where it stands', () => {
    const { id, reviewer } = line()
    const first = createWhatIf({ name: 'A second reviewer', changes: [{ target: { node: reviewer }, set: { workers: 2 } }] })
    const other = createWhatIf({ name: 'A faster review' })
    s().setWhatIf(id, first)
    s().setWhatIf(id, other)
    s().setWhatIf(id, { ...first, name: 'Three reviewers', changes: [{ target: { node: reviewer }, set: { workers: 3 } }] })
    expect(scenario(id).whatIfs?.map((one) => one.name)).toEqual(['Three reviewers', 'A faster review'])
    expect(scenario(id).whatIfs?.[0].id).toBe(first.id)
    expect(scenario(id).whatIfs?.[0].changes).toEqual([{ target: { node: reviewer }, set: { workers: 3 } }])
  })

  it('shares nothing with what was handed in', () => {
    const { id, reviewer } = line()
    const mine: WhatIf = createWhatIf({ name: 'A second reviewer', changes: [{ target: { node: reviewer }, set: { workers: 2 } }] })
    s().setWhatIf(id, mine)
    mine.name = 'Changed afterwards'
    mine.changes[0].set = { workers: 9 }
    mine.changes.push({ target: { node: reviewer }, set: { takes: 1 } })
    expect(scenario(id).whatIfs).toEqual([{ id: mine.id, name: 'A second reviewer', changes: [{ target: { node: reviewer }, set: { workers: 2 } }] }])
  })

  it('is one step of undo each time, and none when it changes nothing', () => {
    const { id, reviewer } = line()
    const whatIf = createWhatIf({ name: 'A second reviewer', changes: [{ target: { node: reviewer }, set: { workers: 2 } }] })
    const before = s().past.length
    s().setWhatIf(id, whatIf)
    expect(s().past.length).toBe(before + 1)
    // the same what-if again is no edit
    s().setWhatIf(id, JSON.parse(JSON.stringify(whatIf)) as WhatIf)
    expect(s().past.length).toBe(before + 1)
    s().setWhatIf(id, { ...whatIf, name: 'Two reviewers' })
    expect(s().past.length).toBe(before + 2)
    s().undo()
    expect(scenario(id).whatIfs?.[0].name).toBe('A second reviewer')
    s().undo()
    expect('whatIfs' in scenario(id)).toBe(false)
    s().redo()
    expect(scenario(id).whatIfs).toEqual([whatIf])
  })

  it('does nothing for a scenario the document does not have, a built-in one included', () => {
    line()
    const before = s().doc
    s().setWhatIf('nope', createWhatIf())
    s().setWhatIf(BUILT_IN_SCENARIOS[0].id, createWhatIf())
    expect(s().doc).toBe(before)
    expect(BUILT_IN_SCENARIOS[0].whatIfs).toBeUndefined()
  })
})

describe('removeWhatIf', () => {
  it('takes one out and leaves the others in their order', () => {
    const { id } = line()
    const [a, b, c] = [createWhatIf({ name: 'A' }), createWhatIf({ name: 'B' }), createWhatIf({ name: 'C' })]
    for (const one of [a, b, c]) s().setWhatIf(id, one)
    s().removeWhatIf(id, b.id)
    expect(scenario(id).whatIfs?.map((one) => one.name)).toEqual(['A', 'C'])
  })

  it('leaves a scenario that has none with no list', () => {
    const { id } = line()
    const only = createWhatIf({ name: 'A' })
    s().setWhatIf(id, only)
    s().removeWhatIf(id, only.id)
    expect('whatIfs' in scenario(id)).toBe(false)
    // and undo brings it back
    s().undo()
    expect(scenario(id).whatIfs).toEqual([only])
  })

  it('does nothing, and makes no undo step, for what is not there', () => {
    const { id } = line()
    const only = createWhatIf({ name: 'A' })
    s().setWhatIf(id, only)
    const before = s().doc
    const steps = s().past.length
    s().removeWhatIf(id, 'nope')
    s().removeWhatIf('nope', only.id)
    expect(s().doc).toBe(before)
    expect(s().past.length).toBe(steps)
  })
})

describe('adoptWhatIf: a what-if is written into the drawing', () => {
  it('writes every change into the shape or the connector it names and removes the what-if', () => {
    const { id, reviewer, toReview, agent } = line()
    s().updateNode(reviewer, { factory: { takes: 1200 } })
    const whatIf = createWhatIf({
      name: 'A second, faster reviewer',
      changes: [
        { target: { node: reviewer }, set: { workers: 2 } },
        { target: { node: reviewer }, set: { takes: 600 } },
        { target: { edge: toReview }, set: { share: 40 } },
      ],
    })
    const other = createWhatIf({ name: 'Another' })
    s().setWhatIf(id, whatIf)
    s().setWhatIf(id, other)
    s().adoptWhatIf(id, whatIf.id)
    expect(s().doc.nodes[reviewer].factory).toEqual({ takes: 600, workers: 2 })
    expect(s().doc.edges[toReview].factory).toEqual({ share: 40 })
    // nothing else is touched
    expect(s().doc.nodes[agent].factory).toBeUndefined()
    expect(scenario(id).whatIfs).toEqual([other])
  })

  it('writes a change of a concept into every shape of it', () => {
    const { id, reviewer, agent } = line()
    const layerId = s().doc.layers[0].id
    const second = s().addNode({ layerId, label: 'Reviewer 2', concept: 'reviewer', x: 300, z: 300 })
    const whatIf = createWhatIf({ name: 'Reviewers work nights', changes: [{ target: { concept: 'reviewer' }, set: { hours: 'always' } }] })
    s().setWhatIf(id, whatIf)
    s().adoptWhatIf(id, whatIf.id)
    expect(s().doc.nodes[reviewer].factory).toEqual({ hours: 'always' })
    expect(s().doc.nodes[second].factory).toEqual({ hours: 'always' })
    expect(s().doc.nodes[agent].factory).toBeUndefined()
    expect('whatIfs' in scenario(id)).toBe(false)
  })

  it('is one step: undo puts the shapes back as they were and the what-if back in its place', () => {
    const { id, reviewer, toReview } = line()
    const whatIf = createWhatIf({
      name: 'A second reviewer',
      changes: [
        { target: { node: reviewer }, set: { workers: 2 } },
        { target: { edge: toReview }, set: { share: 40 } },
      ],
    })
    s().setWhatIf(id, whatIf)
    const before = s().doc
    const steps = s().past.length
    s().adoptWhatIf(id, whatIf.id)
    expect(s().past.length).toBe(steps + 1)
    s().undo()
    expect(s().doc).toBe(before)
    expect(s().doc.nodes[reviewer].factory).toBeUndefined()
    expect(s().doc.edges[toReview].factory).toBeUndefined()
    expect(scenario(id).whatIfs).toEqual([whatIf])
    s().redo()
    expect(s().doc.nodes[reviewer].factory).toEqual({ workers: 2 })
    expect('whatIfs' in scenario(id)).toBe(false)
  })

  it('leaves out a change that names something that is gone, and still removes the what-if', () => {
    const { id, reviewer } = line()
    const whatIf = createWhatIf({
      name: 'Half gone',
      changes: [
        { target: { node: 'n_gone' }, set: { workers: 5 } },
        { target: { node: reviewer }, set: { workers: 2 } },
      ],
    })
    s().setWhatIf(id, whatIf)
    s().adoptWhatIf(id, whatIf.id)
    expect(s().doc.nodes[reviewer].factory).toEqual({ workers: 2 })
    expect('whatIfs' in scenario(id)).toBe(false)
  })

  it('does nothing, and makes no undo step, for a what-if or a scenario that is not there', () => {
    const { id, reviewer } = line()
    const whatIf = createWhatIf({ name: 'A second reviewer', changes: [{ target: { node: reviewer }, set: { workers: 2 } }] })
    s().setWhatIf(id, whatIf)
    const before = s().doc
    const steps = s().past.length
    s().adoptWhatIf(id, 'nope')
    s().adoptWhatIf('nope', whatIf.id)
    s().adoptWhatIf(BUILT_IN_SCENARIOS[0].id, whatIf.id)
    expect(s().doc).toBe(before)
    expect(s().past.length).toBe(steps)
  })
})

describe('what-ifs and what an edit removes', () => {
  it('a shape that is removed goes out of every what-if in the same edit, and comes back with the same undo', () => {
    const { id, reviewer, agent } = line()
    const whatIf = createWhatIf({
      name: 'Two changes',
      changes: [
        { target: { node: reviewer }, set: { workers: 2 } },
        { target: { node: agent }, set: { takes: 60 } },
      ],
    })
    s().setWhatIf(id, whatIf)
    s().removeNodes([reviewer])
    expect(scenario(id).whatIfs?.[0].changes).toEqual([{ target: { node: agent }, set: { takes: 60 } }])
    s().undo()
    expect(scenario(id).whatIfs).toEqual([whatIf])
  })
})
