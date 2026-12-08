import { describe, expect, it } from 'vitest'
import type { ArchDocument, EdgeRef, NodeRef, Scenario } from '../../model/types'
import { readFactory } from '../engine'
import type { FactoryGraph } from '../engine'
import { factoryDoc } from '../engine/testkit'
import { adviseFactory, fixesFor, readDrawing } from './index'
import type { Finding, Fix } from './index'

/**
 * The contract of advice (docs/design/ai-factory-spec.md, 8.5): the three names other modules call, their
 * signatures, and a finding's code as any string. The rules and the fixes are tested beside their code.
 */

/** The signatures of 8.5: an export that takes or gives anything else does not compile. */
const advise: (doc: ArchDocument, graph: FactoryGraph, scenario?: Scenario) => Finding[] = adviseFactory
const fixes: (code: string, at: NodeRef | EdgeRef, doc: ArchDocument, graph: FactoryGraph) => Fix[] = fixesFor
const read: (doc: ArchDocument, graph: FactoryGraph) => string[] = readDrawing

/** A check that can fail, with no way on for what failed. */
function lineDoc(): ArchDocument {
  return factoryDoc(
    [
      { id: 'chat', role: 'source', by: 'system', every: 600 },
      { id: 'ci', by: 'code', takes: 60, outcomes: { passed: 0.8, failed: 0.2 } },
      { id: 'live', by: 'system' },
    ],
    [
      { id: 'e1', from: 'chat', to: 'ci' },
      { id: 'e2', from: 'ci', to: 'live', on: 'passed' },
    ],
  )
}

describe('advice: the names other modules call', () => {
  const doc = lineDoc()
  const graph = readFactory(doc)
  const found = advise(doc, graph)
  const noWayOn = found.find((finding) => finding.code === 'badEndsHere')

  it('reads the drawing under the name of 8.5: what takes part, then where work starts and ends', () => {
    expect(read(doc, graph)).toEqual(['This drawing runs as 3 shapes that take part and 2 hand-offs.', 'Work starts at chat and ends at live.'])
  })

  it('finds what failed with no way on, at the check', () => {
    expect(noWayOn?.at).toEqual({ node: 'ci' })
    expect(noWayOn?.fixes.length).toBeGreaterThan(0)
  })

  it('gives the fixes for a code at a place: those of the row of the list that says the same', () => {
    const same = fixes('badEndsHere', { node: 'ci' }, doc, graph)
    expect(same.map((fix) => [fix.id, fix.label])).toEqual(noWayOn?.fixes.map((fix) => [fix.id, fix.label]))
  })

  it('gives no fixes for a code the list does not have there, nor for a place it says nothing of', () => {
    expect(fixes('noSuchCode', { node: 'ci' }, doc, graph)).toEqual([])
    expect(fixes('badEndsHere', { node: 'live' }, doc, graph)).toEqual([])
    expect(fixes('badEndsHere', { edge: 'e1' }, doc, graph)).toEqual([])
    expect(fixes('badEndsHere', { node: 'ci', diagram: 'inside' }, doc, graph)).toEqual([])
  })

  it('takes any code for a finding: an engine code, or later a rule of its own', () => {
    expect(noWayOn).toBeDefined()
    if (!noWayOn) return
    const code: string = noWayOn.code
    const made: Finding = { ...noWayOn, code: 'aRuleOfLater' }
    expect(code).toBe('badEndsHere')
    expect(made.code).toBe('aRuleOfLater')
  })
})

describe('advice: what the specification added to the names (8.5, 10.5, 3.2)', () => {
  it('remembers the list for a graph: the same fixes at every call, and a new list for a new graph', () => {
    const doc = lineDoc()
    const graph = readFactory(doc)
    const first = fixes('badEndsHere', { node: 'ci' }, doc, graph)
    expect(fixes('badEndsHere', { node: 'ci' }, doc, graph)).toBe(first)
    expect(fixes('badEndsHere', { node: 'ci' }, doc, readFactory(doc))).not.toBe(first)
  })

  it('gives a run\'s "heldMachine" at a call the one fix "Free its place while it waits", which sets `parks` on that call', () => {
    const doc = factoryDoc(
      [
        { id: 'chat', role: 'source', by: 'system', every: 600 },
        { id: 'Lead agent', by: 'agent' },
        { id: 'Inbox', role: 'wait' },
        { id: 'Reviewer', by: 'person' },
      ],
      [
        { id: 'e1', from: 'chat', to: 'Lead agent' },
        { id: 'ask', from: 'Lead agent', to: 'Inbox', role: 'call' },
        { id: 'serve', from: 'Inbox', to: 'Reviewer' },
      ],
    )
    const graph = readFactory(doc)
    const held = fixes('heldMachine', { edge: 'ask' }, doc, graph)
    expect(held.map((fix) => [fix.id, fix.label, fix.say])).toEqual([
      ['letGo', 'Free its place while it waits', 'Lead agent frees its place and what it uses while it waits for Inbox to answer.'],
    ])
    const draft = structuredClone(doc)
    expect(held[0].apply(draft)).toEqual({ nodes: [], edges: ['ask'] })
    expect(draft.edges.ask.factory?.parks).toBe(true)
    expect(readFactory(draft).links.get([...readFactory(draft).links.keys()].find((id) => readFactory(draft).links.get(id)?.edgeId === 'ask') ?? '')?.parks).toBe(true)
    // Only at a call: a hand-off, a shape, a connector that is not there have no such fix.
    expect(fixes('heldMachine', { edge: 'e1' }, doc, graph)).toEqual([])
    expect(fixes('heldMachine', { node: 'Lead agent' }, doc, graph)).toEqual([])
    expect(fixes('heldMachine', { edge: 'gone' }, doc, graph)).toEqual([])
  })

  it('says nothing of a join that no connector that carries work touches but that it is not connected', () => {
    const doc = factoryDoc(
      [
        { id: 'chat', role: 'source', by: 'system', every: 600 },
        { id: 'work', by: 'agent' },
        { id: 'Join', joins: true },
      ],
      [{ id: 'e1', from: 'chat', to: 'work' }],
    )
    const list = advise(doc, readFactory(doc))
    expect(list.some((finding) => finding.code === 'joinWithoutSplit')).toBe(false)
    expect(list.filter((finding) => 'node' in finding.at && finding.at.node === 'Join').map((finding) => [finding.code, finding.level, finding.title])).toEqual([['unreached', 'hint', 'Not connected']])
  })

  it('puts a new person 240 to the east of the shape whose work it takes, on its layer', () => {
    const doc = lineDoc()
    const row = advise(doc, readFactory(doc)).find((finding) => finding.code === 'badEndsHere') as Finding
    const toPerson = row.fixes.find((fix) => fix.id === 'toPerson') as Fix
    expect(toPerson.label).toBe('Send it to a person')
    const draft = structuredClone(doc)
    const changed = toPerson.apply(draft)
    const person = draft.nodes[changed.nodes[0]]
    expect(person.concept).toBe('human-in-the-loop')
    expect(person.layerId).toBe(draft.nodes.ci.layerId)
    expect(person.position.x).toBeGreaterThanOrEqual(draft.nodes.ci.position.x + 240)
    expect(person.position.z).toBe(draft.nodes.ci.position.z)
  })
})

describe('advice: what a scenario names that is gone (8.5, namesNothing and the steps)', () => {
  const doc = (): ArchDocument =>
    factoryDoc(
      [
        { id: 'chat', role: 'source', by: 'system', every: 600 },
        { id: 'work', by: 'agent' },
        { id: 'done', by: 'system' },
      ],
      [
        { id: 'e1', from: 'chat', to: 'work' },
        { id: 'e2', from: 'work', to: 'done' },
      ],
    )
  const told: Scenario = {
    id: 's1',
    name: 'Month-end close',
    about: '',
    load: 'one',
    starts: [{ at: { node: 'gone' }, when: 0 }],
    steps: [
      { id: 't1', hops: [{ edge: 'e1' }], say: 'In.' },
      { id: 't2', hops: [{ edge: 'nowhere' }], say: 'Along a connector that is gone.' },
    ],
    changes: [{ target: { node: 'lost' }, set: { workers: 2 } }, { target: { node: 'work' }, set: { workers: 2 } }],
    expects: [],
    clock: { day: 0, hour: 9, lasts: 0, seed: 1 },
    whatIfs: [{ id: 'w1', name: 'A second reviewer', changes: [{ target: { node: 'lost' }, set: { workers: 3 } }, { target: { edge: 'e2' }, set: { share: 1 } }] }],
  }

  it('is one row for a scenario, named by the scenario, with "Take it out of the scenario" first', () => {
    const base = doc()
    const list = advise(base, readFactory(base), told).filter((finding) => finding.code === 'namesNothing')
    expect(list).toHaveLength(1)
    const [row] = list
    expect([row.id, row.level, row.title]).toEqual(['namesNothing:s1', 'warning', 'Names something that is gone'])
    expect(row.say).toMatch(/^(Month-end close names \d+ things that are not in the drawing\.|Month-end close starts work at a shape that is not in the drawing\.|A change of Month-end close is to a shape that is not in the drawing\.)$/)
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Take it out of the scenario', 'Open the scenario in Story'])
    expect(row.intendedAt).toBeNull()
  })

  it('takes out of the scenario every start, change and change of a what-if that names what is gone, and nothing else', () => {
    const base = doc()
    base.factory = { kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [], ...(base.factory ?? {}), scenarios: [structuredClone(told)] }
    const row = advise(base, readFactory(base), told).find((finding) => finding.code === 'namesNothing') as Finding
    const draft = structuredClone(base)
    row.fixes[0].apply(draft)
    const now = draft.factory?.scenarios?.[0] as Scenario
    expect(now.starts).toEqual([])
    expect(now.changes).toEqual([{ target: { node: 'work' }, set: { workers: 2 } }])
    expect(now.whatIfs?.[0].changes).toEqual([{ target: { edge: 'e2' }, set: { share: 1 } }])
    expect(now.steps).toHaveLength(2)
    expect(advise(draft, readFactory(draft), now).some((finding) => finding.code === 'namesNothing')).toBe(false)
  })

  it('says a step that names a connector that is gone as 8.5 has it, under "Will not run", with a place to go first', () => {
    const base = doc()
    const row = advise(base, readFactory(base), told).find((finding) => finding.code === 'stepWithoutConnector') as Finding
    expect([row.id, row.level, row.title, row.say]).toEqual(['stepWithoutConnector:s1/t2', 'error', 'A step with no connector', 'Step 2 names a connector that is not in the drawing.'])
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Open the step in Story', 'Remove the step'])
    expect(row.fixes[0].go).toEqual({ story: { scenario: 's1', step: 't2' } })
    expect(row.intendedAt).toBeNull()
  })
})

describe('advice: a step that cannot happen (8.5, stepCannotHappen)', () => {
  it('says where the step starts and where the work is then, with a place to go first', () => {
    const doc = factoryDoc(
      [
        { id: 'chat', role: 'source', by: 'system', every: 600 },
        { id: 'Pull request', by: 'system' },
        { id: 'CI pipeline', by: 'code' },
        { id: 'Merged', by: 'system' },
      ],
      [
        { id: 'e1', from: 'chat', to: 'Pull request' },
        { id: 'e2', from: 'Pull request', to: 'CI pipeline' },
        { id: 'e3', from: 'CI pipeline', to: 'Merged' },
      ],
    )
    const told: Scenario = {
      id: 's1',
      name: 'A ticket',
      about: '',
      load: 'one',
      starts: [],
      steps: [
        { id: 't1', hops: [{ edge: 'e1' }], say: 'In.' },
        { id: 't2', hops: [{ edge: 'e3' }], say: 'Out of CI, where the work has not been.' },
      ],
      changes: [],
      expects: [],
      clock: { day: 0, hour: 9, lasts: 0, seed: 1 },
    }
    const row = advise(doc, readFactory(doc), told).find((finding) => finding.code === 'stepCannotHappen') as Finding
    expect([row.id, row.level, row.title]).toEqual(['stepCannotHappen:s1/t2', 'warning', 'A step cannot happen'])
    expect(row.say).toBe('Step 2 starts at CI pipeline, but the work is at Pull request then.')
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Open the step in Story', 'Remove the step'])
    expect(row.fixes[0].go).toEqual({ story: { scenario: 's1', step: 't2' } })
  })
})
