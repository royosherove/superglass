import { describe, expect, it, vi } from 'vitest'
import { readFactory, simulate } from '../factory/engine'
import { adoptPatches, expand, expandPreset, FACTORY_PRESETS } from '../factory/simulate'
import { adoptChanges, LINK_ROLE_STYLE, resolveEdgeFactory, resolveNodeFactory, scenariosOf } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { OpError } from './fields'
import { applyOps, createFromOps } from './ops'

// Simulate's pure half knows the ready-made changes. It is called as it is; a test that is about what the
// operation does with an answer hands it that answer once.
vi.mock('../factory/simulate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../factory/simulate')>()
  return { ...actual, expand: vi.fn(actual.expand), expandPreset: vi.fn(actual.expandPreset) }
})

/**
 * The AI factory side of the operations (docs/design/ai-factory-core.md, 7.2): run properties on shapes and
 * connectors, scenarios, kinds of work and office hours. Each operation applied, and each refused.
 */

/** A small factory: a ticket, an agent that calls a model and runs CI, a reviewer. */
function line(): ArchDocument {
  return createFromOps('Line', [
    { op: 'addShape', concept: 'new-ticket', label: 'Ticket' },
    { op: 'addShape', concept: 'claude-code', label: 'Coding agent' },
    { op: 'addShape', concept: 'model', label: 'Model' },
    { op: 'addShape', concept: 'ci-pipeline', label: 'CI' },
    { op: 'addShape', concept: 'pull-request', label: 'Pull request' },
    { op: 'connect', from: 'Ticket', to: 'Coding agent' },
    { op: 'connect', from: 'Coding agent', to: 'Model' },
    { op: 'connect', from: 'Coding agent', to: 'CI' },
    { op: 'connect', from: 'CI', to: 'Pull request', factory: { on: 'passed' } },
    { op: 'connect', from: 'CI', to: 'Coding agent', label: 'red', factory: { on: 'failed' } },
  ]).doc
}

function refusal(ops: unknown[], from: ArchDocument = line()): string {
  try {
    applyOps(from, ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  throw new Error('the ops were applied, but should have been refused')
}

describe('run properties of a shape', () => {
  it('addShape stores only the fields that were given, and they resolve over the concept', () => {
    const { doc, results } = applyOps(line(), [{ op: 'addShape', concept: 'reviewer', label: 'Reviewers', factory: { workers: 6, takes: 3000, outcomes: { approved: 0.7, changed: 0.3 }, facts: { team: 'Platform' } } }])
    const node = doc.nodes[results[0].id as string]
    expect(node.factory).toEqual({ workers: 6, takes: 3000, outcomes: { approved: 0.7, changed: 0.3 }, facts: { team: 'Platform' } })
    const resolved = resolveNodeFactory(doc, node)
    expect(resolved.workers).toBe(6)
    expect(resolved.takes).toBe(3000)
    expect(resolved.by).toBe('person')
    expect(resolved.hours).toBe('office')
  })

  it('updateShape merges field by field; null puts a field back to its default; an empty bag is not kept', () => {
    const first = applyOps(line(), [{ op: 'updateShape', shape: 'Coding agent', factory: { workers: 4, cost: 2 } }]).doc
    expect(first.nodes.n2.factory).toEqual({ workers: 4, cost: 2 })
    const second = applyOps(first, [{ op: 'updateShape', shape: 'Coding agent', factory: { workers: null, takes: 60 } }]).doc
    expect(second.nodes.n2.factory).toEqual({ cost: 2, takes: 60 })
    expect(resolveNodeFactory(second, second.nodes.n2).workers).toBe(1)
    const third = applyOps(second, [{ op: 'updateShape', shape: 'Coding agent', factory: { cost: null, takes: null } }]).doc
    expect(third.nodes.n2.factory).toBeUndefined()
    const cleared = applyOps(first, [{ op: 'updateShape', shape: 'Coding agent', factory: null }]).doc
    expect(cleared.nodes.n2.factory).toBeUndefined()
  })

  it('outcomes and facts replace the whole map', () => {
    const first = applyOps(line(), [{ op: 'updateShape', shape: 'CI', factory: { outcomes: { passed: 0.5, failed: 0.5 }, facts: { runs: 'on push', editable: 'no' } } }]).doc
    const second = applyOps(first, [{ op: 'updateShape', shape: 'CI', factory: { outcomes: { passed: 1 }, facts: { runs: 'nightly' } } }]).doc
    expect(second.nodes.n4.factory).toEqual({ outcomes: { passed: 1 }, facts: { runs: 'nightly' } })
  })

  it('any name a file keeps can be the name of a fact, and no other: the validator\'s rule, name by name', () => {
    const names = [
      'owner', 'my key!', 'Modèle', '所有者', '9 lives', 'a/b', 'intended:takes', ' padded ', 'x'.repeat(40),
      'x'.repeat(41), '', '   ', 'two\nlines', 'tab\there', 'return\rhere', 'bell\u0007', 'del\u007f', 'non\ufffecharacter',
      '__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty',
    ]
    const accepted: string[] = []
    for (const name of names) {
      const facts = Object.fromEntries([[name, 'said']])
      let applied: ArchDocument | null = null
      try {
        applied = applyOps(line(), [{ op: 'updateShape', shape: 'CI', factory: { facts } }]).doc
      } catch (error) {
        expect(error).toBeInstanceOf(OpError)
        expect((error as OpError).message, JSON.stringify(name)).toContain('cannot be the name of a fact: one line of 1 to 40 characters')
      }
      // What a file keeps of the same fact, written into it by hand: the validator alone decides.
      const byHand = line()
      byHand.nodes.n4.factory = { facts }
      const kept = Object.hasOwn(parseDocument(serializeDocument(byHand)).doc.nodes.n4.factory?.facts ?? {}, name)
      expect(applied !== null, `${JSON.stringify(name)}: the operation and the file agree`).toBe(kept)
      if (!applied) continue
      accepted.push(name)
      // And what the operation wrote comes back from the file as it was written, with nothing to repair.
      const again = parseDocument(serializeDocument(applied))
      expect(again.warnings, JSON.stringify(name)).toEqual([])
      expect(again.doc.nodes.n4.factory, JSON.stringify(name)).toEqual({ facts })
    }
    expect(accepted).toEqual(['owner', 'my key!', 'Modèle', '所有者', '9 lives', 'a/b', 'intended:takes', ' padded ', 'x'.repeat(40)])
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { facts: { constructor: 'x' } } }])).toContain('(and not a name every object has)')
  })

  it('updateWhere sets run properties on everything that matches', () => {
    const { doc, results } = applyOps(line(), [{ op: 'updateWhere', shapes: { family: 'Harnesses' }, set: { factory: { workers: 3 } } }])
    expect(results[0].matched).toBe(1)
    expect(doc.nodes.n2.factory).toEqual({ workers: 3 })
    const back = applyOps(doc, [{ op: 'updateWhere', shapes: {}, set: { factory: null } }]).doc
    expect(Object.values(back.nodes).every((node) => node.factory === undefined)).toBe(true)
  })

  it('refuses what a run cannot use, naming the field and what would have been accepted', () => {
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { workers: -1 } }])).toContain('"factory.workers" must be between 0 and 100000, not -1.')
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { workers: 1.5 } }])).toContain('"factory.workers" must be a whole number')
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { role: 'sink' } }])).toContain('"factory.role" must be one of "source", "work", "wait", "none"')
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { varies: 2 } }])).toContain('"factory.varies" must be between 0 and 1, not 2.')
    // The limits are the document validator's own: a year is 366 days, as a run counts one.
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { takes: 400 * 86_400 } }])).toContain('"factory.takes" must be between 0 and 31622400')
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { laps: 1001 } }])).toContain('"factory.laps" must be between 0 and 1000, not 1001.')
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { hours: 'nights' } }])).toContain('"factory.hours" must be one of "always", "office", "closed"')
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { outcomes: { '9lives': 1 } } }])).toContain('cannot be an outcome\'s name')
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { outcomes: { passed: 3 } } }])).toContain('"factory.outcomes.passed" must be the share of visits that end that way, between 0 and 1')
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { outcomes: Object.fromEntries('abcdefghi'.split('').map((name) => [name, 0.1])) } }])).toContain('holds 9 outcomes; a shape takes 8 at most')
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { makes: 'pul-request' } }])).toMatch(/"factory.makes" "pul-request" is not a kind of work\. Did you mean "pull-request"\?/)
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { facts: { owner: 'x'.repeat(201) } } }])).toContain('"factory.facts.owner" is too long (201 characters; the limit is 200).')
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { speed: 2 } }])).toMatch(/unknown field "factory.speed"\..*Fields here: "role", "by", "workers"/)
    expect(refusal([{ op: 'addShape', label: 'X', factory: 'fast' }])).toContain('"factory" must be an object')
    expect(refusal([{ op: 'updateWhere', shapes: {}, set: { factory: { fails: 7 } } }])).toContain('"set.factory.fails" must be between 0 and 1, not 7.')
  })

  it('a shape can be closed for a while: hours "closed", as a change of a scenario', () => {
    const { doc } = applyOps(line(), [
      { op: 'updateShape', shape: 'Model', factory: { hours: 'closed' } },
      { op: 'setScenario', scenario: 'Outage', load: 'stream', changes: [{ shape: 'CI', set: { hours: 'closed' }, from: 3600, until: 7200, say: 'CI is down for an hour' }] },
    ])
    expect(doc.nodes.n3.factory).toEqual({ hours: 'closed' })
    expect(doc.factory!.scenarios[0].changes).toEqual([{ target: { node: 'n4' }, set: { hours: 'closed' }, from: 3600, until: 7200, say: 'CI is down for an hour' }])
  })

  it('warns when the shares of the outcomes do not add up to 1', () => {
    const { warnings } = applyOps(line(), [{ op: 'updateShape', shape: 'CI', factory: { outcomes: { passed: 0.9, failed: 0.3 } } }])
    expect(warnings).toEqual(['ops[0] (updateShape): "factory.outcomes": the shares add up to 1.2, not 1; they are taken in proportion.'])
  })
})

describe('what a connector is in a run', () => {
  it('connect with a role stores it and gives the connector that role\'s look, once; the op\'s own style wins', () => {
    const { doc } = applyOps(line(), [
      { op: 'addShape', concept: 'computer', label: 'Sandbox' },
      { op: 'connect', from: 'Coding agent', to: 'Sandbox', factory: { role: 'uses' }, id: 'u1' },
      { op: 'connect', from: 'Coding agent', to: 'Pull request', factory: { role: 'call', times: 8 }, style: { width: 4 }, id: 'c1' },
      { op: 'connect', from: 'Ticket', to: 'Pull request', factory: { role: 'relation' }, id: 'r1' },
    ])
    expect(doc.edges.u1.factory).toEqual({ role: 'uses' })
    expect(doc.edges.u1.style).toMatchObject(LINK_ROLE_STYLE.uses)
    expect(doc.edges.c1.factory).toEqual({ role: 'call', times: 8 })
    expect(doc.edges.c1.style).toMatchObject({ ...LINK_ROLE_STYLE.call, width: 4 })
    expect(doc.edges.r1.factory).toEqual({ role: 'link' })
    expect(doc.edges.r1.style).toMatchObject(LINK_ROLE_STYLE.link)
  })

  it('a connector made without a role keeps the ordinary look and resolves by the rules', () => {
    const doc = line()
    expect(doc.edges.e2.factory).toBeUndefined()
    expect(resolveEdgeFactory(doc, doc.edges.e2).role).toBe('call')
    expect(doc.edges.e4.factory).toEqual({ on: 'passed' })
  })

  it('updateConnector merges, null goes back to the default, and the look is left alone', () => {
    const before = line()
    const { doc } = applyOps(before, [{ op: 'updateConnector', connector: { from: 'Coding agent', to: 'Model' }, factory: { times: 8, share: 0.5, parks: true, carries: 'model-call' } }])
    expect(doc.edges.e2.factory).toEqual({ times: 8, share: 0.5, parks: true, carries: 'model-call' })
    expect(doc.edges.e2.style).toEqual(before.edges.e2.style)
    const role = applyOps(doc, [{ op: 'updateConnector', connector: 'e2', factory: { role: 'uses' } }]).doc
    expect(role.edges.e2.style).toEqual(before.edges.e2.style)
    const back = applyOps(doc, [{ op: 'updateConnector', connector: 'e2', factory: { times: null, share: null, parks: null, carries: null } }]).doc
    expect(back.edges.e2.factory).toBeUndefined()
  })

  it('updateWhere sets it on every connector that matches', () => {
    const { doc, results } = applyOps(line(), [{ op: 'updateWhere', connectors: { to: { concept: 'model' } }, set: { factory: { times: 4 } } }])
    expect(results[0].ids).toEqual(['e2'])
    expect(doc.edges.e2.factory).toEqual({ times: 4 })
  })

  it('a share is a weight on a hand-off, 0 to 100, and the share of visits on a call, 0 to 1', () => {
    const means =
      'On a call it is the share of visits that make the call, 0 to 1 (0.25: one visit in four). On a hand-off it is its weight among the hand-offs that take the same outcome, 0 to 100 (1 and 3: a quarter of the work goes one way, three quarters the other).'
    // A hand-off: a weight, as a file keeps it and as a run reads it.
    const { doc } = applyOps(line(), [
      { op: 'connect', from: 'Ticket', to: 'CI', factory: { share: 3 }, id: 'w3' },
      { op: 'updateConnector', connector: { from: 'CI', to: 'Pull request' }, factory: { share: 100 } },
      { op: 'updateWhere', connectors: { from: 'CI', to: 'Coding agent' }, set: { factory: { share: 2.5 } } },
    ])
    expect(doc.edges.w3.factory).toEqual({ share: 3 })
    expect(doc.edges.e4.factory).toEqual({ on: 'passed', share: 100 })
    expect(doc.edges.e5.factory).toEqual({ on: 'failed', share: 2.5 })
    expect(resolveEdgeFactory(doc, doc.edges.w3)).toMatchObject({ role: 'flow', share: 3 })
    const read = parseDocument(serializeDocument(doc))
    expect(read.warnings).toEqual([])
    expect(read.doc.edges.w3.factory).toEqual({ share: 3 })
    expect(refusal([{ op: 'connect', from: 'Ticket', to: 'CI', factory: { share: 101 } }])).toBe(`ops[0] (connect): "factory.share" must be between 0 and 100, not 101. ${means}`)
    expect(refusal([{ op: 'connect', from: 'Ticket', to: 'CI', factory: { share: -1 } }])).toContain('"factory.share" must be between 0 and 100, not -1.')
    // A call, by the role given: 0 to 1.
    expect(refusal([{ op: 'connect', from: 'Ticket', to: 'CI', factory: { role: 'call', share: 3 } }])).toBe(`ops[0] (connect): "factory.share" must be between 0 and 1 on a call, not 3. ${means}`)
    expect(applyOps(line(), [{ op: 'connect', from: 'Ticket', to: 'CI', factory: { role: 'call', share: 1 }, id: 'c1' }]).doc.edges.c1.factory).toEqual({ role: 'call', share: 1 })
    // A call, as the rules read the connector (an agent to a model, no role stored), or by the role it has: the same.
    expect(refusal([{ op: 'updateConnector', connector: 'e2', factory: { share: 3 } }])).toBe(
      `ops[0] (updateConnector): "factory.share" must be between 0 and 1 on e2 ("Coding agent" (n2) → "Model" (n3)), which is read as a call, not 3. ${means}`,
    )
    expect(refusal([{ op: 'connect', from: 'Coding agent', to: 'Model', factory: { share: 3 } }])).toContain('which is read as a call, not 3.')
    expect(refusal([{ op: 'updateWhere', connectors: { to: { concept: 'model' } }, set: { factory: { share: 1.5 } } }])).toContain('"set.factory.share" must be between 0 and 1 on e2 ("Coding agent" (n2) → "Model" (n3)), which is read as a call, not 1.5.')
    const stored = applyOps(line(), [{ op: 'updateConnector', connector: 'e1', factory: { share: 4 } }]).doc
    expect(refusal([{ op: 'updateConnector', connector: 'e1', factory: { role: 'call' } }], stored)).toContain('"factory.share" must be between 0 and 1 on e1 ("Ticket" (n1) → "Coding agent" (n2)), which is a call, not 4.')
    expect(applyOps(stored, [{ op: 'updateConnector', connector: 'e1', factory: { role: 'call', share: 0.5 } }]).doc.edges.e1.factory).toEqual({ role: 'call', share: 0.5 })
    // Said to be a hand-off, a connector the rules would read as a call takes a weight.
    expect(applyOps(line(), [{ op: 'updateConnector', connector: 'e2', factory: { role: 'hand-off', share: 3 } }]).doc.edges.e2.factory).toEqual({ role: 'flow', share: 3 })
    // The same in a scenario's change and in a what-if: held against what the connector is there.
    const tried = applyOps(line(), [{ op: 'setScenario', scenario: 'Day', changes: [{ connector: { from: 'CI', to: 'Pull request' }, set: { share: 3 } }], whatIfs: [{ name: 'Mostly red', changes: [{ connector: 'red', set: { share: 9 } }] }] }]).doc
    expect(tried.factory!.scenarios[0].changes).toEqual([{ target: { edge: 'e4' }, set: { share: 3 } }])
    expect(tried.factory!.scenarios[0].whatIfs![0].changes).toEqual([{ target: { edge: 'e5' }, set: { share: 9 } }])
    expect(parseDocument(serializeDocument(tried)).warnings).toEqual([])
    expect(refusal([{ op: 'setScenario', scenario: 'Day', changes: [{ connector: 'e2', set: { share: 3 } }] }])).toContain('"changes[0].set.share" must be between 0 and 1 on e2 ("Coding agent" (n2) → "Model" (n3)), which is read as a call, not 3.')
    expect(refusal([{ op: 'setScenario', scenario: 'Day', changes: [{ connector: 'e4', set: { role: 'call', share: 3 } }] }])).toContain('"changes[0].set.share" must be between 0 and 1 on a call, not 3.')
  })

  it('refuses a role nobody knows, too many times and a kind that is not there', () => {
    expect(refusal([{ op: 'updateConnector', connector: 'e2', factory: { role: 'pipe' } }])).toContain('"factory.role" must be one of "flow", "call", "uses", "link"')
    expect(refusal([{ op: 'updateConnector', connector: 'e2', factory: { times: 1001 } }])).toContain('"factory.times" must be between 0 and 1000, not 1001.')
    expect(refusal([{ op: 'updateConnector', connector: 'e2', factory: { carries: 'parcel' } }])).toContain('"factory.carries" "parcel" is not a kind of work.')
    expect(refusal([{ op: 'updateConnector', connector: 'e2', factory: { on: 'not ok!' } }])).toContain('cannot be an outcome\'s name')
  })
})

describe('setScenario', () => {
  const told = {
    op: 'setScenario',
    scenario: 'Ticket to pull request',
    about: 'One ticket becomes a pull request.',
    steps: [
      { hop: 'Ticket -> Coding agent', say: 'The ticket is picked up.' },
      { hop: { from: 'Coding agent', to: 'Model' }, say: 'The agent asks the model.' },
      { hop: { connector: 'e3' }, say: 'It runs CI.', title: 'CI' },
      'CI -> Pull request',
      { say: 'The pull request is open.', at: 'Pull request' },
    ],
  }

  it('makes a scenario with predictable ids, shapes by label, connectors by "A -> B", { from, to }, id and label', () => {
    const { doc, results, warnings } = applyOps(line(), [told])
    expect(results[0]).toEqual({ op: 'setScenario', id: 's1', created: true })
    expect(warnings).toEqual([])
    const scenario = doc.factory?.scenarios[0]
    expect(scenario).toMatchObject({ id: 's1', name: 'Ticket to pull request', about: 'One ticket becomes a pull request.', load: 'one', starts: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } })
    expect(scenario?.steps).toEqual([
      { id: 'st1', hops: [{ edge: 'e1' }], say: 'The ticket is picked up.' },
      { id: 'st2', hops: [{ edge: 'e2' }], say: 'The agent asks the model.' },
      { id: 'st3', hops: [{ edge: 'e3' }], say: 'It runs CI.', title: 'CI' },
      { id: 'st4', hops: [{ edge: 'e4' }], say: '' },
      { id: 'st5', hops: [], say: 'The pull request is open.', at: { node: 'n5' } },
    ])
    expect(scenariosOf(doc).map((s) => s.id)).toEqual(['s1', 'builtin:day'])
  })

  it('the scenario it makes runs: the engine tells the path the steps name', () => {
    const { doc } = applyOps(line(), [told])
    const run = simulate(readFactory(doc), doc.factory!.scenarios[0])
    expect(run.totals.started).toBe(1)
    expect(run.totals.done).toBe(1)
    expect(run.stations.n4.outcomes).toEqual({ passed: 1 })
  })

  it('replaces only the fields given, by name or by id, and keeps the id', () => {
    const first = applyOps(line(), [told]).doc
    const { doc, results } = applyOps(first, [
      { op: 'setScenario', scenario: 'ticket to pull request', load: 'stream', clock: { lasts: 7200, seed: 7 } },
      { op: 'setScenario', scenario: 's1', name: 'Ticket to PR', expects: [{ measure: 'leadTime', is: 'under', value: 3600, say: 'Within the hour' }] },
    ])
    expect(results.map((r) => [r.id, r.created])).toEqual([['s1', false], ['s1', false]])
    const scenario = doc.factory!.scenarios[0]
    expect(scenario.name).toBe('Ticket to PR')
    expect(scenario.load).toBe('stream')
    expect(scenario.clock).toEqual({ day: 0, hour: 9, lasts: 7200, seed: 7 })
    expect(scenario.steps).toHaveLength(5)
    expect(scenario.expects).toEqual([{ measure: 'leadTime', is: 'under', value: 3600, say: 'Within the hour' }])
  })

  it('takes starts, changes and expectations, by label, by connector and by concept', () => {
    const { doc } = applyOps(line(), [
      {
        op: 'setScenario',
        scenario: 'A busy day',
        load: 'stream',
        starts: ['Ticket', { at: 'Ticket', when: 600, count: 5, kind: 'incident' }],
        changes: [
          { shape: 'Coding agent', set: { workers: 6 }, say: 'Six agents' },
          { connector: { from: 'Coding agent', to: 'Model' }, set: { times: 12 }, from: 3600, until: 7200 },
          { concept: 'ci-pipeline', set: { outcomes: { passed: 0.5, failed: 0.5 } } },
        ],
        expects: [{ measure: 'line', at: 'CI', is: 'under', value: 10 }],
        clock: { day: 4, hour: 18, lasts: 86_400 },
        index: 0,
      },
    ])
    const scenario = doc.factory!.scenarios[0]
    expect(scenario.starts).toEqual([{ at: { node: 'n1' }, when: 0 }, { at: { node: 'n1' }, when: 600, count: 5, kind: 'incident' }])
    expect(scenario.changes).toEqual([
      { target: { node: 'n2' }, set: { workers: 6 }, say: 'Six agents' },
      { target: { edge: 'e2' }, set: { times: 12 }, from: 3600, until: 7200 },
      { target: { concept: 'ci-pipeline' }, set: { outcomes: { passed: 0.5, failed: 0.5 } } },
    ])
    expect(scenario.expects).toEqual([{ measure: 'line', at: { node: 'n4' }, is: 'under', value: 10 }])
    expect(scenario.clock).toEqual({ day: 4, hour: 18, lasts: 86_400, seed: 1 })
  })

  it('takes back what it wrote: the stored form of a scenario is accepted as it is', () => {
    const first = applyOps(line(), [told, { op: 'setScenario', scenario: 's1', starts: ['Ticket'], changes: [{ shape: 'CI', set: { takes: 60 } }] }]).doc
    const stored = first.factory!.scenarios[0]
    const { doc } = applyOps(first, [{ op: 'setScenario', scenario: 's1', starts: stored.starts, steps: stored.steps, changes: stored.changes, expects: stored.expects, clock: stored.clock }])
    expect(doc.factory!.scenarios[0]).toEqual(stored)
  })

  it('naming a built-in scenario copies it into the document', () => {
    const { doc, results } = applyOps(line(), [{ op: 'setScenario', scenario: 'builtin:day', clock: { lasts: 3600 } }])
    expect(results[0]).toEqual({ op: 'setScenario', id: 's1', created: true })
    expect(doc.factory!.scenarios[0]).toMatchObject({ id: 's1', name: 'A working day', load: 'stream', clock: { day: 0, hour: 9, lasts: 3600, seed: 1 } })
  })

  describe('a movie of the built-in scenario goes with the copy that setScenario makes', () => {
    const DAY = 'builtin:day'
    const plays = (doc: ArchDocument) => doc.factory?.movies?.map((movie) => movie.plays)
    /** The line with a movie of the run of the built-in scenario, one of its story, and one of a scenario of the drawing (s1). */
    const filmed = (): ArchDocument => {
      const { doc } = applyOps(line(), [{ op: 'setScenario', scenario: 'Mine', steps: ['Ticket -> Coding agent'] }, { op: 'setMovie', movie: 'Of the run', run: DAY, make: 'auto' }])
      const [ofRun] = doc.factory!.movies!
      doc.factory!.movies!.push({ ...structuredClone(ofRun), id: 'mv_story', name: 'Of the story', plays: { story: DAY } }, { ...structuredClone(ofRun), id: 'mv_mine', name: 'Of mine', plays: { run: 's1' } })
      return doc
    }
    const ON_THE_BUILT_IN = [{ run: DAY }, { story: DAY }, { run: 's1' }]
    const withoutPlays = (doc: ArchDocument) => doc.factory!.movies!.map((movie) => ({ ...movie, plays: null }))

    it('a movie of its run or of its story plays the copy and is otherwise as it was, a movie of another scenario is as it was, and the answer says what it said', () => {
      const from = filmed()
      expect(plays(from)).toEqual(ON_THE_BUILT_IN)
      const { doc, results } = applyOps(from, [{ op: 'setScenario', scenario: DAY, about: 'changed' }])
      expect(results[0]).toEqual({ op: 'setScenario', id: 's2', created: true })
      expect(plays(doc)).toEqual([{ run: 's2' }, { story: 's2' }, { run: 's1' }])
      expect(withoutPlays(doc)).toEqual(withoutPlays(from))
      // The batch works on a copy of the drawing: the drawing it was handed keeps its movies as they were.
      expect(plays(from)).toEqual(ON_THE_BUILT_IN)
      // Set again, the built-in scenario means the copy: no movie is turned.
      const again = applyOps(doc, [{ op: 'setScenario', scenario: DAY, about: 'again' }])
      expect(again.results[0]).toEqual({ op: 'setScenario', id: 's2', created: false })
      expect(plays(again.doc)).toEqual(plays(doc))
    })

    it('a copy that the same operation names anew takes the movies too, and a later copy finds no movie left to follow', () => {
      const named = applyOps(filmed(), [{ op: 'setScenario', scenario: DAY, name: 'Ours' }]).doc
      expect(plays(named)).toEqual([{ run: 's2' }, { story: 's2' }, { run: 's1' }])
      const second = applyOps(named, [{ op: 'setScenario', scenario: DAY, about: 'a second copy' }])
      expect(second.results[0]).toEqual({ op: 'setScenario', id: 's3', created: true })
      expect(plays(second.doc)).toEqual([{ run: 's2' }, { story: 's2' }, { run: 's1' }])
    })

    it('a batch that is refused at a later operation turns no movie', () => {
      const from = filmed()
      expect(refusal([{ op: 'setScenario', scenario: DAY, about: 'changed' }, { op: 'removeScenario', scenario: DAY }], from)).toContain('is a built-in scenario')
      expect(plays(from)).toEqual(ON_THE_BUILT_IN)
      expect(from.factory!.scenarios.map((scenario) => scenario.id)).toEqual(['s1'])
    })

    it('a drawing with no movie gets no list of movies', () => {
      const { doc } = applyOps(line(), [{ op: 'setScenario', scenario: DAY, about: 'changed' }])
      expect(doc.factory!.movies).toBeUndefined()
    })
  })

  it('a built-in scenario set a second time, by its id or by its name, changes the copy and makes no other', () => {
    const first = applyOps(line(), [{ op: 'setScenario', scenario: 'builtin:day', steps: ['Ticket -> Coding agent'] }]).doc
    const byId = applyOps(first, [{ op: 'setScenario', scenario: 'builtin:day', about: 'again' }])
    expect(byId.results[0]).toEqual({ op: 'setScenario', id: 's1', created: false })
    expect(byId.doc.factory!.scenarios).toHaveLength(1)
    expect(byId.doc.factory!.scenarios[0]).toMatchObject({ id: 's1', name: 'A working day', about: 'again' })
    expect(byId.doc.factory!.scenarios[0].steps).toHaveLength(1)
    const byName = applyOps(first, [{ op: 'setScenario', scenario: 'a working day', about: 'by name' }])
    expect(byName.results[0]).toEqual({ op: 'setScenario', id: 's1', created: false })
    // In one batch too: the second op finds what the first made.
    const batch = applyOps(line(), [{ op: 'setScenario', scenario: 'builtin:day', load: 'one' }, { op: 'setScenario', scenario: 'builtin:day', about: 'twice' }])
    expect(batch.results.map((result) => [result.id, result.created])).toEqual([['s1', true], ['s1', false]])
    expect(batch.doc.factory!.scenarios.map((scenario) => [scenario.id, scenario.load, scenario.about])).toEqual([['s1', 'one', 'twice']])
    // A copy that was given another name is no longer what the built-in's id means: it is copied again.
    const renamed = applyOps(line(), [{ op: 'setScenario', scenario: 'builtin:day', name: 'Mine' }]).doc
    const again = applyOps(renamed, [{ op: 'setScenario', scenario: 'builtin:day', about: 'a second copy' }])
    expect(again.results[0]).toEqual({ op: 'setScenario', id: 's2', created: true })
    expect(again.doc.factory!.scenarios.map((scenario) => scenario.name)).toEqual(['Mine', 'A working day'])
    // The built-in itself is still not the document's to remove, copy or no copy.
    expect(refusal([{ op: 'removeScenario', scenario: 'builtin:day' }], first)).toContain('is a built-in scenario')
    expect(applyOps(first, [{ op: 'removeScenario', scenario: 'A working day' }]).doc.factory!.scenarios).toEqual([])
  })

  it('"builtin:one", the built-in scenario of before, is read as the working day', () => {
    const { doc, results } = applyOps(line(), [{ op: 'setScenario', scenario: 'builtin:one', about: 'By its old id.' }])
    expect(results[0]).toEqual({ op: 'setScenario', id: 's1', created: true })
    expect(doc.factory!.scenarios[0]).toMatchObject({ id: 's1', name: 'A working day', load: 'stream', about: 'By its old id.', clock: { day: 0, hour: 9, lasts: 8 * 3600, seed: 1 } })
    // The copy is what the old id means from then on, as with the id of now.
    expect(applyOps(doc, [{ op: 'setScenario', scenario: 'builtin:one', about: 'again' }]).results[0]).toEqual({ op: 'setScenario', id: 's1', created: false })
    expect(refusal([{ op: 'removeScenario', scenario: 'builtin:one' }], doc)).toContain('"A working day" (builtin:day) is a built-in scenario')
    // Only the id is read as the other: the name of before names nothing.
    expect(refusal([{ op: 'removeScenario', scenario: 'One piece of work' }], doc)).toContain('is not the id or the name of a scenario of this document')
  })

  it('a split is several hops in one step; a hop may be travelled back, be named, and be in a sub-diagram', () => {
    const { doc } = applyOps(line(), [
      { op: 'createSubDiagram', shape: 'Coding agent' },
      { op: 'addShape', label: 'Plan', diagram: 'g1' },
      { op: 'addShape', label: 'Write', diagram: 'g1' },
      { op: 'connect', from: 'Plan', to: 'Write', diagram: 'g1' },
      {
        op: 'setScenario',
        scenario: 'Inside',
        steps: [
          { hops: ['Coding agent -> Model', 'Coding agent -> CI'], say: 'Both at once.' },
          { hop: { from: 'Plan', to: 'Write', diagram: 'g1', label: 'the plan' }, say: 'Inside the agent.' },
          { hop: { connector: 'red', back: true }, say: 'Against the arrow.' },
        ],
      },
    ])
    expect(doc.factory!.scenarios[0].steps.map((step) => step.hops)).toEqual([
      [{ edge: 'e2' }, { edge: 'e3' }],
      [{ edge: 'e6', diagram: 'g1', label: 'the plan' }],
      [{ edge: 'e5', back: true }],
    ])
  })

  it('refuses a step that names a connector that is not there, saying what is there', () => {
    const message = refusal([{ op: 'setScenario', scenario: 'Wrong', steps: [{ hop: 'Ticket -> CI', say: 'Straight to CI.' }] }])
    expect(message).toContain('ops[0] (setScenario): no connector goes from "Ticket" (n1) to "CI" (n4).')
    expect(message).toContain('Connectors that leave "Ticket" (n1): e1 ("Ticket" (n1) → "Coding agent" (n2)).')
    expect(refusal([{ op: 'setScenario', scenario: 'Wrong', steps: ['Coding agent -> Ticket'] }])).toContain('There is one the other way round (e1)')
    expect(refusal([{ op: 'setScenario', scenario: 'Wrong', steps: [{ hop: 'e99' }] }])).toMatch(/"steps\[0\]\.hop" "e99" is not the id or the label of a connector in the diagram\. Connectors there: e1 /)
    expect(refusal([{ op: 'setScenario', scenario: 'Wrong', steps: ['Ticket -> Nowhere'] }])).toContain('"steps[0].to" "Nowhere" is not the id or the label of a shape in the diagram.')
  })

  it('accepts a step that could not happen on the drawing, and says so among the warnings', () => {
    const { doc, warnings } = applyOps(line(), [{ op: 'setScenario', scenario: 'Jump', steps: ['Ticket -> Coding agent', 'CI -> Pull request'] }])
    expect(doc.factory!.scenarios[0].steps).toHaveLength(2)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/^Scenario "Jump": Step 2 /)
  })

  it('refuses 500 steps, a clash of names, an unknown measure and a change that changes nothing', () => {
    const many = Array.from({ length: 500 }, () => 'Ticket -> Coding agent')
    expect(refusal([{ op: 'setScenario', scenario: 'Long', steps: many }])).toContain('"steps" holds 500 steps; a scenario takes 400 at most.')
    expect(refusal([told, { op: 'setScenario', scenario: 'Other', name: 'ticket to pull request' }])).toContain('a scenario named "Ticket to pull request" already exists (s1)')
    expect(refusal([{ op: 'setScenario', scenario: 'X', expects: [{ measure: 'speed', is: 'under', value: 1 }] }])).toContain('"expects[0].measure" must be one of "done", "failed"')
    expect(refusal([{ op: 'setScenario', scenario: 'X', changes: [{ shape: 'CI', set: {} }] }])).toContain('"changes[0].set" changes nothing')
    expect(refusal([{ op: 'setScenario', scenario: 'X', changes: [{ shape: 'CI', set: { workers: null } }] }])).toContain('"changes[0].set.workers" is null')
    expect(refusal([{ op: 'setScenario', scenario: 'X', changes: [{ shape: 'CI', set: { times: 2 } }] }])).toContain('unknown field "changes[0].set.times"')
    expect(refusal([{ op: 'setScenario', scenario: 'X', changes: [{ connector: 'e2', set: { workers: 2 } }] }])).toContain('unknown field "changes[0].set.workers"')
    expect(refusal([{ op: 'setScenario', scenario: 'X', steps: [{}] }])).toContain('"steps[0]" has neither a hop nor anything to say')
    expect(refusal([{ op: 'setScenario', scenario: 'X', load: 'flood' }])).toContain('"load" must be one of "one", "stream"')
    expect(refusal([{ op: 'setScenario', scenario: 'X', clock: { day: 7 } }])).toContain('"clock.day" must be between 0 and 6, not 7.')
    expect(refusal([{ op: 'setScenario' }])).toContain('"scenario" is required')
  })

  it('refuses what would take the document past 200,000 hops or 200,000 starts in all, which a file may not hold, with the count', () => {
    // Twenty scenarios of 10,000 starts each are what a document holds; one start more in a twenty-first is refused.
    const many = Array.from({ length: 10_000 }, () => ({ at: { node: 'n1' }, when: 0 }))
    const full = applyOps(line(), Array.from({ length: 20 }, (_, i) => ({ op: 'setScenario', scenario: `Burst ${i + 1}`, starts: many }))).doc
    expect(full.factory!.scenarios.reduce((sum, scenario) => sum + scenario.starts.length, 0)).toBe(200_000)
    expect(refusal([{ op: 'setScenario', scenario: 'One more', starts: ['Ticket'] }], full)).toBe(
      'ops[0] (setScenario): "starts" would bring the scenarios of this document to 200,001 starts in all (1 of them in "One more" (s21)); a document holds 200,000 at most, or its file could not be opened again. ' +
        'Send several pieces of work together with "count", or use "load": "stream"; or remove a scenario first.',
    )
    // What does not add a start is still taken, and so is a scenario that takes the place of a larger one.
    expect(applyOps(full, [{ op: 'setScenario', scenario: 'Burst 1', about: 'The first.' }, { op: 'setScenario', scenario: 'Burst 2', starts: [{ at: 'Ticket', count: 10_000 }] }, { op: 'setScenario', scenario: 'One more', starts: ['Ticket'] }]).doc.factory!.scenarios).toHaveLength(21)
    // Five stories of 400 steps of 100 hops each; a sixth with one hop is one too many.
    const steps = Array.from({ length: 400 }, () => ({ hops: Array.from({ length: 100 }, () => ({ edge: 'e1' })) }))
    const told = applyOps(line(), Array.from({ length: 5 }, (_, i) => ({ op: 'setScenario', scenario: `Long ${i + 1}`, steps }))).doc
    expect(refusal([{ op: 'setScenario', scenario: 'One more', steps: ['Ticket -> Coding agent'] }], told)).toBe(
      'ops[0] (setScenario): "steps" would bring the scenarios of this document to 200,001 hops in all (1 of them in "One more" (s6)); a document holds 200,000 at most, or its file could not be opened again. ' +
        'Tell the story in fewer hops, or remove a scenario first ({ "op": "removeScenario", "scenario": … }).',
    )
    expect(applyOps(told, [{ op: 'removeScenario', scenario: 'Long 5' }, { op: 'setScenario', scenario: 'One more', steps: ['Ticket -> Coding agent'] }]).doc.factory!.scenarios).toHaveLength(5)
    // At the limit, the file is still one the validator opens.
    expect(() => parseDocument(serializeDocument(told))).not.toThrow()
  })

  it('a refused scenario leaves the batch unapplied', () => {
    const doc = line()
    const before = JSON.stringify(doc)
    refusal([told, { op: 'setScenario', scenario: 'Wrong', steps: ['Ticket -> CI'] }], doc)
    expect(JSON.stringify(doc)).toBe(before)
  })
})

describe('removing things takes them out of the scenarios', () => {
  const withScenario = (): ArchDocument =>
    applyOps(line(), [
      {
        op: 'setScenario',
        scenario: 'Story',
        starts: ['Ticket'],
        steps: [{ hop: 'Ticket -> Coding agent', say: 'Picked up.' }, { hop: 'Coding agent -> CI', say: 'CI runs.' }, { hop: 'CI -> Pull request', say: 'Green.' }],
        changes: [{ shape: 'CI', set: { takes: 60 } }, { connector: 'e2', set: { times: 3 } }],
        expects: [{ measure: 'line', at: 'CI', is: 'under', value: 3 }],
      },
    ]).doc

  it('removeShape: hops, starts, changes and expectations that named it go; a step keeps its caption', () => {
    const { doc } = applyOps(withScenario(), [{ op: 'removeShape', shape: 'CI' }])
    const scenario = doc.factory!.scenarios[0]
    expect(scenario.steps).toEqual([
      { id: 'st1', hops: [{ edge: 'e1' }], say: 'Picked up.' },
      { id: 'st2', hops: [], say: 'CI runs.' },
      { id: 'st3', hops: [], say: 'Green.' },
    ])
    expect(scenario.changes).toEqual([{ target: { edge: 'e2' }, set: { times: 3 } }])
    expect(scenario.expects).toEqual([])
    expect(scenario.starts).toEqual([{ at: { node: 'n1' }, when: 0 }])
  })

  it('removeConnector and removeLayer do the same', () => {
    const cut = applyOps(withScenario(), [{ op: 'removeConnector', connector: 'e2' }]).doc
    expect(cut.factory!.scenarios[0].changes).toEqual([{ target: { node: 'n4' }, set: { takes: 60 } }])
    const { doc } = applyOps(withScenario(), [{ op: 'addLayer', name: 'Spare' }, { op: 'removeLayer', layer: 'l1' }])
    const scenario = doc.factory!.scenarios[0]
    expect(scenario.starts).toEqual([])
    expect(scenario.steps.map((step) => step.hops)).toEqual([[], [], []])
    expect(scenario.changes).toEqual([])
  })

  it('a document with no scenarios gets no factory part from a removal', () => {
    const { doc } = applyOps(line(), [{ op: 'removeShape', shape: 'CI' }])
    expect(doc.factory).toBeUndefined()
  })
})

describe('removeScenario, setWorkKind, removeWorkKind, setFactory', () => {
  it('removeScenario removes by name or id, and refuses a built-in one and one that is not there', () => {
    const made = applyOps(line(), [{ op: 'setScenario', scenario: 'One' }, { op: 'setScenario', scenario: 'Two' }]).doc
    const { doc, results } = applyOps(made, [{ op: 'removeScenario', scenario: 'one' }])
    expect(results[0]).toEqual({ op: 'removeScenario', id: 's1' })
    expect(doc.factory!.scenarios.map((s) => s.name)).toEqual(['Two'])
    expect(refusal([{ op: 'removeScenario', scenario: 'builtin:day' }], made)).toContain('is a built-in scenario')
    expect(refusal([{ op: 'removeScenario', scenario: 'Tow' }], made)).toMatch(/"scenario" "Tow" is not the id or the name of a scenario of this document\. Did you mean "Two"\? Scenarios: "One" \(s1\), "Two" \(s2\)\./)
    expect(refusal([{ op: 'removeScenario', scenario: 'Any' }])).toContain('It has no scenarios of its own')
  })

  it('setWorkKind adds a kind of the document\'s own, changes it, and shapes and connectors can then name it', () => {
    const { doc, results } = applyOps(line(), [
      { op: 'setWorkKind', id: 'tax-form', name: 'tax form', color: 'yellow', glyph: 'file-text' },
      { op: 'setWorkKind', id: 'tax-form', color: '#112233' },
      { op: 'setWorkKind', id: 'ledger' },
      { op: 'updateShape', shape: 'Ticket', factory: { makes: 'tax-form' } },
      { op: 'updateConnector', connector: 'e1', factory: { carries: 'tax form' } },
    ])
    expect(results.slice(0, 3).map((r) => r.created)).toEqual([true, false, true])
    expect(doc.factory!.kinds).toEqual([
      { id: 'tax-form', name: 'tax form', color: '#112233', glyph: 'file-text' },
      { id: 'ledger', name: 'ledger', color: '#8a94a6', glyph: 'square-check' },
    ])
    expect(doc.nodes.n1.factory).toEqual({ makes: 'tax-form' })
    expect(doc.edges.e1.factory).toEqual({ carries: 'tax-form' })
  })

  it('setWorkKind refuses an id, a colour and a glyph that cannot be used', () => {
    expect(refusal([{ op: 'setWorkKind', id: 'Tax Form' }])).toContain('cannot be the id of a kind of work')
    expect(refusal([{ op: 'setWorkKind', id: 'tax-form', glyph: 'file-txt' }])).toMatch(/"glyph" "file-txt" is not a glyph\. Did you mean "file-text"/)
    expect(refusal([{ op: 'setWorkKind', id: 'tax-form', color: 'mauve' }])).toContain('"color" must be a colour')
    expect(refusal([{ op: 'setWorkKind' }])).toContain('"id" is required')
  })

  it('removeWorkKind removes it and sets what named it back to the default', () => {
    const made = applyOps(line(), [
      { op: 'setWorkKind', id: 'tax-form' },
      { op: 'updateShape', shape: 'Ticket', factory: { makes: 'tax-form', every: 60 } },
      { op: 'updateConnector', connector: 'e1', factory: { carries: 'tax-form' } },
      { op: 'setScenario', scenario: 'Forms', starts: [{ at: 'Ticket', kind: 'tax-form' }] },
    ]).doc
    const { doc, results } = applyOps(made, [{ op: 'removeWorkKind', id: 'tax-form' }])
    expect(results[0]).toEqual({ op: 'removeWorkKind', id: 'tax-form', ids: ['e1', 'n1'] })
    expect(doc.factory!.kinds).toEqual([])
    expect(doc.nodes.n1.factory).toEqual({ every: 60 })
    expect(doc.edges.e1.factory).toBeUndefined()
    expect(doc.factory!.scenarios[0].starts).toEqual([{ at: { node: 'n1' }, when: 0 }])
    expect(refusal([{ op: 'removeWorkKind', id: 'request' }])).toContain('is a built-in kind of work')
    expect(refusal([{ op: 'removeWorkKind', id: 'parcel' }], made)).toContain('is not one of this document\'s own kinds of work. Its own kinds: tax-form.')
  })

  it('removeWorkKind leaves nothing naming the kind: the only kind a connector takes, and the changes of a scenario and of its what-ifs', () => {
    const made = applyOps(line(), [
      { op: 'setWorkKind', id: 'tax-form' },
      { op: 'updateShape', shape: 'Ticket', factory: { makes: 'tax-form' } },
      { op: 'updateConnector', connector: 'e1', factory: { only: 'tax-form', times: 2 } },
      { op: 'updateConnector', connector: 'e3', factory: { only: 'tax-form', carries: 'tax-form' } },
      {
        op: 'setScenario',
        scenario: 'Forms',
        load: 'stream',
        changes: [{ connector: 'e4', set: { only: 'tax-form' } }, { connector: 'e2', set: { carries: 'tax-form', times: 3 } }],
        whatIfs: [
          { name: 'Forms only', changes: [{ connector: 'e4', set: { only: 'tax-form' } }, { connector: 'e1', set: { carries: 'tax-form', share: 0.5 } }, { shape: 'Ticket', set: { makes: 'tax-form' } }] },
          { name: 'Slow', changes: [{ shape: 'CI', set: { takes: 900 } }] },
        ],
      },
    ]).doc
    const day = (doc: ArchDocument): Record<string, number> => simulate(readFactory(doc), doc.factory!.scenarios[0]).stations.n5.outcomes
    const { doc, results, warnings } = applyOps(made, [{ op: 'removeWorkKind', id: 'tax-form' }])
    expect(warnings).toEqual([])
    expect(results[0]).toEqual({ op: 'removeWorkKind', id: 'tax-form', ids: ['e1', 'e3', 'n1'] })
    expect(doc.edges.e1.factory).toEqual({ times: 2 })
    expect(doc.edges.e3.factory).toBeUndefined()
    expect(doc.nodes.n1.factory).toBeUndefined()
    const scenario = doc.factory!.scenarios[0]
    // A change left with nothing to set goes; a what-if left with no change stays (10.6, rule 3).
    expect(scenario.changes).toEqual([{ target: { edge: 'e2' }, set: { times: 3 } }])
    expect(scenario.whatIfs).toEqual([
      { id: 'w1', name: 'Forms only', changes: [{ target: { edge: 'e1' }, set: { share: 0.5 } }] },
      { id: 'w2', name: 'Slow', changes: [{ target: { node: 'n4' }, set: { takes: 900 } }] },
    ])
    expect(JSON.stringify(doc)).not.toContain('tax-form')
    // The work goes on past the connectors that took only that kind: pull requests are opened as before.
    expect(Object.keys(day(doc))).toEqual(Object.keys(day(made)))
    expect(Object.values(day(doc)).reduce((sum, count) => sum + count, 0)).toBeGreaterThan(0)
    const read = parseDocument(serializeDocument(doc))
    expect(read.warnings).toEqual([])
    expect(read.doc.factory).toEqual(doc.factory)
  })

  it('setFactory sets the office hours, a field at a time, and refuses hours that never open', () => {
    const { doc } = applyOps(line(), [{ op: 'setFactory', office: { from: 8, to: 18, weekends: true } }, { op: 'setFactory', office: { to: 20 } }])
    expect(doc.factory!.office).toEqual({ from: 8, to: 20, weekends: true })
    expect(refusal([{ op: 'setFactory', office: { from: 18, to: 9 } }])).toContain('"office" must open before it closes')
    expect(refusal([{ op: 'setFactory', office: { from: 25 } }])).toContain('"office.from" must be between 0 and 24, not 25.')
    expect(refusal([{ op: 'setFactory' }])).toContain('"office" is required')
    expect(refusal([{ op: 'setFactory', office: {}, diagram: 'g1' }])).toContain('ops[0] (setFactory)')
  })

  it('what the operations write survives the file: saved, read back, the same', () => {
    const { doc } = applyOps(line(), [
      { op: 'setWorkKind', id: 'tax-form' },
      { op: 'updateShape', shape: 'CI', factory: { workers: 2, outcomes: { passed: 0.9, failed: 0.1 } } },
      { op: 'setScenario', scenario: 'Story', steps: ['Ticket -> Coding agent'], starts: ['Ticket'] },
      { op: 'setFactory', office: { from: 8, to: 16 } },
    ])
    const again = parseDocument(serializeDocument(doc))
    expect(again.warnings).toEqual([])
    expect(again.doc.factory).toEqual(doc.factory)
    expect(again.doc.nodes.n4.factory).toEqual(doc.nodes.n4.factory)
  })

  it('a batch from a client that knows nothing of factory applies as before, and writes no factory part', () => {
    const { doc } = createFromOps('Old', [
      { op: 'addShape', concept: 'service', label: 'Orders' },
      { op: 'addShape', concept: 'database', label: 'Orders DB' },
      { op: 'connect', from: 'Orders', to: 'Orders DB', label: 'SQL' },
      { op: 'layout' },
    ])
    expect(doc.factory).toBeUndefined()
    expect(Object.values(doc.nodes).every((node) => node.factory === undefined)).toBe(true)
    expect(Object.values(doc.edges).every((edge) => edge.factory === undefined)).toBe(true)
  })
})

/* ------------------------------------------------------------------------------------------------------------
 * The specification's 12.1 (docs/design/ai-factory-spec.md).
 * ---------------------------------------------------------------------------------------------------------- */

/**
 * A small case: CI has a diagram of its own, four shapes in a line,
 * and a story is told through them. `line()` made n1 to n5 and e1 to e5; the inside is g1 with n6 to n9 and e6 to e8.
 */
function withInside(): ArchDocument {
  return applyOps(line(), [
    { op: 'createSubDiagram', shape: 'CI' },
    { op: 'addShape', label: 'Build', concept: 'code-step', diagram: 'g1' },
    { op: 'addShape', label: 'Lint', concept: 'code-step', diagram: 'g1' },
    { op: 'addShape', label: 'Unit tests', concept: 'unit-tests', diagram: 'g1' },
    { op: 'addShape', label: 'Integration tests', concept: 'unit-tests', diagram: 'g1' },
    { op: 'connect', from: 'Build', to: 'Lint', diagram: 'g1' },
    { op: 'connect', from: 'Lint', to: 'Unit tests', diagram: 'g1' },
    { op: 'connect', from: 'Unit tests', to: 'Integration tests', diagram: 'g1' },
  ]).doc
}

/** The story of `withInside()`: two steps outside, the three steps inside written by `inner`, and the way out. */
function storyThrough(inner: (from: string, to: string) => unknown, op: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    op: 'setScenario',
    scenario: 'Through CI',
    steps: ['Ticket -> Coding agent', 'Coding agent -> CI', inner('Build', 'Lint'), inner('Lint', 'Unit tests'), inner('Unit tests', 'Integration tests'), 'CI -> Pull request'],
    ...op,
  }
}

const INSIDE_HOPS = [[{ edge: 'e1' }], [{ edge: 'e3' }], [{ edge: 'e6', diagram: 'g1' }], [{ edge: 'e7', diagram: 'g1' }], [{ edge: 'e8', diagram: 'g1' }], [{ edge: 'e4' }]]
const FOUND_INSIDE = 'ops[0] (setScenario): Steps 3, 4 and 5 are inside "Inside CI" (g1).'

describe('a story inside a shape: where a step is looked for (the owner\'s case)', () => {
  it.each([
    ['the diagram on the hop, by id', (from: string, to: string) => ({ hop: { from, to, diagram: 'g1' } }), []],
    ['the diagram on the hop, by name', (from: string, to: string) => ({ hop: { from, to, diagram: 'Inside CI' } }), []],
    ['the diagram on the step, beside a hop of two shapes', (from: string, to: string) => ({ hop: { from, to }, diagram: 'g1' }), []],
    ['the diagram on the step, beside a hop as text', (from: string, to: string) => ({ hop: `${from} -> ${to}`, diagram: 'g1' }), []],
    ['nothing said, a hop of two shapes', (from: string, to: string) => ({ hop: { from, to } }), [FOUND_INSIDE]],
    ['nothing said, a hop as text', (from: string, to: string) => ({ hop: `${from} -> ${to}` }), [FOUND_INSIDE]],
    ['nothing said, the step as text', (from: string, to: string) => `${from} -> ${to}`, [FOUND_INSIDE]],
  ] as const)('%s: the step is written with its diagram', (_how, inner, said) => {
    const { doc, warnings } = applyOps(withInside(), [storyThrough(inner)])
    expect(doc.factory!.scenarios[0].steps.map((step) => step.hops)).toEqual(INSIDE_HOPS)
    expect(warnings).toEqual(said)
  })

  it('with "diagram" on the op the steps outside are found too, and the answer says where they are', () => {
    const { doc, warnings } = applyOps(withInside(), [storyThrough((from, to) => `${from} -> ${to}`, { diagram: 'g1' })])
    expect(doc.factory!.scenarios[0].steps.map((step) => step.hops)).toEqual(INSIDE_HOPS)
    expect(warnings).toEqual(['ops[0] (setScenario): Steps 1, 2 and 6 are in the main diagram.'])
  })

  it('the story told inside runs through all four shapes of the inside', () => {
    const { doc } = applyOps(withInside(), [storyThrough((from, to) => `${from} -> ${to}`)])
    const run = simulate(readFactory(doc), doc.factory!.scenarios[0])
    expect(run.totals.done).toBe(1)
    for (const inner of ['n4/n6', 'n4/n7', 'n4/n8', 'n4/n9']) expect(Object.values(run.stations[inner].outcomes).reduce((sum, count) => sum + count, 0)).toBe(1)
    expect(run.stations.n4.outcomes).toEqual({ passed: 1 })
  })

  it('an inner step that does not follow the one before is accepted, with the warning in words', () => {
    const { warnings } = applyOps(withInside(), [{ op: 'setScenario', scenario: 'Jump', steps: ['Ticket -> Coding agent', { hop: 'Build -> Lint', diagram: 'g1' }] }])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/^Scenario "Jump": Step 2 /)
  })

  it('a hop that is in two diagrams is refused, with the hop written each way; never "add diagram to the op"', () => {
    const twice = applyOps(withInside(), [
      { op: 'createSubDiagram', shape: 'Coding agent' },
      { op: 'addShape', label: 'Build', diagram: 'g2' },
      { op: 'addShape', label: 'Lint', diagram: 'g2' },
      { op: 'connect', from: 'Build', to: 'Lint', diagram: 'g2' },
    ]).doc
    const message = refusal([{ op: 'setScenario', scenario: 'Two', steps: ['Ticket -> Coding agent', 'Build -> Lint'] }], twice)
    expect(message).toBe(
      'ops[0] (setScenario): "steps[1]" is in 2 diagrams of this document (sub-diagram "Inside CI" (g1), sub-diagram "Inside Coding agent" (g2)), and nothing says which is meant. ' +
        'Write it with its diagram: { "hop": { "from": "Build", "to": "Lint", "diagram": "g1" } }, or { "hop": { "from": "Build", "to": "Lint", "diagram": "g2" } }.',
    )
    // A hop that is written inside a step is shown as the hop it is.
    expect(refusal([{ op: 'setScenario', scenario: 'Two', steps: [{ hop: 'Build -> Lint', say: 'It builds.' }] }], twice)).toContain(
      '"steps[0].hop" is in 2 diagrams of this document (sub-diagram "Inside CI" (g1), sub-diagram "Inside Coding agent" (g2)), and nothing says which is meant. Write it with its diagram: { "from": "Build", "to": "Lint", "diagram": "g1" }, or',
    )
    // Said which, it is taken.
    const { doc, warnings } = applyOps(twice, [{ op: 'setScenario', scenario: 'Two', steps: [{ hop: { from: 'Build', to: 'Lint', diagram: 'g2' } }] }])
    expect(doc.factory!.scenarios[0].steps[0].hops).toEqual([{ edge: 'e9', diagram: 'g2' }])
    expect(warnings).toEqual([])
  })

  it('a hop that is in no diagram is refused with what is there and how a hop is written', () => {
    // One of its shapes is inside CI and the other is nowhere: said of the diagram where the first is, with what is there,
    // and not with a way of writing it that would be refused in turn.
    const half = refusal([{ op: 'setScenario', scenario: 'None', steps: ['Build -> Deploy'] }], withInside())
    expect(half).toBe(
      'ops[0] (setScenario): "steps[0]": "Build" is inside "Inside CI" (g1), and there "steps[0].to" "Deploy" is not the id or the label of a shape in sub-diagram "Inside CI" (g1). ' +
        'Shapes there: "Build" (n6), "Lint" (n7), "Unit tests" (n8), "Integration tests" (n9). ' +
        'A hop is written "From -> To" (the two shapes by label or id), a connector\'s id or label, or { "from": …, "to": …, "diagram": … } for one inside a shape\'s own diagram.',
    )
    expect(half).not.toContain('to mean that one')
    const none = refusal([{ op: 'setScenario', scenario: 'None', steps: [{ hop: 'Nope -> Deploy' }] }], withInside())
    expect(none).toContain('"steps[0].hop.from" "Nope" is not the id or the label of a shape in the diagram. Shapes there: "Ticket" (n1), "Coding agent" (n2), "Model" (n3), "CI" (n4), "Pull request" (n5).')
    expect(none).toContain('A hop is written "From -> To"')
    expect(none).toContain('{ "from": …, "to": …, "diagram": … } for one inside a shape\'s own diagram.')
    // Two shapes that are there with no connector between them, in the diagram that was named: what leaves the first.
    const unjoined = refusal([{ op: 'setScenario', scenario: 'None', steps: [{ hop: 'Build -> Unit tests', diagram: 'g1' }] }], withInside())
    expect(unjoined).toContain('no connector goes from "Build" (n6) to "Unit tests" (n8). Connectors that leave "Build" (n6): e6 ("Build" (n6) → "Lint" (n7)).')
    for (const message of [half, none, unjoined]) expect(message).not.toContain('to the op')
  })

  it('a refusal never shows a way of writing the hop that is refused in turn: both shapes inside, and one outside and one inside', () => {
    const story = (...steps: unknown[]): unknown[] => [{ op: 'setScenario', scenario: 'T', steps }]
    // Both shapes are inside CI and nothing joins them: the connectors that are there, at the first try.
    const unjoined = refusal(story('Build -> Unit tests'), withInside())
    expect(unjoined).toBe(
      'ops[0] (setScenario): "steps[0]": both shapes are inside "Inside CI" (g1), and there no connector goes from "Build" (n6) to "Unit tests" (n8). ' +
        'Connectors that leave "Build" (n6): e6 ("Build" (n6) → "Lint" (n7)). ' +
        'A hop is written "From -> To" (the two shapes by label or id), a connector\'s id or label, or { "from": …, "to": …, "diagram": … } for one inside a shape\'s own diagram.',
    )
    expect(refusal(story({ hop: { from: 'Lint', to: 'Build' } }), withInside())).toContain('both shapes are inside "Inside CI" (g1), and there no connector goes from "Lint" (n7) to "Build" (n6). There is one the other way round (e6)')
    // Named with the wrong diagram, both in the main one: the same, of the main diagram.
    expect(refusal(story({ hop: { from: 'Ticket', to: 'CI', diagram: 'g1' } }), withInside())).toContain('"steps[0].hop": both shapes are in the main diagram, and there no connector goes from "Ticket" (n1) to "CI" (n4).')
    // One shape outside and one inside: no connector joins two diagrams, and the sentence says how the story goes in.
    const across =
      '"Pull request" is in the main diagram and "Build" is inside "Inside CI" (g1), the diagram inside "CI" (n4). A connector joins two shapes of one diagram, so no step goes from one to the other. ' +
      'A story goes inside with the step that arrives at "CI" (n4): the work then comes in at the first shape inside by itself. ' +
      'The steps after it are hops between the shapes inside (a step like { "hop": { "from": "Build", "to": "Lint", "diagram": "g1" } }), and the story comes out with a step that leaves "CI" (n4).'
    expect(refusal(story('Pull request -> Build'), withInside())).toBe(`ops[0] (setScenario): "steps[0]": ${across}`)
    // Written as the old sentence said, and then as that one said: the same answer each time, not each other.
    for (const diagram of ['g1', 'root']) expect(refusal(story({ hop: { from: 'Pull request', to: 'Build', diagram } }), withInside())).toBe(`ops[0] (setScenario): "steps[0].hop": ${across}`)
    // Into the shape from its own doorway, and out of the inside: the same rule.
    expect(refusal(story('CI -> Build'), withInside())).toContain('"CI" is in the main diagram and "Build" is inside "Inside CI" (g1), the diagram inside "CI" (n4). A connector joins two shapes of one diagram')
    expect(refusal(story('Integration tests -> Pull request'), withInside())).toContain('"Integration tests" is inside "Inside CI" (g1), the diagram inside "CI" (n4) and "Pull request" is in the main diagram. A connector joins two shapes of one diagram')
    for (const hop of ['Build -> Unit tests', 'Pull request -> Build', 'CI -> Build', 'Integration tests -> Pull request']) {
      const message = refusal(story(hop), withInside())
      expect(message, hop).not.toContain('to mean that one')
      expect(message, hop).not.toContain('to the op')
    }
    // What the sentence says to write is taken: the step that arrives at CI, then the hops inside, then the way out.
    const { doc, warnings } = applyOps(withInside(), story('Coding agent -> CI', { hop: { from: 'Build', to: 'Lint', diagram: 'g1' } }, 'CI -> Pull request'))
    expect(doc.factory!.scenarios[0].steps.map((step) => step.hops)).toEqual([[{ edge: 'e3' }], [{ edge: 'e6', diagram: 'g1' }], [{ edge: 'e4' }]])
    expect(warnings.filter((line) => line.startsWith('ops[0]'))).toEqual([])
  })

  it('a label that two shapes of the named diagram share is refused there: another diagram does not say which', () => {
    const twins = applyOps(withInside(), [{ op: 'addShape', label: 'Build' }, { op: 'addShape', label: 'Lint' }, { op: 'addShape', label: 'Build' }]).doc
    expect(refusal([{ op: 'setScenario', scenario: 'Twins', steps: ['Build -> Lint'] }], twins)).toContain('"steps[0].from" "Build" is ambiguous: 2 shapes in the diagram have that label')
  })

  it('the same for a start, a change, an expectation, what a caption points at and what a step shows', () => {
    const { doc, warnings } = applyOps(withInside(), [
      {
        op: 'setScenario',
        scenario: 'Inside too',
        starts: ['Build', { at: 'Lint', when: 60 }, { at: 'Ticket', diagram: 'g1' }],
        steps: [{ say: 'The tests run here.', at: 'Unit tests', shows: ['Lint', 'Ticket'] }],
        changes: [{ shape: 'Integration tests', set: { takes: 600 } }, { connector: 'e6', set: { times: 2 } }, { connector: { from: 'Lint', to: 'Unit tests' }, set: { times: 3 } }],
        expects: [{ measure: 'waiting', at: 'Build', is: 'under', value: 60 }],
      },
    ])
    const scenario = doc.factory!.scenarios[0]
    expect(scenario.starts).toEqual([{ at: { node: 'n6', diagram: 'g1' }, when: 0 }, { at: { node: 'n7', diagram: 'g1' }, when: 60 }, { at: { node: 'n1' }, when: 0 }])
    expect(scenario.steps[0]).toEqual({ id: 'st1', hops: [], say: 'The tests run here.', at: { node: 'n8', diagram: 'g1' }, shows: [{ node: 'n7', diagram: 'g1' }, { node: 'n1' }] })
    expect(scenario.changes).toEqual([
      { target: { node: 'n9', diagram: 'g1' }, set: { takes: 600 } },
      { target: { edge: 'e6', diagram: 'g1' }, set: { times: 2 } },
      { target: { edge: 'e7', diagram: 'g1' }, set: { times: 3 } },
    ])
    expect(scenario.expects).toEqual([{ measure: 'waiting', at: { node: 'n6', diagram: 'g1' }, is: 'under', value: 60 }])
    // Found in a diagram that was named (the start's own, or the operation's) there is nothing to say: only of the rest.
    expect(warnings.filter((line) => line.startsWith('ops[0]'))).toEqual([
      'ops[0] (setScenario): "starts[0]" "Build" is inside "Inside CI" (g1).',
      'ops[0] (setScenario): "starts[1].at" "Lint" is inside "Inside CI" (g1).',
      'ops[0] (setScenario): "steps[0].at" "Unit tests" is inside "Inside CI" (g1).',
      'ops[0] (setScenario): "steps[0].shows[0]" "Lint" is inside "Inside CI" (g1).',
      'ops[0] (setScenario): "changes[0].shape" "Integration tests" is inside "Inside CI" (g1).',
      'ops[0] (setScenario): "changes[1].connector" "e6" is inside "Inside CI" (g1).',
      'ops[0] (setScenario): "changes[2].connector" "Lint -> Unit tests" is inside "Inside CI" (g1).',
      'ops[0] (setScenario): "expects[0].at" "Build" is inside "Inside CI" (g1).',
    ])
    // A start at a shape that is nowhere says what is there, and nothing about the op's diagram.
    const message = refusal([{ op: 'setScenario', scenario: 'X', starts: ['Nobody'] }], withInside())
    expect(message).toContain('"starts[0]" "Nobody" is not the id or the label of a shape in the diagram. Shapes there: "Ticket" (n1)')
    expect(message).not.toContain('to the op')
  })

  it('other operations, which work in one diagram, still say to add "diagram" to the op', () => {
    expect(refusal([{ op: 'updateShape', shape: 'Build', label: 'Compile' }], withInside())).toContain('A shape like that exists in sub-diagram "Inside CI" (g1): add "diagram": "g1" to the op.')
  })

  it('what it wrote is taken back as it is, and survives the file', () => {
    const { doc } = applyOps(withInside(), [storyThrough((from, to) => `${from} -> ${to}`)])
    const stored = doc.factory!.scenarios[0]
    const again = applyOps(doc, [{ op: 'setScenario', scenario: stored.id, steps: stored.steps }])
    expect(again.warnings).toEqual([])
    expect(again.doc.factory!.scenarios[0]).toEqual(stored)
    const read = parseDocument(serializeDocument(doc))
    expect(read.warnings).toEqual([])
    expect(read.doc.factory).toEqual(doc.factory)
  })
})

describe('setScenario: what-ifs, a label, notes and what a step shows', () => {
  const twoWhatIfs = {
    op: 'setScenario',
    scenario: 'Day',
    load: 'stream',
    whatIfs: [
      { name: 'Two agents', about: 'One more agent at once.', changes: [{ shape: 'Coding agent', set: { workers: 2 } }] },
      { name: 'Slow CI', changes: [{ shape: 'CI', set: { takes: 900 } }, { connector: { from: 'Coding agent', to: 'Model' }, set: { times: 4 } }, { concept: 'model', set: { takes: 30 } }] },
    ],
  }

  it('writes the list with predictable ids; a scenario with none has no list', () => {
    const { doc, warnings } = applyOps(line(), [twoWhatIfs])
    expect(warnings).toEqual([])
    expect(doc.factory!.scenarios[0].whatIfs).toEqual([
      { id: 'w1', name: 'Two agents', about: 'One more agent at once.', changes: [{ target: { node: 'n2' }, set: { workers: 2 } }] },
      { id: 'w2', name: 'Slow CI', changes: [{ target: { node: 'n4' }, set: { takes: 900 } }, { target: { edge: 'e2' }, set: { times: 4 } }, { target: { concept: 'model' }, set: { takes: 30 } }] },
    ])
    expect('whatIfs' in applyOps(doc, [{ op: 'setScenario', scenario: 'Day', whatIfs: [] }]).doc.factory!.scenarios[0]).toBe(false)
    expect('whatIfs' in applyOps(line(), [{ op: 'setScenario', scenario: 'Plain' }]).doc.factory!.scenarios[0]).toBe(false)
  })

  it('given again it replaces the list: a name that stays keeps its id, a new one gets a fresh id, the rest is untouched', () => {
    const first = applyOps(line(), [twoWhatIfs]).doc
    const { doc } = applyOps(first, [
      { op: 'setScenario', scenario: 'Day', whatIfs: [{ name: 'Three agents', changes: [{ shape: 'Coding agent', set: { workers: 3 } }] }, { name: 'slow ci', changes: [] }] },
    ])
    expect(doc.factory!.scenarios[0].whatIfs).toEqual([
      { id: 'w3', name: 'Three agents', changes: [{ target: { node: 'n2' }, set: { workers: 3 } }] },
      { id: 'w2', name: 'slow ci', changes: [] },
    ])
    expect(doc.factory!.scenarios[0].load).toBe('stream')
    // Not given, the list stays.
    expect(applyOps(first, [{ op: 'setScenario', scenario: 'Day', about: 'A day.' }]).doc.factory!.scenarios[0].whatIfs).toEqual(first.factory!.scenarios[0].whatIfs)
  })

  it('takes back the stored form, ids and all', () => {
    const first = applyOps(line(), [twoWhatIfs]).doc
    const stored = first.factory!.scenarios[0]
    const { doc, warnings } = applyOps(first, [{ op: 'setScenario', scenario: stored.id, whatIfs: [...stored.whatIfs!].reverse() }])
    expect(warnings).toEqual([])
    expect(doc.factory!.scenarios[0].whatIfs).toEqual([...stored.whatIfs!].reverse())
  })

  it('refuses a 25th what-if, a 41st change, a name of 61 characters, no name, a name two share, and an id two share', () => {
    const one = (name: string): Record<string, unknown> => ({ name, changes: [] })
    const many = (count: number): unknown[] => Array.from({ length: count }, (_, i) => ({ shape: 'CI', set: { takes: i + 1 } }))
    expect(applyOps(line(), [{ op: 'setScenario', scenario: 'Day', whatIfs: Array.from({ length: 24 }, (_, i) => one(`Try ${i + 1}`)) }]).doc.factory!.scenarios[0].whatIfs).toHaveLength(24)
    expect(refusal([{ op: 'setScenario', scenario: 'Day', whatIfs: Array.from({ length: 25 }, (_, i) => one(`Try ${i + 1}`)) }])).toContain('"whatIfs" holds 25 what-ifs; a scenario takes 24 at most.')
    expect(applyOps(line(), [{ op: 'setScenario', scenario: 'Day', whatIfs: [{ name: 'Forty', changes: many(40) }] }]).doc.factory!.scenarios[0].whatIfs![0].changes).toHaveLength(40)
    expect(refusal([{ op: 'setScenario', scenario: 'Day', whatIfs: [{ name: 'Forty-one', changes: many(41) }] }])).toContain('"whatIfs[0].changes" comes to 41 changes; a what-if takes 40 at most.')
    expect(applyOps(line(), [{ op: 'setScenario', scenario: 'Day', whatIfs: [one('x'.repeat(60))] }]).doc.factory!.scenarios[0].whatIfs![0].name).toHaveLength(60)
    expect(refusal([{ op: 'setScenario', scenario: 'Day', whatIfs: [one('x'.repeat(61))] }])).toContain('"whatIfs[0].name" is too long (61 characters; the limit is 60).')
    expect(refusal([{ op: 'setScenario', scenario: 'Day', whatIfs: [{ changes: [] }] }])).toContain('"whatIfs[0].name" is required: what the what-if is called, 1 to 60 characters, like "A second reviewer".')
    expect(refusal([{ op: 'setScenario', scenario: 'Day', whatIfs: [one('  ')] }])).toContain('"whatIfs[0].name" is required')
    expect(refusal([{ op: 'setScenario', scenario: 'Day', whatIfs: [one('Two agents'), one('two  AGENTS')] }])).toContain(
      '"whatIfs[1].name" "two AGENTS" is also the name of whatIfs[0]: the what-ifs of a scenario have different names, so that one can be named by its name.',
    )
    expect(refusal([{ op: 'setScenario', scenario: 'Day', whatIfs: [{ ...one('A'), id: 'w9' }, { ...one('B'), id: 'w9' }] }])).toContain('"whatIfs[1].id" "w9" is the id of an earlier what-if of this scenario.')
    expect(refusal([{ op: 'setScenario', scenario: 'Day', whatIfs: [{ name: 'No list' }] }])).toContain('"whatIfs[0].changes" is required: the list of changes to try (it may be empty)')
    expect(refusal([{ op: 'setScenario', scenario: 'Day', whatIfs: [{ name: 'Nothing', changes: [{ shape: 'CI', set: {} }] }] }])).toContain('"whatIfs[0].changes[0].set" changes nothing')
    expect(refusal([{ op: 'setScenario', scenario: 'Day', whatIfs: [{ name: 'Gone', changes: [{ shape: 'Nobody', set: { workers: 2 } }] }] }])).toContain('"whatIfs[0].changes[0].shape" "Nobody" is not the id or the label of a shape in the diagram.')
  })

  it('a moment in a what-if is kept and said not to be read', () => {
    const { doc, warnings } = applyOps(line(), [{ op: 'setScenario', scenario: 'Day', whatIfs: [{ name: 'Later', changes: [{ shape: 'CI', set: { hours: 'closed' }, from: 3600 }] }] }])
    expect(doc.factory!.scenarios[0].whatIfs![0].changes).toEqual([{ target: { node: 'n4' }, set: { hours: 'closed' }, from: 3600 }])
    expect(warnings).toEqual(['ops[0] (setScenario): "whatIfs[0].changes[0]": "from" and "until" are not read in a what-if, which holds for the whole run. For a change at a moment, use the scenario\'s own "changes".'])
  })

  it('a ready-made change is written out as the changes Simulate\'s pure half gives for it, under the name it brings', () => {
    const ready = [
      { target: { node: 'n2' }, set: { workers: 2 } },
      { target: { node: 'n4' }, set: { workers: 2 } },
    ]
    vi.mocked(expand).mockReturnValueOnce(ready).mockReturnValueOnce([{ target: { node: 'n4' }, set: { workers: 0, takes: 0 } }])
    const { doc } = applyOps(line(), [
      { op: 'setScenario', scenario: 'Day', whatIfs: [{ changes: [{ preset: ' A second  reviewer ' }, { shape: 'Model', set: { takes: 30 } }] }, { name: 'No CI', changes: [{ preset: 'Skip it', at: 'CI' }] }] },
    ])
    expect(doc.factory!.scenarios[0].whatIfs).toEqual([
      { id: 'w1', name: 'A second reviewer', changes: [...ready, { target: { node: 'n3' }, set: { takes: 30 } }] },
      { id: 'w2', name: 'No CI', changes: [{ target: { node: 'n4' }, set: { workers: 0, takes: 0 } }] },
    ])
    // Asked by its name, of the drawing as the batch has it and of the scenario it is put in, as the card's
    // "+" asks; and for "Skip it" of the shape.
    const calls = vi.mocked(expand).mock.calls.slice(-2)
    expect(calls[0][0]).toBe('A second reviewer')
    expect(calls[0][1].stations.has('n2')).toBe(true)
    expect(calls[0][2]).toEqual([])
    expect(calls[0][3]).toMatchObject({ scenario: { name: 'Day', load: 'one', changes: [] }, whatIf: null })
    expect(calls[1][0]).toBe('Skip it')
    expect(calls[1][2]).toEqual([{ node: 'n4' }])
  })

  it('a ready-made change is worked out from the number in force where it is put: the what-if\'s, else the scenario\'s own, else what is drawn (10.6, rule 7)', () => {
    const doc = applyOps(line(), [
      { op: 'addShape', concept: 'reviewer', label: 'Reviewer' },
      { op: 'connect', from: 'Pull request', to: 'Reviewer' },
      { op: 'addShape', concept: 'new-ticket', label: 'Night tickets' },
      { op: 'connect', from: 'Night tickets', to: 'Coding agent' },
    ]).doc
    const whatIfsOf = (op: Record<string, unknown>) => applyOps(doc, [{ op: 'setScenario', scenario: 'Day', load: 'stream', ...op }]).doc.factory!.scenarios[0].whatIfs!
    // The scenario has three reviewers: a second reviewer there is a fourth, not the two of the drawing.
    expect(whatIfsOf({ changes: [{ shape: 'Reviewer', set: { workers: 3 } }], whatIfs: [{ changes: [{ preset: 'A second reviewer' }] }] })[0].changes).toEqual([{ target: { node: 'n6' }, set: { workers: 4 } }])
    // A source the scenario has stopped stays stopped, and one it has slowed is doubled from there.
    const own = [{ shape: 'Night tickets', set: { every: 0 }, say: 'Nobody files a ticket at night' }, { shape: 'Ticket', set: { every: 1200 } }]
    const twice = whatIfsOf({ changes: own, whatIfs: [{ changes: [{ preset: 'Twice the work' }] }] })
    expect(twice).toEqual([{ id: 'w1', name: 'Twice the work', changes: [{ target: { node: 'n1' }, set: { every: 600 } }] }])
    // The scenario's own changes kept from before are the numbers in force as well as the ones the operation brings.
    const kept = applyOps(doc, [{ op: 'setScenario', scenario: 'Day', load: 'stream', changes: own }]).doc
    const later = applyOps(kept, [{ op: 'setScenario', scenario: 'Day', whatIfs: [{ changes: [{ preset: 'Twice the work' }] }] }])
    expect(later.doc.factory!.scenarios[0].whatIfs).toEqual(twice)
    expect(later.warnings).toEqual([])
    // It is the what-if the card's "+" makes for that scenario.
    const scenario = kept.factory!.scenarios[0]
    expect(twice[0].changes).toEqual(expand('factory.twice', readFactory(kept), [], { scenario, whatIf: null }))
    // What stands before it in its own what-if is in force first.
    expect(whatIfsOf({ whatIfs: [{ name: 'Six', changes: [{ shape: 'Reviewer', set: { workers: 5 } }, { preset: 'A second reviewer' }] }] })[0].changes).toEqual([
      { target: { node: 'n6' }, set: { workers: 5 } },
      { target: { node: 'n6' }, set: { workers: 6 } },
    ])
    expect(whatIfsOf({ changes: [{ shape: 'Reviewer', set: { workers: 3 } }], whatIfs: [{ changes: [{ preset: 'One more person', at: 'Reviewer' }] }] })[0].changes).toEqual([{ target: { node: 'n6' }, set: { workers: 4 } }])
    // Where the numbers in force leave it nothing to change, nothing is written for it (as drawn it would have turned
    // the stopped sources on), and the answer says why in its row's words and what it was worked out from.
    const inForce = 'Nothing is written for it. A ready-made change is worked out from the numbers in force where it is put: the changes before it in its what-if, else the scenario\'s own "changes", else what is drawn.'
    const stopped = applyOps(doc, [{ op: 'setScenario', scenario: 'Day', load: 'stream', changes: [{ concept: 'new-ticket', set: { every: 0 } }], whatIfs: [{ changes: [{ preset: 'Twice the work' }] }] }])
    expect(stopped.doc.factory!.scenarios[0].whatIfs).toEqual([{ id: 'w1', name: 'Twice the work', changes: [] }])
    expect(stopped.warnings).toEqual([`ops[0] (setScenario): "whatIfs[0].changes[0]": "Twice the work" changes nothing in "Day" (s1): No source here sends work by itself. ${inForce}`])
    const noLimit = applyOps(doc, [{ op: 'setScenario', scenario: 'Day', changes: [{ shape: 'Reviewer', set: { workers: 0 } }], whatIfs: [{ name: 'More', changes: [{ shape: 'CI', set: { takes: 60 } }, { preset: 'One more person', at: 'Reviewer' }] }] }])
    expect(noLimit.doc.factory!.scenarios[0].whatIfs![0].changes).toEqual([{ target: { node: 'n4' }, set: { takes: 60 } }])
    expect(noLimit.warnings).toEqual([`ops[0] (setScenario): "whatIfs[0].changes[1]": "One more person" changes nothing in "Day" (s1): There is no limit here on how many at once. ${inForce}`])
    // A scenario that only lists its work: written as it holds once it is a stream (a stopped source stays stopped), with the warning.
    const listed = applyOps(doc, [{ op: 'setScenario', scenario: 'Listed', starts: ['Ticket'], changes: own, whatIfs: [{ changes: [{ preset: 'Twice the work' }] }] }])
    expect(listed.doc.factory!.scenarios[0].whatIfs![0].changes).toEqual([{ target: { node: 'n1' }, set: { every: 600 } }])
    expect(listed.warnings).toEqual([
      'ops[0] (setScenario): "whatIfs[0].changes[0]": "Twice the work" changes nothing in "Listed" (s1): This scenario lists its work. Change how many under Load. In an operation that is "starts" with a larger "count", or "load": "stream".',
    ])
  })

  it('on the reference, in each of its scenarios, each of the five is the what-if the card\'s "+" makes there, or is refused where the card greys it', () => {
    const doc = loadSample('agent-platform-2027')!
    const graph = readFactory(doc)
    let written = 0
    for (const scenario of doc.factory!.scenarios) {
      for (const preset of FACTORY_PRESETS.filter((row) => !row.more)) {
        const inApp = expand(preset.id, graph, [], { scenario, whatIf: null })
        const op = [{ op: 'setScenario', scenario: scenario.id, whatIfs: [{ changes: [{ preset: preset.name }] }] }]
        const what = `${scenario.name}: ${preset.name}`
        if (inApp.length > 0) {
          const { doc: after, warnings } = applyOps(doc, op)
          // (A what-if of that name that the scenario ships with keeps its id.)
          expect(after.factory!.scenarios.find((one) => one.id === scenario.id)!.whatIfs, what).toMatchObject([{ name: preset.name, changes: inApp }])
          expect(warnings.filter((line) => line.startsWith('ops[0]')), what).toEqual([])
          written++
        } else if (expandPreset(preset.name, graph).length === 0) {
          expect(refusal(op, doc), what).toMatch(/"whatIfs\[0\]\.changes\[0\]\.preset" "[^"]+" changes nothing on this drawing: /)
        } else {
          // It fits the drawing and changes nothing in this scenario: taken with a warning.
          // Only "Twice the work" where the scenario lists its work is written, as it holds once it is a stream.
          const { doc: after, warnings } = applyOps(doc, op)
          const asStream = scenario.load === 'stream' ? [] : expand(preset.id, graph, [], { scenario: { ...scenario, load: 'stream' }, whatIf: null })
          expect(after.factory!.scenarios.find((one) => one.id === scenario.id)!.whatIfs![0].changes, what).toEqual(asStream)
          expect(warnings.join(' '), what).toContain(`"${preset.name}" changes nothing in "${scenario.name}"`)
        }
      }
    }
    expect(written).toBeGreaterThan(10)
    // The checker's case: three of the four sources are stopped in "Every email, then in batches", and stay so.
    const mail = applyOps(doc, [{ op: 'setScenario', scenario: 'Every email, then in batches', whatIfs: [{ changes: [{ preset: 'Twice the work' }] }] }]).doc.factory!.scenarios.find((one) => one.id === 's_mail')!
    expect(mail.whatIfs![0].changes.map((change) => change.target)).toEqual([{ node: 'n_stream' }])
  })

  it('a ready-made change that fits nothing is refused with its row\'s own reason, and with the ones that would have been taken', () => {
    const others =
      'Ready-made changes for the whole factory: "Twice the work", "A second reviewer", "No human review", "A slower model", "Free their place while waiting for people"; for one shape, "Skip it" with "at": the shape to skip. ' +
      'Or write the change out, like { "shape": "Reviewer", "set": { "workers": 6 }, "say": "Six reviewers" }.'
    const whatIf = (change: Record<string, unknown>): unknown[] => [{ op: 'setScenario', scenario: 'Day', whatIfs: [{ name: 'Tried', changes: [change] }] }]
    // For the whole factory: the row says why it cannot be used here (this line has no reviewer).
    expect(refusal(whatIf({ preset: 'A second reviewer' }))).toBe(`ops[0] (setScenario): "whatIfs[0].changes[0].preset" "A second reviewer" changes nothing on this drawing: This diagram has no reviewer. ${others}`)
    expect(refusal(whatIf({ preset: 'Nonsense' }))).toBe(`ops[0] (setScenario): "whatIfs[0].changes[0].preset" "Nonsense" is not a ready-made change. ${others}`)
    expect(refusal(whatIf({ preset: 'Skip it' }))).toBe(`ops[0] (setScenario): "whatIfs[0].changes[0].preset" "Skip it" needs "at": the shape to skip, like { "preset": "Skip it", "at": "Reviewer" }. ${others}`)
    // A row that fits and still gave nothing, as drawn too, is said as that.
    vi.mocked(expand).mockReturnValueOnce([])
    vi.mocked(expandPreset).mockReturnValueOnce([])
    expect(refusal(whatIf({ preset: 'A slower model' }))).toBe(`ops[0] (setScenario): "whatIfs[0].changes[0].preset" "A slower model" gave no changes on this drawing. ${others}`)
    // For one shape: what is not offered there is refused with the ready-made changes that are.
    const atModel = refusal(whatIf({ preset: 'Skip it', at: 'Model' }))
    expect(atModel).toMatch(/^ops\[0\] \(setScenario\): "whatIfs\[0\]\.changes\[0\]\.preset" "Skip it" is not a ready-made change for "Model" \(n3\)\. Ready-made changes for "Model" \(n3\): "[^"]+"/)
    expect(atModel.endsWith(others)).toBe(true)
    const names = /Ready-made changes for "Model" \(n3\): ([^.]+)\./.exec(atModel)![1].split(', ').map((name) => name.replace(/"/g, ''))
    // Each one it names is taken there.
    for (const name of names.filter((one) => !/ more$/.test(one))) expect(applyOps(line(), whatIf({ preset: name, at: 'Model' })).doc.factory!.scenarios[0].whatIfs![0].changes.length, name).toBeGreaterThan(0)
    // One for the whole factory, asked of a shape it has no part at.
    const withReviewer = applyOps(line(), [{ op: 'addShape', concept: 'reviewer', label: 'Reviewer' }, { op: 'connect', from: 'Pull request', to: 'Reviewer' }]).doc
    expect(refusal(whatIf({ preset: 'A second reviewer', at: 'CI' }), withReviewer)).toContain('"whatIfs[0].changes[0].preset" "A second reviewer" changes nothing at "CI" (n4): it is a change for the whole factory, and no part of it is at this shape. Ready-made changes for "CI" (n4): ')
    expect(applyOps(withReviewer, whatIf({ preset: 'A second reviewer', at: 'Reviewer' })).doc.factory!.scenarios[0].whatIfs![0].changes).toEqual([{ target: { node: 'n6' }, set: { workers: 2 } }])
    expect(refusal(whatIf({ preset: 'Skip it', at: 'Nobody' }))).toContain('"whatIfs[0].changes[0].at" "Nobody" is not the id or the label of a shape in the diagram.')
    expect(refusal(whatIf({ preset: 'Skip it', at: 'CI', set: {} }))).toContain('unknown field "whatIfs[0].changes[0].set"')
  })

  it('the five for the whole factory and "Skip it", as Simulate\'s pure half makes them: its changes under its own name, or a refusal when it has none', () => {
    const doc = applyOps(line(), [{ op: 'addShape', concept: 'reviewer', label: 'Reviewer' }, { op: 'connect', from: 'Pull request', to: 'Reviewer' }]).doc
    for (const preset of ['Twice the work', 'A second reviewer', 'No human review', 'A slower model', 'Free their place while waiting for people']) {
      const answer = expandPreset(preset, readFactory(doc))
      // Written any way a person might: the what-if is called what the ready-made change is called.
      const op = { op: 'setScenario', scenario: 'Day', whatIfs: [{ changes: [{ preset: `  ${preset.toUpperCase()} ` }] }] }
      if (answer.length === 0) expect(refusal([op], doc)).toMatch(/"whatIfs\[0\]\.changes\[0\]\.preset" "[^"]+" (changes nothing on this drawing: |gave no changes on this drawing\.).* Ready-made changes for the whole factory: /)
      else expect(applyOps(doc, [op]).doc.factory!.scenarios[0].whatIfs).toEqual([{ id: 'w1', name: preset, changes: answer }])
    }
    // "Twice the work" doubles what the sources send: where the scenario only lists its work it changes nothing, and the answer says so (10.6).
    const listed = applyOps(doc, [{ op: 'setScenario', scenario: 'Listed', starts: ['Ticket'], whatIfs: [{ changes: [{ preset: 'Twice the work' }] }] }])
    expect(listed.doc.factory!.scenarios[0].whatIfs![0].changes).toEqual(expandPreset('Twice the work', readFactory(doc)))
    expect(listed.warnings).toEqual([
      'ops[0] (setScenario): "whatIfs[0].changes[0]": "Twice the work" changes nothing in "Listed" (s1): This scenario lists its work. Change how many under Load. In an operation that is "starts" with a larger "count", or "load": "stream".',
    ])
    expect(applyOps(doc, [{ op: 'setScenario', scenario: 'Day', load: 'stream', whatIfs: [{ changes: [{ preset: 'Twice the work' }] }] }]).warnings).toEqual([])
    // "A second reviewer" is one more at the reviewer a person is, and at no machine (10.6).
    expect(applyOps(doc, [{ op: 'setScenario', scenario: 'Day', whatIfs: [{ changes: [{ preset: 'A second reviewer' }] }] }]).doc.factory!.scenarios[0].whatIfs![0].changes).toEqual([{ target: { node: 'n6' }, set: { workers: 2 } }])
    // "Skip it" (10.6, rule 9): done by code, at once, for nothing, ending the first way it can end; where the card offers it.
    const skipped = applyOps(doc, [{ op: 'setScenario', scenario: 'Day', whatIfs: [{ changes: [{ preset: 'skip it', at: 'Reviewer' }] }] }]).doc.factory!.scenarios[0].whatIfs![0]
    expect(skipped.name).toBe('Skip it')
    expect(skipped.changes).toHaveLength(1)
    expect(skipped.changes[0].target).toEqual({ node: 'n6' })
    expect(skipped.changes[0].set).toMatchObject({ by: 'code', workers: 0, takes: 0, varies: 0, hours: 'always', cost: 0, costPerHour: 0, tokens: 0, fails: 0, catches: 0 })
    const read = parseDocument(serializeDocument(applyOps(doc, [{ op: 'setScenario', scenario: 'Day', whatIfs: [{ changes: [{ preset: 'Skip it', at: 'Reviewer' }] }, { changes: [{ preset: 'No human review' }] }] }]).doc))
    expect(read.warnings).toEqual([])
  })

  it('a start may be called something, a step may have notes, bring shapes onto the stage and keep its camera', () => {
    const shot = { position: [0, 400, 600] as [number, number, number], target: [0, 0, 0] as [number, number, number], projection: 'perspective' as const, zoom: 1 }
    const { doc, warnings } = applyOps(line(), [
      {
        op: 'setScenario',
        scenario: 'Close',
        starts: [{ at: 'Ticket', label: '  Acme,  March close ' }, { at: 'Ticket', when: 60, label: '' }],
        steps: [
          { hop: 'Ticket -> Coding agent', say: 'It is picked up.', title: 'Pick-up', notes: 'Say who Acme is.', shows: ['Coding agent', 'n3', { node: 'Model' }], shot },
          { say: 'The whole line.', shot: 'whole', notes: '  ' },
        ],
      },
    ])
    expect(warnings).toEqual([])
    const scenario = doc.factory!.scenarios[0]
    expect(scenario.starts).toEqual([{ at: { node: 'n1' }, when: 0, label: 'Acme, March close' }, { at: { node: 'n1' }, when: 60 }])
    expect(scenario.steps).toEqual([
      { id: 'st1', hops: [{ edge: 'e1' }], say: 'It is picked up.', title: 'Pick-up', notes: 'Say who Acme is.', shows: [{ node: 'n2' }, { node: 'n3' }], shot },
      { id: 'st2', hops: [], say: 'The whole line.', shot: 'whole' },
    ])
    // The stored form goes back in as it is, and the file keeps it.
    expect(applyOps(doc, [{ op: 'setScenario', scenario: 'Close', starts: scenario.starts, steps: scenario.steps }]).doc.factory).toEqual(doc.factory)
    const read = parseDocument(serializeDocument(doc))
    expect(read.warnings).toEqual([])
    expect(read.doc.factory).toEqual(doc.factory)
  })

  it('refuses a label of 81 characters, notes of 2,001, a 201st shape to show, one that is not there, and a camera with no place', () => {
    expect(applyOps(line(), [{ op: 'setScenario', scenario: 'L', starts: [{ at: 'Ticket', label: 'x'.repeat(80) }] }]).doc.factory!.scenarios[0].starts[0].label).toHaveLength(80)
    expect(refusal([{ op: 'setScenario', scenario: 'L', starts: [{ at: 'Ticket', label: 'x'.repeat(81) }] }])).toContain('"starts[0].label" is too long (81 characters; the limit is 80).')
    expect(applyOps(line(), [{ op: 'setScenario', scenario: 'L', steps: [{ say: 'Words.', notes: 'x'.repeat(2000) }] }]).doc.factory!.scenarios[0].steps[0].notes).toHaveLength(2000)
    expect(refusal([{ op: 'setScenario', scenario: 'L', steps: [{ say: 'Words.', notes: 'x'.repeat(2001) }] }])).toContain('"steps[0].notes" is too long (2001 characters; the limit is 2000).')
    const shapes = (count: number): string[] => Array.from({ length: count }, (_, i) => ['Ticket', 'Coding agent', 'Model', 'CI', 'Pull request'][i % 5])
    expect(applyOps(line(), [{ op: 'setScenario', scenario: 'L', steps: [{ say: 'Words.', shows: shapes(200) }] }]).doc.factory!.scenarios[0].steps[0].shows).toHaveLength(5)
    expect(refusal([{ op: 'setScenario', scenario: 'L', steps: [{ say: 'Words.', shows: shapes(201) }] }])).toContain('"steps[0].shows" holds 201 shapes; a step brings 200 onto the stage at most.')
    expect(refusal([{ op: 'setScenario', scenario: 'L', steps: [{ say: 'Words.', shows: ['Ticket', 'Nobody'] }] }])).toContain(
      '"steps[0].shows[1]" "Nobody" is not the id or the label of a shape in the diagram. Shapes there: "Ticket" (n1), "Coding agent" (n2), "Model" (n3), "CI" (n4), "Pull request" (n5).',
    )
    expect(refusal([{ op: 'setScenario', scenario: 'L', steps: [{ say: 'Words.', shows: 'Ticket' }] }])).toContain('"steps[0].shows" must be a list of the shapes that come onto the stage with this step')
    expect(refusal([{ op: 'setScenario', scenario: 'L', steps: [{ say: 'Words.', shot: { position: [0, 0, 0], target: [0, 0, 0] } }] }])).toContain('"steps[0].shot" must be "whole" or a camera')
    expect(refusal([{ op: 'setScenario', scenario: 'L', steps: [{ say: 'Words.', shot: 'close' }] }])).toContain(
      '"steps[0].shot" must be "whole" or a camera: { "position": [x, y, z], "target": [x, y, z] } (two different points; y is up), with "projection" and "zoom" if they differ, not "close".',
    )
    expect(refusal([{ op: 'setScenario', scenario: 'L', steps: [{ say: 'Words.', diagram: 'g9' }] }])).toContain('"steps[0].diagram" "g9": this document has no sub-diagrams yet.')
  })
})

describe('adoptWhatIf: a what-if is written into the drawing', () => {
  const tried = {
    op: 'setScenario',
    scenario: 'Day',
    whatIfs: [
      { name: 'Two agents', changes: [{ shape: 'Coding agent', set: { workers: 2 } }] },
      { name: 'Slow and dear', changes: [{ shape: 'CI', set: { takes: 900, cost: 3 } }, { connector: { from: 'Coding agent', to: 'Model' }, set: { times: 4 } }, { concept: 'model', set: { takes: 30 } }] },
    ],
  }

  it('finds a what-if the app has renamed by the name it had before', () => {
    const renamed = applyOps(line(), [{ op: 'setScenario', scenario: 'Day', whatIfs: [{ name: 'Free its place while it waits', changes: [{ shape: 'Coding agent', set: { workers: 2 } }] }] }]).doc
    const { doc, warnings } = applyOps(renamed, [{ op: 'adoptWhatIf', scenario: 'Day', whatIf: 'Let go while it waits' }])
    expect(warnings).toEqual([])
    expect(scenariosOf(doc).find((one) => one.name === 'Day')?.whatIfs ?? []).toEqual([])
  })

  it('names every shape that a change of one concept wrote to, on a drawing that was turned to a notation', () => {
    const turned = applyOps(line(), [tried]).doc
    for (const node of Object.values(turned.nodes)) Object.assign(node, { was: node.concept, concept: 'c4-container' })
    const { doc, results } = applyOps(turned, [{ op: 'adoptWhatIf', scenario: 'Day', whatIf: 'Slow and dear' }])
    expect(doc.nodes.n3.factory).toEqual({ takes: 30 })
    expect(results[0].ids).toEqual(['n4', 'e2', 'n3'])
  })

  it('writes every change into what it names, as the model\'s adoptChanges does, and removes the what-if', () => {
    const before = applyOps(line(), [tried]).doc
    const { doc, results, warnings } = applyOps(before, [{ op: 'adoptWhatIf', scenario: 'Day', whatIf: 'Slow and dear' }])
    expect(warnings).toEqual([])
    expect(results[0]).toMatchObject({ op: 'adoptWhatIf', id: 's1', ids: ['n4', 'e2', 'n3'] })
    expect(doc.nodes.n4.factory).toEqual({ takes: 900, cost: 3 })
    expect(doc.edges.e2.factory).toEqual({ times: 4 })
    expect(doc.nodes.n3.factory).toEqual({ takes: 30 })
    expect(doc.factory!.scenarios[0].whatIfs).toEqual([before.factory!.scenarios[0].whatIfs![0]])
    // One implementation: the same document the model's function leaves, with the what-if taken out.
    const byHand = structuredClone(before)
    adoptChanges(byHand, before.factory!.scenarios[0].whatIfs![1].changes)
    byHand.factory!.scenarios[0].whatIfs = [byHand.factory!.scenarios[0].whatIfs![0]]
    expect(doc).toEqual(byHand)
    // The last what-if gone, the scenario has no list of them.
    const none = applyOps(doc, [{ op: 'adoptWhatIf', scenario: 's1', whatIf: 'w1' }]).doc
    expect('whatIfs' in none.factory!.scenarios[0]).toBe(false)
    expect(none.nodes.n2.factory).toEqual({ workers: 2 })
    const read = parseDocument(serializeDocument(none))
    expect(read.warnings).toEqual([])
    expect(read.doc.nodes.n4.factory).toEqual(none.nodes.n4.factory)
  })

  it('leaves the document the app\'s own action leaves for the same what-if', () => {
    const before = applyOps(line(), [tried]).doc
    const { doc } = applyOps(before, [{ op: 'adoptWhatIf', scenario: 'Day', whatIf: 'Slow and dear' }])
    useDoc.getState().setDocument(structuredClone(before))
    useDoc.getState().adoptWhatIf('s1', 'w2')
    const inApp = useDoc.getState().doc
    expect(inApp.nodes).toEqual(doc.nodes)
    expect(inApp.edges).toEqual(doc.edges)
    expect(inApp.factory).toEqual(doc.factory)
  })

  it('says what was written in the sentence the app\'s toast says, by the one function that says it (15.3)', () => {
    const before = applyOps(line(), [
      tried,
      { op: 'setScenario', scenario: 'Day', whatIfs: [...tried.whatIfs, { name: 'No limit', changes: [{ shape: 'Coding agent', set: { workers: 0 } }] }, { name: 'Machines', changes: [{ concept: 'model', set: { workers: 5 } }] }] },
    ]).doc
    const say = (whatIf: string): string | undefined => applyOps(before, [{ op: 'adoptWhatIf', scenario: 'Day', whatIf }]).results[0].say
    expect(say('Two agents')).toBe('Written into the drawing: Coding agent is now 2 at once.')
    expect(say('Slow and dear')).toMatch(/^Written into the drawing: CI: .* and 2 more\.$/)
    for (const whatIf of before.factory!.scenarios[0].whatIfs!) expect(say(whatIf.id), whatIf.name).toBe(adoptPatches(whatIf, readFactory(before)).say)
    // The same on the reference, for every what-if it ships with.
    const reference = loadSample('agent-platform-2027')!
    const graph = readFactory(reference)
    let compared = 0
    for (const scenario of reference.factory!.scenarios) {
      for (const whatIf of scenario.whatIfs ?? []) {
        expect(applyOps(reference, [{ op: 'adoptWhatIf', scenario: scenario.id, whatIf: whatIf.id }]).results[0].say, `${scenario.name}: ${whatIf.name}`).toBe(adoptPatches(whatIf, graph).say)
        compared++
      }
    }
    expect(compared).toBeGreaterThan(5)
  })

  it('a what-if that names nothing that is in the drawing writes nothing, says so as the app does, and stays', () => {
    const before = applyOps(line(), [tried]).doc
    const gone = structuredClone(before)
    gone.factory!.scenarios[0].whatIfs![0].changes = [{ target: { node: 'n99' }, set: { workers: 2 } }]
    const { doc, results } = applyOps(gone, [{ op: 'adoptWhatIf', scenario: 'Day', whatIf: 'Two agents' }])
    expect(results[0]).toEqual({ op: 'adoptWhatIf', id: 's1', ids: [], say: 'Nothing was written: this what-if changes nothing that is in the drawing.' })
    expect(results[0].say).toBe(adoptPatches(gone.factory!.scenarios[0].whatIfs![0], readFactory(gone)).say)
    expect(doc).toEqual(gone)
    // One with nothing in it yet: the same.
    const empty = applyOps(before, [{ op: 'setScenario', scenario: 'Day', whatIfs: [{ name: 'Nothing yet', changes: [] }] }]).doc
    const none = applyOps(empty, [{ op: 'adoptWhatIf', scenario: 'Day', whatIf: 'Nothing yet' }])
    expect(none.results[0].say).toBe('Nothing was written: this what-if changes nothing that is in the drawing.')
    expect(none.doc.factory!.scenarios[0].whatIfs).toEqual(empty.factory!.scenarios[0].whatIfs)
  })

  it('refuses a scenario or a what-if that is not there, saying what is, and a built-in scenario, which has none', () => {
    const before = applyOps(line(), [tried]).doc
    expect(refusal([{ op: 'adoptWhatIf', scenario: 'Night', whatIf: 'Two agents' }], before)).toContain('"scenario" "Night" is not the id or the name of a scenario of this document. Scenarios: "Day" (s1).')
    expect(refusal([{ op: 'adoptWhatIf', scenario: 'Day', whatIf: 'Two agent' }], before)).toContain(
      '"whatIf" "Two agent" is not the id or the name of a what-if of "Day" (s1). Did you mean "Two agents"? Its what-ifs: "Two agents" (w1), "Slow and dear" (w2).',
    )
    expect(refusal([{ op: 'adoptWhatIf', scenario: 'builtin:day', whatIf: 'Two agents' }], before)).toContain(
      '"whatIf" "Two agents" is not the id or the name of a what-if of "A working day" (builtin:day). It has no what-ifs: add one with { "op": "setScenario", "scenario": "A working day", "addWhatIf": { "name": "A second reviewer",',
    )
    expect(refusal([{ op: 'adoptWhatIf', scenario: 'Day' }], before)).toContain('"whatIf" is required: the id or the name of the what-if to write into the drawing.')
    expect(refusal([{ op: 'adoptWhatIf', scenario: 'Day', whatIf: 'w1', diagram: 'root', extra: 1 }], before)).toContain('unknown field "extra"')
    // All or nothing: a batch that adopts and then fails leaves the document as it was.
    expect(() => applyOps(before, [{ op: 'adoptWhatIf', scenario: 'Day', whatIf: 'w1' }, { op: 'removeShape', shape: 'Nobody' }])).toThrow(OpError)
    expect(before.nodes.n2.factory).toBeUndefined()
  })
})

describe('the run properties of the first revision: flaws, catches, only, closed, intended', () => {
  it('a shape takes flaws and catches, 0 to 1; null goes back to the usual', () => {
    const { doc } = applyOps(line(), [
      { op: 'updateShape', shape: 'Coding agent', factory: { flaws: 0.25 } },
      { op: 'addShape', concept: 'reviewer', label: 'Reviewer', factory: { catches: 0.9, flaws: 0 } },
      { op: 'updateWhere', shapes: { concept: 'ci-pipeline' }, set: { factory: { catches: 1 } } },
    ])
    expect(doc.nodes.n2.factory).toEqual({ flaws: 0.25 })
    expect(doc.nodes.n6.factory).toEqual({ catches: 0.9, flaws: 0 })
    expect(doc.nodes.n4.factory).toEqual({ catches: 1 })
    expect(resolveNodeFactory(doc, doc.nodes.n2).flaws).toBe(0.25)
    const back = applyOps(doc, [{ op: 'updateShape', shape: 'Coding agent', factory: { flaws: null } }]).doc
    expect(back.nodes.n2.factory).toBeUndefined()
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { flaws: 1.01 } }])).toContain('"factory.flaws" must be between 0 and 1, not 1.01.')
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { catches: -0.1 } }])).toContain('"factory.catches" must be between 0 and 1, not -0.1.')
    expect(refusal([{ op: 'addShape', label: 'X', factory: { catches: '0.5' } }])).toContain('"factory.catches" must be a number, not "0.5".')
  })

  it('a connector takes only: a kind of work the document knows, or "" for any', () => {
    const { doc } = applyOps(line(), [
      { op: 'setWorkKind', id: 'tax-form' },
      { op: 'updateConnector', connector: 'e1', factory: { only: 'tax-form' } },
      { op: 'connect', from: 'Ticket', to: 'CI', factory: { only: 'task' }, id: 'only1' },
      { op: 'updateWhere', connectors: { to: 'Pull request' }, set: { factory: { only: '' } } },
    ])
    expect(doc.edges.e1.factory).toEqual({ only: 'tax-form' })
    expect(doc.edges.only1.factory).toEqual({ only: 'task' })
    expect(doc.edges.e4.factory).toEqual({ on: 'passed', only: '' })
    expect(resolveEdgeFactory(doc, doc.edges.e1).only).toBe('tax-form')
    expect(applyOps(doc, [{ op: 'updateConnector', connector: 'e1', factory: { only: null } }]).doc.edges.e1.factory).toBeUndefined()
    expect(refusal([{ op: 'updateConnector', connector: 'e1', factory: { only: 'parcel' } }])).toContain('"factory.only" "parcel" is not a kind of work.')
    // A scenario's change may route by kind too.
    const changed = applyOps(doc, [{ op: 'setScenario', scenario: 'Only', changes: [{ connector: 'e3', set: { only: 'pull-request' } }] }]).doc
    expect(changed.factory!.scenarios[0].changes).toEqual([{ target: { edge: 'e3' }, set: { only: 'pull-request' } }])
  })

  it('hours "never", as it was written for a few hours, is read as "closed"; anything else is refused with the three', () => {
    const { doc } = applyOps(line(), [
      { op: 'updateShape', shape: 'CI', factory: { hours: 'never' } },
      { op: 'addShape', label: 'Kill switch', factory: { hours: 'closed' } },
      { op: 'setScenario', scenario: 'Outage', changes: [{ shape: 'Model', set: { hours: 'never' }, from: 600, until: 1200 }] },
    ])
    expect(doc.nodes.n4.factory).toEqual({ hours: 'closed' })
    expect(doc.nodes.n6.factory).toEqual({ hours: 'closed' })
    expect(doc.factory!.scenarios[0].changes[0].set).toEqual({ hours: 'closed' })
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { hours: 'nights' } }])).toContain('"factory.hours" must be one of "always", "office", "closed", not "nights".')
  })

  it('a fact named intended.<code> marks a finding as intended, and its value is "yes"', () => {
    const { doc } = applyOps(line(), [{ op: 'updateShape', shape: 'CI', factory: { facts: { 'intended.badEndsHere': 'yes', owner: 'Platform' } } }])
    expect(doc.nodes.n4.factory).toEqual({ facts: { 'intended.badEndsHere': 'yes', owner: 'Platform' } })
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { facts: { 'intended.badEndsHere': 'no' } } }])).toContain(
      '"factory.facts.intended.badEndsHere" must be "yes": a fact named "intended.<code>" marks the finding of that code as intended, and "yes" is the mark. To take the mark away, give "facts" without it.',
    )
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { facts: { 'intended.badEndsHere': true } } }])).toContain('must be "yes"')
    expect(refusal([{ op: 'updateShape', shape: 'CI', factory: { facts: { 'intended.': 'yes' } } }])).toContain('"intended." names no finding')
    // Taking the mark away is giving the facts without it.
    expect(applyOps(doc, [{ op: 'updateShape', shape: 'CI', factory: { facts: { owner: 'Platform' } } }]).doc.nodes.n4.factory).toEqual({ facts: { owner: 'Platform' } })
  })

  it('everything new that the operations write survives the file, with nothing said', () => {
    const { doc } = applyOps(line(), [
      { op: 'updateShape', shape: 'Coding agent', factory: { flaws: 0.2, hours: 'never', facts: { 'intended.loopWithoutLimit': 'yes' } } },
      { op: 'updateShape', shape: 'CI', factory: { catches: 0.4 } },
      { op: 'updateConnector', connector: 'e1', factory: { only: 'task' } },
      {
        op: 'setScenario',
        scenario: 'All of it',
        starts: [{ at: 'Ticket', label: 'Acme, March close', count: 3 }],
        steps: [{ hop: 'Ticket -> Coding agent', say: 'In.', notes: 'For the presenter.', shows: ['Coding agent'], shot: 'whole' }],
        whatIfs: [{ name: 'Careful', about: 'CI catches more.', changes: [{ shape: 'CI', set: { catches: 0.9 } }, { connector: 'e1', set: { only: '' } }] }],
      },
    ])
    const read = parseDocument(serializeDocument(doc))
    expect(read.warnings).toEqual([])
    expect(read.doc.factory).toEqual(doc.factory)
    expect(read.doc.nodes).toEqual(doc.nodes)
    expect(read.doc.edges).toEqual(doc.edges)
  })
})

describe('connect draws what the rules read, for the interface it is told', () => {
  const shapes = [
    { op: 'addShape', concept: 'claude-code', label: 'Agent' },
    { op: 'addShape', concept: 'model', label: 'Model' },
    { op: 'addShape', concept: 'computer', label: 'Sandbox' },
    { op: 'addShape', concept: 'pull-request', label: 'Pull request' },
    { op: 'addShape', kind: 'note', label: 'A note' },
  ]
  const connects = [
    { op: 'connect', from: 'Agent', to: 'Model', id: 'call' },
    { op: 'connect', from: 'Agent', to: 'Sandbox', id: 'use' },
    { op: 'connect', from: 'Agent', to: 'Pull request', id: 'handOff' },
    { op: 'connect', from: 'Agent', to: 'A note', id: 'relation' },
  ]
  const plain = { color: 'auto', width: 2.5, dash: 'solid', arrowStart: 'none', arrowEnd: 'arrow', opacity: 1 }

  it('in AI factory, which is what nobody saying means: the look of the role the rules read, data flow off for a use and a relation, no role stored', () => {
    for (const opts of [undefined, {}, { interface: 'factory' as const }]) {
      const { doc } = createFromOps('Roles', [...shapes, ...connects], opts)
      expect(doc.edges.call.style).toEqual({ ...plain, ...LINK_ROLE_STYLE.call })
      expect(doc.edges.call.style.width).toBe(1.75)
      expect(doc.edges.use.style).toEqual({ ...plain, ...LINK_ROLE_STYLE.uses })
      expect(doc.edges.use.style).toMatchObject({ dash: 'dashed', arrowEnd: 'dot' })
      expect(doc.edges.handOff.style).toEqual(plain)
      expect(doc.edges.relation.style).toEqual({ ...plain, ...LINK_ROLE_STYLE.link })
      expect(doc.edges.call.flow).toBeUndefined()
      expect(doc.edges.handOff.flow).toBeUndefined()
      expect(doc.edges.use.flow).toEqual({ enabled: false })
      expect(doc.edges.relation.flow).toEqual({ enabled: false })
      for (const id of ['call', 'use', 'handOff', 'relation']) expect(doc.edges[id].factory).toBeUndefined()
      // Read from the drawing, the roles are what they were given the look of.
      expect(['call', 'use', 'handOff', 'relation'].map((id) => resolveEdgeFactory(doc, doc.edges[id]).role)).toEqual(['call', 'uses', 'flow', 'link'])
    }
  })

  it('what the operation says of the look and of the data flow wins, field by field', () => {
    const { doc } = createFromOps('Own', [
      ...shapes,
      { op: 'connect', from: 'Agent', to: 'Model', id: 'call', style: { width: 4, color: 'red' } },
      { op: 'connect', from: 'Agent', to: 'Sandbox', id: 'use', style: { dash: 'solid' }, flow: { enabled: true, speed: 300 } },
      { op: 'connect', from: 'Agent', to: 'A note', id: 'relation', flow: { weight: 2 } },
    ])
    expect(doc.edges.call.style).toMatchObject({ width: 4, color: '#e5383b', dash: 'solid', arrowEnd: 'arrow' })
    expect(doc.edges.use.style).toMatchObject({ dash: 'solid', arrowEnd: 'dot' })
    expect(doc.edges.use.flow).toEqual({ enabled: true, speed: 300 })
    expect(doc.edges.relation.flow).toEqual({ weight: 2, enabled: false })
  })

  it('a role that is given is stored and wins over what the rules would read', () => {
    const { doc } = createFromOps('Given', [...shapes, { op: 'connect', from: 'Agent', to: 'Pull request', id: 'asCall', factory: { role: 'call' } }, { op: 'connect', from: 'Agent', to: 'Model', id: 'asUse', factory: { role: 'uses', times: 2 } }])
    expect(doc.edges.asCall.factory).toEqual({ role: 'call' })
    expect(doc.edges.asCall.style).toEqual({ ...plain, ...LINK_ROLE_STYLE.call })
    expect(doc.edges.asUse.factory).toEqual({ role: 'uses', times: 2 })
    expect(doc.edges.asUse.style).toEqual({ ...plain, ...LINK_ROLE_STYLE.uses })
    expect(doc.edges.asUse.flow).toEqual({ enabled: false })
  })

  it('for a person who works in Basic it does what it did before: a look only for a role that is given, the data flow left alone', () => {
    const { doc } = createFromOps('Basic', [...shapes, ...connects, { op: 'connect', from: 'Model', to: 'Sandbox', id: 'given', factory: { role: 'uses' }, style: { width: 3 } }], { interface: 'basic' })
    for (const id of ['call', 'use', 'handOff', 'relation']) {
      expect(doc.edges[id].style).toEqual(plain)
      expect(doc.edges[id].flow).toBeUndefined()
      expect(doc.edges[id].factory).toBeUndefined()
    }
    expect(doc.edges.given.style).toEqual({ ...plain, ...LINK_ROLE_STYLE.uses, width: 3 })
    expect(doc.edges.given.flow).toBeUndefined()
    expect(doc.edges.given.factory).toEqual({ role: 'uses' })
    // applyOps takes the interface the same way.
    const added = applyOps(doc, [{ op: 'connect', from: 'Model', to: 'A note', id: 'later' }], { interface: 'basic' }).doc
    expect(added.edges.later.style).toEqual(plain)
    expect(added.edges.later.flow).toBeUndefined()
  })

  it('a connector is read on the drawing as the batch has it by then, and the document it returns is read afresh', () => {
    // An agent's connector to a person is a call while the person hands no work on, and a hand-off once they do.
    const people = [
      { op: 'addShape', concept: 'claude-code', label: 'Agent' },
      { op: 'addShape', concept: 'developer', label: 'Developer' },
      { op: 'addShape', concept: 'claude-code', label: 'Next' },
      { op: 'addShape', concept: 'claude-code', label: 'Other' },
    ]
    const alone = createFromOps('Alone', [...people, { op: 'connect', from: 'Agent', to: 'Developer', id: 'ask' }]).doc
    expect(alone.edges.ask.style.width).toBe(LINK_ROLE_STYLE.call.width)
    // In one batch: a first connector (the drawing is read for it), then the developer hands work on, then the agent's connector.
    const { doc } = createFromOps('Line', [
      ...people,
      { op: 'connect', from: 'Other', to: 'Agent', id: 'first' },
      { op: 'connect', from: 'Developer', to: 'Next', id: 'on' },
      { op: 'connect', from: 'Agent', to: 'Developer', id: 'ask' },
    ])
    expect(doc.edges.ask.style).toEqual(plain)
    expect(['first', 'on', 'ask'].map((id) => resolveEdgeFactory(doc, doc.edges[id]).role)).toEqual(['flow', 'flow', 'flow'])
    // And what a later batch adds is read on the drawing as it is then.
    const later = applyOps(doc, [{ op: 'removeConnector', connector: 'on' }, { op: 'connect', from: 'Other', to: 'Developer', id: 'ask2' }]).doc
    expect(later.edges.ask2.style.width).toBe(LINK_ROLE_STYLE.call.width)
    expect(resolveEdgeFactory(later, later.edges.ask).role).toBe('call')
  })

  it('a line drawn left to right: a connector that still has the look it was made with takes the look of what it is read as once a later one is drawn', () => {
    const shapes = [
      { op: 'addShape', concept: 'new-ticket', label: 'Ticket' },
      { op: 'addShape', concept: 'claude-code', label: 'Agent' },
      { op: 'addShape', concept: 'reviewer', label: 'Reviewer' },
      { op: 'addShape', concept: 'merge-queue', label: 'Merge' },
    ]
    const leftToRight = [{ op: 'connect', from: 'Ticket', to: 'Agent' }, { op: 'connect', from: 'Agent', to: 'Reviewer' }, { op: 'connect', from: 'Reviewer', to: 'Merge' }]
    const looks = (doc: ArchDocument): Array<Record<string, unknown>> => Object.values(doc.edges).map((edge) => ({ width: edge.style.width, dash: edge.style.dash, flow: edge.flow?.enabled !== false }))
    const handOff = { width: 2.5, dash: 'solid', flow: true }
    // While the reviewer hands nothing on, the agent's connector to it reads as a call and is thin.
    const two = createFromOps('Line', [...shapes, ...leftToRight.slice(0, 2)]).doc
    expect(resolveEdgeFactory(two, two.edges.e2).role).toBe('call')
    expect(two.edges.e2.style.width).toBe(LINK_ROLE_STYLE.call.width)
    // In one batch, as three requests, and right to left: three hand-offs that look like hand-offs.
    const batch = createFromOps('Line', [...shapes, ...leftToRight]).doc
    const inSteps = leftToRight.reduce((doc, op) => applyOps(doc, [op]).doc, createFromOps('Line', shapes).doc)
    const rightToLeft = createFromOps('Line', [...shapes, ...[...leftToRight].reverse()]).doc
    for (const doc of [batch, inSteps, rightToLeft]) {
      expect(Object.values(doc.edges).map((edge) => resolveEdgeFactory(doc, edge).role)).toEqual(['flow', 'flow', 'flow'])
      expect(looks(doc)).toEqual([handOff, handOff, handOff])
      expect(Object.values(doc.edges).every((edge) => edge.factory === undefined)).toBe(true)
    }
    expect(batch.edges).toEqual(inSteps.edges)
    // A look the operation gave, and one a later operation gave, stay as they are.
    const styled = createFromOps('Line', [...shapes, leftToRight[0], { ...leftToRight[1], style: { width: 5 } }, leftToRight[2]]).doc
    expect(styled.edges.e2.style.width).toBe(5)
    const restyled = applyOps(two, [{ op: 'updateConnector', connector: 'e2', style: { dash: 'dotted' } }, leftToRight[2]]).doc
    expect(restyled.edges.e2.style).toMatchObject({ dash: 'dotted', width: LINK_ROLE_STYLE.call.width })
    // For a person who works in Basic nothing is looked at again.
    const basic = createFromOps('Line', [...shapes, ...leftToRight], { interface: 'basic' }).doc
    expect(new Set(Object.values(basic.edges).map((edge) => JSON.stringify(edge.style))).size).toBe(1)
  })

  it('updateConnector never restyles, in either interface', () => {
    for (const opts of [{ interface: 'factory' as const }, { interface: 'basic' as const }]) {
      const before = createFromOps('Roles', [...shapes, ...connects], opts).doc
      const { doc } = applyOps(before, [{ op: 'updateConnector', connector: 'handOff', factory: { role: 'uses' } }, { op: 'updateConnector', connector: 'call', to: 'Sandbox' }], opts)
      expect(doc.edges.handOff.style).toEqual(before.edges.handOff.style)
      expect(doc.edges.handOff.flow).toEqual(before.edges.handOff.flow)
      expect(doc.edges.call.style).toEqual(before.edges.call.style)
    }
  })

  it('an old client\'s batch writes nothing new: no run properties, no factory part', () => {
    for (const opts of [undefined, { interface: 'basic' as const }]) {
      const { doc } = createFromOps('Old', [{ op: 'addShape', concept: 'service', label: 'Orders' }, { op: 'addShape', concept: 'database', label: 'Orders DB' }, { op: 'connect', from: 'Orders', to: 'Orders DB', label: 'SQL' }, { op: 'layout' }], opts)
      expect(doc.factory).toBeUndefined()
      expect(Object.values(doc.nodes).every((node) => node.factory === undefined)).toBe(true)
      expect(Object.values(doc.edges).every((edge) => edge.factory === undefined)).toBe(true)
      const read = parseDocument(serializeDocument(doc))
      expect(read.warnings).toEqual([])
    }
  })
})
