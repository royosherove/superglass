// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lensReading, restorePlayback, runBeats, snapshotPlayback, useRun } from '../../../factory'
import { readFactory } from '../../../factory/engine/graph'
import { recordEnd } from '../../../factory/engine/measures'
import { readRun } from '../../../factory/engine/reader'
import { simulate } from '../../../factory/engine/simulate'
import { batchWithInbox, splitAndJoin } from '../../../factory/engine/testcases'
import { factoryDoc, scenario } from '../../../factory/engine/testkit'
import type { LensReading } from '../../../factory/lenses'
import { LOOK_ORDER, LOOKS } from '../../../factory/observe/looks'
import type { LookCallout, LookContext } from '../../../factory/observe/looks'
import { sayRow } from '../../../factory/observe/say'
import type { SayContext } from '../../../factory/observe/say'
import { rowAt, traceOf } from '../../../factory/observe/trace'
import type { Trace, TraceRow } from '../../../factory/observe/trace'
import { workOf } from '../../../factory/observe/work'
import { formatClock, formatSpan, outcomeWords } from '../../../factory/words'
import { outcomeTone } from '../../../model/factory'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { startShell } from '../../../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../../../store/typedLetters'
import { useUI } from '../../../store/uiStore'
import { registerCommands, shortcutLabel, unregisterCommands } from '../../../commands/registry'
import { factoryViewParts } from '../slots'
import './index'
import { caseInHand, lookContext, startReading, traceInHand } from './reading'
import { CALLOUTS_MOST, calloutsFor, captionFor, lastEnded, lensSinglesOut, LINE_FITS, litFor, movingPlayhead, placeOnStage, rowCallout, sameLit, startStageLink } from './stageLink'
import { observeStart } from './start'
import { useObserve } from './store'
import { afterThePointer } from './testkit'

/*
 * What the Observe view asks the stage to show (stageLink.ts): its pure parts on rows written by hand and on a
 * run of the real engine, then the link itself on the real stores; and how the view opens and closes (index.ts).
 */

vi.setConfig({ testTimeout: 60_000 })

/**
 * What the lens of the open view reads, where a test says so: `undefined` leaves the answer to the lenses
 * themselves (src/factory/lenses), as everywhere else in this file.
 */
const lens = vi.hoisted(() => ({ reads: undefined as LensReading | null | undefined }))
vi.mock('../../../factory/lenses', async (original) => {
  const real = await original<typeof import('../../../factory/lenses')>()
  const readLens: typeof real.readLens = (...asked) => (lens.reads !== undefined ? lens.reads : real.readLens(...asked))
  return { ...real, readLens }
})

/**
 * A small factory: tickets; a planner with a diagram inside (think, then write, and Think reads a memory that
 * is in there); a coding agent that calls a model and writes to a memory; CI, which always fails, with nothing
 * to take the failed on.
 */
function plant(): ArchDocument {
  const made = factoryDoc(
    [
      { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
      { id: 'planner', label: 'Planner', by: 'agent', workers: 2, inside: 'plan' },
      { id: 'coder', label: 'Coding agent', by: 'agent', workers: 2, takes: 300, varies: 0, cost: 0.5, tokens: 2000 },
      { id: 'model', label: 'Model', by: 'system', takes: 5, varies: 0, cost: 0.02, tokens: 500 },
      { id: 'memory', label: 'Memory', by: 'system', takes: 1, varies: 0 },
      { id: 'ci', label: 'CI', by: 'code', workers: 4, takes: 120, varies: 0, outcomes: { failed: 1 } },
      { id: 'prod', label: 'Production', by: 'system' },
      { id: 'spare', label: 'Spare', by: 'system' },
    ],
    [
      { id: 'e1', from: 'src', to: 'planner' },
      { id: 'e2', from: 'planner', to: 'coder' },
      { id: 'e3', from: 'coder', to: 'model', role: 'call', times: 2, carries: 'model-call' },
      { id: 'e4', from: 'coder', to: 'memory', role: 'call', carries: 'memory' },
      { id: 'e5', from: 'coder', to: 'ci' },
      { id: 'e6', from: 'ci', to: 'prod', on: 'passed' },
      { id: 'e7', from: 'prod', to: 'spare' },
    ],
    {
      plan: {
        shapes: [
          { id: 'think', label: 'Think', by: 'agent', takes: 30, varies: 0, cost: 0.1, tokens: 400 },
          { id: 'notes', label: 'Notes', by: 'system', takes: 1, varies: 0 },
          { id: 'write', label: 'Write', by: 'agent', takes: 30, varies: 0 },
        ],
        connectors: [
          { id: 'i1', from: 'think', to: 'write' },
          { id: 'i2', from: 'think', to: 'notes', role: 'call', carries: 'context' },
        ],
      },
    },
  )
  // The two memories are stores as the lenses and the looks tell one (2.7): shapes of the family Context.
  made.nodes.memory.concept = 'long-term-memory'
  const notes = made.diagrams?.plan.nodes.notes
  if (notes) notes.concept = 'short-term-memory'
  return made
}

/* -------------------------------------------------- the diagram on the stage */

describe('where a shape of a run is in the diagram on the stage', () => {
  it('is itself in the main diagram', () => {
    expect(placeOnStage('ci', '')).toEqual({ id: 'ci', inside: false })
  })

  it('is the closed shape it is inside, however deep', () => {
    expect(placeOnStage('planner/think', '')).toEqual({ id: 'planner', inside: true })
    expect(placeOnStage('planner/think/deep', '')).toEqual({ id: 'planner', inside: true })
  })

  it('is itself once that shape’s diagram is the one on the stage, and what is outside it is not there', () => {
    expect(placeOnStage('planner/think', 'planner')).toEqual({ id: 'think', inside: false })
    expect(placeOnStage('planner/think/deep', 'planner')).toEqual({ id: 'think', inside: true })
    expect(placeOnStage('ci', 'planner')).toBeNull()
    expect(placeOnStage('planner', 'planner')).toBeNull()
    // Another shape whose id begins the same way is another shape.
    expect(placeOnStage('planner2/think', 'planner')).toBeNull()
  })
})

/* ----------------------------------------------------------- a run of the engine */

const doc = plant()
const graph = readFactory(doc)
const run = simulate(graph, scenario({ load: 'one' }))
const reader = readRun(run, graph)
const work = workOf(run, graph, doc)
const caseId = work[0].case
const trace = traceOf(run, graph, reader, caseId)
const context = (over: Partial<LookContext> = {}): LookContext => ({ doc, run, graph, reader, work, trace, until: run.ended, ...over })
const say: SayContext = { doc, run, graph, workName: (id) => work.find((row) => row.case === id)?.name ?? 'A piece of work' }
const sorted = (ids: readonly string[]) => [...ids].sort()

describe('what is lit', () => {
  it('nothing is singled out with all work in hand and Everything looked at, or with no run', () => {
    expect(litFor('all', context({ trace: null }), null, '')).toBeNull()
    expect(litFor('all', null, caseId, '')).toBeNull()
  })

  it('the piece of work in hand lights every connector it travelled, the shapes at their ends and the shapes of its other spans', () => {
    const lit = litFor('all', context(), caseId, '')
    // It went from Tickets through the planner to the coding agent, which called the model and the memory, and
    // on to CI, where it failed: nothing takes it on to Production.
    expect(sorted(lit?.nodes ?? [])).toEqual(['ci', 'coder', 'memory', 'model', 'planner', 'src'])
    expect(sorted(lit?.edges ?? [])).toEqual(['e1', 'e2', 'e3', 'e4', 'e5'])
  })

  it('a shape inside a closed shape lights that shape; with its diagram on the stage, the path inside is lit', () => {
    const outside = litFor('all', context(), caseId, '')
    expect(outside?.nodes).toContain('planner')
    expect(outside?.nodes).not.toContain('think')
    const inside = litFor('all', context(), caseId, 'planner')
    expect(sorted(inside?.nodes ?? [])).toEqual(['notes', 'think', 'write'])
    expect(sorted(inside?.edges ?? [])).toEqual(['i1', 'i2'])
  })

  it('a look other than Everything lights what that look says, in the diagram on the stage', () => {
    for (const look of LOOK_ORDER) {
      if (look === 'all') continue
      for (const scope of ['', 'planner']) {
        const asked = LOOKS[look].lights(context())
        const lit = litFor(look, context(), caseId, scope)
        if (asked === null) {
          // The look leaves the light to the piece of work in hand.
          expect(sameLit(lit, litFor('all', context(), caseId, scope)), `${look} in ${scope}`).toBe(true)
          continue
        }
        const nodes = new Set<string>()
        const edges = new Set<string>()
        for (const id of asked.stations) {
          const at = placeOnStage(id, scope)
          if (at) nodes.add(at.id)
        }
        for (const id of asked.links) {
          const at = placeOnStage(id, scope)
          if (at) (at.inside ? nodes : edges).add(at.id)
        }
        expect(sameLit(lit, { nodes: [...nodes], edges: [...edges] }), `${look} in ${scope}`).toBe(true)
      }
    }
  })

  it('a look lights for all work when no piece of work is in hand', () => {
    const look = LOOK_ORDER.find((id) => id !== 'all' && LOOKS[id].lights(context({ trace: null })) !== null)
    if (!look) return
    expect(litFor(look, context({ trace: null }), null, '')).not.toBeNull()
  })

  it('tells the same light from another', () => {
    expect(sameLit(null, null)).toBe(true)
    expect(sameLit(null, { nodes: [], edges: [] })).toBe(false)
    expect(sameLit({ nodes: ['a', 'b'], edges: ['e'] }, { nodes: ['b', 'a'], edges: ['e'] })).toBe(true)
    expect(sameLit({ nodes: ['a', 'b'], edges: ['e'] }, { nodes: ['a', 'c'], edges: ['e'] })).toBe(false)
    expect(sameLit({ nodes: ['a'], edges: ['e'] }, { nodes: ['a'], edges: [] })).toBe(false)
  })

  it('a lens singles shapes out when it has found something and steps the rest back, or has one of its groups lit alone', () => {
    const group = (id: string, nodes: string[], edges: string[] = []) => ({ id, name: id, color: null, nodes, edges, count: nodes.length + edges.length })
    const read = (focus: boolean, groups: LensReading['groups']): LensReading => ({ lens: 'memory', groups, focus, says: [], found: [] })
    // A lens that only prints on the shapes reads nothing.
    expect(lensSinglesOut(null, null)).toBe(false)
    expect(lensSinglesOut(null, ['stores'])).toBe(false)
    // One that steps shapes back does, with all of its groups lit or one alone.
    const memory = read(true, [group('stores', ['memory']), group('readers', [], ['e4'])])
    expect(lensSinglesOut(memory, null)).toBe(true)
    expect(lensSinglesOut(memory, ['stores'])).toBe(true)
    // But not where it finds nothing in this drawing: nothing steps back then (the legend says why).
    expect(lensSinglesOut(read(true, [group('stores', []), group('readers', [])]), null)).toBe(false)
    expect(lensSinglesOut(read(true, []), null)).toBe(false)
    expect(lensSinglesOut(read(true, [group('stores', [])]), ['stores'])).toBe(false)
    // One that lights everything does only while the legend has one of its groups lit alone.
    const by = read(false, [group('agent', ['coder']), group('code', ['ci']), group('person', [])])
    expect(lensSinglesOut(by, null)).toBe(false)
    expect(lensSinglesOut(by, ['agent'])).toBe(true)
    expect(lensSinglesOut(by, ['agent', 'code'])).toBe(true)
    // Also a group that holds nothing here: the stage steps everything back for it, and the view does not light over that.
    expect(lensSinglesOut(by, ['person'])).toBe(true)
    // Groups of another lens light nothing of this one.
    expect(lensSinglesOut(by, ['stores'])).toBe(false)
    expect(lensSinglesOut(by, [])).toBe(false)
  })
})

/* ------------------------------------------------------------------ the callouts */

const row = (over: Partial<TraceRow>): TraceRow => ({
  id: 'v0:ci:1',
  type: 'visit',
  parent: 'c0',
  children: [],
  depth: 1,
  case: 0,
  item: 0,
  station: 'ci',
  cameBy: null,
  lap: 1,
  call: false,
  kind: 'pull-request',
  title: 'CI pipeline',
  name: 'execute_step CI pipeline',
  start: 0,
  end: 0,
  segments: [],
  waited: 0,
  held: 0,
  worked: 0,
  outcome: 'done',
  cost: 0,
  tokens: 0,
  costAll: 0,
  tokensAll: 0,
  recorded: false,
  spans: [],
  ...over,
})

/** A trace of these rows: each is under the row its `parent` names, in the order given. */
function traceWith(rows: TraceRow[]): Trace {
  const root = row({ id: 'c0', type: 'work', parent: null, station: null, title: 'Pull request 27', depth: 0 })
  const all = [root, ...rows.map((one) => ({ ...one, children: [] as string[] }))]
  const byId = new Map(all.map((one) => [one.id, one]))
  for (const one of all) if (one.parent !== null) byId.get(one.parent)?.children.push(one.id)
  return { root: 'c0', rows: byId }
}

describe('what the callout of a picked row says', () => {
  it('a visit: its name, "took, how it ended", then what it cost and what is under it', () => {
    const made = traceWith([
      row({ id: 'd0:chief:1', type: 'inside', station: 'chief', title: 'Chief of staff', start: 0, end: 120, costAll: 0.21, tokensAll: 16_000 }),
      row({ id: 'v0:chief/loop:1', parent: 'd0:chief:1', station: 'chief/loop', title: 'Agent loop', depth: 2 }),
      row({ id: 'v1:chief/memory:1', parent: 'v0:chief/loop:1', station: 'chief/memory', title: 'Long-term memory', depth: 3, call: true, kind: 'context' }),
    ])
    const chief = made.rows.get('d0:chief:1') as TraceRow
    expect(rowCallout(chief, made, doc)).toEqual({
      station: 'chief',
      title: 'Chief of staff',
      // Tokens as the tab and the dock count them: "16k".
      lines: ['2 min, done', '$0.21, 16k tokens, 2 rows inside'],
      tone: 'good',
    })
  })

  it('a visit that cost nothing and has nothing under it is one line', () => {
    const made = traceWith([row({ id: 'v0:pr:1', station: 'pr', title: 'Pull request', start: 0, end: 0 })])
    expect(rowCallout(made.rows.get('v0:pr:1') as TraceRow, made, doc)?.lines).toEqual(['0 s, done'])
  })

  it('a visit that ended badly says where the work went on to, or that it ended there, in the outcome’s tone', () => {
    const made = traceWith([
      row({ id: 'v0:ci:1', start: 0, end: 540, outcome: 'failed', costAll: 0.4 }),
      row({ id: 'v0:coder:2', station: 'coder', title: 'Coding agent', lap: 2, start: 540, end: 900 }),
      row({ id: 'v0:ci:2', lap: 2, start: 900, end: 1200, outcome: 'failed' }),
    ])
    expect(rowCallout(made.rows.get('v0:ci:1') as TraceRow, made, doc)).toEqual({
      station: 'ci',
      title: 'CI pipeline',
      lines: ['9 min, failed', 'Back to Coding agent'],
      tone: 'bad',
    })
    expect(rowCallout(made.rows.get('v0:ci:2') as TraceRow, made, doc)?.lines).toEqual(['5 min, failed', 'The work ended here'])
    // A lap that went well says which lap it was.
    expect(rowCallout(made.rows.get('v0:coder:2') as TraceRow, made, doc)?.lines).toEqual(['6 min, done', 'Lap 2'])
  })

  it('a visit that ended badly and went nowhere says why not: nothing takes that outcome on, or the work ended for a reason of its own', () => {
    // The small factory: nothing leaves CI for failed (its one connector asks for passed).
    const made = traceWith([row({ id: 'v0:ci:1', start: 0, end: 540, outcome: 'failed' })])
    expect(rowCallout(made.rows.get('v0:ci:1') as TraceRow, made, doc, graph)?.lines).toEqual(['9 min, failed', 'Nothing takes failed work on'])
    // An outcome with a word of its own is said with it.
    const late = traceWith([row({ id: 'v0:ci:1', start: 0, end: 540, outcome: 'timedOut' })])
    expect(rowCallout(late.rows.get('v0:ci:1') as TraceRow, late, doc, graph)?.lines).toEqual(['9 min, timed out', 'Nothing takes timed out work on'])
    // A connector does take failed work on from here, and still the work went no further (its laps ran out): it ended here.
    const loops = readFactory(
      factoryDoc(
        [
          { id: 'coder', label: 'Coding agent', by: 'agent' },
          { id: 'ci', label: 'CI', by: 'code', outcomes: { failed: 1 } },
        ],
        [
          { id: 'on', from: 'coder', to: 'ci' },
          { id: 'back', from: 'ci', to: 'coder', on: 'failed' },
        ],
      ),
    )
    const round = traceWith([
      row({ id: 'v0:ci:2', lap: 2, start: 0, end: 300, outcome: 'failed' }),
      row({ id: 'v0:coder:3', station: 'coder', title: 'Coding agent', lap: 3, start: 300, end: 600 }),
      row({ id: 'v0:ci:3', lap: 3, start: 600, end: 900, outcome: 'failed' }),
    ])
    expect(rowCallout(round.rows.get('v0:ci:2') as TraceRow, round, doc, loops)?.lines).toEqual(['5 min, failed', 'Back to Coding agent'])
    expect(rowCallout(round.rows.get('v0:ci:3') as TraceRow, round, doc, loops)?.lines).toEqual(['5 min, failed', 'The work ended here'])
    // Without the graph nothing can be said of the connectors.
    expect(rowCallout(made.rows.get('v0:ci:1') as TraceRow, made, doc)?.lines).toEqual(['9 min, failed', 'The work ended here'])
  })

  it('a visit inside a shape that ended with it says where the work went from that shape', () => {
    const inside = (after: TraceRow[], door: Partial<TraceRow> = {}) =>
      traceWith([
        row({ id: 'd0:planner:1', type: 'inside', station: 'planner', title: 'Planner', start: 0, end: 90, outcome: 'failed', ...door }),
        row({ id: 'v0:planner/think:1', parent: 'd0:planner:1', station: 'planner/think', title: 'Think', depth: 2, start: 0, end: 90, outcome: 'failed' }),
        ...after,
      ])
    // The planner ended failed in the same moment, and the work went on from it.
    const went = inside([row({ id: 'v0:coder:1', station: 'coder', title: 'Coding agent', start: 90, end: 400 })])
    expect(rowCallout(went.rows.get('v0:planner/think:1') as TraceRow, went, doc, graph)?.lines).toEqual(['1.5 min, failed', 'On to Coding agent'])
    // Nothing follows, and nothing leaves Planner for failed either.
    const stopped = inside([])
    expect(rowCallout(stopped.rows.get('v0:planner/think:1') as TraceRow, stopped, doc, graph)?.lines).toEqual(['1.5 min, failed', 'Nothing takes failed work on'])
    // The shape it is inside ended some other way: the work left it, and that is all that is said here.
    const caught = inside([], { outcome: 'done' })
    expect(rowCallout(caught.rows.get('v0:planner/think:1') as TraceRow, caught, doc, graph)?.lines).toEqual(['1.5 min, failed', 'Out of Planner'])
    // A visit inside that ended before the shape did went nowhere inside it.
    const early = inside([], { end: 200 })
    expect(rowCallout(early.rows.get('v0:planner/think:1') as TraceRow, early, doc, graph)?.lines).toEqual(['1.5 min, failed', 'Nothing takes failed work on'])
  })

  it('keeps each line to what stands on one line of a callout: a fact too many is left to the tab', () => {
    const made = traceWith([
      row({ id: 'd0:coder:3', type: 'inside', station: 'coder', title: 'Coding agent', lap: 3, start: 0, end: 210, costAll: 12.42, tokensAll: 1_200_000 }),
      ...Array.from({ length: 128 }, (_, k) => row({ id: `v${k}:coder/x:1`, parent: 'd0:coder:3', station: 'coder/x', title: 'Step', depth: 2 })),
      row({ id: 'v0:loop:1', station: 'loop', title: 'Infrastructure review agent', start: 0, end: 60 }),
      row({ id: 'v1:model:1', parent: 'v0:loop:1', station: 'model', title: 'Model', depth: 2, call: true, kind: 'model-call', start: 0, end: 20, costAll: 0.03, tokensAll: 4000 }),
      row({ id: 'u9', type: 'uses', parent: 'v0:loop:1', station: 'computer', title: 'Cloud computer', depth: 2, start: 0, end: 60, outcome: undefined, costAll: 0.13 }),
      row({ id: 'v0:short:1', station: 'short', title: 'Agent loop', start: 60, end: 120 }),
      row({ id: 'v1:model:2', parent: 'v0:short:1', station: 'model', title: 'Model', depth: 2, call: true, kind: 'model-call', start: 60, end: 80, costAll: 0.03, tokensAll: 4000 }),
    ])
    // "Lap 3, $12.42, 1.2M tokens, 128 rows inside" is longer than a line: the last fact gives way.
    expect(rowCallout(made.rows.get('d0:coder:3') as TraceRow, made, doc)?.lines).toEqual(['3.5 min, done', 'Lap 3, $12.42, 1.2M tokens'])
    // "20 s, a model call by Infrastructure review agent" is longer than a line: who made it leads the second.
    expect(rowCallout(made.rows.get('v1:model:1') as TraceRow, made, doc)?.lines).toEqual(['20 s, a model call', 'By Infrastructure review agent, $0.03'])
    expect(rowCallout(made.rows.get('u9') as TraceRow, made, doc)?.lines).toEqual(['In use for 1 min', 'By Infrastructure review agent, $0.13'])
    // What fits stays as the design words it.
    expect(rowCallout(made.rows.get('v1:model:2') as TraceRow, made, doc)?.lines).toEqual(['20 s, a model call by Agent loop', '$0.03, 4k tokens'])
    for (const one of made.rows.values()) for (const line of rowCallout(one, made, doc)?.lines ?? []) expect(line.length).toBeLessThanOrEqual(LINE_FITS)
  })

  it('a call that ended well says what it was and who made it; one that ended badly says how it ended first', () => {
    const made = traceWith([
      row({ id: 'v0:loop:1', station: 'loop', title: 'Agent loop', start: 0, end: 60 }),
      row({ id: 'v1:memory:1', parent: 'v0:loop:1', station: 'memory', title: 'Long-term memory', depth: 2, call: true, kind: 'memory', start: 35, end: 35.5 }),
      row({ id: 'v2:tool:1', parent: 'v0:loop:1', station: 'tool', title: 'Search', depth: 2, call: true, kind: 'tool-call', start: 40, end: 48, outcome: 'failed' }),
    ])
    expect(rowCallout(made.rows.get('v1:memory:1') as TraceRow, made, doc)).toEqual({
      station: 'memory',
      title: 'Long-term memory',
      lines: ['0.5 s, a memory write by Agent loop'],
      tone: 'good',
    })
    expect(rowCallout(made.rows.get('v2:tool:1') as TraceRow, made, doc)).toEqual({
      station: 'tool',
      title: 'Search',
      lines: ['8 s, failed', 'A tool call by Agent loop'],
      tone: 'bad',
    })
  })

  it('a fold says how many calls it stands for, how they ended and what they cost in all', () => {
    const made = traceWith([
      row({ id: 'v0:coder:1', station: 'coder', title: 'Coding agent', start: 0, end: 900 }),
      row({
        id: 'f0:gateway',
        type: 'fold',
        parent: 'v0:coder:1',
        station: 'gateway',
        title: 'LLM gateway',
        depth: 2,
        call: true,
        kind: 'model-call',
        start: 10,
        end: 790,
        outcome: undefined,
        count: 8,
        outcomes: { done: 7, failed: 1 },
        costAll: 0.24,
      }),
    ])
    expect(rowCallout(made.rows.get('f0:gateway') as TraceRow, made, doc)).toEqual({
      station: 'gateway',
      title: 'LLM gateway ×8',
      lines: ['13 min in all, 7 done, 1 failed', '$0.24'],
      tone: 'bad',
    })
  })

  it('a unit in use says for how long and by whom; a visit under way when the run stopped says so', () => {
    const made = traceWith([
      row({ id: 'v0:coder:1', station: 'coder', title: 'Coding agent', start: 0, end: 960, outcome: undefined }),
      row({ id: 'u7', type: 'uses', parent: 'v0:coder:1', station: 'computer', title: 'Cloud computer', depth: 2, start: 0, end: 960, outcome: undefined, costAll: 0.13 }),
    ])
    expect(rowCallout(made.rows.get('u7') as TraceRow, made, doc)?.lines).toEqual(['In use for 16 min by Coding agent', '$0.13'])
    expect(rowCallout(made.rows.get('v0:coder:1') as TraceRow, made, doc)).toMatchObject({
      lines: ['16 min, not ended when the run stopped', '1 row under it'],
      tone: 'plain',
    })
  })

  it('an ask that stood in an inbox says the answer it got; only a row that is under way where the record ends is said to be open (on the engine’s fixture with an inbox)', () => {
    // "A batch with a call into an inbox": a step asks an inbox that a reviewer serves, for a working day. An ask
    // stands in line there, and ends as the answer it got (in `traceOf`).
    const spec = batchWithInbox()
    const inboxDoc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
    const inboxGraph = readFactory(inboxDoc)
    const day = simulate(inboxGraph, scenario({ load: 'stream', clock: { lasts: 86_400 } }))
    const read = readRun(day, inboxGraph)
    const end = recordEnd(day)
    const asks: Array<{ row: TraceRow; of: Trace }> = []
    for (const one of read.cases()) {
      const of = traceOf(day, inboxGraph, read, one.case, { fold: false })
      for (const each of of.rows.values()) if (each.station === 'inbox' && each.call) asks.push({ row: each, of })
    }
    const answered = asks.filter((ask) => day.items[ask.row.item].ended !== null)
    const waiting = asks.filter((ask) => ask.row.outcome === undefined && day.items[ask.row.item].ended === null && ask.row.end >= end)
    expect(answered.length).toBeGreaterThan(3)
    expect(waiting.length).toBeGreaterThan(0)
    expect(answered.some((ask) => ask.row.outcome === 'approved')).toBe(true)
    for (const ask of answered) {
      const outcome = ask.row.outcome as string
      expect(['approved', 'rejected']).toContain(outcome)
      const said = rowCallout(ask.row, ask.of, inboxDoc, inboxGraph, day)
      // How long, and the answer; then what it was and who asked.
      expect(said?.lines[0]).toBe(`${formatSpan(ask.row.end - ask.row.start)}, ${outcomeWords(outcome)}`)
      expect(said?.lines[1]).toBe('An approval request by Explain the exceptions')
      expect(said?.lines.join(' ')).not.toContain('not ended')
      expect(said?.tone).toBe(outcomeTone(outcome))
    }
    for (const ask of waiting) {
      expect(rowCallout(ask.row, ask.of, inboxDoc, inboxGraph, day)?.lines[0]).toBe(`${formatSpan(ask.row.end - ask.row.start)}, not ended when the run stopped`)
      // With no record to ask, a row that says neither an outcome nor that it joined other work is taken to be open too.
      expect(rowCallout(ask.row, ask.of, inboxDoc, inboxGraph)?.lines[0]).toContain('not ended when the run stopped')
    }
  })

  it('a part of a split that waited for the others and became one with them says so, and is not said to be open (on the engine’s fixture)', () => {
    // "A split and a join": a pull request read in three lanes at once and joined. A part that comes to the join
    // is held there for the others and has no outcome of its own: it ended when they were one again.
    const spec = splitAndJoin()
    const joinDoc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
    const joinGraph = readFactory(joinDoc)
    const hours = simulate(joinGraph, scenario({ load: 'stream', clock: { lasts: 4 * 3600 } }))
    const read = readRun(hours, joinGraph)
    const held: Array<{ row: TraceRow; of: Trace }> = []
    for (const one of read.cases()) {
      const of = traceOf(hours, joinGraph, read, one.case, { fold: false })
      for (const each of of.rows.values()) {
        if (each.type === 'visit' && !each.call && each.station !== null && each.joined === true) held.push({ row: each, of })
      }
    }
    expect(held.length).toBeGreaterThan(3)
    for (const part of held) {
      expect(part.row.outcome).toBeUndefined()
      const said = rowCallout(part.row, part.of, joinDoc, joinGraph, hours)
      expect(said?.lines[0]).toBe(`${formatSpan(part.row.end - part.row.start)}, joined the others`)
      expect(said?.tone).toBe('plain')
      // The row says so itself: the plate needs no record to know it.
      expect(rowCallout(part.row, part.of, joinDoc, joinGraph)?.lines[0]).toBe(said?.lines[0])
    }
  })

  it('a row that no shape stands for has no callout', () => {
    const made = traceWith([])
    expect(rowCallout(made.rows.get('c0') as TraceRow, made, doc)).toBeNull()
  })

  it('on a real trace every row at a shape has one, with its shape, a title and one or two lines', () => {
    let rows = 0
    for (const one of trace.rows.values()) {
      const said = rowCallout(one, trace, doc)
      if (one.station === null) {
        expect(said).toBeNull()
        continue
      }
      rows++
      expect(said?.station).toBe(one.station)
      expect(said?.title.startsWith(one.title)).toBe(true)
      expect(said?.lines.length === 1 || said?.lines.length === 2).toBe(true)
      expect(said?.lines.every((line) => line.trim() !== '')).toBe(true)
    }
    expect(rows).toBeGreaterThan(5)
  })
})

describe('the callouts on the stage', () => {
  const said = (station: string, title = station, lines: string[] = ['1 read, 1 write']): LookCallout => ({ station, title, lines, tone: 'plain' })

  it('the picked row’s stands on its shape: a title, and its two lines as one text with a line break between them', () => {
    const [callout] = calloutsFor({ scope: '', picked: { station: 'ci', title: 'CI pipeline', lines: ['9 min, failed', 'The work ended here'], tone: 'bad' }, finding: null, look: [] })
    expect(callout).toEqual({ id: 'observe:row', at: { node: 'ci' }, title: 'CI pipeline', text: '9 min, failed\nThe work ended here', tone: 'bad' })
    // A full stop at the end of a line is not carried onto the plate, and one line stays one line.
    const [tidy] = calloutsFor({ scope: '', picked: { station: 'ci', title: 'CI pipeline', lines: ['9 min, failed. ', ' Nothing takes failed work on.'], tone: 'bad' }, finding: null, look: [] })
    expect(tidy.text).toBe('9 min, failed\nNothing takes failed work on')
    const [one] = calloutsFor({ scope: '', picked: { station: 'ci', title: 'CI pipeline', lines: ['0 s, done', ' '], tone: 'good' }, finding: null, look: [] })
    expect(one.text).toBe('0 s, done')
  })

  it('on a shape inside a closed shape it stands on that shape and begins "Inside:"; with that diagram open, on the shape itself', () => {
    const picked = said('chief/memory', 'Long-term memory', ['0.39 s, a memory write by Agent loop'])
    expect(calloutsFor({ scope: '', picked, finding: null, look: [] })).toEqual([
      { id: 'observe:row', at: { node: 'chief' }, title: 'Inside: Long-term memory', text: '0.39 s, a memory write by Agent loop', tone: 'plain' },
    ])
    expect(calloutsFor({ scope: 'chief', picked, finding: null, look: [] })).toEqual([
      { id: 'observe:row', at: { node: 'memory' }, title: 'Long-term memory', text: '0.39 s, a memory write by Agent loop', tone: 'plain' },
    ])
  })

  it('one whose shape is not in the diagram on the stage is left out', () => {
    expect(calloutsFor({ scope: 'chief', picked: said('ci'), finding: said('prod'), look: [said('chief/memory'), said('coder/memory')] }).map((one) => one.at)).toEqual([
      { node: 'memory' },
    ])
  })

  it('then the one of a finding in force, then the look’s, each with an id of its own', () => {
    const callouts = calloutsFor({
      scope: '',
      picked: said('ci', 'CI pipeline'),
      finding: { station: 'ci', title: 'CI pipeline', lines: ['7 of 39 failed', 'Nothing takes them on'], tone: 'bad' },
      look: [said('short'), said('long'), said('agent/long', 'Long-term memory')],
    })
    expect(callouts.map((one) => one.id)).toEqual(['observe:row', 'observe:finding', 'observe:look:short', 'observe:look:long', 'observe:look:agent/long'])
    expect(callouts[1]).toMatchObject({ at: { node: 'ci' }, title: 'CI pipeline', text: '7 of 39 failed\nNothing takes them on', tone: 'bad' })
    expect(callouts[4]).toMatchObject({ at: { node: 'agent' }, title: 'Inside: Long-term memory' })
    expect(new Set(callouts.map((one) => one.id)).size).toBe(callouts.length)
  })

  it('is never more than nine: the picked row’s, the finding’s, and as many of the look’s as there is room for', () => {
    const look = Array.from({ length: 12 }, (_, index) => said(`store${index}`))
    expect(CALLOUTS_MOST).toBe(9)
    expect(calloutsFor({ scope: '', picked: null, finding: null, look })).toHaveLength(8)
    expect(calloutsFor({ scope: '', picked: said('ci'), finding: null, look })).toHaveLength(9)
    const full = calloutsFor({ scope: '', picked: said('ci'), finding: said('prod'), look })
    expect(full).toHaveLength(9)
    expect(full.slice(0, 2).map((one) => one.id)).toEqual(['observe:row', 'observe:finding'])
  })

  it('a look’s callouts count up with the playhead on a real run', () => {
    for (const look of LOOK_ORDER) {
      if (look === 'all') continue
      const early = calloutsFor({ scope: '', picked: null, finding: null, look: LOOKS[look].callouts(context({ until: 0 })) })
      const late = calloutsFor({ scope: '', picked: null, finding: null, look: LOOKS[look].callouts(context()) })
      expect(late.length, look).toBeGreaterThanOrEqual(early.length)
      expect(late.length, look).toBeLessThanOrEqual(8)
      for (const one of late) expect('node' in one.at && doc.nodes[one.at.node] !== undefined, `${look}: ${one.id}`).toBe(true)
    }
  })
})

/* -------------------------------------------------------------------- the caption */

describe('the caption', () => {
  it('for the piece of work in hand: the clock, and the row the playhead is in, as it stands at that moment', () => {
    const coder = [...trace.rows.values()].find((one) => one.station === 'coder' && !one.call) as TraceRow
    const time = coder.start + 60
    const at = rowAt(trace, time) as TraceRow
    expect(captionFor({ run, time, trace, say })).toBe(`${formatClock(run, time)}. ${sayRow(at, { ...say, trace }, time)}`)
    expect(captionFor({ run, time, trace, say })?.startsWith('Mon 09:')).toBe(true)
  })

  it('for the piece of work in hand after it has ended: what became of it', () => {
    const text = captionFor({ run, time: run.ended + 3600, trace, say })
    const root = trace.rows.get(trace.root) as TraceRow
    expect(text).toBe(`${formatClock(run, run.ended + 3600)}. ${sayRow(root, { ...say, trace }, run.ended + 3600)}`)
  })

  it('for all work: the last visit that ended', () => {
    const ci = run.spans.find((span) => span.at === 'ci' && span.kind === 'work' && span.outcome !== undefined)
    if (!ci) throw new Error('the run has no visit to CI')
    expect(lastEnded(run, ci.end)).toMatchObject({ case: caseId, station: 'ci', outcome: 'failed', time: ci.end })
    expect(captionFor({ run, time: ci.end, trace: null, say })).toBe(`${formatClock(run, ci.end)}. ${work[0].name} failed at CI.`)
    // Just before, the last visit that had ended was another one.
    expect(lastEnded(run, ci.end - 1)?.station).not.toBe('ci')
  })

  it('for all work: a call that ended is not a visit of the work itself, and before anything ended there is nothing to say', () => {
    const calls = new Set(run.items.filter((item) => item.call).map((item) => item.id))
    const firstEnd = Math.min(...run.spans.filter((span) => span.kind === 'work' && span.outcome !== undefined && span.via === undefined && !calls.has(span.item)).map((span) => span.end))
    expect(lastEnded(run, firstEnd - 0.001)).toBeNull()
    expect(captionFor({ run, time: firstEnd - 0.001, trace: null, say })).toBeNull()
    for (let time = 0; time <= run.ended; time += run.ended / 50) {
      const ended = lastEnded(run, time)
      if (ended) expect(graph.stations.get(ended.station)?.id).not.toBe('model')
    }
  })

  it('for all work: what ended inside a closed shape is said as the end of the stay in that shape, never by the name of a shape that is not on the stage', () => {
    // Think and Write are inside Planner, which is closed while the main diagram is on the stage.
    const write = run.spans.find((span) => span.at === 'planner/write' && span.kind === 'work' && span.outcome !== undefined)
    const stay = run.spans.find((span) => span.at === 'planner' && span.kind === 'work' && span.outcome !== undefined)
    if (!write || !stay) throw new Error('the run has no stay in Planner')
    for (let time = 0; time <= run.ended; time += run.ended / 200) {
      const ended = lastEnded(run, time)
      if (ended) expect(ended.station).not.toContain('/')
    }
    expect(lastEnded(run, stay.end)).toMatchObject({ case: caseId, station: 'planner', outcome: stay.outcome, time: stay.end })
    expect(captionFor({ run, time: stay.end, trace: null, say })).toBe(`${formatClock(run, stay.end)}. ${work[0].name} done at Planner.`)
    // The diagram on the stage when none is said is the main one.
    expect(lastEnded(run, stay.end, '')).toEqual(lastEnded(run, stay.end))
  })

  it('for all work: with the diagram inside a shape on the stage, the visits inside it are said, and those outside it are not', () => {
    const think = run.spans.find((span) => span.at === 'planner/think' && span.kind === 'work' && span.outcome !== undefined)
    const write = run.spans.find((span) => span.at === 'planner/write' && span.kind === 'work' && span.outcome !== undefined)
    if (!think || !write) throw new Error('the run has no visit inside Planner')
    expect(lastEnded(run, think.end, 'planner')).toMatchObject({ station: 'planner/think', time: think.end })
    expect(captionFor({ run, time: think.end, trace: null, say, scope: 'planner' })).toBe(`${formatClock(run, think.end)}. ${work[0].name} done at Think.`)
    // Long after the work has left Planner, the last thing that ended in there is still its last visit inside.
    expect(lastEnded(run, run.ended, 'planner')).toMatchObject({ station: 'planner/write', time: write.end })
    expect(lastEnded(run, run.ended)?.station).toBe('ci')
    // One diagram is asked after the other of the same run: each is answered for itself.
    expect(lastEnded(run, think.end)?.station).not.toBe('planner/think')
    expect(lastEnded(run, think.end, 'planner')?.station).toBe('planner/think')
  })
})

/* ----------------------------------------------------------- the link, on the real stores */

/** A scenario of the document's own that sends one piece of work. A document with none runs the built-in one: a working day. */
const ONE = { name: 'One piece of work', load: 'one' } as const
/** And one that sends an hour of them. */
const HOUR = { name: 'An hour', load: 'stream', clock: { day: 0, hour: 9, lasts: 3600, seed: 1 } } as const
/** What a lens with groups reads, as far as the link asks: that it reads at all. */
const READS: LensReading = { lens: 'memory', groups: [{ id: 'stores', name: 'Stores', color: null, nodes: ['memory'], edges: [], count: 1 }], focus: true, says: [], found: [] }

describe('startStageLink', () => {
  let stops: Array<() => void> = []
  const stage = () => useRun.getState()
  const labels = (ids: readonly string[]) => sorted(ids.map((id) => useDoc.getState().doc.nodes[id]?.label ?? id))

  /** Puts the small factory on the stage with Observe open and works out a run: one piece of work, or an hour of them. */
  function open(what: 'one' | 'hour'): void {
    useDoc.getState().setDocument(plant())
    useDoc.getState().addScenario(what === 'hour' ? HOUR : ONE)
    // Everything the scenario sends: after a scenario with no load the store is on the lead, and stays there until told.
    if (what === 'hour') stage().setPart('load')
    stage().rerun()
    stops = [startReading(), startStageLink()]
  }

  beforeEach(() => {
    vi.useFakeTimers()
    lens.reads = undefined
    useUI.setState({
      appMode: 'factory',
      factoryView: 'observe',
      scenarioId: null,
      toasts: [],
      selection: { nodeIds: [], edgeIds: [] },
      shownNodeIds: null,
      lens: { build: 'setup', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' },
    })
    useDoc.getState().setDocument(factoryDoc([], []))
    useObserve.setState(observeStart(), true)
  })

  afterEach(() => {
    for (const stop of stops.reverse()) stop()
    stops = []
    lens.reads = undefined
    vi.useRealTimers()
  })

  it('lights the path of the one piece of work of a run as soon as it starts', () => {
    open('one')
    expect(stage().run).not.toBeNull()
    expect(caseInHand()).not.toBeNull()
    expect(labels(stage().spotlight?.nodes ?? [])).toEqual(['CI', 'Coding agent', 'Memory', 'Model', 'Planner', 'Tickets'])
    expect(sorted(stage().spotlight?.edges ?? [])).toEqual(['e1', 'e2', 'e3', 'e4', 'e5'])
    expect(stage().callouts).toEqual([])
    expect(stage().caption).toBeNull()
  })

  it('singles nothing out for all work, and lights the path of a piece of work once it is followed', () => {
    open('hour')
    expect(caseInHand()).toBeNull()
    expect(stage().spotlight).toBeNull()
    const first = stage().run?.items.find((item) => item.parent === null)?.case as number
    stage().follow(first)
    expect(labels(stage().spotlight?.nodes ?? [])).toContain('Coding agent')
    stage().follow(null)
    expect(stage().spotlight).toBeNull()
  })

  it('takes off a light someone else left on the stage when it has nothing to light itself', () => {
    useDoc.getState().setDocument(plant())
    useDoc.getState().addScenario(HOUR)
    stage().setPart('load')
    stage().rerun()
    // Another view, or a script, left one shape lit.
    stage().setSpotlight({ nodes: ['spare'], edges: [] })
    stops = [startReading(), startStageLink()]
    expect(caseInHand()).toBeNull()
    expect(stage().spotlight).toBeNull()
  })

  it('puts a callout on the shape of the picked row, and never narrows the light to it', () => {
    open('one')
    const before = stage().spotlight
    const picked = [...(traceInHand()?.rows.values() ?? [])].find((one) => one.station === 'ci') as TraceRow
    useObserve.setState({ picked: { case: picked.case, row: picked.id } })
    expect(stage().callouts).toHaveLength(1)
    expect(stage().callouts[0]).toMatchObject({ id: 'observe:row', at: { node: 'ci' }, title: 'CI', tone: 'bad' })
    // Two lines, and the second says why the work did not go on: nothing leaves CI for failed.
    expect(stage().callouts[0].text).toBe('2 min, failed\nNothing takes failed work on')
    // The same light, the very same object: nothing eases again on the stage.
    expect(stage().spotlight).toBe(before)
    useObserve.setState({ picked: null })
    expect(stage().callouts).toEqual([])
  })

  it('a row inside a closed shape is called out on that shape, and on the shape itself once its diagram is open', () => {
    open('one')
    const think = [...(traceInHand()?.rows.values() ?? [])].find((one) => one.station === 'planner/think') as TraceRow
    useObserve.setState({ picked: { case: think.case, row: think.id } })
    expect(stage().callouts[0]).toMatchObject({ at: { node: 'planner' }, title: 'Inside: Think' })
    useDoc.getState().enterDiagram('planner')
    if (stage().alone) return // No work reaches the diagram from outside in this run: it is run alone, another record.
    expect(stage().callouts[0]).toMatchObject({ at: { node: 'think' }, title: 'Think' })
    expect(labels(stage().spotlight?.nodes ?? [])).toEqual(['Notes', 'Think', 'Write'])
    expect(sorted(stage().spotlight?.edges ?? [])).toEqual(['i1', 'i2'])
  })

  it('stands the callout of a finding in force on its shape', () => {
    open('hour')
    useObserve.setState({ narrowed: { cases: [0], say: '6 that ended at CI, failed', callout: { station: 'ci', title: 'CI', lines: ['6 of 6 failed', 'Nothing takes them on'], tone: 'bad' } } })
    // The store says whose a plate is (`owner`), so that what a view leaves behind can be told (check 25).
    expect(stage().callouts).toEqual([{ id: 'observe:finding', owner: 'observe', at: { node: 'ci' }, title: 'CI', text: '6 of 6 failed\nNothing takes them on', tone: 'bad' }])
    useObserve.setState({ narrowed: null })
    expect(stage().callouts).toEqual([])
  })

  it('a look lights what it says and calls out its shapes, counted up to the playhead', () => {
    const look = LOOK_ORDER.find((id) => id !== 'all')
    if (!look) return
    open('one')
    useObserve.setState({ look })
    const ctx = context()
    const asked = LOOKS[look].lights({ ...ctx, run: stage().run ?? ctx.run })
    if (asked !== null) expect(stage().spotlight).not.toBeNull()
    const atEnd = stage().run?.ended ?? 0
    stage().seek(atEnd)
    const late = stage().callouts.length
    stage().seek(0)
    expect(stage().callouts.length).toBeLessThanOrEqual(late)
    expect(stage().callouts.every((one) => one.id.startsWith('observe:look:'))).toBe(true)
    // The look is asked for the diagram on the stage: what it calls out there is a shape of that diagram itself.
    stage().seek(atEnd)
    expect(stage().callouts.every((one) => !one.title?.startsWith('Inside:'))).toBe(true)
    expect(stage().callouts.every((one) => 'node' in one.at && useDoc.getState().doc.nodes[one.at.node] !== undefined)).toBe(true)
    useObserve.setState({ look: 'all' })
    expect(stage().callouts).toEqual([])
  })

  it('a lens that steps shapes back comes first: the view lights nothing of its own and a look sets no plate; the picked row keeps its plate', () => {
    open('one')
    stage().seek(stage().run?.ended ?? 0)
    const picked = [...(traceInHand()?.rows.values() ?? [])].find((one) => one.station === 'ci') as TraceRow
    useObserve.setState({ picked: { case: picked.case, row: picked.id } })
    // The lens the view starts with, Time, only prints on the shapes: the piece of work in hand lights its path.
    const path = stage().spotlight
    expect(labels(path?.nodes ?? [])).toContain('Coding agent')
    expect(stage().callouts.map((one) => one.id)).toEqual(['observe:row'])

    // A lens that steps shapes back is put on (9, the legend): it lights its groups, and the view takes its own light off.
    lens.reads = READS
    useUI.getState().setLens('memory')
    expect(stage().spotlight).toBeNull()
    expect(stage().callouts.map((one) => one.id)).toEqual(['observe:row'])

    // A look that would light and call out shapes of its own does neither behind the lens.
    const ctx = lookContext()
    if (!ctx) throw new Error('there is no run to look at')
    const look = LOOK_ORDER.find((id) => id !== 'all' && LOOKS[id].lights(ctx) !== null && LOOKS[id].callouts({ ...ctx, scope: '' }).length > 0)
    if (!look) throw new Error('no look lights and calls out a shape of this factory')
    useObserve.setState({ look })
    expect(stage().spotlight).toBeNull()
    expect(stage().callouts.map((one) => one.id)).toEqual(['observe:row'])
    // Not while the run plays either: the plates are looked at again with the playhead.
    stage().seek((stage().run?.ended ?? 0) / 2)
    stage().seek(stage().run?.ended ?? 0)
    expect(stage().spotlight).toBeNull()
    expect(stage().callouts.map((one) => one.id)).toEqual(['observe:row'])

    // Back on a lens that only prints on the shapes, the look lights as it did and calls its shapes out.
    lens.reads = undefined
    useUI.getState().setLens('time')
    const again = lookContext()
    expect(sameLit(stage().spotlight, litFor(look, again, caseInHand(), ''))).toBe(true)
    expect(stage().spotlight).not.toBeNull()
    const called = calloutsFor({ scope: '', picked: null, finding: null, look: again ? LOOKS[look].callouts({ ...again, scope: '' }) : [] }).map((one) => one.id)
    expect(called.length).toBeGreaterThan(0)
    expect(stage().callouts.map((one) => one.id)).toEqual(['observe:row', ...called])

    // And with Everything looked at, the path of the piece of work in hand again.
    useObserve.setState({ look: 'all' })
    expect(sameLit(stage().spotlight, path)).toBe(true)
    expect(stage().callouts.map((one) => one.id)).toEqual(['observe:row'])
  })

  it('a lens that lights everything leaves the path lit, and a look its light and its plates: its rings are drawn on them and on the rest alike', () => {
    open('one')
    stage().seek(stage().run?.ended ?? 0)
    const path = stage().spotlight
    expect(labels(path?.nodes ?? [])).toContain('Coding agent')

    // The lenses themselves, on this factory: who does the work, what runs by itself and the numbers light everything.
    for (const id of ['by', 'unattended', 'setup'] as const) {
      useUI.getState().setLens(id)
      expect(lensReading()?.focus ?? false, id).toBe(false)
      expect(sameLit(stage().spotlight, path), id).toBe(true)
    }
    // The two with rings have groups, and still do not come before the path.
    useUI.getState().setLens('by')
    expect(lensReading()?.groups.length).toBeGreaterThan(0)
    expect(sameLit(stage().spotlight, path)).toBe(true)

    // A look under such a lens lights what it says and calls its shapes out, as under a lens that only prints.
    const ctx = lookContext()
    if (!ctx) throw new Error('there is no run to look at')
    const look = LOOK_ORDER.find((id) => id !== 'all' && LOOKS[id].lights(ctx) !== null && LOOKS[id].callouts({ ...ctx, scope: '' }).length > 0)
    if (!look) throw new Error('no look lights and calls out a shape of this factory')
    useObserve.setState({ look })
    expect(sameLit(stage().spotlight, litFor(look, ctx, caseInHand(), ''))).toBe(true)
    expect(stage().callouts.filter((one) => one.id.startsWith('observe:look:')).length).toBeGreaterThan(0)
    useObserve.setState({ look: 'all' })
    expect(sameLit(stage().spotlight, path)).toBe(true)

    // 9 on to Memory and context, which steps back what is no store, reader or writer: the lens's groups are lit, not the path.
    useUI.getState().setLens('memory')
    expect(lensReading()?.focus).toBe(true)
    expect(stage().spotlight).toBeNull()
    // And back to a lens that lights everything: the path again.
    useUI.getState().setLens('unattended')
    expect(sameLit(stage().spotlight, path)).toBe(true)
  })

  it('a lens that steps shapes back but finds nothing in this drawing steps nothing back: the path stays lit, and a look keeps its light and its plates', () => {
    open('one')
    stage().seek(stage().run?.ended ?? 0)
    const path = stage().spotlight
    expect(labels(path?.nodes ?? [])).toContain('Coding agent')

    // The lenses themselves, on this factory: nobody works in it and nothing keeps a record of what its agents do.
    for (const id of ['people', 'record'] as const) {
      useUI.getState().setLens(id)
      const read = lensReading()
      expect(read?.focus, id).toBe(true)
      expect(read?.groups.some((group) => group.nodes.length > 0 || group.edges.length > 0), id).toBe(false)
      expect(sameLit(stage().spotlight, path), id).toBe(true)
    }
    // A look under such a lens lights what it says and calls its shapes out, as under a lens that only prints.
    const ctx = lookContext()
    if (!ctx) throw new Error('there is no run to look at')
    const look = LOOK_ORDER.find((id) => id !== 'all' && LOOKS[id].lights(ctx) !== null && LOOKS[id].callouts({ ...ctx, scope: '' }).length > 0)
    if (!look) throw new Error('no look lights and calls out a shape of this factory')
    useObserve.setState({ look })
    expect(sameLit(stage().spotlight, litFor(look, ctx, caseInHand(), ''))).toBe(true)
    expect(stage().callouts.filter((one) => one.id.startsWith('observe:look:')).length).toBeGreaterThan(0)
    useObserve.setState({ look: 'all' })
    expect(sameLit(stage().spotlight, path)).toBe(true)

    // Memory and context finds the two memories here: that lens lights its groups, not the path.
    useUI.getState().setLens('memory')
    expect(lensReading()?.groups.some((group) => group.nodes.length > 0)).toBe(true)
    expect(stage().spotlight).toBeNull()
    // And on to one that finds nothing again: the path.
    useUI.getState().setLens('people')
    expect(sameLit(stage().spotlight, path)).toBe(true)
  })

  it('a group of the lens that the legend lights alone comes before the path and the look, until all groups are lit again', () => {
    open('one')
    stage().seek(stage().run?.ended ?? 0)
    const path = stage().spotlight
    expect(labels(path?.nodes ?? [])).toContain('Coding agent')
    useUI.getState().setLens('by')
    const group = lensReading()?.groups.find((one) => one.nodes.length > 0)
    if (!group) throw new Error('the lens has no group with a shape')
    // All of its groups lit: the lens lights everything, and the path stays singled out.
    expect(stage().lensGroups).toBeNull()
    expect(sameLit(stage().spotlight, path)).toBe(true)

    // A click on a group's line in the legend (2.7): that group alone. The stage lights a view's spotlight before
    // the lens, so the view asks for nothing and the lens lights its group.
    stage().setLensGroups([group.id])
    expect(stage().spotlight).toBeNull()
    // A click on the only lit group lights all again: the path is back.
    stage().setLensGroups(null)
    expect(sameLit(stage().spotlight, path)).toBe(true)

    // The same while a look lights: its light and its plates give way to the group, and come back with all groups.
    const ctx = lookContext()
    if (!ctx) throw new Error('there is no run to look at')
    const look = LOOK_ORDER.find((id) => id !== 'all' && LOOKS[id].lights(ctx) !== null && LOOKS[id].callouts({ ...ctx, scope: '' }).length > 0)
    if (!look) throw new Error('no look lights and calls out a shape of this factory')
    const picked = [...(traceInHand()?.rows.values() ?? [])].find((one) => one.station === 'ci') as TraceRow
    useObserve.setState({ look, picked: { case: picked.case, row: picked.id } })
    const lookLit = stage().spotlight
    expect(lookLit).not.toBeNull()
    expect(stage().callouts.some((one) => one.id.startsWith('observe:look:'))).toBe(true)
    stage().setLensGroups([group.id])
    expect(stage().spotlight).toBeNull()
    // The picked row keeps its plate whatever is lit.
    expect(stage().callouts.map((one) => one.id)).toEqual(['observe:row'])
    stage().setLensGroups(null)
    expect(sameLit(stage().spotlight, lookLit)).toBe(true)
    expect(stage().callouts.some((one) => one.id.startsWith('observe:look:'))).toBe(true)

    // Another lens has all of its own groups lit (the store lets go of the groups of the lens before): the path under
    // one that lights everything, the lens's groups under one that steps shapes back.
    useObserve.setState({ look: 'all' })
    stage().setLensGroups([group.id])
    expect(stage().spotlight).toBeNull()
    useUI.getState().setLens('unattended')
    expect(stage().lensGroups).toBeNull()
    expect(sameLit(stage().spotlight, path)).toBe(true)
  })

  it('a lens that steps shapes back takes the light off for all work too, and leaves the plate of a finding in force', () => {
    open('hour')
    const first = stage().run?.items.find((item) => item.parent === null)?.case as number
    stage().follow(first)
    expect(stage().spotlight).not.toBeNull()
    useObserve.setState({ narrowed: { cases: [first], say: '6 that ended at CI, failed', callout: { station: 'ci', title: 'CI', lines: ['6 of 6 failed'], tone: 'bad' } } })
    lens.reads = READS
    useUI.getState().setLens('people')
    expect(stage().spotlight).toBeNull()
    expect(stage().callouts.map((one) => one.id)).toEqual(['observe:finding'])
    // The lens goes: the path of the piece of work that is followed is lit again.
    lens.reads = undefined
    useUI.getState().setLens('outcomes')
    expect(labels(stage().spotlight?.nodes ?? [])).toContain('Coding agent')
  })

  it('with all work the caption keeps to the diagram on the stage: a stay inside a closed shape is said at that shape', () => {
    open('hour')
    useObserve.setState({ captions: true })
    const run = stage().run
    if (!run) throw new Error('there is no run')
    for (let time = 60; time <= run.ended; time += 60) {
      stage().seek(time)
      const text = stage().caption?.text
      if (text === undefined) continue
      // "Mon 09:12. Task 3 done at Planner.": Think, Write and Notes are inside Planner and are never named here.
      expect(text).toMatch(/ at (Tickets|Planner|Coding agent|CI|Production|Spare)\.$/)
    }
    expect(stage().caption).not.toBeNull()
  })

  it('says what happens only while the switch of the captions is on, and once the playhead has moved', () => {
    open('one')
    stage().seek(400)
    expect(stage().caption).toBeNull()
    useObserve.setState({ captions: true })
    // Turned on, with the run standing still: nothing is said yet.
    expect(stage().caption).toBeNull()
    stage().seek(430)
    const text = stage().caption?.text ?? ''
    expect(text.startsWith('Mon 09:07. ')).toBe(true)
    expect(text.length).toBeGreaterThan('Mon 09:07. '.length + 10)
    stage().seek(700)
    expect(stage().caption?.text).not.toBe(text)
    useObserve.setState({ captions: false })
    expect(stage().caption).toBeNull()
  })

  it('does not take the view’s own move of the playhead for the run being stepped', () => {
    open('one')
    useObserve.setState({ captions: true })
    movingPlayhead(() => stage().seek(200))
    expect(stage().time).toBe(200)
    expect(stage().caption).toBeNull()
    stage().seek(300)
    expect(stage().caption?.text.startsWith('Mon 09:05. ')).toBe(true)
  })

  it('says nothing of the run of another scenario until that one is played or stepped', () => {
    open('one')
    useObserve.setState({ captions: true })
    stage().seek(400)
    stage().seek(430)
    expect(stage().caption).not.toBeNull()
    const id = useDoc.getState().addScenario(HOUR)
    useUI.getState().setScenario(id)
    stage().setPart('load')
    stage().rerun()
    expect(stage().run?.scenario.id).toBe(id)
    expect(stage().caption).toBeNull()
    stage().seek(1800)
    // All work in hand: the last visit that ended.
    expect(stage().caption?.text).toMatch(/^Mon 09:30\. .+ at .+\.$/)
  })

  it('leaves nothing of the view on the stage when it stops, and is one link however often it is started', () => {
    open('one')
    const again = startStageLink()
    expect(again).toBe(stops[1])
    const picked = [...(traceInHand()?.rows.values() ?? [])].find((one) => one.station === 'ci') as TraceRow
    useObserve.setState({ picked: { case: picked.case, row: picked.id }, captions: true })
    stage().seek(300)
    expect(stage().spotlight).not.toBeNull()
    expect(stage().callouts.length).toBe(1)
    expect(stage().caption).not.toBeNull()
    stops[1]()
    expect(stage().spotlight).toBeNull()
    expect(stage().callouts).toEqual([])
    expect(stage().caption).toBeNull()
    // Stopped: what changes now no longer reaches the stage.
    useObserve.setState({ picked: null })
    stage().seek(600)
    expect(stage().callouts).toEqual([])
    expect(stage().caption).toBeNull()
  })

  it('leaves the callouts of another view alone', () => {
    open('one')
    stage().setCallouts('story', [{ id: 'story:1', at: { node: 'ci' }, text: 'Told' }])
    const picked = [...(traceInHand()?.rows.values() ?? [])].find((one) => one.station === 'ci') as TraceRow
    useObserve.setState({ picked: { case: picked.case, row: picked.id } })
    expect(stage().callouts.map((one) => one.id).sort()).toEqual(['observe:row', 'story:1'])
    stops[1]()
    expect(stage().callouts.map((one) => one.id)).toEqual(['story:1'])
    stage().setCallouts('story', [])
  })
})

/* ------------------------------------------------- the view opens and closes (index.ts) */

describe('the view, as index.ts registers it', () => {
  const stage = () => useRun.getState()
  const parts = () => factoryViewParts('observe')

  beforeEach(() => {
    vi.useFakeTimers()
    lens.reads = undefined
    useUI.setState({
      appMode: 'factory',
      factoryView: 'observe',
      scenarioId: null,
      sidePanel: 'design',
      toasts: [],
      selection: { nodeIds: [], edgeIds: [] },
      shownNodeIds: null,
      lens: { build: 'setup', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' },
    })
    useUI.getState().setDock({ open: false })
    // A document with a scenario of its own that sends one piece of work, and after it one that sends an hour of them.
    useDoc.getState().setDocument(plant())
    useDoc.getState().addScenario(ONE)
    useDoc.getState().addScenario(HOUR)
    useObserve.setState(observeStart(), true)
    // The view moves in time; the shell sets that as the view opens (lifecycle.ts).
    if (stage().motion !== 'time') stage().setMotion('time')
  })

  afterEach(() => {
    parts().leave?.()
    lens.reads = undefined
    vi.useRealTimers()
  })

  /** The scenario of the document that sends an hour of work, taken in hand, with everything it sends on the stage. */
  function takeTheHour(): void {
    const hour = useDoc.getState().doc.factory?.scenarios?.find((one) => one.name === HOUR.name)
    if (!hour) throw new Error('the document has no such scenario')
    useUI.getState().setScenario(hour.id)
    stage().setPart('load')
  }

  /** Makes every visit to the coding agent take this long: the run is worked out again, shorter or longer. */
  function coderTakes(seconds: number): void {
    useDoc.getState().updateNode('coder', { factory: { takes: seconds } })
    stage().rerun()
  }

  it('fills the view’s places and says what happens when it opens and closes', () => {
    expect(parts().Card).toBeDefined()
    expect(parts().Extras).toBeDefined()
    expect(parts().Dock).toBeDefined()
    expect(parts().Panel).toBeDefined()
    expect(parts().enter).toBeDefined()
    expect(parts().leave).toBeDefined()
  })

  it('says what it plays, that it shows a run as it opens, how its dock starts and what the Agent tab offers', () => {
    // Whichever part was on the stage last (2.3), and a run the moment it opens (5.3).
    expect(parts().part).toBe('keep')
    expect(parts().needsRun).toBe(true)
    // Trace starts open, 240 px (2.1, 11.10): the shell opens it so in a browser that has not chosen.
    expect(parts().dock).toEqual({ open: true, height: 240 })
    // The three of 12.4.
    expect(parts().suggestions).toEqual(['Why did this take so long?', 'What failed, and where?', 'Where is memory read and written?'])
  })

  it('leaves the dock as it is: how it starts is the shell’s, from what the view registers', () => {
    parts().enter?.()
    expect(useUI.getState().dock.observe.open).toBe(false)
    // As the person left it, whatever that is.
    useUI.getState().setDock({ open: true, height: 312 })
    parts().leave?.()
    parts().enter?.()
    expect(useUI.getState().dock.observe).toMatchObject({ open: true, height: 312 })
    useUI.getState().setDock({ open: false })
    parts().leave?.()
    parts().enter?.()
    expect(useUI.getState().dock.observe.open).toBe(false)
  })

  it('on opening: the view’s tab comes forward in place of Design, the path is lit and an unwatched run is read from its end', () => {
    stage().rerun()
    expect(stage().time).toBe(0)
    parts().enter?.()
    expect(useUI.getState().sidePanel).toBe('view')
    expect(stage().spotlight?.nodes.length).toBeGreaterThan(3)
    expect(stage().time).toBe(stage().run?.ended)
  })

  it('leaves the Agent tab where it is', () => {
    useUI.setState({ sidePanel: 'agent' })
    parts().enter?.()
    expect(useUI.getState().sidePanel).toBe('agent')
  })

  describe('where the keyboard is as the view opens', () => {
    /** The rows of the dock as the dock draws them: one control that can take the keyboard as a whole. */
    function rowsInPage(): HTMLElement {
      const rows = document.createElement('div')
      rows.setAttribute('data-observe-rows', '')
      rows.setAttribute('data-k-control', '')
      rows.tabIndex = 0
      document.body.appendChild(rows)
      return rows
    }

    /** A field someone writes in, with the keyboard in it. */
    function fieldInPage(): HTMLTextAreaElement {
      const field = document.createElement('textarea')
      document.body.appendChild(field)
      field.focus()
      return field
    }

    afterEach(() => {
      document.body.replaceChildren()
    })

    it('is on the rows of the dock, with nothing picked and nothing followed', () => {
      const rows = rowsInPage()
      useUI.getState().setDock({ open: true })
      takeTheHour()
      stage().rerun()
      parts().enter?.()
      expect(document.activeElement).toBe(rows)
      expect(useObserve.getState().picked).toBeNull()
      expect(stage().followCase).toBeNull()
      // The run is still read from its end: the keyboard moves no playhead.
      expect(stage().time).toBe(stage().run?.ended)
    })

    it('goes to the rows as soon as a dock that is being drawn has them', () => {
      useUI.getState().setDock({ open: true })
      parts().enter?.()
      expect(document.activeElement).toBe(document.body)
      const rows = rowsInPage()
      vi.advanceTimersByTime(40)
      expect(document.activeElement).toBe(rows)
    })

    it('stays with the page after a press of the pointer: the rows keep the keyboard only where they show their ring', async () => {
      await afterThePointer(() => {
        rowsInPage()
        useUI.getState().setDock({ open: true })
        parts().enter?.()
        expect(document.activeElement).toBe(document.body)
      })
    })

    it('stays with the page after a press of the pointer where the rows are drawn a moment later', async () => {
      await afterThePointer(() => {
        useUI.getState().setDock({ open: true })
        parts().enter?.()
        const given = vi.spyOn(rowsInPage(), 'focus')
        // The next asking finds the rows: they are given the keyboard once, and let go of it.
        vi.runOnlyPendingTimers()
        expect(given).toHaveBeenCalledTimes(1)
        expect(document.activeElement).toBe(document.body)
      })
    })

    it('stays where it is when the person closed the dock', () => {
      const rows = rowsInPage()
      parts().enter?.()
      vi.advanceTimersByTime(4000)
      expect(useUI.getState().dock.observe.open).toBe(false)
      expect(document.activeElement).not.toBe(rows)
    })

    it('is never taken out of a field someone is writing in, as when the agent opens the view while they write to it', () => {
      const rows = rowsInPage()
      const field = fieldInPage()
      useUI.getState().setDock({ open: true })
      parts().enter?.()
      expect(document.activeElement).toBe(field)
      vi.advanceTimersByTime(4000)
      expect(document.activeElement).toBe(field)
      expect(document.activeElement).not.toBe(rows)
    })

    it('goes to the rows once the field that had it has left the page, as the palette’s does after its command opened the view', () => {
      const rows = rowsInPage()
      const field = fieldInPage()
      useUI.getState().setDock({ open: true })
      parts().enter?.()
      expect(document.activeElement).toBe(field)
      // The palette closes: its field goes, and the keyboard is on nothing.
      field.remove()
      expect(document.activeElement).toBe(document.body)
      vi.advanceTimersByTime(40)
      expect(document.activeElement).toBe(rows)
    })

    it('is left alone once another view is open', () => {
      const field = fieldInPage()
      useUI.getState().setDock({ open: true })
      parts().enter?.()
      parts().leave?.()
      useUI.setState({ factoryView: 'build' })
      field.remove()
      const rows = rowsInPage()
      vi.advanceTimersByTime(4000)
      expect(document.activeElement).not.toBe(rows)
    })
  })

  it('a run that is being watched keeps its moment, and so does one the person put back at its start', () => {
    stage().rerun()
    stage().seek(120)
    parts().enter?.()
    expect(stage().time).toBe(120)
    // Back to the start, by the person: opening the view again does not take that back.
    stage().restart()
    parts().leave?.()
    parts().enter?.()
    expect(stage().time).toBe(0)
  })

  it('the run of another scenario that arrives while the view is open is read from its end too', () => {
    stage().rerun()
    parts().enter?.()
    const one = stage().run?.scenario.id
    takeTheHour()
    stage().rerun()
    vi.advanceTimersByTime(1000)
    expect(stage().run?.scenario.id).not.toBe(one)
    expect(stage().run?.scenario.name).toBe(HOUR.name)
    expect(stage().status).toBe('ready')
    expect(stage().time).toBe(stage().run?.ended)
    expect(stage().run?.ended).toBeGreaterThan(0)
  })

  it('on closing with the playhead where the view itself put it: it goes back to the start, for the other views', () => {
    stage().rerun()
    expect(stage().time).toBe(0)
    parts().enter?.()
    const ended = stage().run?.ended as number
    expect(stage().time).toBe(ended)
    parts().leave?.()
    // The person never moved it: the other views get the moment they had.
    expect(stage().time).toBe(0)
    expect(stage().playing).toBe(false)
    // And the run still counts as not watched: it is read from its end again.
    parts().enter?.()
    expect(stage().time).toBe(ended)
  })

  it('on closing with a moment the person chose: that moment stays', () => {
    stage().rerun()
    parts().enter?.()
    const ended = stage().run?.ended as number
    stage().seek(120)
    parts().leave?.()
    expect(stage().time).toBe(120)
    // Also the end of the run, once it is the person who went there.
    parts().enter?.()
    expect(stage().time).toBe(120)
    stage().seek(ended)
    parts().leave?.()
    expect(stage().time).toBe(ended)
    // And the start, when the person went back to it in the view.
    parts().enter?.()
    stage().restart()
    parts().leave?.()
    expect(stage().time).toBe(0)
    parts().enter?.()
    expect(stage().time).toBe(0)
  })

  it('a run that is worked out again shorter while the playhead stands where the view put it is read from its new end, and closing still gives the start back', () => {
    stage().rerun()
    parts().enter?.()
    const before = stage().run
    const ended = before?.ended as number
    expect(stage().time).toBe(ended)
    // The factory is changed in the view (the coding agent is quicker): the run is worked out again and ends sooner.
    coderTakes(10)
    expect(stage().run).not.toBe(before)
    expect(stage().status).toBe('ready')
    const shorter = stage().run?.ended as number
    expect(shorter).toBeLessThan(ended)
    expect(stage().time).toBe(shorter)
    // Nobody chose that moment: the other views get the start they had.
    parts().leave?.()
    expect(stage().time).toBe(0)
    // And the run still counts as not watched: it is read from its end again.
    parts().enter?.()
    expect(stage().time).toBe(shorter)
  })

  it('a run that is worked out again longer while the playhead stands where the view put it is read from its new end', () => {
    stage().rerun()
    parts().enter?.()
    const ended = stage().run?.ended as number
    expect(stage().time).toBe(ended)
    coderTakes(3000)
    const longer = stage().run?.ended as number
    expect(longer).toBeGreaterThan(ended)
    expect(stage().time).toBe(longer)
    // Twice in a row, and with other luck: each time from the end of the run that is there.
    coderTakes(4000)
    expect(stage().time).toBe(stage().run?.ended)
    stage().rerun({ reseed: true })
    expect(stage().time).toBe(stage().run?.ended)
    parts().leave?.()
    expect(stage().time).toBe(0)
  })

  it('a run that is worked out again keeps a moment the person chose', () => {
    stage().rerun()
    parts().enter?.()
    stage().seek(120)
    coderTakes(3000)
    expect(stage().time).toBe(120)
    parts().leave?.()
    expect(stage().time).toBe(120)
  })

  it('a playhead that is moved and put back is still where the view put it, as an export leaves it', () => {
    stage().rerun()
    parts().enter?.()
    const ended = stage().run?.ended as number
    expect(stage().time).toBe(ended)
    // What an exporter does around a picture or a clip.
    const found = snapshotPlayback()
    stage().seek(100)
    expect(stage().time).toBe(100)
    restorePlayback(found)
    expect(stage().time).toBe(ended)
    parts().leave?.()
    expect(stage().time).toBe(0)
  })

  it('a run that was played is being watched: from then on its moment is the person’s, its end too', () => {
    stage().rerun()
    parts().enter?.()
    const ended = stage().run?.ended as number
    // Play at the end starts over.
    stage().play()
    expect(stage().playing).toBe(true)
    stage().pause()
    stage().seek(ended)
    parts().leave?.()
    expect(stage().time).toBe(ended)
  })

  it('the other part of the scenario is read from its end the first time it is read, and closing gives the start back', () => {
    takeTheHour()
    stage().rerun()
    parts().enter?.()
    expect(stage().run?.part).toBe('load')
    expect(stage().run?.items.filter((item) => item.parent === null).length).toBeGreaterThan(1)
    expect(stage().time).toBe(stage().run?.ended)
    // "Reading: One piece of work", in the tab.
    stage().setPart('lead')
    vi.advanceTimersByTime(1000)
    expect(stage().run?.part).toBe('lead')
    expect(stage().status).toBe('ready')
    expect(stage().run?.items.filter((item) => item.parent === null)).toHaveLength(1)
    expect(stage().time).toBe(stage().run?.ended)
    // And the load again.
    stage().setPart('load')
    vi.advanceTimersByTime(1000)
    expect(stage().run?.part).toBe('load')
    expect(stage().time).toBe(stage().run?.ended)
    // Nobody chose either moment: the view closes, and the part on the stage is back at its start.
    parts().leave?.()
    expect(stage().time).toBe(0)
    // So is the lead when the view that plays it opens.
    stage().setPart('lead')
    vi.advanceTimersByTime(1000)
    expect(stage().run?.part).toBe('lead')
    expect(stage().time).toBe(0)
  })

  it('a playhead the view put on the part that is off the stage as it closes goes back to the start when that record comes back', () => {
    takeTheHour()
    stage().rerun()
    parts().enter?.()
    stage().setPart('lead')
    vi.advanceTimersByTime(1000)
    const lead = stage().run
    const leadEnd = stage().time
    expect(lead?.part).toBe('lead')
    expect(leadEnd).toBe(lead?.ended)
    stage().setPart('load')
    vi.advanceTimersByTime(1000)
    parts().leave?.()
    expect(stage().time).toBe(0)
    // The store keeps the record of each part with a playhead of its own and brings it back as it was (5.3):
    // said here as the store says it, the very record of the lead on the stage again where the view had put it.
    useRun.setState({ run: lead, part: 'lead', status: 'ready', playing: false, time: leadEnd })
    expect(stage().run).toBe(lead)
    expect(stage().time).toBe(0)
    // Settled: the same record at that moment once more is somebody's own choice, and stays.
    useRun.setState({ time: leadEnd })
    useRun.setState({ run: null })
    useRun.setState({ run: lead, time: leadEnd })
    expect(stage().time).toBe(leadEnd)
  })

  for (const next of ['story', 'build'] as const) {
    it(`a playhead the view put on the part that is off the stage goes back to the start when the store brings that record back for ${next}, which tells in steps`, () => {
      takeTheHour()
      // The lead on the stage, never watched, as Story and Build have it: before its first step.
      stage().setPart('lead')
      stage().rerun()
      vi.advanceTimersByTime(1000)
      expect(stage().run?.part).toBe('lead')
      expect(stage().time).toBe(0)
      parts().enter?.()
      const lead = stage().run
      const leadEnd = lead?.ended as number
      expect(stage().time).toBe(leadEnd)
      // The record goes on after its last step begins: in steps the store brings it back at that step's start,
      // which is not the moment the view put it at.
      const steps = runBeats()
      expect(steps.length).toBeGreaterThan(0)
      expect(steps[steps.length - 1].start).toBeLessThan(leadEnd)
      // "Reading: The load", in the tab: read from its end too.
      stage().setPart('load')
      vi.advanceTimersByTime(1000)
      expect(stage().run?.part).toBe('load')
      expect(stage().time).toBe(stage().run?.ended)
      // Shift+2 or Shift+1, as the store and src/ui/factory/lifecycle.ts do it: the motion of the view that opens,
      // this view closes, then the part the next one plays.
      useUI.setState({ factoryView: next })
      expect(stage().motion).toBe('beats')
      parts().leave?.()
      stage().wantPart('lead')
      vi.advanceTimersByTime(1000)
      expect(stage().run).toBe(lead)
      // Nobody chose where the lead stood: the view that tells it finds it before its first step.
      expect({ time: stage().time, beat: stage().beat }).toEqual({ time: 0, beat: -1 })
      // And the load, when the view that plays it opens, is at its start as well.
      useUI.setState({ factoryView: 'simulate' })
      stage().wantPart('load')
      vi.advanceTimersByTime(1000)
      expect(stage().run?.part).toBe('load')
      expect(stage().time).toBe(0)
      // The lead is read from its end again when the view opens on it once more: it still counts as not watched.
      useUI.setState({ factoryView: 'observe' })
      stage().wantPart('lead')
      vi.advanceTimersByTime(1000)
      parts().enter?.()
      expect(stage().run).toBe(lead)
      expect(stage().time).toBe(leadEnd)
    })
  }

  it('a moment the person chose on the part that is off the stage as the view closes is theirs when that record comes back', () => {
    takeTheHour()
    stage().setPart('lead')
    stage().rerun()
    vi.advanceTimersByTime(1000)
    parts().enter?.()
    const lead = stage().run
    const leadEnd = lead?.ended as number
    expect(stage().time).toBe(leadEnd)
    // The person goes to a moment of their own in the lead (the ruler), then reads the load.
    const moment = Math.round(leadEnd / 2)
    stage().seek(moment)
    const step = stage().beat
    expect(step).toBeGreaterThanOrEqual(0)
    stage().setPart('load')
    vi.advanceTimersByTime(1000)
    expect(stage().time).toBe(stage().run?.ended)
    // Story opens: the lead comes back on the step that moment falls in, not before its first step.
    useUI.setState({ factoryView: 'story' })
    parts().leave?.()
    stage().wantPart('lead')
    vi.advanceTimersByTime(1000)
    expect(stage().run).toBe(lead)
    expect(stage().beat).toBe(step)
    expect(stage().time).toBe(runBeats()[step].start)
    // And in the view itself: read again, the lead stands at the person's moment, and closing leaves it there.
    useUI.setState({ factoryView: 'observe' })
    parts().enter?.()
    expect(stage().time).toBe(runBeats()[step].start)
    parts().leave?.()
    expect(stage().time).toBe(runBeats()[step].start)
  })

  it('the part that is off the stage and its playhead where the view put it: read again in the open view it is still the view’s, and closing gives the start back', () => {
    takeTheHour()
    stage().setPart('lead')
    stage().rerun()
    vi.advanceTimersByTime(1000)
    parts().enter?.()
    const lead = stage().run
    const leadEnd = lead?.ended as number
    stage().setPart('load')
    vi.advanceTimersByTime(1000)
    const load = stage().run
    expect(stage().time).toBe(load?.ended)
    // "Reading: One piece of work" again: the same record, where the view had put it.
    stage().setPart('lead')
    vi.advanceTimersByTime(1000)
    expect(stage().run).toBe(lead)
    expect(stage().time).toBe(leadEnd)
    parts().leave?.()
    expect(stage().time).toBe(0)
    // The load was left where the view had put it too: it is at its start for the view that plays it.
    stage().setPart('load')
    vi.advanceTimersByTime(1000)
    expect(stage().run).toBe(load)
    expect(stage().time).toBe(0)
  })

  it('closing for another view gives it the start in its own motion: before the first step where it tells in steps', () => {
    stage().rerun()
    parts().enter?.()
    expect(stage().time).toBe(stage().run?.ended)
    // Story (Shift+2): the store sets the motion of the view that opens, then this one closes.
    useUI.setState({ factoryView: 'story' })
    expect(stage().motion).toBe('beats')
    parts().leave?.()
    expect(stage().time).toBe(0)
    expect(stage().beat).toBe(-1)
  })

  it('closing for Basic leaves the run before its first step too, where Story and Build find it when they open', () => {
    stage().rerun()
    parts().enter?.()
    expect(stage().time).toBe(stage().run?.ended)
    // Basic (Shift+0): the interface is left, and the view with it. The motion is still this view's.
    useUI.setState({ appMode: 'basic' })
    expect(stage().motion).toBe('time')
    parts().leave?.()
    expect(stage().time).toBe(0)
    expect(stage().beat).toBe(-1)
    // Story (Shift+2) from Basic: it stands before its first step, not on it.
    useUI.setState({ appMode: 'factory', factoryView: 'story' })
    expect(stage().motion).toBe('beats')
    expect(stage().time).toBe(0)
    expect(stage().beat).toBe(-1)
  })

  it('gives the status bar its sentence while there is a run to read', () => {
    const hint = parts().hint as () => string | null
    expect(typeof hint).toBe('function')
    stage().rerun()
    expect(hint()).toBe('Click a piece of work to follow it, a shape to see what happened there.')
  })

  describe('the status bar’s sentence in Observe while the simple UI (UI-v2) is in use, with a run to read', () => {
    const WHOLE = 'Click a piece of work to follow it, a shape to see what happened there.'
    const CLICK = 'Click a piece of work to follow it.'
    const KEYS = ['factory.panel', 'factory.dock']
    const hint = () => (parts().hint as () => string | null)()
    /** The view's tab in sight or away, and its record open or closed, as the store holds them. */
    function room(tabShown: boolean, recordOpen: boolean): void {
      const { dock } = useUI.getState()
      useUI.setState({ appMode: 'factory', factoryView: 'observe', showUI: true, sidePanel: tabShown ? 'view' : 'design', dock: { ...dock, observe: { ...dock.observe, open: recordOpen } } })
    }
    beforeEach(() => {
      // The two keys as the app registers them: the view's own tab on Shift+J, the panel under the drawing on Y.
      registerCommands([
        { id: 'factory.panel', title: 'factory.panel', group: 'Factory', keys: ['Shift+J'], run: () => {} },
        { id: 'factory.dock', title: 'factory.dock', group: 'Factory', keys: ['Y'], run: () => {} },
      ])
      stage().rerun()
    })
    afterEach(() => {
      resetTypedLetters()
      startShell(null)
      unregisterCommands(KEYS)
    })
    const [tabKey, recordKey] = [() => shortcutLabel('factory.panel'), () => shortcutLabel('factory.dock')]

    it('names the key that shows what happened at a shape and the key that shows the record, where the tab is away and the record is closed', () => {
      startShell('lean')
      // The letters run shortcuts in this row: where a typed letter starts the name of a shape, Y is no key of the record.
      chooseTypedLetters('shortcuts')
      room(false, false)
      expect([tabKey(), recordKey()].every((key) => key !== undefined)).toBe(true)
      expect(hint()).toBe(`${CLICK} ${tabKey()} shows what happened at a shape. ${recordKey()} shows the record.`)
    })

    it('names no key of the record where a typed letter starts the name of a shape: that letter would open the list of shapes', () => {
      resetTypedLetters()
      startShell('lean')
      room(true, false)
      expect(recordKey()).toBeUndefined()
      expect(hint()).toBe(WHOLE)
    })

    it('names only what is not in sight: the record’s key with the tab showing, the tab’s key with the record open, and with both in sight it is the classic UI’s sentence; a key that does not run now has no sentence', () => {
      startShell('lean')
      chooseTypedLetters('shortcuts')
      room(true, false)
      expect(hint()).toBe(`${WHOLE} ${recordKey()} shows the record.`)
      room(false, true)
      expect(hint()).toBe(`${CLICK} ${tabKey()} shows what happened at a shape.`)
      room(true, true)
      expect(hint()).toBe(WHOLE)
      unregisterCommands(KEYS)
      room(false, false)
      expect(hint()).toBe(CLICK)
    })

    it('in the classic UI is the view’s own sentence, whatever is closed (a guard)', () => {
      room(false, false)
      expect(hint()).toBe(WHOLE)
    })
  })

  it('puts the view’s own handle where scripts find it: the store, the reading, the listing and the actions', () => {
    const page = globalThis as { __app?: { factory?: { observe?: Record<string, unknown> } } }
    page.__app = {}
    try {
      parts().enter?.()
      vi.advanceTimersByTime(10)
      // The app lays these over the view's pure half (src/app/boot.ts), which has `traceOf` and the rest.
      expect(Object.keys(page.__app.factory?.observe ?? {}).sort()).toEqual(['actions', 'listing', 'reading', 'useObserve'])
    } finally {
      delete page.__app
    }
  })

  it('on closing: nothing of the view stays on the stage', () => {
    stage().rerun()
    parts().enter?.()
    const row = [...(traceInHand()?.rows.values() ?? [])].find((one) => one.station === 'ci') as TraceRow
    useObserve.setState({ picked: { case: row.case, row: row.id }, captions: true })
    stage().seek(100)
    expect(stage().spotlight).not.toBeNull()
    expect(stage().callouts.length).toBe(1)
    expect(stage().caption).not.toBeNull()
    parts().leave?.()
    expect(stage().spotlight).toBeNull()
    expect(stage().callouts).toEqual([])
    expect(stage().caption).toBeNull()
  })
})

/* ------------------------------------------- the options of the address (index.ts) */

describe('what the address chooses is for this load only', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('is kept out of what this browser remembers, each thing until the person chooses it themselves', async () => {
    // A page loaded with ?look=memory&bars=cost in a browser that remembers the order "slowest first".
    const kept = new Map<string, string>([['superglass.observe', JSON.stringify({ order: 'slowest', look: 'people', dockShown: true })]])
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    })
    vi.stubGlobal('location', { search: '?look=memory&bars=cost' })
    vi.resetModules()
    const slots = await import('../slots')
    await import('./index')
    const store = await import('./store')
    const fresh = await import('./actions')
    const remembered = () => JSON.parse(kept.get('superglass.observe') ?? 'null') as Record<string, unknown>

    slots.factoryViewParts('observe').enter?.()
    try {
      // The view shows what the address asked for; the browser remembers what it remembered.
      expect(store.useObserve.getState()).toMatchObject({ look: 'memory', bars: 'cost', order: 'slowest' })
      expect(remembered()).toMatchObject({ look: 'people', order: 'slowest' })
      expect(remembered().bars).toBeUndefined()

      // The person changes something else: the store writes all it remembers, and the address's two stay out of it.
      fresh.toggleFold()
      expect(remembered()).toMatchObject({ look: 'people', order: 'slowest', fold: false })
      expect(remembered().bars).toBeUndefined()

      // The person chooses what the bars show: that is theirs now, and remembered. The look is still the address's.
      fresh.setBars('time')
      fresh.setBars('cost')
      expect(remembered()).toMatchObject({ look: 'people', bars: 'cost' })

      // And the look, once the person chooses one.
      fresh.setLook('blind')
      expect(remembered()).toMatchObject({ look: 'blind', bars: 'cost', order: 'slowest', fold: false })
    } finally {
      slots.factoryViewParts('observe').leave?.()
    }
  })
})
