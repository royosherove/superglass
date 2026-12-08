import type { ScenarioChange, ScenarioCheck, WhatIf } from '../../../model/types'
import { readFactory, readRun, simulate } from '../../engine'
import { twoFullInARow, waitForMachine, waitingPlace } from '../../engine/testcases'
import type { CaseSpec, ScenarioSpec } from '../../engine/testcases'
import { factoryDoc, HOUR, scenario } from '../../engine/testkit'
import { findingsOf } from '../../findings'
import { verdict } from '../../simulate'
import type { Constraint } from '../../waits'
import type { PlayContext } from '../types'

/**
 * For the tests of the things to try under 3, 4 and 5, of the playbook and of "Prove it": what a thing to try is
 * asked with (`PlayContext`), on a record the product's engine makes of a small factory: the engine's own
 * fixtures of what work waits for (`../../engine/testcases`), and the few below that those do not have (a maker
 * with several at once, a batch and a timer after the bottleneck, machines two shapes share, a model, a budget
 * in a stream, a check). Every number is spelled out and nothing varies, so a record is the same every time.
 *
 * The bottleneck of each ground is written out by hand, as T4.1 names it for that factory: the rule itself
 * (`constraintOf`) is another seat's and is not asked here, so that a thing to try is held to its own table row.
 */

/** A factory, and the scenario that makes its work wait. */
export type Ground = CaseSpec & { scenario: ScenarioSpec }

/** A bottleneck that limits what gets done, with nothing else said of it: each test says where it is and what kind. */
export const NAMED: Constraint = {
  none: null,
  at: null,
  seenAt: null,
  kind: 'tooFew',
  rule: false,
  limits: 'done',
  share: 0.5,
  closedShare: 0,
  also: null,
  second: null,
  room: [],
  moment: 0,
  usual: false,
}

/** Where the run keeps up: no bottleneck, and the shape most of the waiting is for. */
export const KEEPS_UP: Partial<Constraint> = { none: 'keepsUp', limits: 'leadTime' }

export interface GroundOptions {
  /** The what-if on the stage: the run is worked out with it. */
  whatIf?: WhatIf
  /** The scenario's own changes and what it expects. */
  changes?: ScenarioChange[]
  expects?: ScenarioCheck[]
  /** What a shape is, by its id: "model", "reviewer". The numbers stay as the ground spells them out. */
  concepts?: Record<string, string>
}

/** What a thing to try is asked with on this ground: the record, the drawing, the scenario, Simulate's verdict, the findings, and the bottleneck as given. */
export function contextOf(ground: Ground, constraint: Partial<Constraint>, options: GroundOptions = {}): PlayContext {
  const doc = factoryDoc(ground.shapes, ground.connectors, ground.inner)
  for (const [id, concept] of Object.entries(options.concepts ?? {})) doc.nodes[id].concept = concept
  const graph = readFactory(doc)
  const asked = scenario({
    ...ground.scenario,
    ...(options.changes ? { changes: options.changes } : {}),
    ...(options.expects ? { expects: options.expects } : {}),
    ...(options.whatIf ? { whatIfs: [options.whatIf] } : {}),
  })
  const run = simulate(graph, asked, options.whatIf ? { whatIf: options.whatIf.id } : {})
  const reader = readRun(run, graph)
  return {
    run,
    graph,
    reader,
    doc,
    scenario: asked,
    whatIf: options.whatIf ?? null,
    verdict: verdict(run, graph, reader),
    constraint: { ...NAMED, ...constraint },
    findings: findingsOf(run, graph, reader),
    tried: [],
    kept: [],
    adopted: null,
  }
}

/* ------------------------------------------------------------------------- the grounds */

/**
 * A maker with several at once: a ticket a minute for two hours; three coding agents take 170 s each (busy over
 * 85%), one reviewer takes 150 s. The line grows in front of the reviewer, who sets what gets done.
 */
export const makerFeeds = (): Ground => ({
  shapes: [
    { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 60 },
    { id: 'agents', label: 'Coding agents', by: 'agent', workers: 3, takes: 170, cost: 1 },
    { id: 'reviewers', label: 'Reviewers', by: 'person', workers: 1, takes: 150 },
    { id: 'out', label: 'Merged', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'agents' },
    { id: 'b', from: 'agents', to: 'reviewers' },
    { id: 'c', from: 'reviewers', to: 'out' },
  ],
  scenario: { load: 'stream', clock: { lasts: 2 * HOUR } },
})

/** One agent, too few at once: a ticket a minute for two hours for a desk that takes 150 s for each, one at a time, at $2 a visit. */
export const agentLine = (): Ground => ({
  shapes: [
    { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 60 },
    { id: 'desk', label: 'Desk', by: 'agent', workers: 1, takes: 150, cost: 2 },
    { id: 'out', label: 'Done', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'desk' },
    { id: 'b', from: 'desk', to: 'out' },
  ],
  scenario: { load: 'stream', clock: { lasts: 2 * HOUR } },
})

/** The engine's two full shapes in a row: the longer line stands in front of the first, what gets done is set by the second. */
export const twoInARow = (): Ground => twoFullInARow()

/** The engine's inbox and a person's hours: eight requests on a Friday at 16:00; two are left for Monday. One kind of work, and a long tail. */
export const overWeekend = (): Ground => waitingPlace()

/** The same inbox with two kinds of work in it: six tasks and two pull requests. */
export const twoKinds = (): Ground => {
  const ground = waitingPlace()
  return {
    ...ground,
    shapes: [...ground.shapes, { id: 'prs', label: 'Pull requests', role: 'source', by: 'system', makes: 'pull-request', z: 200 }],
    connectors: [...ground.connectors, { id: 'a2', from: 'prs', to: 'inbox' }],
    scenario: {
      ...ground.scenario,
      starts: [
        { at: { node: 'src' }, when: 0, count: 6 },
        { at: { node: 'prs' }, when: 0, count: 2 },
      ],
    },
  }
}

/** A batch after the bottleneck: eight orders at once for a desk that takes a minute for each; a release train passes on four as one. */
export const batchAfter = (): Ground => ({
  shapes: [
    { id: 'src', label: 'Orders', role: 'source', by: 'system', makes: 'task' },
    { id: 'desk', label: 'Desk', by: 'person', workers: 1, takes: 60 },
    { id: 'train', label: 'Release train', by: 'code', gathers: 4, takes: 10 },
    { id: 'out', label: 'Sent', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'desk' },
    { id: 'b', from: 'desk', to: 'train' },
    { id: 'c', from: 'train', to: 'out' },
  ],
  scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 8 }] },
})

/** A timer after the bottleneck: the same desk, and a waiting place that keeps each piece of work ten minutes on purpose. */
export const timerAfter = (): Ground => ({
  shapes: [
    { id: 'src', label: 'Files', role: 'source', by: 'system', makes: 'task' },
    { id: 'desk', label: 'Desk', by: 'person', workers: 1, takes: 60 },
    { id: 'pause', label: 'Cooling off', role: 'wait', by: 'system', takes: 600 },
    { id: 'send', label: 'Send', by: 'code', takes: 5 },
    { id: 'out', label: 'Sent', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'desk' },
    { id: 'b', from: 'desk', to: 'pause' },
    { id: 'c', from: 'pause', to: 'send' },
    { id: 'd', from: 'send', to: 'out' },
  ],
  scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 4 }] },
})

/** Room after the bottleneck that costs by the hour: the two full shapes in a row, and a publisher after them that uses ten boxes at $1 an hour each. */
export const roomAfter = (): Ground => {
  const ground = twoFullInARow()
  return {
    ...ground,
    shapes: [
      ...ground.shapes.filter((shape) => shape.id !== 'out'),
      { id: 'publish', label: 'Publisher', by: 'code', workers: 2, takes: 5 },
      { id: 'boxes', label: 'Boxes', by: 'system', workers: 10, costPerHour: 1 },
      { id: 'out', label: 'Merged', by: 'system' },
    ],
    connectors: [
      ...ground.connectors.filter((connector) => connector.id !== 'c'),
      { id: 'c', from: 'second', to: 'publish' },
      { id: 'u', from: 'publish', to: 'boxes', role: 'uses' },
      { id: 'd', from: 'publish', to: 'out' },
    ],
  }
}

/** The engine's three tasks on one computer, and a mail agent that uses the same computer. */
export const sharedMachine = (): Ground => {
  const ground = waitForMachine()
  return {
    ...ground,
    shapes: [...ground.shapes, { id: 'mail', label: 'Mail agent', by: 'agent', workers: 1, takes: 10, z: 200 }],
    connectors: [...ground.connectors, { id: 'u2', from: 'mail', to: 'computer', role: 'uses' }],
  }
}

/** A model with a limit: a call every ten seconds for an hour, two at once, thirty seconds each. */
export const modelLine = (): Ground => ({
  shapes: [
    { id: 'src', label: 'Calls', role: 'source', by: 'system', makes: 'task', every: 10 },
    { id: 'model', label: 'Bedrock', by: 'system', workers: 2, takes: 30 },
    { id: 'out', label: 'Done', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'model' },
    { id: 'b', from: 'model', to: 'out' },
  ],
  scenario: { load: 'stream', clock: { lasts: HOUR } },
})

/** A budget that runs out in a stream: a task a minute for an hour; the mail agent costs $2 a visit and its zone may spend $5. */
export const budgetStream = (): Ground => ({
  shapes: [
    { id: 'src', label: 'Tasks', role: 'source', by: 'system', makes: 'task', every: 60, x: -400 },
    { id: 'tenant', label: 'Acme tenant', kind: 'zone', x: 0, z: 0, width: 300, depth: 300 },
    { id: 'purse', label: 'Monthly budget', role: 'none', by: 'system', budget: 5, x: 0, z: 100 },
    { id: 'agent', label: 'Mail agent', by: 'agent', workers: 1, takes: 30, cost: 2, x: 50, z: 0 },
    { id: 'out', label: 'Done', by: 'system', x: 1000 },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'agent' },
    { id: 'b', from: 'agent', to: 'out' },
  ],
  scenario: { load: 'stream', clock: { lasts: HOUR } },
})

/** A check that catches little: the two full shapes in a row, the second a reviewer who would catch half of what is flawed, and nothing is. */
export const checkLine = (): Ground => {
  const ground = twoFullInARow()
  return { ...ground, shapes: ground.shapes.map((shape) => (shape.id === 'second' ? { ...shape, catches: 0.5 } : shape)) }
}
