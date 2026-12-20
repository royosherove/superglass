import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { contentOf, subDiagramsOf, trailOf } from '../../model/diagrams'
import { factoryOf } from '../../model/factory'
import { madeToSayWork } from '../../model/testing/madeToSayWork'
import type { ArchDocument, DiagramFrame, EdgeFactory, ID, NodeFactory, Scenario, ScenarioChange } from '../../model/types'
import { readFactory } from '../engine'
import { factoryDoc, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import type { FactoryProblem } from '../engine/types'
import { adviseFactory, countFindings, findingsAtRest, GROUP_WORDS, intendedWords, outcomeOfProblem } from './advice'
import { findingId, intendedFact } from './read'
import { CODE_ORDER, LEVELS, TITLES } from './rules'
import { gapsDoc } from './testkit'
import type { Finding } from './types'
import { itByTheClock } from '../../testing/time'

/* ------------------------------------------------------------------ helpers */

function advise(doc: ArchDocument, told?: Scenario): Finding[] {
  return adviseFactory(doc, readFactory(doc), told)
}

/** A finding as one line: its group, code and id, its short name, its sentence, the labels of its fixes. */
function line(finding: Finding): string {
  const fixes = finding.fixes.map((fix) => (fix.choices ? `${fix.label} [${fix.choices.map((choice) => choice.label).join(', ')}]` : fix.label))
  return `${GROUP_WORDS[finding.level]} | ${finding.id} | ${finding.title} | ${finding.say} | ${fixes.join(' · ')}`
}

function lines(doc: ArchDocument, told?: Scenario): string[] {
  return advise(doc, told).map(line)
}

/** A small factory of the engine's test kit: every run property stored, so no table of defaults moves it. */
function small(shapes: readonly ShapeSpec[], connectors: readonly ConnectorSpec[], inner?: Parameters<typeof factoryDoc>[2]): ArchDocument {
  return factoryDoc(shapes, connectors, inner)
}

interface Drawn {
  id: ID
  concept?: string
  label?: string
  x?: number
  z?: number
  layer?: ID
  run?: Partial<NodeFactory>
}

/** A document of concept shapes, left to right, with nothing stored but what `run` says. */
function drawn(shapes: readonly Drawn[], connectors: ReadonlyArray<{ from: ID; to: ID; run?: Partial<EdgeFactory> }>, layers: readonly ID[] = []): ArchDocument {
  const doc = createDocument('Drawn')
  for (const [index, id] of layers.entries()) doc.layers.push(createLayer(id, index + 1, id))
  shapes.forEach((spec, index) => {
    const node = createNode({
      id: spec.id,
      layerId: spec.layer ?? doc.groundLayerId,
      x: spec.x ?? index * 240,
      z: spec.z ?? 0,
      theme: doc.settings.shapeTheme,
      ...(spec.concept ? { concept: spec.concept } : { kind: 'roundedBox' as const }),
      ...(spec.label === undefined ? (spec.concept ? {} : { label: spec.id }) : { label: spec.label }),
    })
    if (spec.run) node.factory = spec.run
    doc.nodes[node.id] = node
  })
  for (const spec of connectors) {
    const edge = createEdge({ id: `${spec.from}-${spec.to}`, source: spec.from, target: spec.to })
    if (spec.run) edge.factory = spec.run
    doc.edges[edge.id] = edge
  }
  return doc
}

/** The document with the diagram inside one of its shapes open on the stage, as the store opens it. */
function opened(doc: ArchDocument, nodeId: ID): ArchDocument {
  const target = doc.nodes[nodeId].explodesTo as ID
  const frame: DiagramFrame = { ...contentOf(doc), diagramId: doc.openDiagramId ?? null, viaNodeId: nodeId }
  return { ...doc, ...contentOf(subDiagramsOf(doc)[target]), openDiagramId: target, trail: [...trailOf(doc), frame] }
}

/* -------------------------------------------------------------------- walk 1 */

describe('the list on the document with the gaps of walk 1', () => {
  const doc = gapsDoc()
  const list = advise(doc)

  it('has exactly one row worth fixing, the engine\'s, and four ideas in the order of the tables', () => {
    expect(list.map((finding) => [finding.level, finding.code, finding.title])).toEqual([
      ['warning', 'badEndsHere', 'No way on'],
      ['hint', 'unreached', 'Not connected'],
      ['hint', 'sourceGoesNowhere', 'Starts nothing'],
      ['hint', 'releaseWithoutReview', 'No review on the way'],
      ['hint', 'storeNeverRead', 'Never read'],
    ])
    expect(countFindings(list)).toEqual({ toFix: 1, ideas: 4 })
  })

  it('says them with the sentences of the walk', () => {
    expect(list.map((finding) => finding.say)).toEqual([
      'Unit tests and Evals can end as failed, and failed work has no way on: it would end there, failed.',
      'Feature flag and Monitoring have no connector that carries work, so nothing in a run reaches them.',
      'Product starts requests, but no hand-off leads on from it, so it sends nothing.',
      'Work can reach Production without a review: nobody, agent or person, judges it on the way from Chat message.',
      'Nothing reads RAG DB: work is written to it and never used.',
    ])
  })

  it('offers the fixes of the walk, the first the one Shift+Z applies, "intended" the last on every row', () => {
    expect(list.map((finding) => finding.fixes.map((fix) => fix.label))).toEqual([
      ['Send failed work back to Coding agent', 'Send it to a person', 'Add a CI fixer, 3 laps', 'Let it end there'],
      ['Leave them out of runs', 'That is intended'],
      ['Leave it out of runs', 'Let its requests go to Chat message', 'That is intended'],
      ['Add a reviewer after Evals', 'Add a reviewer agent, then a person', 'Route by risk', 'That is intended'],
      ['Let Coding agent read it', 'That is intended'],
    ])
    for (const finding of list) {
      // Every finding under "Worth fixing" or "Ideas" at a shape can be marked as intended, there.
      expect(finding.intendedAt, finding.code).toEqual(finding.at)
      expect(finding.fixes.findIndex((fix) => fix.id === 'intended'), finding.code).toBe(finding.fixes.length - 1)
    }
  })

  it('lights the way from Chat message to Production for the row about a review, in the order of the way', () => {
    const release = list[3]
    expect(release.at).toEqual({ node: 'prod' })
    expect(release.title).toBe('No review on the way')
    expect(release.involves.nodes).toEqual(['chat', 'coder', 'pr', 'unit', 'evals', 'deploy', 'prod'])
    expect(release.involves.edges).toEqual(['chat-coder', 'coder-pr', 'pr-unit', 'unit-evals', 'evals-deploy', 'deploy-prod'])
    expect(release.intendedAt).toEqual({ node: 'prod' })
  })

  it('makes one row of Unit tests and Evals: the first is what it is at, `all` names both', () => {
    const row = list[0]
    expect(row.at).toEqual({ node: 'unit' })
    expect(row.all).toEqual([{ node: 'unit' }, { node: 'evals' }])
    expect(row.involves).toEqual({ nodes: ['unit', 'evals'], edges: [] })
    expect(row.outcome).toBe('failed')
    expect(row.title).toBe('No way on')
  })

  it('gives every finding the id of its code, what it is at and, where it is about one outcome, the outcome, each once', () => {
    for (const finding of list) {
      // A row that stands for a diagram ("Not connected") is named by the diagram.
      if (finding.title === 'Not connected') continue
      expect(finding.id).toBe(`${findingId(finding.code, finding.at)}${finding.outcome === undefined ? '' : `:${finding.outcome}`}`)
    }
    expect(new Set(list.map((finding) => finding.id)).size).toBe(list.length)
    expect(list.map((finding) => finding.id)).toEqual(['badEndsHere:unit:failed', 'unreached:*', 'sourceGoesNowhere:product', 'releaseWithoutReview:prod', 'storeNeverRead:rag'])
  })

  it('lists every code in the group of 3.2, whatever level the engine gave its problem', () => {
    expect(list.find((finding) => finding.code === 'badEndsHere')?.level).toBe('warning')
    // A shape with no connector that carries work is the engine's `unreached`, said once for the diagram, as an idea.
    const loose = list.filter((finding) => finding.code === 'unreached')
    expect(loose.map((finding) => [finding.level, finding.title, finding.all])).toEqual([['hint', 'Not connected', [{ node: 'flag' }, { node: 'monitoring' }]]])
    // The same problems, whatever level they carry: the list's groups are advice's table.
    const hinted = { ...readFactory(doc), problems: readFactory(doc).problems.map((problem) => ({ ...problem, level: 'hint' as const })) }
    expect(adviseFactory(doc, hinted).map((finding) => [finding.level, finding.code])).toEqual(list.map((finding) => [finding.level, finding.code]))
  })
})

/* ------------------------------------------------- the engine's problems, row by row */

describe('the engine\'s problems, as Build says them (7.1, the first table)', () => {
  it('noSource: a shape stands in as the start', () => {
    const doc = small([{ id: 'Chief of staff' }, { id: 'Pull request' }], [{ id: 'e1', from: 'Chief of staff', to: 'Pull request' }])
    expect(lines(doc)).toMatchInlineSnapshot(`
      [
        "Worth fixing | noSource:Chief of staff | Nothing starts work | Nothing starts work. Chief of staff is standing in as the start. | Add a trigger in front of Chief of staff [Chat message, New ticket, Schedule, Webhook, Alarm] · Make Chief of staff the start · That is intended",
      ]
    `)
  })

  it('noSource: where a hand-off arrives at every shape, the first in reading order stands in', () => {
    const doc = small(
      [{ id: 'a', laps: 3 }, { id: 'b' }],
      [
        { id: 'e1', from: 'a', to: 'b' },
        { id: 'e2', from: 'b', to: 'a' },
        { id: 'e3', from: 'a', to: 'b', on: 'gaveUp' },
      ],
    )
    expect(lines(doc)).toMatchInlineSnapshot(`
      [
        "Worth fixing | noSource:a | Nothing starts work | Nothing starts work. a is standing in as the start. | Add a trigger in front of a [Chat message, New ticket, Schedule, Webhook, Alarm] · Make a the start · That is intended",
      ]
    `)
  })

  it('noSource: nothing can stand in where every shape only answers a call', () => {
    const doc = small(
      [{ id: 'a' }, { id: 'b' }],
      [
        { id: 'e1', from: 'a', to: 'b', role: 'call' },
        { id: 'e2', from: 'b', to: 'a', role: 'call' },
      ],
    )
    expect(lines(doc)).toMatchInlineSnapshot(`
      [
        "Worth fixing | noSource:a | Nothing starts work | Nothing starts work. | Add a trigger in front of a [Chat message, New ticket, Schedule, Webhook, Alarm] · Make a the start · That is intended",
      ]
    `)
  })

  it('unreached: an agent with a connector that carries work, and any other shape with one', () => {
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Triage' }, { id: 'Infra agent', by: 'agent', z: 240, x: 0 }, { id: 'Staging', z: 240, x: 200 }],
      [
        { id: 'e1', from: 'Chat', to: 'Triage' },
        { id: 'e2', from: 'Infra agent', to: 'Staging' },
      ],
    )
    expect(lines(doc)).toMatchInlineSnapshot(`
      [
        "Worth fixing | unreached:Infra agent | Nothing starts it | Nothing starts Infra agent: no trigger and no hand-off leads to it. | Add a trigger in front of it [Chat message, New ticket, Schedule, Webhook, Alarm] · Hand work to it from Chat · That is intended",
      ]
    `)
  })

  it('badEndsHere: the sentence, and an outcome of two words', () => {
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Unit tests', outcomes: { passed: 0.9, failed: 0.1 } }, { id: 'Inbox', role: 'wait', patience: 60 }, { id: 'End' }],
      [
        { id: 'e1', from: 'Chat', to: 'Unit tests' },
        { id: 'e2', from: 'Unit tests', to: 'Inbox' },
        { id: 'e3', from: 'Inbox', to: 'End' },
      ],
    )
    expect(lines(doc)).toMatchInlineSnapshot(`
      [
        "Worth fixing | badEndsHere:Unit tests:failed | No way on | Unit tests can end as failed, and failed work has no way on: it would end there, failed. | Send it to a person · Let it end there",
        "Worth fixing | badEndsHere:Inbox:timedOut | No way on | Inbox can end as timed out, and work that ends that way has no way on: it would end there, failed. | Send it to a person · Let it end there",
      ]
    `)
  })

  it('outcomeNeverGiven', () => {
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Risk router', outcomes: { routine: 1 } }, { id: 'Merge queue' }, { id: 'Reviewer' }],
      [
        { id: 'e1', from: 'Chat', to: 'Risk router' },
        { id: 'e2', from: 'Risk router', to: 'Merge queue', on: 'risky' },
        { id: 'e3', from: 'Risk router', to: 'Reviewer' },
      ],
    )
    const list = advise(doc)
    expect(list.map(line)).toMatchInlineSnapshot(`
      [
        "Worth fixing | outcomeNeverGiven:e2:risky | Never ends that way | The connector to Merge queue waits for risky, but Risk router never ends that way. | Let Risk router end as risky, 10% of the time · Take it for any outcome · That is intended",
        "Ideas | releaseWithoutReview:Merge queue | No review on the way | Work can reach Merge queue without a review: nobody, agent or person, judges it on the way from Chat. | Add a reviewer before Merge queue · Add a reviewer agent, then a person · Route by risk · That is intended",
      ]
    `)
    const never = list.find((finding) => finding.code === 'outcomeNeverGiven')
    expect(never?.at).toEqual({ edge: 'e2' })
    expect(never?.outcome).toBe('risky')
    expect(never?.involves).toEqual({ nodes: ['Risk router', 'Merge queue'], edges: ['e2'] })
  })

  it('loopWithoutLimit: names the shapes of the loop and lights it in its order', () => {
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Coding agent', by: 'agent' }, { id: 'CI pipeline' }, { id: 'Done' }],
      [
        { id: 'e1', from: 'Chat', to: 'Coding agent' },
        { id: 'e2', from: 'Coding agent', to: 'CI pipeline' },
        { id: 'e3', from: 'CI pipeline', to: 'Coding agent' },
        { id: 'e4', from: 'CI pipeline', to: 'Done' },
      ],
    )
    const list = advise(doc)
    expect(list.map(line)).toMatchInlineSnapshot(`
      [
        "Worth fixing | loopWithoutLimit:Coding agent | Goes round for ever | Work can go round Coding agent and CI pipeline for ever. | Give up after 3 laps at Coding agent · After 2 · After 5 · That is intended",
      ]
    `)
    expect(list[0].involves).toEqual({ nodes: ['Coding agent', 'CI pipeline'], edges: ['e2', 'e3'] })
  })

  it('joinWithoutSplit', () => {
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Planning' }, { id: 'A' }, { id: 'B' }, { id: 'Join', joins: true }],
      [
        { id: 'e1', from: 'Chat', to: 'Planning' },
        { id: 'e2', from: 'Planning', to: 'A' },
        { id: 'e3', from: 'Planning', to: 'B' },
        { id: 'e4', from: 'A', to: 'Join' },
        { id: 'e5', from: 'B', to: 'Join' },
      ],
    )
    expect(lines(doc)).toMatchInlineSnapshot(`
      [
        "Worth fixing | joinWithoutSplit:Join | Nothing to wait for | Join waits for every part, but nothing before it sends work down more than one way at once. | Stop it waiting · Let Planning send to every way on · That is intended",
      ]
    `)
  })

  it('callIntoNothing: into a shape that takes no part, into one that only starts work, into a waiting place nobody serves', () => {
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Coding agent', by: 'agent' }, { id: 'Sandbox', role: 'none' }, { id: 'Schedule', role: 'source' }, { id: 'Inbox', role: 'wait' }],
      [
        { id: 'e1', from: 'Chat', to: 'Coding agent' },
        { id: 'e2', from: 'Coding agent', to: 'Sandbox', role: 'call' },
        { id: 'e3', from: 'Coding agent', to: 'Schedule', role: 'call' },
        { id: 'e4', from: 'Coding agent', to: 'Inbox', role: 'call' },
      ],
    )
    // Whether a call into a shape that only starts work is the engine's to say today or not, advice has the
    // sentence for it: the problem is handed in where the engine leaves it out.
    const graph = readFactory(doc)
    const said = graph.problems.some((problem) => problem.code === 'callIntoNothing' && 'edge' in problem.at && problem.at.edge === 'e3')
    const intoStart: FactoryProblem = { level: 'error', code: 'callIntoNothing', at: { edge: 'e3' }, say: 'This call goes to Schedule, which only starts work: nobody would answer.' }
    const list = adviseFactory(doc, said ? graph : { ...graph, problems: [intoStart, ...graph.problems] })
    // Schedule's role as a source is stored here, so it is a way in and a run starts work there (3.2, a, is
    // about a source by default): its idea says where that work ends, not that it sends nothing.
    expect(graph.entries).toContain('Schedule')
    expect(list.map(line)).toMatchInlineSnapshot(`
      [
        "Will not run | callIntoNothing:e3 | Calls nothing | Coding agent calls Schedule, which only starts work: nobody would answer. | Make it a relation",
        "Will not run | callIntoNothing:e4 | Calls nothing | Coding agent calls Inbox, a waiting place nothing takes work from: nobody would answer. | Make it a relation",
        "Will not run | callIntoNothing:e2 | Calls nothing | Coding agent calls Sandbox, which takes no part in a run. | Make it a relation · Let Sandbox take part",
        "Ideas | sourceGoesNowhere:Schedule | Starts nothing | Schedule starts tasks, but no hand-off leads on from it, so what it starts ends there. | Leave it out of runs · That is intended",
      ]
    `)
    expect(list.filter((finding) => finding.code === 'callIntoNothing').every((finding) => finding.level === 'error' && finding.intendedAt === null)).toBe(true)
  })

  it('usesWithoutUnits', () => {
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Coding agent', by: 'agent' }, { id: 'Cloud computer' }],
      [
        { id: 'e1', from: 'Chat', to: 'Coding agent' },
        { id: 'e2', from: 'Coding agent', to: 'Cloud computer', role: 'uses' },
      ],
    )
    expect(lines(doc)).toMatchInlineSnapshot(`
      [
        "Worth fixing | usesWithoutUnits:e2 | Never short | Coding agent uses Cloud computer, which has no limit, so it is never short. | Give it 10 at once · Make it a relation · That is intended",
      ]
    `)
  })

  it('innerWithoutEntry: the fix is a place to go', () => {
    const doc = small(
      [
        { id: 'Chat', role: 'source' },
        { id: 'CI pipeline', inside: 'ci' },
      ],
      [{ id: 'e1', from: 'Chat', to: 'CI pipeline' }],
      {
        ci: {
          // Each only answers the other's call: none of them takes the work first. (A ring of hand-offs has a
          // way in: its first shape in reading order.)
          shapes: [{ id: 'Lint' }, { id: 'Build' }],
          connectors: [
            { id: 'i1', from: 'Lint', to: 'Build', role: 'call' },
            { id: 'i2', from: 'Build', to: 'Lint', role: 'call' },
          ],
        },
      },
    )
    const list = advise(doc)
    expect(list.map(line)).toMatchInlineSnapshot(`
      [
        "Will not run | innerWithoutEntry:CI pipeline | No way inside | Work cannot enter the diagram inside CI pipeline: nothing in it takes work. | Open it",
      ]
    `)
    const inner = list.find((finding) => finding.code === 'innerWithoutEntry')
    expect(inner?.level).toBe('error')
    expect(inner?.fixes[0].go).toEqual({ inside: { node: 'CI pipeline' } })
  })

  it('the problems of a scenario: the engine\'s sentences, and a place to go in Story', () => {
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Pull request' }, { id: 'CI' }, { id: 'Cost', role: 'none' }, { id: 'Lost', z: 240, x: 0 }, { id: 'Found', z: 240, x: 200 }],
      [
        { id: 'e1', from: 'Chat', to: 'Pull request' },
        { id: 'e2', from: 'Pull request', to: 'CI' },
        { id: 'e3', from: 'CI', to: 'Cost', role: 'link' },
        { id: 'e4', from: 'Lost', to: 'Found' },
      ],
    )
    const told = scenario({
      id: 's1',
      starts: [
        { at: { node: 'Chat' }, when: 0 },
        { at: { node: 'gone' }, when: 0 },
        { at: { node: 'Cost' }, when: 0 },
      ],
      steps: [
        { id: 't1', hops: [{ edge: 'e4' }], say: 'From a shape the work never comes to.' },
        { id: 't2', hops: [{ edge: 'e3' }], say: 'Along a relation.' },
        { id: 't3', hops: [{ edge: 'nowhere' }], say: 'Along a connector that is gone.' },
      ],
    })
    const list = advise(doc, told)
    expect(list.map(line)).toMatchInlineSnapshot(`
      [
        "Will not run | stepWithoutConnector:s1/t2 | A step with no connector | Step 2 names a connector that nothing travels along (a relation): choose a hand-off or a call. | Open the step in Story · Remove the step",
        "Will not run | stepWithoutConnector:s1/t3 | A step with no connector | Step 3 names a connector that is not in the drawing. | Open the step in Story · Remove the step",
        "Worth fixing | unreached:Lost | No way in | No work can get to Lost and Found. | Hand work to Lost from CI · Leave them out of runs · That is intended",
        "Worth fixing | noSource:s1 | Nothing starts work | This scenario starts work at Cost, which takes no part in a run: choose a shape that does. | Open the scenario in Story",
        "Worth fixing | namesNothing:s1 | Names something that is gone | Scenario starts work at a shape that is not in the drawing. | Take it out of the scenario · Open the scenario in Story",
        "Worth fixing | stepCannotHappen:s1/t1 | A step cannot happen | Step 1 starts at Lost, but the work is at Chat then. | Open the step in Story · Remove the step",
      ]
    `)
    const step = list.find((finding) => finding.code === 'stepWithoutConnector')
    expect(step?.fixes.map((fix) => fix.go ?? null)).toEqual([{ story: { scenario: 's1', step: 't2' } }, null])
    expect(list.filter((finding) => 'scenario' in finding.at).every((finding) => finding.all.length === 0 && finding.intendedAt === null)).toBe(true)
    // Without the scenario none of them is in the list.
    expect(advise(doc).some((finding) => 'scenario' in finding.at)).toBe(false)
  })

  it('namesNothing: what a scenario names that is gone, one row a scenario, in the words of the table', () => {
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Reviewer' }],
      [{ id: 'e1', from: 'Chat', to: 'Reviewer' }],
    )
    const said = (input: Partial<Scenario>): string[] => advise(doc, scenario({ id: 's1', name: 'Month-end close', ...input })).filter((finding) => finding.code === 'namesNothing').map(line)
    const change = (target: ScenarioChange['target']): ScenarioChange => ({ target, set: { workers: 2 } })
    expect([
      ...said({ whatIfs: [{ id: 'w1', name: 'A second reviewer', changes: [change({ node: 'gone' })] }] }),
      // The what-if is named by the person: a word of its name does not change what the sentence says is gone.
      ...said({ whatIfs: [{ id: 'w1', name: 'A faster connector, by concept', changes: [change({ node: 'gone' })] }] }),
      ...said({ whatIfs: [{ id: 'w1', name: '', changes: [change({ edge: 'gone' })] }] }),
      ...said({ whatIfs: [{ id: 'w1', name: 'More gateways', changes: [change({ concept: 'llm-gateway' })] }] }),
      ...said({ changes: [change({ node: 'gone' })] }),
      ...said({ changes: [change({ edge: 'gone' })] }),
      ...said({ expects: [{ measure: 'leadTime', at: { node: 'gone' }, is: 'under', value: 60 }] }),
      ...said({ starts: [{ at: { node: 'gone' }, when: 0 }] }),
      ...said({ starts: [{ at: { node: 'gone' }, when: 0 }], changes: [change({ node: 'gone' })], whatIfs: [{ id: 'w1', name: 'A second reviewer', changes: [change({ node: 'gone' })] }] }),
    ]).toMatchInlineSnapshot(`
      [
        "Worth fixing | namesNothing:s1 | Names something that is gone | A what-if of Month-end close changes a shape that is not in the drawing. | Take it out of the scenario · Open the scenario in Story",
        "Worth fixing | namesNothing:s1 | Names something that is gone | A what-if of Month-end close changes a shape that is not in the drawing. | Take it out of the scenario · Open the scenario in Story",
        "Worth fixing | namesNothing:s1 | Names something that is gone | A what-if of Month-end close changes a connector that is not in the drawing. | Take it out of the scenario · Open the scenario in Story",
        "Worth fixing | namesNothing:s1 | Names something that is gone | A what-if of Month-end close changes a kind of shape the drawing has none of. | Take it out of the scenario · Open the scenario in Story",
        "Worth fixing | namesNothing:s1 | Names something that is gone | A change of Month-end close is to a shape that is not in the drawing. | Take it out of the scenario · Open the scenario in Story",
        "Worth fixing | namesNothing:s1 | Names something that is gone | A change of Month-end close is to a connector that is not in the drawing. | Take it out of the scenario · Open the scenario in Story",
        "Worth fixing | namesNothing:s1 | Names something that is gone | An expectation of Month-end close is about a shape that is not in the drawing. | Take it out of the scenario · Open the scenario in Story",
        "Worth fixing | namesNothing:s1 | Names something that is gone | Month-end close starts work at a shape that is not in the drawing. | Take it out of the scenario · Open the scenario in Story",
        "Worth fixing | namesNothing:s1 | Names something that is gone | Month-end close names 3 things that are not in the drawing. | Take it out of the scenario · Open the scenario in Story",
      ]
    `)
    // What a scenario names that is there is no row.
    expect(said({ changes: [change({ node: 'Reviewer' })], whatIfs: [{ id: 'w1', name: 'A second reviewer', changes: [change({ edge: 'e1' })] }] })).toEqual([])
  })

  it('unreached: one shape no work can get to, and the nearest shape where work ends', () => {
    // Staging calls a gateway that the line calls too: it has a connector that carries work, and nothing hangs on it.
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Pull request' }, { id: 'Main branch' }, { id: 'Staging', x: 720 }, { id: 'Gateway', x: 240, z: 240 }],
      [
        { id: 'e1', from: 'Chat', to: 'Pull request' },
        { id: 'e2', from: 'Pull request', to: 'Main branch' },
        { id: 'e3', from: 'Pull request', to: 'Gateway', role: 'call' },
        { id: 'e4', from: 'Staging', to: 'Gateway', role: 'call' },
      ],
    )
    expect(lines(doc)).toMatchInlineSnapshot(`
      [
        "Worth fixing | unreached:Staging | No way in | No work can get to Staging. | Hand work to Staging from Main branch · Leave it out of runs · That is intended",
      ]
    `)
  })

  it('has a level, a short name of two to five words and a place in the order for every code', () => {
    for (const code of CODE_ORDER) {
      expect(['error', 'warning', 'hint']).toContain(LEVELS[code])
      const words = TITLES[code].split(' ').length
      expect(words, code).toBeGreaterThanOrEqual(2)
      expect(words, code).toBeLessThanOrEqual(5)
    }
    expect(new Set(CODE_ORDER).size).toBe(Object.keys(LEVELS).length)
    expect(GROUP_WORDS).toEqual({ error: 'Will not run', warning: 'Worth fixing', hint: 'Ideas' })
  })
})

/* -------------------------------------------------------- the outcome of a problem */

describe('the outcome a problem is about', () => {
  it('is read from what the real engine says, for both codes that are about one', () => {
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Gate "A"', outcomes: { passed: 0.5, timedOut: 0.5 } }, { id: 'Next' }],
      [
        { id: 'e1', from: 'Chat', to: 'Gate "A"' },
        { id: 'e2', from: 'Gate "A"', to: 'Next', on: 'risky' },
      ],
    )
    const problems = readFactory(doc).problems
    const bad = problems.find((problem) => problem.code === 'badEndsHere') as FactoryProblem
    const never = problems.find((problem) => problem.code === 'outcomeNeverGiven') as FactoryProblem
    expect(outcomeOfProblem(bad)).toBe('timedOut')
    expect(outcomeOfProblem(never)).toBe('risky')
    const list = advise(doc)
    expect(list.find((finding) => finding.code === 'badEndsHere')?.outcome).toBe('timedOut')
    expect(list.find((finding) => finding.code === 'outcomeNeverGiven')?.outcome).toBe('risky')
  })

  it('is the problem\'s own field where it has one, whatever the sentence says', () => {
    expect(outcomeOfProblem({ say: 'Work that ends as "failed" here.', outcome: 'rejected' })).toBe('rejected')
    expect(outcomeOfProblem({ say: 'Work that ends as "failed" here.' })).toBe('failed')
    expect(outcomeOfProblem({ say: 'Nothing is quoted here.' })).toBeUndefined()
  })
})

/* ------------------------------------------------------------- one row, or several */

describe('one row for what shares a fix', () => {
  const checks = (count: number): ArchDocument =>
    drawn(
      [
        { id: 'chat', concept: 'chat-message' },
        { id: 'agent', concept: 'always-on-agent', label: 'Coding agent' },
        ...Array.from({ length: count }, (_, index) => ({ id: `t${index + 1}`, concept: 'unit-tests', label: `Check ${index + 1}` })),
      ],
      [
        { from: 'chat', to: 'agent' },
        { from: 'agent', to: 't1' },
        ...Array.from({ length: count - 1 }, (_, index) => ({ from: `t${index + 1}`, to: `t${index + 2}` })),
      ],
    )

  it('names up to four shapes', () => {
    const [row] = advise(checks(4)).filter((finding) => finding.code === 'badEndsHere')
    expect(row.say).toBe('Check 1, Check 2, Check 3 and Check 4 can end as failed, and failed work has no way on: it would end there, failed.')
    expect(row.all).toHaveLength(4)
  })

  it('counts beyond four, and `all` still names every one', () => {
    const rows = advise(checks(6)).filter((finding) => finding.code === 'badEndsHere')
    expect(rows).toHaveLength(1)
    expect(rows[0].say).toBe('6 shapes can end as failed, and failed work has no way on: it would end there, failed.')
    expect(rows[0].all.map((ref) => ('node' in ref ? ref.node : ''))).toEqual(['t1', 't2', 't3', 't4', 't5', 't6'])
  })

  it('keeps apart what ends another way, and what has another agent upstream', () => {
    const doc = drawn(
      [
        { id: 'chat', concept: 'chat-message' },
        { id: 'a1', concept: 'always-on-agent', label: 'Coding agent' },
        { id: 't1', concept: 'unit-tests', label: 'Unit tests' },
        { id: 'a2', concept: 'always-on-agent', label: 'Second agent' },
        { id: 't2', concept: 'unit-tests', label: 'More tests' },
        { id: 'gate', concept: 'unit-tests', label: 'Gate', run: { outcomes: { passed: 0.9, rejected: 0.1 } } },
      ],
      [
        { from: 'chat', to: 'a1' },
        { from: 'a1', to: 't1' },
        { from: 't1', to: 'a2' },
        { from: 'a2', to: 't2' },
        { from: 't2', to: 'gate' },
      ],
    )
    const rows = advise(doc).filter((finding) => finding.code === 'badEndsHere')
    expect(rows.map((row) => row.say)).toEqual([
      'Unit tests can end as failed, and failed work has no way on: it would end there, failed.',
      'More tests can end as failed, and failed work has no way on: it would end there, failed.',
      'Gate can end as rejected, and rejected work has no way on: it would end there, failed.',
    ])
  })

  it('gives two findings of one code at one shape ids of their own', () => {
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Gate', outcomes: { passed: 0.8, failed: 0.1, rejected: 0.1 } }],
      [{ id: 'e1', from: 'Chat', to: 'Gate' }],
    )
    const ids = advise(doc).map((finding) => finding.id)
    expect(ids).toEqual(['badEndsHere:Gate:failed', 'badEndsHere:Gate:rejected'])
  })
})

describe('the id of a row that is still there', () => {
  it('does not move when the row beside it at the same shape is fixed: a row about one outcome says which', () => {
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Panel', outcomes: { passed: 0.5, objected: 0.3, mixed: 0.2 } }, { id: 'Done' }],
      [{ id: 'e1', from: 'Chat', to: 'Panel' }, { id: 'e2', from: 'Panel', to: 'Done', on: 'passed' }],
    )
    const before = advise(doc)
    expect(before.map((finding) => finding.id)).toEqual(['softOutcomeLost:Panel:objected', 'softOutcomeLost:Panel:mixed'])
    // The person draws the way for objected work: the row about mixed work is the same row as before.
    const next = produce(doc, (draft) => {
      draft.edges.e3 = { ...draft.edges.e2, id: 'e3', factory: { ...draft.edges.e2.factory, on: 'objected' } }
    })
    expect(advise(next).map((finding) => finding.id)).toEqual(['softOutcomeLost:Panel:mixed'])
    // Every row about one outcome says which, as 8.5 writes it: "badEndsHere:n42:failed".
    expect(advise(gapsDoc()).map((finding) => finding.id)).toContain('badEndsHere:unit:failed')
  })
})

/* ------------------------------------------------------------------- intended */

describe('what was marked as intended', () => {
  it('is left out of the list, and is back when the fact is taken off', () => {
    const doc = gapsDoc()
    const marked = produce(doc, (draft) => {
      draft.nodes.prod.factory = { facts: { owner: 'Ops', [intendedFact('releaseWithoutReview')]: 'yes' } }
    })
    expect(advise(marked).map((finding) => finding.code)).toEqual(['badEndsHere', 'unreached', 'sourceGoesNowhere', 'storeNeverRead'])
    const back = produce(marked, (draft) => {
      delete draft.nodes.prod.factory?.facts?.[intendedFact('releaseWithoutReview')]
    })
    expect(advise(back).map((finding) => finding.code)).toEqual(advise(doc).map((finding) => finding.code))
  })

  it('goes by shape: one of a row marked, the row is about the other', () => {
    const marked = produce(gapsDoc(), (draft) => {
      draft.nodes.unit.factory = { facts: { [intendedFact('badEndsHere')]: 'yes' } }
    })
    const row = advise(marked).find((finding) => finding.code === 'badEndsHere')
    expect(row?.say).toBe('Evals can end as failed, and failed work has no way on: it would end there, failed.')
    expect(row?.id).toBe('badEndsHere:evals:failed')
  })

  it('is one fact a code: another code at the same shape is still said', () => {
    const marked = produce(gapsDoc(), (draft) => {
      draft.nodes.prod.factory = { facts: { [intendedFact('badEndsHere')]: 'yes' } }
    })
    expect(advise(marked).map((finding) => finding.code)).toContain('releaseWithoutReview')
  })

  it('has words for the chip under "About it"', () => {
    expect(intendedWords('storeNeverRead')).toBe('Intended: nothing reads it')
    expect(intendedWords('releaseWithoutReview')).toBe('Intended: no review on the way here')
    expect(intendedWords('badEndsHere')).toBe('Intended: failed work ends here')
    expect(intendedWords('loopWithoutLimit')).toBe('Intended: goes round for ever')
    expect(intendedWords('softOutcomeLost')).toBe('Intended: work it sends back goes nowhere')
    expect(intendedWords('unreached')).toBe('Intended: no work gets here')
    // The shape that stands in as the start, once a person has said it is meant to ("Make … the start").
    expect(intendedWords('noSource')).toBe('Intended: work starts here')
    expect(intendedWords('somethingNew')).toBe('Intended')
  })

  it('cannot be said of what will not run', () => {
    const doc = small(
      [{ id: 'Chat', role: 'source' }, { id: 'Agent', by: 'agent' }, { id: 'Zone', role: 'none' }],
      [
        { id: 'e1', from: 'Chat', to: 'Agent' },
        { id: 'e2', from: 'Agent', to: 'Zone', role: 'call' },
      ],
    )
    const errors = advise(doc).filter((finding) => finding.level === 'error')
    expect(errors).toHaveLength(1)
    expect(errors[0].intendedAt).toBeNull()
    expect(errors[0].fixes.some((fix) => fix.id === 'intended')).toBe(false)
  })
})

/* ---------------------------------------------------------------------- order */

describe('the order of the list', () => {
  const doc = (): ArchDocument =>
    drawn(
      [
        { id: 'chat', concept: 'chat-message' },
        { id: 'agent', concept: 'always-on-agent', label: 'Coding agent' },
        { id: 'tests', concept: 'unit-tests' },
        { id: 'memory', concept: 'long-term-memory' },
        { id: 'zone', concept: 'sandbox', z: 400 },
        { id: 'deploy', concept: 'cd-pipeline' },
        { id: 'lonely', concept: 'monitoring', z: 400, x: 600 },
        { id: 'product', concept: 'product-person', z: 400, x: 900 },
      ],
      [
        { from: 'chat', to: 'agent' },
        { from: 'agent', to: 'tests' },
        { from: 'tests', to: 'deploy' },
        { from: 'agent', to: 'memory', run: { role: 'call', carries: 'memory' } },
        { from: 'agent', to: 'zone', run: { role: 'call' } },
      ],
    )

  it('is what will not run, then what is worth fixing in reading order, then the ideas in the order of the tables', () => {
    expect(advise(doc()).map((finding) => `${finding.level} ${finding.code} ${'node' in finding.at ? finding.at.node : 'edge' in finding.at ? finding.at.edge : ''}`)).toEqual([
      'error callIntoNothing agent-zone',
      'warning badEndsHere tests',
      // The ideas, in the order of the tables: the engine's two, then Build's own rules.
      'hint unreached lonely',
      'hint sourceGoesNowhere product',
      'hint releaseWithoutReview deploy',
      'hint storeNeverRead memory',
    ])
  })

  it('is stable while editing: a fix takes its row away and moves no other', () => {
    const before = advise(doc())
    for (const finding of before) {
      const fixed = produce(doc(), (draft) => {
        finding.fixes[finding.fixes.length - 1].apply(draft)
      })
      const after = advise(fixed).map((other) => other.id)
      const kept = before.map((other) => other.id).filter((id) => id !== finding.id)
      expect(after.filter((id) => kept.includes(id)), finding.id).toEqual(kept)
    }
  })

  it('puts the findings of the open diagram first, each naming its diagram', () => {
    const base = small(
      [
        { id: 'Chat', role: 'source' },
        { id: 'Gate', outcomes: { passed: 0.9, failed: 0.1 } },
        { id: 'CI pipeline', inside: 'ci' },
      ],
      [
        { id: 'e1', from: 'Chat', to: 'Gate' },
        { id: 'e2', from: 'Gate', to: 'CI pipeline' },
      ],
      {
        ci: {
          shapes: [{ id: 'Lint' }, { id: 'Unit tests' }],
          connectors: [{ id: 'i1', from: 'Lint', to: 'Unit tests', on: 'risky' }],
        },
      },
    )
    const main = advise(base)
    expect(main.map((finding) => finding.id)).toEqual(['badEndsHere:Gate:failed', 'outcomeNeverGiven:ci/i1:risky'])
    expect(main[1].at).toEqual({ edge: 'i1', diagram: 'ci' })
    expect(main[1].all).toEqual([{ edge: 'i1', diagram: 'ci' }])
    expect(main[1].intendedAt).toEqual({ node: 'Lint', diagram: 'ci' })
    expect(main[1].say).toBe('The connector to Unit tests waits for risky, but Lint never ends that way.')
    const inside = advise(opened(base, 'CI pipeline'))
    expect(inside.map((finding) => finding.id)).toEqual(['outcomeNeverGiven:ci/i1:risky', 'badEndsHere:Gate:failed'])
  })
})

/* ------------------------------------------- a bad outcome inside a shape (the owner's case) */

describe('a bad outcome with no way on inside a shape', () => {
  // The owner's drawing: a line of four steps inside CI pipeline, two of them tests that can fail.
  const inner = {
    ci: {
      shapes: [{ id: 'Build' }, { id: 'Lint' }, { id: 'Unit tests', outcomes: { passed: 0.9, failed: 0.1 } }, { id: 'Integration tests', outcomes: { passed: 0.9, failed: 0.1 } }],
      connectors: [
        { id: 'i1', from: 'Build', to: 'Lint' },
        { id: 'i2', from: 'Lint', to: 'Unit tests' },
        { id: 'i3', from: 'Unit tests', to: 'Integration tests', on: 'passed' },
      ],
    },
  }
  const line = (wayBack: boolean, second = false): ArchDocument =>
    small(
      [
        { id: 'Ticket', role: 'source' },
        { id: 'Coding agent', by: 'agent', laps: 3 },
        { id: 'CI pipeline', inside: 'ci' },
        { id: 'Merged' },
        ...(second ? [{ id: 'Nightly', inside: 'ci' }] : []),
      ],
      [
        { id: 'e1', from: 'Ticket', to: 'Coding agent' },
        { id: 'e2', from: 'Coding agent', to: 'CI pipeline' },
        { id: 'e3', from: 'CI pipeline', to: 'Merged', on: 'passed' },
        { id: 'e5', from: 'Coding agent', to: 'Merged', on: 'gaveUp' },
        ...(wayBack ? [{ id: 'e4', from: 'CI pipeline', to: 'Coding agent', on: 'failed' }] : []),
        ...(second ? [{ id: 'e6', from: 'Merged', to: 'Nightly' }] : []),
      ],
      inner,
    )
  const bad = (doc: ArchDocument): Finding[] => advise(doc).filter((finding) => finding.code === 'badEndsHere')

  it('is no finding when the shape the diagram is inside has a way on for that outcome', () => {
    const doc = line(true)
    // The engine may say it of the inner shapes; the work comes out of CI pipeline as failed and takes its way back.
    expect(bad(doc)).toEqual([])
    expect(bad(opened(doc, 'CI pipeline'))).toEqual([])
  })

  it('is said once, of the shape the diagram is inside, where that shape has no way on for it', () => {
    const doc = line(false)
    const rows = bad(doc)
    expect(rows.map((finding) => [finding.id, finding.at, finding.say])).toEqual([
      ['badEndsHere:CI pipeline:failed', { node: 'CI pipeline' }, 'CI pipeline can end as failed, and failed work has no way on: it would end there, failed.'],
    ])
    expect(rows[0].all).toEqual([{ node: 'CI pipeline' }])
    expect(rows[0].fixes[0].label).toBe('Send failed work back to Coding agent')
    // The same row with the inner diagram on the stage, and its fix draws the way back in the main diagram.
    expect(bad(opened(doc, 'CI pipeline')).map((finding) => finding.id)).toEqual(['badEndsHere:CI pipeline:failed'])
    const fixed = produce(doc, (draft) => {
      rows[0].fixes[0].apply(draft)
    })
    expect(bad(fixed)).toEqual([])
  })

  it('is said of the one shape that has no way on, when two shapes share the diagram', () => {
    const rows = bad(line(true, true))
    expect(rows.map((finding) => finding.id)).toEqual(['badEndsHere:Nightly:failed'])
  })

  it('holds whoever says it of the shapes inside: no row where the way on is drawn, else one row, of the shape the diagram is inside', () => {
    // As the engine said it before it looked at the levels on the way out: of each shape inside that can fail.
    const inside = (node: ID): FactoryProblem => ({ level: 'warning', code: 'badEndsHere', at: { node, diagram: 'ci' }, say: `"failed" at ${node} has no way on.`, outcome: 'failed' })
    const told = (doc: ArchDocument): Finding[] => {
      const graph = readFactory(doc)
      const saidInside = [inside('Unit tests'), inside('Integration tests')]
      return adviseFactory(doc, { ...graph, problems: [...saidInside, ...graph.problems] }).filter((finding) => finding.code === 'badEndsHere')
    }
    expect(told(line(true))).toEqual([])
    expect(told(line(false)).map((finding) => [finding.id, finding.say])).toEqual([
      ['badEndsHere:CI pipeline:failed', 'CI pipeline can end as failed, and failed work has no way on: it would end there, failed.'],
    ])
  })
})

/* ----------------------------------------------------------------- how names read */

describe('sentences with names that have spaces, capitals and a line break', () => {
  it('says every name on one line, as it is written, with no article and no inflection', () => {
    const doc = drawn(
      [
        { id: 'chat', concept: 'chat-message', label: 'Chat\nmessage (Slack)' },
        { id: 'agent', concept: 'always-on-agent', label: 'the CODING  agent' },
        { id: 'tests', concept: 'unit-tests', label: 'Unit\ntests "fast"' },
        { id: 'evals', concept: 'evals', label: "Évals d'équipe" },
        { id: 'review', concept: 'reviewer', label: 'Reviewer\n(on call)' },
        { id: 'deploy', concept: 'cd-pipeline', label: 'Deploy\nPipeline' },
        { id: 'memory', concept: 'long-term-memory', label: 'Long-term\nmemory' },
        { id: 'flag', concept: 'feature-flag', label: 'Feature\nflag', z: 400 },
        { id: 'product', concept: 'product-person', label: 'Product\nPerson', z: 400, x: 480 },
        { id: 'box', label: 'a  box\nwith no concept', z: 400, x: 960 },
      ],
      [
        { from: 'chat', to: 'agent' },
        { from: 'agent', to: 'tests' },
        { from: 'tests', to: 'evals' },
        { from: 'evals', to: 'deploy' },
        { from: 'deploy', to: 'review', run: { on: 'risky' } },
        { from: 'agent', to: 'memory', run: { role: 'call', carries: 'memory' } },
        { from: 'product', to: 'chat', run: { role: 'link' } },
      ],
    )
    const list = advise(doc)
    expect(list.map((finding) => `${finding.say}\n    ${finding.fixes.map((fix) => `[${fix.label}] ${fix.say}`).join('\n    ')}`)).toMatchInlineSnapshot(`
      [
        "Unit tests "fast" and Évals d'équipe can end as failed, and failed work has no way on: it would end there, failed.
          [Send failed work back to the CODING agent] Failed work at Unit tests "fast" and Évals d'équipe goes back to the CODING agent, which gives up after 3 laps.
          [Send it to a person: Reviewer (on call)] Failed work at Unit tests "fast" and Évals d'équipe goes to Reviewer (on call) now.
          [Add a CI fixer, 3 laps] Added CI fixer: after 3 laps the work goes to Reviewer (on call).
          [Let it end there] Marked as intended: failed work ends at Unit tests "fast" and Évals d'équipe.",
        "The connector to Reviewer (on call) waits for risky, but Deploy Pipeline never ends that way.
          [Let Deploy Pipeline end as risky, 10% of the time] Deploy Pipeline ends as risky 10% of the time now.
          [Take it for any outcome] The connector to Reviewer (on call) takes any outcome that is not bad now.
          [That is intended] Marked as intended: Deploy Pipeline never ends as risky.",
        "a box with no concept and Feature flag have no connector that carries work, so nothing in a run reaches them.
          [Leave them out of runs] a box with no concept and Feature flag take no part in a run now.
          [That is intended] Marked as intended: no connector that carries work at a box with no concept and Feature flag.",
        "Product Person starts requests, but no hand-off leads on from it, so it sends nothing.
          [Leave it out of runs] Product Person takes no part in a run now.
          [Let its requests go to Chat message (Slack)] The connector from Product Person to Chat message (Slack) is a hand-off now: its requests go on to Chat message (Slack).
          [That is intended] Marked as intended: Product Person starts nothing.",
        "Work can reach Deploy Pipeline without a review: nobody, agent or person, judges it on the way from Chat message (Slack).
          [Add a reviewer after Évals d'équipe] Added Reviewer after Évals d'équipe: changed work goes back to the CODING agent, which gives up after 3 laps and hands it to Reviewer.
          [Add a reviewer agent, then a person] Added Reviewer agent and Reviewer after Évals d'équipe: changed work goes back to the CODING agent, which gives up after 3 laps and hands it to Reviewer.
          [Route by risk] Added Risk router and Reviewer after Évals d'équipe: routine work goes on to Deploy Pipeline, and risky work goes to Reviewer first.
          [That is intended] Marked as intended: work reaches Deploy Pipeline without a review.",
        "Reviewer (on call) can send work back as changed, but no connector takes changed work, so the work would end there as if it were done.
          [Send changed work back to the CODING agent] Changed work at Reviewer (on call) goes back to the CODING agent, which gives up after 3 laps.
          [That is intended] Marked as intended: no connector takes changed work at Reviewer (on call).",
        "Nothing reads Long-term memory: work is written to it and never used.
          [Let the CODING agent read it] the CODING agent reads Long-term memory now: a call for context.
          [That is intended] Marked as intended: nothing reads Long-term memory.",
      ]
    `)
    for (const finding of list) {
      expect(finding.say).not.toMatch(/\n| {2}/)
      for (const fix of finding.fixes) expect(`${fix.label}${fix.say}`).not.toMatch(/\n| {2}/)
    }
  })

  it('names a shape that has no name without leaving a hole', () => {
    const doc = small([{ id: 'a', role: 'source', label: 'Chat' }, { id: 'b', label: ' ', outcomes: { passed: 0.5, failed: 0.5 } }], [{ id: 'e1', from: 'a', to: 'b' }])
    const [finding] = advise(doc)
    expect(finding.say).not.toMatch(/ {2}|^ /)
    expect(finding.say.length).toBeGreaterThan(40)
  })
})

/* ----------------------------------------------------------------------- speed */

describe('how long it takes', () => {
  /** Ten lines of ten: a trigger, an agent, tests, a reviewer, a memory, a deploy pipeline and production, with loops. */
  const tenLinesOfTen = (): ArchDocument => {
    const shapes: Drawn[] = []
    const connectors: Array<{ from: ID; to: ID; run?: Partial<EdgeFactory> }> = []
    const concepts = ['chat-message', 'always-on-agent', 'pull-request', 'unit-tests', 'evals', 'reviewer', 'cd-pipeline', 'production', 'long-term-memory', 'monitoring']
    for (let row = 0; row < 10; row++) {
      concepts.forEach((concept, column) => shapes.push({ id: `s${row}-${column}`, concept, x: column * 240, z: row * 240, label: `${concept} ${row}` }))
      for (let column = 0; column < 7; column++) connectors.push({ from: `s${row}-${column}`, to: `s${row}-${column + 1}` })
      connectors.push({ from: `s${row}-3`, to: `s${row}-1` })
      connectors.push({ from: `s${row}-1`, to: `s${row}-8`, run: { role: 'call', carries: 'memory' } })
      if (row > 0) connectors.push({ from: `s${row - 1}-7`, to: `s${row}-1` })
    }
    return drawn(shapes, connectors)
  }

  it('says over five findings of a hundred shapes in ten lines', () => {
    const doc = tenLinesOfTen()
    expect(Object.keys(doc.nodes)).toHaveLength(100)
    expect(adviseFactory(doc, readFactory(doc)).length).toBeGreaterThan(5)
  })

  itByTheClock('reads a hundred shapes in under 5 ms', () => {
    const doc = tenLinesOfTen()
    const graph = readFactory(doc)
    // The typical reading of forty, and the best of three such rounds: a bound on the clock is never read from
    // one go on a machine many test runs share.
    const typical = (): number => {
      const times: number[] = []
      for (let run = 0; run < 40; run++) {
        const start = performance.now()
        adviseFactory(doc, graph)
        times.push(performance.now() - start)
      }
      times.sort((a, b) => a - b)
      return times[Math.floor(times.length / 2)]
    }
    expect(Math.min(typical(), typical(), typical())).toBeLessThan(5)
  })
})

describe('a drawing in which nothing says how work runs', () => {
  /** Two plain boxes with no connector: no shape of a factory, no number, no kind of work. */
  const plain = (): ArchDocument => {
    const doc = createDocument('Two boxes')
    for (const id of ['a', 'b']) doc.nodes[id] = createNode({ id, layerId: doc.groundLayerId, label: id })
    return doc
  }

  it('lists none of the findings that rest and counts them; with a kind of work of its own nothing rests', () => {
    const quiet = plain()
    const says = madeToSayWork(quiet)
    const all = adviseFactory(says, readFactory(says))
    expect(findingsAtRest(says, readFactory(says))).toBe(0)
    const resting = findingsAtRest(quiet, readFactory(quiet))
    expect(resting).toBeGreaterThan(0)
    expect(adviseFactory(quiet, readFactory(quiet))).toHaveLength(all.length - resting)
  })

  it('a key of an older file decides nothing: a drawing that says how work runs lists every finding with it, and a plain one none without it', () => {
    const doc = gapsDoc()
    const withKey = produce(doc, (draft) => {
      draft.factory = { ...factoryOf(doc), picture: true }
    })
    expect(adviseFactory(withKey, readFactory(withKey)).map((finding) => finding.code)).toEqual(adviseFactory(doc, readFactory(doc)).map((finding) => finding.code))
    expect(findingsAtRest(withKey, readFactory(withKey))).toBe(0)
    expect(adviseFactory(plain(), readFactory(plain()))).toEqual([])
  })
})
