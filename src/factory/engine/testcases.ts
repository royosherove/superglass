import type { ID, RunSpan, Scenario, ScenarioStep, Seconds, StationId } from '../../model/types'
import type { ConnectorSpec, ShapeSpec } from './testkit'

/**
 * The seven cases the rules of a run were first tried on (RESEARCH.md section 5, as small factories), for the
 * engine's tests, and the four fixtures every view tests on (docs/design/ai-factory-spec.md, 14.1 and 15.3):
 * every number a case needs is spelled out here, so a test does not move when the defaults do. At the end, the
 * fifteen fixtures of "What work waits for", one for each reason work can stand still (`WAIT_CASES`).
 *
 * A case is used as `factoryDoc(spec.shapes, spec.connectors, spec.inner)` for a document and as
 * `factory(spec.shapes, spec.connectors, spec.inner)` for a graph (both in testkit.ts).
 */

export interface CaseSpec {
  shapes: ShapeSpec[]
  connectors: ConnectorSpec[]
  /** The diagrams inside shapes, by id: the third argument of `factoryDoc`. */
  inner?: Record<ID, { shapes: ShapeSpec[]; connectors: ConnectorSpec[] }>
}

export const ticketToPr = (): CaseSpec => ({
  shapes: [
    { id: 'ticket', role: 'source', by: 'system', makes: 'task', every: 600, varies: 1 },
    { id: 'agent', by: 'agent', workers: 1, takes: 600, varies: 0.6, tokens: 60000, cost: 0.9, laps: 3 },
    { id: 'computers', by: 'system', workers: 10, takes: 10, costPerHour: 0.5 },
    { id: 'gateway', by: 'system', takes: 0.05 },
    { id: 'model', by: 'system', workers: 8, takes: 6, varies: 0.5, tokens: 4000, cost: 0.03 },
    { id: 'tools', by: 'system', takes: 2, varies: 0.5 },
    { id: 'conversation', by: 'system', takes: 1 },
    { id: 'pr', by: 'system', makes: 'pull-request' },
    { id: 'ci', by: 'code', workers: 4, takes: 600, varies: 0.4, outcomes: { passed: 0.8, failed: 0.2 } },
    { id: 'reviewerAgent', by: 'agent', workers: 1, takes: 120, varies: 0.5, cost: 0.2, tokens: 15000, outcomes: { approved: 0.9, changed: 0.1 } },
    { id: 'reviewer', by: 'person', workers: 1, takes: 1200, varies: 1, hours: 'office', outcomes: { approved: 0.8, changed: 0.2 } },
    { id: 'merge', by: 'system', takes: 5 },
    { id: 'production', by: 'system' },
  ],
  connectors: [
    { id: 'e1', from: 'ticket', to: 'agent' },
    { id: 'e2', from: 'agent', to: 'conversation', role: 'call', times: 2, carries: 'message' },
    { id: 'e3', from: 'agent', to: 'computers', role: 'uses' },
    { id: 'e4', from: 'agent', to: 'gateway', role: 'call', times: 8, carries: 'model-call' },
    { id: 'e5', from: 'gateway', to: 'model', role: 'call', carries: 'model-call' },
    { id: 'e6', from: 'agent', to: 'tools', role: 'call', times: 6, carries: 'tool-call' },
    { id: 'e7', from: 'agent', to: 'pr' },
    { id: 'e8', from: 'pr', to: 'ci' },
    { id: 'e9', from: 'ci', to: 'reviewerAgent', on: 'passed' },
    { id: 'e10', from: 'ci', to: 'agent', on: 'failed' },
    { id: 'e11', from: 'reviewerAgent', to: 'reviewer', on: 'approved' },
    { id: 'e12', from: 'reviewerAgent', to: 'agent', on: 'changed' },
    { id: 'e13', from: 'reviewer', to: 'merge', on: 'approved' },
    { id: 'e14', from: 'reviewer', to: 'agent', on: 'changed' },
    { id: 'e15', from: 'merge', to: 'production' },
    { id: 'e16', from: 'agent', to: 'reviewer', on: 'gaveUp' },
  ],
})

export const busyLine = (): CaseSpec => ({
  shapes: [
    { id: 'ticket', role: 'source', by: 'system', makes: 'task', every: 600, varies: 1 },
    { id: 'agent', by: 'agent', workers: 6, takes: 3000, varies: 0.6, tokens: 60000, cost: 0.9, laps: 3 },
    { id: 'computers', by: 'system', workers: 10, takes: 10, costPerHour: 0.5 },
    { id: 'gateway', by: 'system', takes: 0.05 },
    { id: 'model', by: 'system', workers: 8, takes: 6, varies: 0.5, tokens: 4000, cost: 0.03 },
    { id: 'tools', by: 'system', takes: 2, varies: 0.5 },
    { id: 'conversation', by: 'system', takes: 1 },
    { id: 'pr', by: 'system', makes: 'pull-request' },
    { id: 'ci', by: 'code', workers: 4, takes: 600, varies: 0.4, outcomes: { passed: 0.8, failed: 0.2 } },
    { id: 'reviewerAgent', by: 'agent', workers: 1, takes: 120, varies: 0.5, cost: 0.2, tokens: 15000, outcomes: { approved: 0.9, changed: 0.1 } },
    { id: 'reviewer', by: 'person', workers: 2, takes: 1200, varies: 1, hours: 'office', outcomes: { approved: 0.8, changed: 0.2 } },
    { id: 'merge', by: 'system', takes: 5 },
    { id: 'production', by: 'system' },
  ],
  connectors: [
    { id: 'e1', from: 'ticket', to: 'agent' },
    { id: 'e2', from: 'agent', to: 'conversation', role: 'call', times: 2, carries: 'message' },
    { id: 'e3', from: 'agent', to: 'computers', role: 'uses' },
    { id: 'e4', from: 'agent', to: 'gateway', role: 'call', times: 8, carries: 'model-call' },
    { id: 'e5', from: 'gateway', to: 'model', role: 'call', carries: 'model-call' },
    { id: 'e6', from: 'agent', to: 'tools', role: 'call', times: 6, carries: 'tool-call' },
    { id: 'e7', from: 'agent', to: 'pr' },
    { id: 'e8', from: 'pr', to: 'ci' },
    { id: 'e9', from: 'ci', to: 'reviewerAgent', on: 'passed' },
    { id: 'e10', from: 'ci', to: 'agent', on: 'failed' },
    { id: 'e11', from: 'reviewerAgent', to: 'reviewer', on: 'approved' },
    { id: 'e12', from: 'reviewerAgent', to: 'agent', on: 'changed' },
    { id: 'e13', from: 'reviewer', to: 'merge', on: 'approved' },
    { id: 'e14', from: 'reviewer', to: 'agent', on: 'changed' },
    { id: 'e15', from: 'merge', to: 'production' },
    { id: 'e16', from: 'agent', to: 'reviewer', on: 'gaveUp' },
  ],
})

export const emails = (): CaseSpec => ({
  shapes: [
    { id: 'mailbox', role: 'source', by: 'system', makes: 'event', every: 180, varies: 1 },
    { id: 'listener', by: 'code', takes: 0.1, makes: 'signal' },
    { id: 'filter', by: 'code', outcomes: { kept: 0.3, dropped: 0.7 } },
    { id: 'agent', by: 'agent', workers: 4, takes: 120, varies: 0.5, tokens: 20000, cost: 0.3 },
    { id: 'folder', by: 'system', takes: 0.3 },
    { id: 'model', by: 'system', workers: 8, takes: 6, varies: 0.5, tokens: 4000, cost: 0.03 },
    { id: 'inbox', role: 'wait', by: 'system' },
    { id: 'approver', by: 'person', workers: 1, takes: 120, varies: 1, hours: 'office', outcomes: { approved: 0.85, changed: 0.1, rejected: 0.05 } },
    { id: 'mail', by: 'system', takes: 1 },
    { id: 'conversation', by: 'system', takes: 1 },
    { id: 'computers', by: 'system', workers: 20, takes: 10, costPerHour: 0.5 },
  ],
  connectors: [
    { id: 'm1', from: 'mailbox', to: 'listener' },
    { id: 'm2', from: 'listener', to: 'filter' },
    { id: 'm3', from: 'filter', to: 'agent', on: 'kept' },
    { id: 'm4', from: 'agent', to: 'folder', role: 'call', times: 2, carries: 'context' },
    { id: 'm5', from: 'agent', to: 'model', role: 'call', times: 3, carries: 'model-call' },
    { id: 'm6', from: 'agent', to: 'inbox', role: 'call', carries: 'approval' },
    { id: 'm7', from: 'inbox', to: 'approver' },
    { id: 'm8', from: 'agent', to: 'mail', role: 'call', carries: 'tool-call' },
    { id: 'm9', from: 'agent', to: 'conversation', role: 'call', carries: 'message' },
    { id: 'm10', from: 'agent', to: 'computers', role: 'uses' },
  ],
})

export const emailsKept = (): CaseSpec => ({
  shapes: [
    { id: 'mailbox', role: 'source', by: 'system', makes: 'event', every: 180, varies: 1 },
    { id: 'listener', by: 'code', takes: 0.1, makes: 'signal' },
    { id: 'filter', by: 'code', outcomes: { kept: 1 } },
    { id: 'agent', by: 'agent', workers: 4, takes: 120, varies: 0.5, tokens: 20000, cost: 0.3 },
    { id: 'folder', by: 'system', takes: 0.3 },
    { id: 'model', by: 'system', workers: 8, takes: 6, varies: 0.5, tokens: 4000, cost: 0.03 },
    { id: 'inbox', role: 'wait', by: 'system' },
    { id: 'approver', by: 'person', workers: 1, takes: 120, varies: 1, hours: 'office', outcomes: { approved: 0.85, changed: 0.1, rejected: 0.05 } },
    { id: 'mail', by: 'system', takes: 1 },
    { id: 'conversation', by: 'system', takes: 1 },
    { id: 'computers', by: 'system', workers: 20, takes: 10, costPerHour: 0.5 },
  ],
  connectors: [
    { id: 'm1', from: 'mailbox', to: 'listener' },
    { id: 'm2', from: 'listener', to: 'filter' },
    { id: 'm3', from: 'filter', to: 'agent', on: 'kept' },
    { id: 'm4', from: 'agent', to: 'folder', role: 'call', times: 2, carries: 'context' },
    { id: 'm5', from: 'agent', to: 'model', role: 'call', times: 3, carries: 'model-call' },
    { id: 'm6', from: 'agent', to: 'inbox', role: 'call', carries: 'approval' },
    { id: 'm7', from: 'inbox', to: 'approver' },
    { id: 'm8', from: 'agent', to: 'mail', role: 'call', carries: 'tool-call' },
    { id: 'm9', from: 'agent', to: 'conversation', role: 'call', carries: 'message' },
    { id: 'm10', from: 'agent', to: 'computers', role: 'uses' },
  ],
})

export const lanes = (): CaseSpec => ({
  shapes: [
    { id: 'pr', role: 'source', by: 'system', makes: 'pull-request', every: 900, varies: 1, sends: 'all' },
    { id: 'correctness', by: 'agent', takes: 90, varies: 0.4, cost: 0.4, outcomes: { approved: 0.85, objected: 0.15 } },
    { id: 'security', by: 'agent', takes: 120, varies: 0.4, cost: 0.4, outcomes: { approved: 0.9, objected: 0.1 } },
    { id: 'tests', by: 'agent', takes: 60, varies: 0.4, cost: 0.4, outcomes: { approved: 0.9, objected: 0.1 } },
    { id: 'router', by: 'code', joins: true },
    { id: 'gate', by: 'person', workers: 1, takes: 600, varies: 1, hours: 'office', outcomes: { approved: 0.9, rejected: 0.1 } },
    { id: 'merge', by: 'system', takes: 5 },
  ],
  connectors: [
    { id: 'r1', from: 'pr', to: 'correctness' },
    { id: 'r2', from: 'pr', to: 'security' },
    { id: 'r3', from: 'pr', to: 'tests' },
    { id: 'r4', from: 'correctness', to: 'router' },
    { id: 'r5', from: 'security', to: 'router' },
    { id: 'r6', from: 'tests', to: 'router' },
    { id: 'r7', from: 'router', to: 'merge', on: 'approved' },
    { id: 'r8', from: 'router', to: 'gate' },
    { id: 'r9', from: 'gate', to: 'merge', on: 'approved' },
  ],
})

export const toldSplit = (): CaseSpec => ({
  shapes: [
    { id: 'issue', role: 'source', by: 'system', makes: 'task' },
    { id: 'builder', by: 'agent', workers: 1, takes: 900, tokens: 60000, cost: 0.9 },
    { id: 'pr', by: 'system', makes: 'pull-request', sends: 'all' },
    { id: 'correctness', by: 'agent', takes: 90, outcomes: { approved: 0.85, objected: 0.15 } },
    { id: 'security', by: 'agent', takes: 120, outcomes: { approved: 0.9, objected: 0.1 } },
    { id: 'tests', by: 'agent', takes: 60, outcomes: { approved: 0.9, objected: 0.1 } },
    { id: 'router', by: 'code', joins: true },
    { id: 'inbox', role: 'wait', by: 'system' },
    { id: 'owner', by: 'person', workers: 1, takes: 300, hours: 'office', outcomes: { approved: 0.9, rejected: 0.1 } },
    { id: 'release', by: 'code', takes: 120 },
    { id: 'production', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'issue', to: 'builder' },
    { id: 'b', from: 'builder', to: 'pr' },
    { id: 'c1', from: 'pr', to: 'correctness' },
    { id: 'c2', from: 'pr', to: 'security' },
    { id: 'c3', from: 'pr', to: 'tests' },
    { id: 'd1', from: 'correctness', to: 'router', on: 'approved' },
    { id: 'd1x', from: 'correctness', to: 'router', on: 'objected' },
    { id: 'd2', from: 'security', to: 'router' },
    { id: 'd3', from: 'tests', to: 'router' },
    { id: 'e', from: 'router', to: 'release', on: 'approved' },
    { id: 'f', from: 'router', to: 'release', on: 'mixed' },
    { id: 'g', from: 'release', to: 'inbox', role: 'call', carries: 'approval' },
    { id: 'h', from: 'inbox', to: 'owner' },
    { id: 'i', from: 'release', to: 'production' },
  ],
})

/* ------------------------------------------------- the fixtures the views test on */

/**
 * "A line with a reviewer": a source, an agent that calls a model, a reviewer in office hours, an end. A ticket
 * arrives every twenty minutes, day and night (72 a day); one reviewer reads for twenty minutes, eight hours a
 * day (24 a day at most): the reviewer falls behind, a second reviewer still does (48 a day at most), and
 * nothing before the reviewer is short of anything.
 */
export const lineWithReviewer = (): CaseSpec => ({
  shapes: [
    { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1200, varies: 1 },
    { id: 'agent', label: 'Coding agent', by: 'agent', workers: 4, takes: 600, varies: 0.5, cost: 0.9, tokens: 60_000 },
    { id: 'model', label: 'Model', by: 'system', workers: 8, takes: 6, varies: 0.5, cost: 0.03, tokens: 4000 },
    { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, varies: 0.5, hours: 'office', outcomes: { approved: 1 } },
    { id: 'merged', label: 'Merged', by: 'system' },
  ],
  connectors: [
    { id: 'toAgent', from: 'tickets', to: 'agent' },
    { id: 'askModel', from: 'agent', to: 'model', role: 'call', times: 3, carries: 'model-call' },
    { id: 'toReviewer', from: 'agent', to: 'reviewer', carries: 'pull-request' },
    { id: 'toMerged', from: 'reviewer', to: 'merged', on: 'approved' },
  ],
})

/**
 * "A batch with a call into an inbox": an agent step that asks an inbox a reviewer serves. A mail arrives every
 * ten minutes; a filter drops two in five; the step works on four at once and, for each, asks the inbox and
 * keeps its place until the reviewer has answered. One in ten answers is "rejected", which the step has no way
 * on for.
 */
export const batchWithInbox = (): CaseSpec => ({
  shapes: [
    { id: 'mails', label: 'Mailbox', role: 'source', by: 'system', makes: 'event', every: 600, varies: 1 },
    { id: 'filter', label: 'Filter', by: 'code', outcomes: { kept: 0.6, dropped: 0.4 } },
    { id: 'step', label: 'Explain the exceptions', by: 'agent', workers: 4, takes: 120, varies: 0.5, cost: 0.3, tokens: 20_000 },
    { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
    { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 300, varies: 0.5, hours: 'office', outcomes: { approved: 0.9, rejected: 0.1 } },
    { id: 'sent', label: 'Sent', by: 'system', takes: 1 },
  ],
  connectors: [
    { id: 'toFilter', from: 'mails', to: 'filter' },
    { id: 'kept', from: 'filter', to: 'step', on: 'kept' },
    { id: 'ask', from: 'step', to: 'inbox', role: 'call', carries: 'approval' },
    { id: 'serve', from: 'inbox', to: 'reviewer' },
    { id: 'toSent', from: 'step', to: 'sent' },
  ],
})

/** "A split and a join": a pull request read in three lanes at once, joined, and passed to a person when the lanes disagree. The case `lanes`, under the name the views cite. */
export const splitAndJoin = (): CaseSpec => lanes()

/**
 * "A doorway": two shapes in a line that share one diagram inside, a build of 40 s and a test of 20 s that
 * passes 85 times in 100. What fails inside comes out failed and goes to a person.
 */
export const doorway = (): CaseSpec => ({
  shapes: [
    { id: 'src', label: 'Changes', role: 'source', by: 'system', makes: 'task', every: 600, varies: 1 },
    { id: 'first', label: 'Build', by: 'code', workers: 1, inside: 'in' },
    { id: 'second', label: 'Build again', by: 'code', workers: 1, inside: 'in' },
    { id: 'ok', label: 'Shipped', by: 'system' },
    { id: 'bad', label: 'Someone looks', by: 'person', workers: 1, takes: 300, hours: 'office' },
  ],
  connectors: [
    { id: 'd1', from: 'src', to: 'first' },
    { id: 'd2', from: 'first', to: 'second', on: 'passed' },
    { id: 'd3', from: 'second', to: 'ok', on: 'passed' },
    { id: 'd4', from: 'first', to: 'bad', on: 'failed' },
    { id: 'd5', from: 'second', to: 'bad', on: 'failed' },
  ],
  inner: {
    in: {
      shapes: [
        { id: 'start', label: 'Start', role: 'source', by: 'system', every: 5, makes: 'task' },
        { id: 'build', label: 'Compile', by: 'code', workers: 2, takes: 40, cost: 2 },
        { id: 'test', label: 'Test', by: 'code', workers: 2, takes: 20, outcomes: { passed: 0.85, failed: 0.15 } },
      ],
      connectors: [
        { id: 'i1', from: 'start', to: 'build' },
        { id: 'i2', from: 'build', to: 'test' },
      ],
    },
  },
})

/* ------------------------------------------------------------------ told paths */

/** Case 1b: CI goes red once, the agent fixes it, a person approves. */
export const toldTicketSteps: ScenarioStep[] = [
  { id: 's1', hops: [{ edge: 'e1' }], say: 'A ticket is assigned to the agent.' },
  { id: 's2', hops: [{ edge: 'e2' }], say: 'It posts a pickup note in the thread.' },
  { id: 's3', hops: [{ edge: 'e4' }], say: 'It asks the model,  through the gateway.' },
  { id: 's4', hops: [{ edge: 'e5' }], say: 'The gateway passes the call to the model.' },
  { id: 's5', hops: [{ edge: 'e6' }], say: 'It runs the tests with a tool.' },
  { id: 's6', hops: [{ edge: 'e7' }], say: 'It opens a pull request.' },
  { id: 's7', hops: [{ edge: 'e8' }], say: 'CI runs.' },
  { id: 's8', hops: [{ edge: 'e10' }], say: 'CI is red: the failure goes back to the agent.' },
  { id: 's9', hops: [{ edge: 'e7' }], say: 'The agent pushes a fix.' },
  { id: 's10', hops: [{ edge: 'e8' }], say: 'CI runs again.' },
  { id: 's11', hops: [{ edge: 'e9' }], say: 'Green. A reviewer agent takes the first pass.' },
  { id: 's12', hops: [{ edge: 'e11' }], say: 'A person reads it.' },
  { id: 's13', hops: [{ edge: 'e13' }], say: 'Approved: it merges.' },
  { id: 's14', hops: [{ edge: 'e15' }], say: 'And ships.' },
]

/** Case 7: a split, a join and an ask. */
export const toldSplitSteps: ScenarioStep[] = [
  { id: 't1', hops: [{ edge: 'a' }], say: 'An issue reaches the builder.' },
  { id: 't2', hops: [{ edge: 'b' }], say: 'It opens a pull request.' },
  { id: 't3', hops: [{ edge: 'c1' }, { edge: 'c2' }, { edge: 'c3' }], say: 'Three reviewer agents read it at once,  one lane each.' },
  { id: 't4', hops: [{ edge: 'd1x' }, { edge: 'd2' }, { edge: 'd3' }], say: 'Two approve. The correctness reviewer objects.' },
  { id: 't5', hops: [{ edge: 'f' }], say: 'The verdicts disagree,  so the release step will ask.' },
  { id: 't6', hops: [{ edge: 'g' }], say: 'It asks the owner,  and waits in the inbox.' },
  { id: 't7', hops: [{ edge: 'h' }], say: 'The owner approves on Monday morning.' },
  { id: 't8', hops: [{ edge: 'i' }], say: 'It ships.' },
]

/* --------------------------------------------------- what work waits for, a reason each */

/** What `scenario()` of testkit.ts is handed: what is sent, when the run begins, how long it lasts, what is changed. */
export type ScenarioSpec = Partial<Omit<Scenario, 'clock'>> & { clock?: Partial<Scenario['clock']> }

/**
 * A small factory in which work stands still for ONE reason, the scenario that makes it happen and the moment to
 * look at (the chapter "What work waits for", T2.3: a fixture for each row of its table). Every time is spelled
 * out and nothing varies, so the record is the same whatever the seed. Used as
 *
 *     const spec = waitForMachine()
 *     const graph = factory(spec.shapes, spec.connectors, spec.inner)
 *     const run = simulate(graph, scenario(spec.scenario))
 *
 * `still` is what the record itself has at `time` (testcases.test.ts holds it against the engine, whole);
 * `waits` and `holdsUp` are the two columns of T2.3 for that moment, by construction of the factory: the shapes
 * at which work stands still for something elsewhere, and the shapes at the end of a chain.
 */
export interface WaitCase extends CaseSpec {
  /** Why work stands still here, in the words of T2.3's first column. */
  reason: string
  scenario: ScenarioSpec
  /** The moment to look at, in seconds from the start of the run: the reason holds then. Inside the run; for the run that stalls, where its record ends. */
  time: Seconds
  /**
   * Everything that is under way at that moment, as the record has it: its spans that are not hops, by shape,
   * kind and reason, and how many of each. `work` says who has the places; with `unit`, a unit in use at the
   * shape that lends it.
   */
  still: ReadonlyArray<{ at: StationId; kind: 'wait' | 'hold' | 'work'; reason?: RunSpan['reason']; unit?: true; count: number }>
  /** The shapes at which work waits for something elsewhere at that moment (T2.3, "On what is blocked"). */
  waits: readonly StationId[]
  /** The shapes at the end of a chain at that moment (T2.3, "On what blocks it"). */
  holdsUp: readonly StationId[]
}

/** In line, every place taken: three tickets at once for a desk that takes one at a time, 100 s each. At 50 s one is at work and two stand in line. */
export const waitInLine = (): WaitCase => ({
  reason: 'In line, every place taken',
  shapes: [
    { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task' },
    { id: 'desk', label: 'Desk', by: 'agent', workers: 1, takes: 100 },
    { id: 'out', label: 'Done', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'desk' },
    { id: 'b', from: 'desk', to: 'out' },
  ],
  scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 3 }] },
  time: 50,
  still: [
    { at: 'desk', kind: 'work', count: 1 },
    { at: 'desk', kind: 'wait', count: 2 },
  ],
  waits: [],
  holdsUp: ['desk'],
})

/**
 * In a waiting place, for whoever serves it, and a person's hours: eight requests reach an inbox on a Friday at
 * 16:00; one reviewer takes ten minutes for each and goes home at 17:00 with two left. At Saturday noon (20 h in)
 * the two wait in the inbox for the reviewer, who is closed until Monday 09:00 (65 h in), and takes them then.
 * Cut short with `clock.lasts` (a day, say) the record ends before the reviewer opens: the hour is past its end.
 */
export const waitingPlace = (): WaitCase => ({
  reason: 'In a waiting place, for whoever serves it',
  shapes: [
    { id: 'src', label: 'Requests', role: 'source', by: 'system', makes: 'task' },
    { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
    { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 600, hours: 'office' },
    { id: 'out', label: 'Done', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'inbox' },
    { id: 'serve', from: 'inbox', to: 'reviewer' },
    { id: 'b', from: 'reviewer', to: 'out' },
  ],
  scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 8 }], clock: { day: 4, hour: 16 } },
  time: 20 * 3600,
  still: [{ at: 'inbox', kind: 'wait', count: 2 }],
  waits: ['inbox'],
  holdsUp: ['reviewer'],
})

/**
 * In line at a shape outside its hours: four forms reach a clerk on a Friday at 16:00, with no waiting place in
 * front. The clerk takes half an hour for each and goes home at 17:00 with two left. At Saturday noon (20 h in)
 * the two stand in line at the clerk's own door, closed until Monday 09:00 (65 h in). The record has plain
 * waits there: the engine writes no hold for hours.
 */
export const outsideHours = (): WaitCase => ({
  reason: 'In line, the shape outside its hours',
  shapes: [
    { id: 'src', label: 'Forms', role: 'source', by: 'system', makes: 'task' },
    { id: 'clerk', label: 'Clerk', by: 'person', workers: 1, takes: 1800, hours: 'office' },
    { id: 'out', label: 'Done', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'clerk' },
    { id: 'b', from: 'clerk', to: 'out' },
  ],
  scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 4 }], clock: { day: 4, hour: 16 } },
  time: 20 * 3600,
  still: [{ at: 'clerk', kind: 'wait', count: 2 }],
  waits: [],
  holdsUp: ['clerk'],
})

/**
 * Held for a machine: three tasks at once for an agent that works on three at a time, 100 s each, and uses the
 * one computer there is, which starts at once. At 50 s the first has the computer and the two others, each in a
 * place of the agent, are held for it.
 */
export const waitForMachine = (): WaitCase => ({
  reason: 'Held for a machine',
  shapes: [
    { id: 'src', label: 'Tasks', role: 'source', by: 'system', makes: 'task' },
    { id: 'agent', label: 'Agent', by: 'agent', workers: 3, takes: 100 },
    { id: 'computer', label: 'Computer', by: 'system', workers: 1 },
    { id: 'out', label: 'Done', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'agent' },
    { id: 'u', from: 'agent', to: 'computer', role: 'uses' },
    { id: 'b', from: 'agent', to: 'out' },
  ],
  scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 3 }] },
  time: 50,
  still: [
    { at: 'agent', kind: 'work', count: 1 },
    { at: 'agent', kind: 'hold', reason: 'machine', count: 2 },
    { at: 'computer', kind: 'work', unit: true, count: 1 },
  ],
  waits: ['agent'],
  holdsUp: ['computer'],
})

/**
 * Three agents on one machine that takes time to start: the factory of `waitForMachine` with a computer that
 * takes 40 s to start. The engine takes the unit, lets it start, and only then writes the span that shows it in
 * use; the hold of the visiting work covers both. So at 20 s all three are held for a machine, no unit is in
 * use, and none is free: the computer is starting for the first (its hold ends first, at 40 s: nothing is in its
 * way but time), and the two others wait for it. The same again at 160 s (the second's computer starts, the
 * third waits) and at 300 s (the third's starts, nobody waits).
 */
export const machineStarts = (): WaitCase => ({
  reason: 'Held for a machine that is starting while none is free',
  shapes: [
    { id: 'src', label: 'Tasks', role: 'source', by: 'system', makes: 'task' },
    { id: 'agent', label: 'Agent', by: 'agent', workers: 3, takes: 100 },
    { id: 'computer', label: 'Computer', by: 'system', workers: 1, takes: 40 },
    { id: 'out', label: 'Done', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'agent' },
    { id: 'u', from: 'agent', to: 'computer', role: 'uses' },
    { id: 'b', from: 'agent', to: 'out' },
  ],
  scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 3 }] },
  time: 20,
  still: [{ at: 'agent', kind: 'hold', reason: 'machine', count: 3 }],
  waits: ['agent'],
  holdsUp: ['computer'],
})

/**
 * An ask that keeps its place: two tasks reach a lead agent (one at a time) on a Friday at 17:00, as the office
 * closes. The first asks a person through an inbox and keeps its place meanwhile: the record says it works. At
 * Saturday noon (19 h in) its ask stands in the inbox for the person, who is closed until Monday 09:00 (64 h
 * in), and the second task stands in line at the lead agent, whose one place is kept by work that itself waits.
 */
export const askKeepsPlace = (): WaitCase => ({
  reason: '"Working" with its ask out and its place kept',
  shapes: [
    { id: 'src', label: 'Tasks', role: 'source', by: 'system', makes: 'task' },
    { id: 'lead', label: 'Lead agent', by: 'agent', workers: 1, takes: 60 },
    { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
    { id: 'person', label: 'Reviewer', by: 'person', workers: 1, takes: 300, hours: 'office' },
    { id: 'out', label: 'Done', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'lead' },
    { id: 'ask', from: 'lead', to: 'inbox', role: 'call', carries: 'approval' },
    { id: 'serve', from: 'inbox', to: 'person' },
    { id: 'b', from: 'lead', to: 'out' },
  ],
  scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 2 }], clock: { day: 4, hour: 17 } },
  time: 19 * 3600,
  still: [
    { at: 'lead', kind: 'work', count: 1 },
    { at: 'lead', kind: 'wait', count: 1 },
    { at: 'inbox', kind: 'wait', count: 1 },
  ],
  waits: ['lead', 'inbox'],
  holdsUp: ['person'],
})

/**
 * An ask that lets go: the factory of `askKeepsPlace` with a call that lets go of its place while it waits. At
 * Saturday noon both tasks are held at the lead agent for an answer, both asks stand in the inbox, and the lead
 * agent's place is free.
 */
export const askLetsGo = (): WaitCase => ({
  reason: 'Held for an answer (the call lets go)',
  shapes: [
    { id: 'src', label: 'Tasks', role: 'source', by: 'system', makes: 'task' },
    { id: 'lead', label: 'Lead agent', by: 'agent', workers: 1, takes: 60 },
    { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
    { id: 'person', label: 'Reviewer', by: 'person', workers: 1, takes: 300, hours: 'office' },
    { id: 'out', label: 'Done', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'lead' },
    { id: 'ask', from: 'lead', to: 'inbox', role: 'call', carries: 'approval', parks: true },
    { id: 'serve', from: 'inbox', to: 'person' },
    { id: 'b', from: 'lead', to: 'out' },
  ],
  scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 2 }], clock: { day: 4, hour: 17 } },
  time: 19 * 3600,
  still: [
    { at: 'lead', kind: 'hold', reason: 'answer', count: 2 },
    { at: 'inbox', kind: 'wait', count: 2 },
  ],
  waits: ['lead', 'inbox'],
  holdsUp: ['person'],
})

/**
 * Held for the other parts: two pull requests at once, each read in three lanes and joined. Tests takes 60 s,
 * Correctness 90 s, and Security review 600 s, one at a time. At 300 s the join holds two parts of each pull
 * request ("1 of 3" is still to come): the third part of the first is being worked on at Security review
 * (nothing is in its way but time), and the third part of the second stands in line there.
 */
export const waitForParts = (): WaitCase => ({
  reason: 'Held for the other parts',
  shapes: [
    { id: 'pr', label: 'Pull requests', role: 'source', by: 'system', makes: 'pull-request', sends: 'all' },
    { id: 'correctness', label: 'Correctness', by: 'agent', takes: 90 },
    { id: 'security', label: 'Security review', by: 'agent', workers: 1, takes: 600 },
    { id: 'tests', label: 'Tests', by: 'agent', takes: 60 },
    { id: 'join', label: 'Join', by: 'code', joins: true },
    { id: 'merge', label: 'Merge', by: 'system', takes: 5 },
  ],
  connectors: [
    { id: 'r1', from: 'pr', to: 'correctness' },
    { id: 'r2', from: 'pr', to: 'security' },
    { id: 'r3', from: 'pr', to: 'tests' },
    { id: 'r4', from: 'correctness', to: 'join' },
    { id: 'r5', from: 'security', to: 'join' },
    { id: 'r6', from: 'tests', to: 'join' },
    { id: 'r7', from: 'join', to: 'merge' },
  ],
  scenario: { starts: [{ at: { node: 'pr' }, when: 0, count: 2 }] },
  time: 300,
  still: [
    { at: 'join', kind: 'hold', reason: 'parts', count: 4 },
    { at: 'security', kind: 'work', count: 1 },
    { at: 'security', kind: 'wait', count: 1 },
  ],
  waits: ['join'],
  holdsUp: ['security'],
})

/**
 * Held for the rest of a batch: a packer passes four orders on as one. Three come at once and the fourth after
 * ten minutes. At 300 s the three are held there for the fourth: "3 of 4".
 */
export const waitForBatch = (): WaitCase => ({
  reason: 'Held for the rest of a batch',
  shapes: [
    { id: 'src', label: 'Orders', role: 'source', by: 'system', makes: 'task' },
    { id: 'pack', label: 'Packer', by: 'code', gathers: 4, takes: 10 },
    { id: 'out', label: 'Sent', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'pack' },
    { id: 'b', from: 'pack', to: 'out' },
  ],
  scenario: {
    starts: [
      { at: { node: 'src' }, when: 0, count: 3 },
      { at: { node: 'src' }, when: 600 },
    ],
  },
  time: 300,
  still: [{ at: 'pack', kind: 'hold', reason: 'batch', count: 3 }],
  waits: [],
  holdsUp: ['pack'],
})

/**
 * In line at a shape closed by a change: a gate that is always open as drawn is closed by the scenario from
 * 100 s to 1,000 s (a fault, a kill switch). Two jobs come at 200 s. At 500 s both stand in line at the gate,
 * which opens at 1,000 s.
 */
export const closedByChange = (): WaitCase => ({
  reason: 'In line, the shape closed by a change',
  shapes: [
    { id: 'src', label: 'Jobs', role: 'source', by: 'system', makes: 'task' },
    { id: 'gate', label: 'Gate', by: 'code', workers: 1, takes: 60 },
    { id: 'out', label: 'Done', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'gate' },
    { id: 'b', from: 'gate', to: 'out' },
  ],
  scenario: {
    starts: [
      { at: { node: 'src' }, when: 0 },
      { at: { node: 'src' }, when: 200, count: 2 },
    ],
    changes: [{ target: { node: 'gate' }, set: { hours: 'closed' }, from: 100, until: 1000 }],
  },
  time: 500,
  still: [{ at: 'gate', kind: 'wait', count: 2 }],
  waits: [],
  holdsUp: ['gate'],
})

/**
 * The budget is spent: an agent in the zone "Acme tenant" costs $2 a visit, and the shape Monthly budget, in
 * the same zone, lets the zone spend $5. Three tasks come at once and are done one after the other; the third
 * brings what was spent to $6, at 300 s. Two more come at 400 s and one at 600 s, and each ends at the agent,
 * over budget: nothing is held. At 450 s nothing stands still in the record; the agent is stopped (the source
 * and the end, outside the zone, are not), and the budget has turned two pieces of work away so far.
 */
export const budgetSpent = (): WaitCase => ({
  reason: 'The budget is spent',
  shapes: [
    { id: 'src', label: 'Tasks', role: 'source', by: 'system', makes: 'task', x: -400 },
    { id: 'tenant', label: 'Acme tenant', kind: 'zone', x: 0, z: 0, width: 300, depth: 300 },
    { id: 'purse', label: 'Monthly budget', role: 'none', by: 'system', budget: 5, x: 0, z: 100 },
    { id: 'agent', label: 'Mail agent', by: 'agent', workers: 1, takes: 100, cost: 2, x: 50, z: 0 },
    { id: 'out', label: 'Done', by: 'system', x: 1000 },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'agent' },
    { id: 'b', from: 'agent', to: 'out' },
  ],
  scenario: {
    starts: [
      { at: { node: 'src' }, when: 0, count: 3 },
      { at: { node: 'src' }, when: 400, count: 2 },
      { at: { node: 'src' }, when: 600 },
    ],
  },
  time: 450,
  still: [],
  waits: ['agent'],
  holdsUp: ['purse'],
})

/**
 * Held by a timer: a waiting place that keeps each piece of work ten minutes on purpose. Two files come at
 * once. At 300 s both are held there, until 600 s.
 */
export const heldByTimer = (): WaitCase => ({
  reason: 'Held by a timer',
  shapes: [
    { id: 'src', label: 'Files', role: 'source', by: 'system', makes: 'task' },
    { id: 'pause', label: 'Wait for documents', role: 'wait', by: 'system', takes: 600 },
    { id: 'desk', label: 'Desk', by: 'code', takes: 30 },
    { id: 'out', label: 'Done', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'pause' },
    { id: 'b', from: 'pause', to: 'desk' },
    { id: 'c', from: 'desk', to: 'out' },
  ],
  scenario: { starts: [{ at: { node: 'src' }, when: 0, count: 2 }] },
  time: 300,
  still: [{ at: 'pause', kind: 'hold', reason: 'timer', count: 2 }],
  waits: [],
  holdsUp: ['pause'],
})

/**
 * After a crash: a runner whose visit of 200 s always crashes and carries on where it was. One job: it crashes
 * half-way, at 100 s, and is held for its minute. At 130 s it is held there, until 160 s.
 */
export const afterCrash = (): WaitCase => ({
  reason: 'After a crash',
  shapes: [
    { id: 'src', label: 'Jobs', role: 'source', by: 'system', makes: 'task' },
    { id: 'runner', label: 'Runner', by: 'code', workers: 1, takes: 200, fails: 1, resumes: true },
    { id: 'out', label: 'Done', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'runner' },
    { id: 'b', from: 'runner', to: 'out' },
  ],
  scenario: { starts: [{ at: { node: 'src' }, when: 0 }] },
  time: 130,
  still: [{ at: 'runner', kind: 'hold', reason: 'crash', count: 1 }],
  waits: [],
  holdsUp: ['runner'],
})

/**
 * Two full shapes in a row: a ticket arrives every minute, like a clock, for two hours (121 in all: a stream
 * sends its lead and its first at once). The first shape takes 100 s for each, one at a time, and the second
 * 150 s. Both are at work all the time and a line grows in front of each: the longer one in front of the FIRST,
 * which sees everything that arrives (49 at the end, 24 at the second), while what gets done is set by the
 * second (47 of the 121 that arrive; the first finishes 72). At one hour in both hold work up at once.
 */
export const twoFullInARow = (): WaitCase => ({
  reason: 'In line, every place taken, at two shapes in a row',
  shapes: [
    { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 60 },
    { id: 'first', label: 'Coding agent', by: 'agent', workers: 1, takes: 100 },
    { id: 'second', label: 'Reviewer', by: 'person', workers: 1, takes: 150 },
    { id: 'out', label: 'Merged', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'first' },
    { id: 'b', from: 'first', to: 'second' },
    { id: 'c', from: 'second', to: 'out' },
  ],
  scenario: { load: 'stream', clock: { lasts: 2 * 3600 } },
  time: 3600,
  still: [
    { at: 'first', kind: 'work', count: 1 },
    { at: 'first', kind: 'wait', count: 25 },
    { at: 'second', kind: 'work', count: 1 },
    { at: 'second', kind: 'wait', count: 12 },
  ],
  waits: [],
  holdsUp: ['first', 'second'],
})

/**
 * Something that never comes: three pull requests at once, each read in two lanes and joined. Tests takes 60 s.
 * The scenario closes Audit for the whole run (a person who is away, with no day of return). At 60 s the join
 * holds the part of each that came through Tests, for the part that stands in line at Audit and never moves:
 * nothing can happen any more, and the run ends there, stalled. `time` is the end of the record.
 */
export const neverComes = (): WaitCase => ({
  reason: 'Something that never comes (the run stalled)',
  shapes: [
    { id: 'pr', label: 'Pull requests', role: 'source', by: 'system', makes: 'pull-request', sends: 'all' },
    { id: 'tests', label: 'Tests', by: 'agent', takes: 60 },
    { id: 'audit', label: 'Audit', by: 'person', workers: 1, takes: 300 },
    { id: 'join', label: 'Join', by: 'code', joins: true },
    { id: 'merge', label: 'Merge', by: 'system', takes: 5 },
  ],
  connectors: [
    { id: 'r1', from: 'pr', to: 'tests' },
    { id: 'r2', from: 'pr', to: 'audit' },
    { id: 'r3', from: 'tests', to: 'join' },
    { id: 'r4', from: 'audit', to: 'join' },
    { id: 'r5', from: 'join', to: 'merge' },
  ],
  scenario: { starts: [{ at: { node: 'pr' }, when: 0, count: 3 }], changes: [{ target: { node: 'audit' }, set: { hours: 'closed' } }] },
  time: 60,
  still: [
    { at: 'join', kind: 'hold', reason: 'parts', count: 3 },
    { at: 'audit', kind: 'wait', count: 3 },
  ],
  waits: ['join'],
  holdsUp: ['audit'],
})

/**
 * The fixtures of "What work waits for", a reason each, by name: every reader's test goes through them. One for
 * each row of T2.3's table; the machine and the ask have two each, and the last is the seat's "two full shapes
 * in a row".
 */
export const WAIT_CASES = {
  waitInLine,
  outsideHours,
  closedByChange,
  waitingPlace,
  waitForMachine,
  machineStarts,
  askLetsGo,
  askKeepsPlace,
  waitForParts,
  waitForBatch,
  heldByTimer,
  afterCrash,
  budgetSpent,
  neverComes,
  twoFullInARow,
} as const satisfies Record<string, () => WaitCase>
