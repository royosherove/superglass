import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FACTORY_DOC } from '../model/factory'
import type { Scenario, WhatIf } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { doorway, lineWithReviewer } from './engine/testcases'
import { factoryDoc, scenario } from './engine/testkit'
import { registerConstraint, runBeats, runInternals, useRun } from './runStore'
import { showRunNumbers } from './runNumbers'
import { advancePlayback, chainOfCard, connectorLook, hideRun, playbackIsAnimating, restBeatsFrom, stageLeast, stageMoment, stageTies, stageWaits, stationLook, stepShapes, stillPicture, waitCard } from './stage'
import type { WaitSign } from './stage'
import { groundOf } from './waits'
import type { Constraint, Stop, TriedRun, Wait } from './waits'
import { formatSpan } from './words'
import { BACKGROUNDS } from '../model/defaults'
import { dimLevel } from './dim'
/** What steps back keeps of its opacity on these tests' drawings, which have a new document's background: its level (dim.ts), where it was a fixed quarter before. */
const STEPPED_BACK = dimLevel(BACKGROUNDS[0].color)

/**
 * The stage's part of what work waits for (ai-factory-toc.md, T2.1, T2.2, T2.4 to T2.6 and T9.3), on a record the
 * product's engine makes ("a line with a reviewer") with a reader that answers what each test says: which moment
 * is asked and when its answer shows, one sign a shape and its text, the ties and their caps, which sign beats
 * and for how long a sign lives, what is lit while a card shows, the legend's block, the card, and the rest of
 * a step in Build. The reader itself is tested where it lives (`src/factory/waits/`), and
 * `stage.reference.test.ts` holds the stage to it on the reference.
 */

const said = vi.hoisted(() => ({
  /** What stands still at a moment, as the test says; null: nothing. */
  at: null as null | ((time: number, opts?: { least?: number }) => { waits: unknown[]; stops: unknown[] }),
  /** Each ask of the reader: its moment, its options, and what the graph it was handed calls the reviewer. */
  asked: [] as Array<{ time: number; opts: { scope?: string; follow?: number; least?: number; orVisit?: boolean } | undefined; named: string | undefined }>,
  held: [] as unknown[],
  /** What `sayStop` answers, where a test says it; null: a title and three lines. */
  card: null as null | { title: string; lines: string[] },
}))

vi.mock('./waits', async (importOriginal) => {
  const real = await importOriginal<typeof import('./waits')>()
  return {
    ...real,
    waitingAt: (_run: unknown, graph: { stations: Map<string, { label: string }> }, _reader: unknown, time: number, opts?: { scope?: string; follow?: number; least?: number; orVisit?: boolean }) => {
      said.asked.push({ time, opts, named: graph.stations.get('reviewer')?.label })
      return { time, waits: [], stops: [], ...said.at?.(time, opts) }
    },
    heldLongest: () => said.held,
    sayStop: (stop: Stop) => said.card ?? { title: `${stop.at} holds up ${stop.cases}`, lines: ['Closed until Mon 09:00.', 'Who waits.', 'A third line.'] },
    sayWait: (wait: Wait) => ({ title: `${wait.cases.length} wait in ${wait.at}`, lines: ['For Reviewer.'] }),
    sayTie: (wait: Wait) => ({ title: `${wait.at} waits for ${wait.end}`, lines: ['By way of nothing.'] }),
    sayWorkWaits: (caseId: number) => `Work ${caseId} waits.`,
    sayLegend: (stop: Stop, _waiting: unknown, _ctx: unknown, pace: boolean) => `${stop.at} ${pace ? 'sets the pace' : 'holds up'}: ${stop.cases}.`,
    sayPace: (c: Constraint, at: string, _graph: unknown, opts: { key: string | null; tried?: { done: number; was: number } }) =>
      c.at === at ? 'It sets the pace of this run.' : opts.tried ? `Tried: one more at once here gets ${opts.tried.done} done, was ${opts.tried.was}.` : `${c.at} sets the pace of this run.`,
  }
})

const FRAME = 1 / 60
const run = () => useRun.getState()
const ui = () => useUI.getState()
const HOUR = 3600

function watch(seconds: number): void {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) advancePlayback(FRAME, true)
}

/** One frame, as the scene draws it: the clock, then every look. */
function frame(): void {
  advancePlayback(FRAME, true)
  looks()
}

const SHAPES = ['tickets', 'agent', 'model', 'reviewer', 'merged']
const CONNECTORS = ['toAgent', 'askModel', 'toReviewer', 'toMerged']
const looks = (): Array<WaitSign | undefined> => {
  for (const id of CONNECTORS) connectorLook(id)
  return SHAPES.map((id) => stationLook(id).wait)
}
const signs = (): Record<string, string> => Object.fromEntries(SHAPES.flatMap((id) => (stationLook(id).wait ? [[id, `${stationLook(id).wait?.sign}:${stationLook(id).wait?.text}`]] : [])))

const wait = (over: Partial<Wait> = {}): Wait => ({ at: 'agent', cause: 'full', line: true, cases: [1, 2, 3], since: 0, keeps: [], end: 'reviewer', via: ['toReviewer'], through: [], ends: 'at', until: 9 * HOUR, then: 'reviewer', guess: false, ...over })
const stop = (over: Partial<Stop> = {}): Stop => ({ at: 'reviewer', cause: 'closed', cases: 403, from: ['reviewer', 'agent'], has: [], ends: 'at', until: 9 * HOUR, free: null, ...over })
/** A row of the runtime's trail: what a whole run of a what-if came to; `at`: the one shape it changes. */
const row = (whatIf: string | null, at: string | undefined, done: number): TriedRun => ({ whatIf, name: whatIf ?? 'No what-if', ground: '', summary: { totals: { done } } as TriedRun['summary'], constraint: null, ...(at === undefined ? {} : { at }) })
const NAMED: Constraint = { none: null, at: 'reviewer', seenAt: null, kind: 'hours', rule: false, limits: 'done', share: 0.5, closedShare: 0.7, also: null, second: null, room: [], moment: 0, usual: false }

/** The fixture (or another drawing) on the stage with a stream of four hours, in time, at the start. */
function load(spec = lineWithReviewer()): void {
  show([scenario({ id: 's_load', name: 'Load', load: 'stream', clock: { lasts: 4 * HOUR } })], spec)
  ui().setFactoryView('simulate')
  run().setPart('load')
  run().setMotion('time')
  run().ensure()
  watch(0.5)
  expect(run().run?.part).toBe('load')
  expect(run().motion).toBe('time')
}

/** The fixture on the stage with its lead, in steps, before the first. */
function lead(): void {
  show([scenario({ id: 's_one', name: 'One' })])
  ui().setFactoryView('build')
  run().ensure()
  watch(0.5)
  expect(run().run?.part).toBe('lead')
  expect(run().motion).toBe('beats')
}

function show(scenarios: Scenario[], spec = lineWithReviewer()): void {
  const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
  doc.factory = { scenarios, kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
  useDoc.getState().setDocument(doc)
  watch(0.5)
}

beforeEach(() => {
  vi.useFakeTimers()
  said.at = null
  said.asked = []
  said.held = []
  said.card = null
  useUI.setState({
    appMode: 'factory',
    factoryView: 'build',
    scenarioId: null,
    toasts: [],
    lens: { build: 'none', story: 'none', simulate: 'none', observe: 'none', bottleneck: 'none', movie: 'none', phases: 'none' },
    selection: { nodeIds: [], edgeIds: [] },
    hoveredNodeId: null,
    hoveredEdgeId: null,
    presenting: false,
    exporting: false,
    shownNodeIds: null,
    shownBy: null,
    waits: true,
    waitCard: null,
  })
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: false, cameraHeld: false, lensGroups: null, spotlight: null, constraint: null, caption: null })
})

afterEach(() => {
  hideRun(false)
  stillPicture(false)
  if (run().playing) run().pause()
  useUI.setState({ waits: true, waitCard: null })
  vi.useRealTimers()
})

describe('one sign a shape, its text and its tie (T2.2)', () => {
  it('puts "holds work up" where a chain ends and "waits" where work stands still for it, each with its text, and the tie between them', () => {
    said.at = () => ({ waits: [wait()], stops: [stop()] })
    load()
    run().seek(HOUR)
    watch(0.3)
    expect(signs()).toEqual({ agent: 'waits:3 wait', reviewer: 'holds:closed · holds up 403' })
    expect(stationLook('reviewer').wait).toMatchObject({ sign: 'holds', cause: 'closed', line: true, count: 403, keeps: false, never: false, tone: 'plain', pace: false, beat: 1, past: false })
    expect(stationLook('agent').wait).toMatchObject({ sign: 'waits', cause: 'full', line: true, count: 3, past: false })
    // The dashes travel along the connector, toward what holds the work up, and end in a bar there.
    expect(connectorLook('toReviewer').tie).toMatchObject({ toward: 'to', end: 'bar', never: false })
    for (const id of ['toAgent', 'askModel', 'toMerged']) expect('tie' in connectorLook(id)).toBe(false)
    expect(stageTies()).toEqual([])
    expect(stageWaits()).toMatchObject({ any: true, causes: ['closed'], shown: null, says: 'reviewer holds up: 403.' })
  })

  it('says the cause in a word and the work with its unit, one piece of work in the singular', () => {
    said.at = () => ({
      waits: [wait({ at: 'tickets', cause: 'machine', line: false, cases: [7], end: 'model', via: [], keeps: ['tickets'] })],
      stops: [stop({ at: 'agent', cause: 'full', cases: 186 }), stop({ at: 'model', cause: 'machine', cases: 1 })],
    })
    load()
    run().seek(HOUR)
    watch(0.3)
    expect(signs()).toEqual({ tickets: 'waits:1 waits', agent: 'holds:all 4 busy · holds up 186', model: 'holds:no machine · holds up 1' })
    // Held work keeps its place: the lock; and no connector ties the two: an arc, not a tie on a connector.
    expect(stationLook('tickets').wait).toMatchObject({ line: false, keeps: true, cause: 'machine' })
    expect(stageTies()).toMatchObject([{ id: 'tickets>model', from: 'tickets', to: 'model', end: 'bar', away: null, never: false }])
    expect(stageTies().length).toBe(1)
    // The legend names the glyphs that are on the stage, those that stand for most work first.
    expect(stageWaits().causes).toEqual(['full', 'machine'])
  })

  it('says "12 of 20" at a batch and "1 of 3 missing" at a join where the reader hands the numbers on, and the count where it does not', () => {
    const batch = wait({ at: 'agent', cause: 'batch', line: false, cases: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], end: 'agent', via: [], of: 20 })
    const join = wait({ at: 'merged', cause: 'parts', line: false, cases: [21, 22, 23], end: 'reviewer', via: ['toMerged'], of: 3, missing: 1 })
    said.at = () => ({ waits: [batch, join], stops: [stop({ at: 'agent', cause: 'batch', cases: 12, from: ['agent'] }), stop({ at: 'reviewer', cause: 'full', cases: 3, from: ['merged'] })] })
    load()
    run().seek(HOUR)
    watch(0.3)
    expect(signs()).toEqual({ agent: 'holds:batch · 12 of 20', reviewer: 'holds:busy · holds up 3', merged: 'waits:1 of 3 missing' })
    // The numbers that are ranked by stay the pieces of work.
    expect(stationLook('agent').wait).toMatchObject({ cause: 'batch', count: 12 })
    expect(stationLook('merged').wait).toMatchObject({ cause: 'parts', count: 3, line: false })
    // Without the reader's numbers: the work that waits, as before; and more than a batch's worth is said as work.
    said.at = () => ({
      waits: [{ ...batch, of: undefined }, { ...join, of: undefined, missing: undefined }],
      stops: [stop({ at: 'agent', cause: 'batch', cases: 12, from: ['agent'] }), stop({ at: 'reviewer', cause: 'full', cases: 3, from: ['merged'] })],
    })
    run().seek(HOUR + 60)
    watch(0.3)
    expect(signs()).toEqual({ agent: 'holds:batch · holds up 12', reviewer: 'holds:busy · holds up 3', merged: 'waits:3 wait' })
    said.at = () => ({ waits: [{ ...batch, of: 8 }], stops: [stop({ at: 'agent', cause: 'batch', cases: 12, from: ['agent'] })] })
    run().seek(HOUR + 120)
    watch(0.3)
    expect(signs()).toEqual({ agent: 'holds:batch · holds up 12' })
    // Under the lens Waiting the line under this shape has nothing to say (no work stands at the agent in the
    // record), so the sign keeps its text.
    ui().setLens('waiting')
    watch(0.3)
    expect(stationLook('agent').badge).toBeNull()
    expect(signs()).toEqual({ agent: 'holds:batch · holds up 12' })
  })

  it('says all the work that stands still at a shape that waits, the bar aside, where the reader hands the number on', () => {
    // Three pieces of work have stood at the agent a beat or more, and two more stand there that have not: five in all.
    said.at = () => ({ waits: [wait({ standing: 5 })], stops: [stop({ cases: 3, standing: 5, from: ['agent'] })] })
    load()
    said.asked = []
    run().seek(HOUR)
    watch(0.3)
    // One number on one screen: five at the agent and five at the reviewer.
    expect(signs()).toEqual({ agent: 'waits:5 wait', reviewer: 'holds:closed · holds up 5' })
    expect(stationLook('agent').wait).toMatchObject({ count: 5 })
    expect(stationLook('reviewer').wait).toMatchObject({ count: 5 })
    // The reader is asked once for a moment: the number is its own, not a second reading.
    expect(new Set(said.asked.map((ask) => ask.time)).size).toBe(said.asked.length)
    // Two waits at one shape: every piece of work once, those under the bar with them.
    said.at = () => ({
      waits: [wait({ standing: 5 }), wait({ cause: 'answer', line: false, cases: [3, 9], end: null, via: [], standing: 4 })],
      stops: [stop({ cases: 3, standing: 5, from: ['agent'] })],
    })
    run().seek(HOUR + 60)
    watch(0.3)
    // 1, 2, 3 and 9 are told, two more stand for the reviewer and two more for the answer.
    expect(signs()).toEqual({ agent: 'waits:8 wait', reviewer: 'holds:closed · holds up 5' })
    // Without the reader's number: the work whose wait is told, as before.
    said.at = () => ({ waits: [wait()], stops: [stop({ cases: 3, from: ['agent'] })] })
    run().seek(HOUR + 120)
    watch(0.3)
    expect(signs()).toEqual({ agent: 'waits:3 wait', reviewer: 'holds:closed · holds up 3' })
  })

  it('a wait that never ends is the one thing in the tone bad; a tie where somebody is at work ends in a dot', () => {
    said.at = () => ({ waits: [wait({ ends: 'never', until: null }), wait({ at: 'tickets', end: null, via: ['toAgent'], cases: [9] })], stops: [stop({ ends: 'never', until: null })] })
    load()
    run().seek(HOUR)
    watch(0.3)
    expect(stationLook('reviewer').wait).toMatchObject({ never: true, tone: 'bad' })
    expect(stationLook('agent').wait).toMatchObject({ never: true, tone: 'bad' })
    expect(stationLook('tickets').wait).toMatchObject({ never: false, tone: 'plain' })
    expect(connectorLook('toReviewer').tie).toMatchObject({ end: 'bar', never: true })
    expect(connectorLook('toAgent').tie).toMatchObject({ toward: 'to', end: 'dot', never: false })
  })

  it('a line under a shape that a run counted is not on a stage that says only what the drawing says', () => {
    load()
    ui().setLens('waiting')
    run().seek(HOUR)
    watch(0.3)
    expect(stationLook('reviewer').badge?.text).toMatch(/^\d+ waiting/)
    showRunNumbers(false)
    try {
      run().seek(HOUR + 60)
      watch(0.3)
      expect(stationLook('reviewer').badge).toBeNull()
    } finally {
      showRunNumbers(true)
    }
  })

  it('under the lens Waiting a sign drops its text where the line under its shape speaks and keeps it where that line has nothing to say; with the signs off, in Basic and with the run left out nothing is there', () => {
    said.at = () => ({ waits: [wait()], stops: [stop()] })
    load()
    run().seek(HOUR)
    watch(0.3)
    const plain = signs()
    expect(plain).toEqual({ agent: 'waits:3 wait', reviewer: 'holds:closed · holds up 403' })
    const whole = stationLook('agent').wait
    ui().setLens('waiting')
    watch(0.3)
    // One place says a thing: in the record work stands in line at the reviewer, so the lens's line says it there
    // and the sign drops its text; at the agent that line has nothing to say, and the sign keeps what it says
    // under every other lens (no thing is said nowhere).
    expect(stationLook('reviewer').badge?.text).toMatch(/^\d+ waiting/)
    expect(stationLook('agent').badge).toBeNull()
    expect(signs()).toEqual({ agent: 'waits:3 wait', reviewer: 'holds:null' })
    // A sign that keeps its text is the very sign of the other lens; the one that drops it differs in its text alone.
    expect(stationLook('agent').wait).toBe(whole)
    expect(stationLook('reviewer').wait).toMatchObject({ sign: 'holds', cause: 'closed', count: 403, text: null })
    ui().setLens('none')
    watch(0.3)
    expect(signs()).toEqual(plain)
    const nothing = (): void => {
      for (const id of SHAPES) expect('wait' in stationLook(id)).toBe(false)
      for (const id of CONNECTORS) expect('tie' in connectorLook(id)).toBe(false)
      expect(stageTies()).toEqual([])
      expect(stageWaits()).toMatchObject({ any: false, causes: [], shown: null, says: null })
      expect(waitCard({ node: 'reviewer' })).toBeNull()
      expect(restBeatsFrom()).toBeNull()
    }
    useUI.setState({ waits: false })
    nothing()
    useUI.setState({ waits: true })
    expect(Object.keys(signs())).toEqual(['agent', 'reviewer'])
    hideRun(true)
    nothing()
    hideRun(false)
    useUI.setState({ appMode: 'basic' })
    nothing()
    useUI.setState({ appMode: 'factory' })
    expect(Object.keys(signs())).toEqual(['agent', 'reviewer'])
  })

  it('under the lens Waiting a "holds work up" sign whose work stands elsewhere keeps its words beside the line of its own shape: the line silences it only where that work stands at the shape itself', () => {
    // The reviewer holds up three pieces of work that stand at the agent. In the record work stands in line at the
    // reviewer too, so a line stands under it: that line says nothing of the three at the agent.
    said.at = () => ({ waits: [wait()], stops: [stop({ cases: 3, from: ['agent'] })] })
    load()
    run().seek(HOUR)
    watch(0.3)
    expect(signs()).toEqual({ agent: 'waits:3 wait', reviewer: 'holds:closed · holds up 3' })
    const whole = stationLook('reviewer').wait
    expect(whole).toMatchObject({ sign: 'holds', line: false })
    ui().setLens('waiting')
    watch(0.3)
    expect(stationLook('reviewer').badge?.text).toMatch(/^\d+ waiting/)
    // The very sign of the other lens, beside the line: no thing is said nowhere.
    expect(stationLook('reviewer').wait).toBe(whole)
    expect(signs()).toEqual({ agent: 'waits:3 wait', reviewer: 'holds:closed · holds up 3' })
    // Once the work it holds up stands at the reviewer itself, the line under it says that work and the sign leaves its text to it.
    said.at = () => ({ waits: [], stops: [stop({ cases: 3, from: ['reviewer'] })] })
    run().seek(HOUR + 60)
    watch(0.3)
    expect(stationLook('reviewer').badge?.text).toMatch(/^\d+ waiting/)
    expect(stationLook('reviewer').wait).toMatchObject({ sign: 'holds', line: true, text: null })
    // The bottleneck's sign: both of its lines where its work stands elsewhere; "sets the pace" alone where the
    // line under it says the rest.
    useRun.setState({ constraint: NAMED })
    said.at = () => ({ waits: [wait()], stops: [stop({ cases: 3, from: ['agent'] })] })
    run().seek(HOUR + 120)
    watch(0.3)
    expect(stationLook('reviewer').badge?.text).toMatch(/^\d+ waiting/)
    expect(stationLook('reviewer').wait).toMatchObject({ pace: true, line: false, text: 'closed · holds up 3\nsets the pace' })
    said.at = () => ({ waits: [], stops: [stop({ cases: 3, from: ['reviewer'] })] })
    run().seek(HOUR + 180)
    watch(0.3)
    expect(stationLook('reviewer').badge?.text).toMatch(/^\d+ waiting/)
    expect(stationLook('reviewer').wait).toMatchObject({ pace: true, line: true, text: 'sets the pace' })
    // Under any other lens the whole text again.
    ui().setLens('none')
    watch(0.3)
    expect(stationLook('reviewer').wait!.text).toBe('closed · holds up 3\nsets the pace')
  })
})

describe('which moment is asked (T2.1)', () => {
  it('in time: with the bar of one beat of the sign on screen, four times a second of watching and at a seek, never every frame', () => {
    load()
    said.asked = []
    run().seek(HOUR)
    frame()
    expect(said.asked.map((ask) => ask.time)).toEqual([HOUR])
    // Four hours play in 45 s of watching: one beat of 1.6 s is 512 s of the run, and never under the minute.
    expect(said.asked[0].opts).toEqual({ scope: '', least: (4 * HOUR * 1.6) / 45, orVisit: false })
    // The same bar is handed to whoever asks the reader about the moment on the stage.
    expect(stageLeast()).toBe((4 * HOUR * 1.6) / 45)
    // And the moment the signs are of: in time the playhead's.
    expect(stageMoment()).toBe(HOUR)
    said.asked = []
    run().play()
    for (let i = 0; i < 60; i++) frame()
    expect(stageMoment()).toBe(runInternals.head.time)
    expect(stageMoment()).toBeGreaterThan(HOUR)
    // A second of watching: four readings, give or take the one a quarter begins with.
    expect(said.asked.length).toBeGreaterThanOrEqual(3)
    expect(said.asked.length).toBeLessThanOrEqual(5)
    run().pause()
    frame()
    said.asked = []
    for (let i = 0; i < 30; i++) looks()
    expect(said.asked).toEqual([])
  })

  it('in steps: once a step, for the moment its last move has arrived, shown when the glide is over and not before', () => {
    lead()
    const beats = runBeats()
    const record = run().run!
    const arrives = (index: number): number => Math.max(...beats[index].moves.map((id) => record.spans.find((span) => span.id === id)!.end))
    said.at = (time) => (time === arrives(1) ? { waits: [], stops: [stop({ cases: 1 })] } : { waits: [], stops: [] })
    said.asked = []
    // Before the first step the signs are of no moment.
    expect(run().beat).toBe(-1)
    expect(stageMoment()).toBeNull()
    run().seekBeat(0)
    watch(0.1)
    looks()
    expect(said.asked.map((ask) => ask.time)).toEqual([arrives(0)])
    expect(said.asked[0].opts).toEqual({ scope: '', least: 60, orVisit: true })
    expect(stageLeast()).toBe(60)
    // The moment that was asked is the one passed on, for whoever asks the reader about the stage (Alt+G).
    expect(stageMoment()).toBe(arrives(0))
    expect(signs()).toEqual({})
    // The next step: nothing is asked and nothing shows while the work is still on its way.
    said.asked = []
    run().stepForward()
    for (let i = 0; i < 30; i++) frame()
    expect(run().beat).toBe(1)
    expect(said.asked).toEqual([])
    expect(signs()).toEqual({})
    // Through the glide the moment is still that of the step before, as the signs are.
    expect(stageMoment()).toBe(arrives(0))
    // The glide is over: asked once, for the moment the last move arrived (later than the step's start), and shown.
    for (let i = 0; i < 40; i++) frame()
    expect(said.asked.map((ask) => ask.time)).toEqual([arrives(1)])
    expect(arrives(1)).toBeGreaterThanOrEqual(beats[1].start)
    expect(stageMoment()).toBe(arrives(1))
    expect(signs()).toEqual({ reviewer: 'holds:closed · holds up 1' })
    for (let i = 0; i < 60; i++) frame()
    expect(said.asked.length).toBe(1)
    // What was shown stays through the glide of the step after it, and goes when that glide is over.
    run().stepForward()
    for (let i = 0; i < 30; i++) frame()
    expect(signs()).toEqual({ reviewer: 'holds:closed · holds up 1' })
    expect(stageMoment()).toBe(arrives(1))
    for (let i = 0; i < 40; i++) frame()
    expect(signs()).toEqual({})
    expect(stageMoment()).toBe(arrives(2))
    // With the signs turned off the moment is the same (the key keeps its moment as it keeps its bar), and with no run there is none.
    useUI.setState({ waits: false })
    expect(stageMoment()).toBe(arrives(2))
    useUI.setState({ waits: true })
    useDoc.getState().setDocument(factoryDoc([], []))
    watch(0.5)
    expect(run().run).toBeNull()
    expect(stageMoment()).toBeNull()
  })
})

describe('the names the sentences say (a rename makes no new run)', () => {
  it('reads the drawing as it is named now: after a rename the reader is asked again on the same record with the new name; a shape that is only moved asks nothing', () => {
    said.at = () => ({ waits: [wait()], stops: [stop()] })
    load()
    run().seek(HOUR)
    frame()
    const record = run().run
    expect(said.asked[said.asked.length - 1].named).toBe('Reviewer')
    said.asked = []
    // Moved: the drawing is another object and no name is another. What was read stands, and the reader keeps what it worked out.
    const { position } = useDoc.getState().doc.nodes.agent
    useDoc.getState().updateNode('agent', { position: { ...position, x: position.x + 40 } })
    watch(0.5)
    frame()
    expect(run().run).toBe(record)
    expect(stationLook('reviewer').wait).toMatchObject({ sign: 'holds', count: 403 })
    expect(said.asked).toEqual([])
    // Renamed, as the panel writes it: the same record (words alone changed), asked again at the same moment, and the graph handed in has the new name.
    useDoc.getState().updateNode('reviewer', { label: 'Night reviewer' })
    watch(0.5)
    frame()
    expect(run().run).toBe(record)
    expect(said.asked.map((ask) => [ask.time, ask.named])).toEqual([[HOUR, 'Night reviewer']])
    expect(stationLook('reviewer').wait).toMatchObject({ sign: 'holds', count: 403 })
  })
})

describe('the shapes of the step in hand', () => {
  it('hands out the shapes the step touches, lit or not; none before the first step, in time, in Basic, with the run left out and with no run', () => {
    lead()
    const beats = runBeats()
    // Before the first step: none.
    expect(run().beat).toBe(-1)
    expect(stepShapes()).toEqual([])
    run().seekBeat(1)
    watch(0.1)
    expect(beats[1].nodes.length).toBeGreaterThan(0)
    expect(stepShapes()).toEqual(beats[1].nodes)
    // Whether or not the step is lit: with the dimming off every shape is drawn as usual, and the step's shapes are still said.
    expect(run().lightBeats).toBe(false)
    for (const id of SHAPES) expect(stationLook(id).emphasis).toBe(1)
    run().setLightBeats(true)
    watch(0.5)
    expect(stepShapes()).toEqual(beats[1].nodes)
    expect(SHAPES.filter((id) => stationLook(id).emphasis === 1).sort()).toEqual([...beats[1].nodes].sort())
    run().setLightBeats(false)
    watch(0.5)
    // The same list for as long as the step is the same, and the next step's from the moment it is taken.
    expect(stepShapes()).toBe(stepShapes())
    run().stepForward()
    expect(stepShapes()).toEqual(beats[2].nodes)
    for (let i = 0; i < 60; i++) frame()
    // Nothing of a run in Basic, nor in a picture taken without the run.
    useUI.setState({ appMode: 'basic' })
    expect(stepShapes()).toEqual([])
    useUI.setState({ appMode: 'factory' })
    hideRun(true)
    expect(stepShapes()).toEqual([])
    hideRun(false)
    expect(stepShapes()).toEqual(beats[2].nodes)
    // In time a run has no step in hand; and with no run there is none.
    run().setMotion('time')
    expect(stepShapes()).toEqual([])
    run().setMotion('beats')
    useDoc.getState().setDocument(factoryDoc([], []))
    for (let i = 0; i < 30; i++) frame()
    expect(run().run).toBeNull()
    expect(stepShapes()).toEqual([])
  })
})

describe('the beat (T2.2)', () => {
  it('one sign beats while the scenario plays, from the moment it appears; at rest every sign is at 1 and the three beats are the wall clock\'s', () => {
    said.at = () => ({ waits: [wait()], stops: [stop(), stop({ at: 'model', cause: 'full', cases: 12 })] })
    load()
    run().seek(HOUR)
    frame()
    expect(looks().map((sign) => sign?.beat)).toEqual([undefined, 1, 1, 1, undefined])
    // At rest the one that beats first showed now: its three beats are played by the scene from this moment.
    const from = restBeatsFrom()
    expect(from).not.toBeNull()
    expect(playbackIsAnimating()).toBe(false)
    run().play()
    const seen: number[] = []
    for (let i = 0; i < 96; i++) {
      frame()
      seen.push(stationLook('reviewer').wait!.beat)
      // The shape that holds most work up beats; the other and the one that waits stand still.
      expect(stationLook('model').wait!.beat).toBe(1)
      expect(stationLook('agent').wait!.beat).toBe(1)
    }
    expect(restBeatsFrom()).toBeNull()
    // 1.6 s of watching: the beat left 1 at once and went through one whole beat.
    expect(seen[0]).toBeLessThan(0.05)
    expect(Math.max(...seen)).toBeGreaterThan(0.95)
    expect(seen.every((beat) => beat >= 0 && beat < 1)).toBe(true)
    run().pause()
    frame()
    expect(looks().map((sign) => sign?.beat)).toEqual([undefined, 1, 1, 1, undefined])
    // The same sign has been the one that beats all along: no three beats anew.
    expect(restBeatsFrom()).toBe(from)
    // None in a capture.
    useUI.setState({ exporting: true })
    expect(restBeatsFrom()).toBeNull()
    useUI.setState({ exporting: false })
  })

  it('in a single picture every sign stands at its fullest, also while the scenario plays; a clip\'s frames beat', () => {
    said.at = () => ({ waits: [wait()], stops: [stop()] })
    load()
    run().seek(HOUR)
    frame()
    run().play()
    // Play on until the sign that beats is well inside a beat.
    let beat = 1
    for (let i = 0; i < 200 && !(beat > 0.3 && beat < 0.7); i++) {
      frame()
      beat = stationLook('reviewer').wait!.beat
    }
    expect(beat).toBeGreaterThan(0.3)
    expect(beat).toBeLessThan(0.7)
    // The exporter says that it takes one picture: its frames are drawn with no time going by.
    stillPicture(true)
    advancePlayback(0, true)
    expect(looks().map((sign) => sign?.beat)).toEqual([undefined, 1, undefined, 1, undefined])
    expect(stationLook('reviewer').wait).toMatchObject({ sign: 'holds', text: 'closed · holds up 403', beat: 1 })
    // The picture is taken: the sign goes on from where it was.
    stillPicture(false)
    advancePlayback(0, true)
    expect(stationLook('reviewer').wait!.beat).toBe(beat)
    // A clip is not taken with it: while exporting alone the sign beats, frame by frame.
    useUI.setState({ exporting: true })
    const seen: number[] = []
    for (let i = 0; i < 30; i++) {
      frame()
      seen.push(stationLook('reviewer').wait!.beat)
    }
    expect(new Set(seen).size).toBeGreaterThan(20)
    useUI.setState({ exporting: false })
    run().pause()
  })

  it('while a load with a bottleneck named plays only the bottleneck\'s sign beats, and it is the one with the second rim', () => {
    said.at = () => ({ waits: [], stops: [stop({ cases: 40 }), stop({ at: 'agent', cause: 'full', cases: 186 })] })
    // As a view hands it in: the store reads it once a record, in idle time.
    const back = registerConstraint(() => NAMED)
    load()
    vi.advanceTimersByTime(300)
    watch(0.1)
    // (Held here whatever the store has made of it by now: this test is of the stage.)
    if (run().constraint === null) useRun.setState({ constraint: NAMED })
    expect(run().constraint).toEqual(NAMED)
    run().seek(HOUR)
    frame()
    expect(stationLook('reviewer').wait).toMatchObject({ pace: true, count: 40 })
    expect(stationLook('agent').wait).toMatchObject({ pace: false, count: 186 })
    // The one that sets the pace says so in words, on a second line under its text, and no other sign does.
    expect(stationLook('reviewer').wait!.text).toBe('closed · holds up 40\nsets the pace')
    expect(stationLook('agent').wait!.text).toBe('all 4 busy · holds up 186')
    expect(stageWaits().says).toBe('reviewer sets the pace: 40.')
    // Under the lens Waiting the line under the shape says the work that stands there, and the rest of the text
    // gives way to it; the bottleneck's sign keeps its one line "sets the pace": the
    // view Bottleneck opens under this lens, and the stage must show there which shape sets the pace.
    useUI.setState({ lens: { ...ui().lens, simulate: 'waiting' } })
    frame()
    expect(stationLook('reviewer').badge).not.toBeNull()
    expect(stationLook('reviewer').wait).toMatchObject({ pace: true, text: 'sets the pace' })
    useUI.setState({ lens: { ...ui().lens, simulate: 'none' } })
    frame()
    run().play()
    for (let i = 0; i < 30; i++) frame()
    expect(stationLook('reviewer').wait!.beat).toBeLessThan(1)
    expect(stationLook('agent').wait!.beat).toBe(1)
    // The card of the bottleneck ends with what sets the pace, and so does the card of the other shape.
    expect(waitCard({ node: 'reviewer' })).toEqual({ title: 'reviewer holds up 40', lines: ['Closed until Mon 09:00.', 'Who waits.', 'It sets the pace of this run.'] })
    expect(waitCard({ node: 'agent' })?.lines[2]).toBe('reviewer sets the pace of this run.')
    // Once a trial of that shape is in the runtime's trail, the line is its result: a
    // trial of "Prove it" is taken out of the scenario again, and its row says that it was one (T5.5).
    const trail = run().tried
    useRun.setState({ tried: [row(null, undefined, 108), { ...row('w_trial', 'agent', 107), name: 'Trial: Coding agent 5 at once', trial: true }] })
    expect(waitCard({ node: 'agent' })?.lines[2]).toBe('Tried: one more at once here gets 107 done, was 108.')
    expect(waitCard({ node: 'reviewer' })?.lines[2]).toBe('It sets the pace of this run.')
    useRun.setState({ tried: trail })
    // At a moment when the bottleneck holds nothing up, the sign of the shape that holds most work up beats:
    // the one sign that can be told from the signs themselves (`pace`, else the greatest `count`).
    said.at = () => ({ waits: [], stops: [stop({ at: 'agent', cause: 'full', cases: 186 }), stop({ at: 'model', cause: 'full', cases: 3 })] })
    for (let i = 0; i < 150; i++) frame()
    expect(stationLook('reviewer').wait).toBeUndefined()
    expect(stationLook('agent').wait!.beat).toBeLessThan(1)
    expect(stationLook('model').wait!.beat).toBe(1)
    run().pause()
    back()
  })

  it('of two shapes that hold the same number up, the first in the document\'s order beats, whichever the reader names first', () => {
    expect(SHAPES.indexOf('agent')).toBeLessThan(SHAPES.indexOf('model'))
    said.at = () => ({ waits: [], stops: [stop({ at: 'model', cause: 'full', cases: 7 }), stop({ at: 'agent', cause: 'full', cases: 7 })] })
    load()
    run().seek(HOUR)
    frame()
    run().play()
    const seen: number[] = []
    for (let i = 0; i < 96; i++) {
      frame()
      seen.push(stationLook('agent').wait!.beat)
      expect(stationLook('model').wait!.beat).toBe(1)
    }
    expect(seen.every((beat) => beat >= 0 && beat < 1)).toBe(true)
    run().pause()
  })

  it('asks for a frame when the sign that beats first shows on a stage at rest, so that the scene can play its three beats', async () => {
    said.at = (time) => (time >= HOUR ? { waits: [], stops: [stop()] } : { waits: [], stops: [] })
    load()
    frame()
    expect(restBeatsFrom()).toBeNull()
    const touched = vi.spyOn(runInternals, 'touch')
    try {
      run().seek(HOUR)
      frame()
      touched.mockClear()
      // (The seek itself asked for one; the one for the three beats comes once the looks of the frame are made.)
      const from = restBeatsFrom()
      expect(from).not.toBeNull()
      await Promise.resolve()
      await Promise.resolve()
      expect(touched).toHaveBeenCalled()
      // And no more than that: the stage is at rest again.
      touched.mockClear()
      for (let i = 0; i < 5; i++) frame()
      await Promise.resolve()
      expect(touched).not.toHaveBeenCalled()
      expect(restBeatsFrom()).toBe(from)
    } finally {
      touched.mockRestore()
    }
  })

  it('no sign lives under a beat of watching, at any speed', () => {
    for (const speed of [1, 4, 16]) {
      // A wait that is there at one reading and gone at the next eleven: a quarter of a second of watching.
      let asked = 0
      said.at = () => (asked++ % 12 === 0 ? { waits: [], stops: [stop({ cases: 5 })] } : { waits: [], stops: [] })
      load()
      useRun.setState({ speed })
      run().play()
      let since: number | null = null
      let watched = 0
      const lives: number[] = []
      for (let i = 0; i < 600 && run().playing; i++) {
        frame()
        watched += FRAME
        const there = stationLook('reviewer').wait !== undefined
        if (there && since === null) since = watched
        if (!there && since !== null) {
          lives.push(watched - since)
          since = null
        }
      }
      expect(lives.length, `speed ${speed}`).toBeGreaterThan(0)
      for (const life of lives) expect(life, `speed ${speed}`).toBeGreaterThanOrEqual(1.6 - FRAME)
      run().pause()
    }
  })
})

describe('the ties that are drawn, and what is lit while a card shows (T2.4, T2.5)', () => {
  const seven = (): { waits: Wait[]; stops: Stop[] } => ({
    // Six chains with a way of their own, the weakest last, and a seventh that is one shape's own line.
    waits: [
      wait({ at: 'tickets', end: 'agent', via: ['toAgent'], cases: [1] }),
      wait({ at: 'agent', end: 'model', via: ['askModel'], cases: [2] }),
      wait({ at: 'agent', end: 'reviewer', via: ['toReviewer'], cases: [3] }),
      wait({ at: 'reviewer', end: 'merged', via: ['toMerged'], cases: [4] }),
      wait({ at: 'model', end: 'tickets', via: [], cases: [5] }),
      wait({ at: 'merged', end: null, via: ['toMerged'], cases: [6] }),
    ],
    stops: [stop({ at: 'agent', cases: 60 }), stop({ at: 'model', cases: 50 }), stop({ at: 'reviewer', cases: 40 }), stop({ at: 'merged', cases: 30 }), stop({ at: 'tickets', cases: 20 })],
  })

  it('draws five ties at the most, the weakest chain giving way first, says how many are shown, and adds the tie of what is pointed at', () => {
    said.at = seven
    load()
    run().seek(HOUR)
    frame()
    // The chain of one piece of work that nothing holds but time is the weakest: its dot is not drawn.
    expect(connectorLook('toMerged').tie).toMatchObject({ end: 'bar' })
    expect(stageTies().map((tie) => tie.id)).toEqual(['model>tickets'])
    expect(stageWaits().shown).toBe('5 of 6 shown')
    // One sign a shape all the same: every shape here holds work up.
    expect(Object.values(signs()).every((sign) => sign.startsWith('holds:'))).toBe(true)
    useUI.setState({ hoveredNodeId: 'merged' })
    frame()
    expect(stageWaits().shown).toBeNull()
    expect(connectorLook('toMerged').tie).toMatchObject({ end: 'bar' })
    // And the tie of the piece of work that is followed (Observe's), whatever its rank.
    useUI.setState({ hoveredNodeId: null })
    frame()
    expect(stageWaits().shown).toBe('5 of 6 shown')
    run().follow(6, { camera: false })
    frame()
    expect(said.asked[said.asked.length - 1].opts).toMatchObject({ follow: 6 })
    expect(stageWaits().shown).toBeNull()
    run().follow(null)
    frame()
    expect(stageWaits().shown).toBe('5 of 6 shown')
    // Not for a pointer in a picture for an audience: pointing is the editor's own.
    useUI.setState({ hoveredNodeId: 'merged', presenting: true })
    frame()
    expect(stageWaits().shown).toBe('5 of 6 shown')
    useUI.setState({ hoveredNodeId: null, presenting: false })
  })

  it('two waits on one connector are one tie, and its end is that of the wait with most work on it', () => {
    // Five go on by the first connector to the reviewer, who holds them up; one more waits on that connector for somebody who is at work on it.
    const on = wait({ at: 'tickets', cases: [1, 2, 3, 4, 5], via: ['toAgent', 'toReviewer'], through: ['agent'] })
    const one = wait({ at: 'tickets', cases: [9], end: null, via: ['toAgent'], through: ['agent'] })
    said.at = () => ({ waits: [on, one], stops: [stop({ cases: 5, from: ['tickets'] })] })
    load()
    run().seek(HOUR)
    watch(0.3)
    // No dot on the way of the five: the tie goes on, and ends in its bar at the reviewer.
    expect(connectorLook('toAgent').tie).toMatchObject({ toward: 'to', end: null })
    expect(connectorLook('toReviewer').tie).toMatchObject({ toward: 'to', end: 'bar' })
    // Where most of the work on a connector ends there, its end is drawn.
    said.at = () => ({ waits: [{ ...on, cases: [1] }, { ...one, cases: [9, 10, 11] }], stops: [stop({ cases: 1, from: ['tickets'] })] })
    run().seek(HOUR + 60)
    watch(0.3)
    expect(connectorLook('toAgent').tie).toMatchObject({ end: 'dot' })
    expect(connectorLook('toReviewer').tie).toMatchObject({ end: 'bar' })
    // Of equals the end that is drawn wins.
    said.at = () => ({ waits: [{ ...on, cases: [1] }, one], stops: [stop({ cases: 1, from: ['tickets'] })] })
    run().seek(HOUR + 120)
    watch(0.3)
    expect(connectorLook('toAgent').tie).toMatchObject({ end: 'dot' })
    // A wait that never ends marks the connector it shares, whichever end is drawn.
    said.at = () => ({ waits: [on, { ...one, ends: 'never', until: null }], stops: [stop({ cases: 5, from: ['tickets'] })] })
    run().seek(HOUR + 180)
    watch(0.3)
    expect(connectorLook('toAgent').tie).toMatchObject({ end: null, never: true })
    expect(connectorLook('toReviewer').tie).toMatchObject({ end: 'bar', never: false })
  })

  it('lays what no connector carries in the order in which it gives way last, and its dashes travel as a connector\'s do', () => {
    // Three chains with no connector between their ends: three arcs.
    said.at = () => ({
      waits: [wait({ at: 'tickets', end: 'reviewer', via: [], cases: [1] }), wait({ at: 'tickets', end: 'model', via: [], cases: [2] }), wait({ at: 'agent', end: 'merged', via: [], cases: [3] })],
      stops: [stop({ at: 'reviewer', cases: 10 }), stop({ at: 'model', cases: 30 }), stop({ at: 'merged', cases: 20 })],
    })
    load()
    run().seek(HOUR)
    frame()
    // The weakest chain last.
    expect(stageTies().map((tie) => tie.id)).toEqual(['tickets>model', 'agent>merged', 'tickets>reviewer'])
    // The chain of what is pointed at before the others; the bottleneck's first of all.
    useUI.setState({ hoveredNodeId: 'merged' })
    frame()
    expect(stageTies().map((tie) => tie.id)).toEqual(['agent>merged', 'tickets>model', 'tickets>reviewer'])
    useRun.setState({ constraint: NAMED })
    frame()
    expect(stageTies().map((tie) => tie.id)).toEqual(['tickets>reviewer', 'agent>merged', 'tickets>model'])
    useUI.setState({ hoveredNodeId: null })
    useRun.setState({ constraint: null })
    frame()
    // At rest the list is the same list and its dashes stand still; while the scenario plays they travel one dash a second.
    const still = stageTies()
    expect(stageTies()).toBe(still)
    expect(still.every((tie) => typeof tie.travel === 'number' && tie.travel >= 0 && tie.travel < 1)).toBe(true)
    run().play()
    frame()
    const one = stageTies()[0].travel!
    for (let i = 0; i < 15; i++) frame()
    const later = stageTies()[0].travel!
    expect((later - one + 1) % 1).toBeCloseTo(15 * FRAME, 5)
    expect(stageTies().every((tie) => tie.travel === later)).toBe(true)
    run().pause()
    frame()
    expect(stageTies()[0].travel).toBe(stageTies()[0].travel)
    expect(stageTies()).toBe(stageTies())
  })

  it('lights the chain of a wait\'s card while that card shows, over a view\'s spotlight, and gives the stage back when it goes', () => {
    said.at = () => ({ waits: [wait()], stops: [stop()] })
    load()
    run().seek(HOUR)
    frame()
    useRun.setState({ spotlight: { nodes: ['tickets'], edges: [] } })
    watch(0.5)
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([1, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK])
    // The bare hover lights nothing.
    useUI.setState({ hoveredNodeId: 'reviewer' })
    watch(0.5)
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([1, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK])
    ui().setWaitCard({ node: 'reviewer' })
    watch(0.5)
    looks()
    watch(0.5)
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([STEPPED_BACK, 1, STEPPED_BACK, 1, STEPPED_BACK])
    expect(CONNECTORS.map((id) => connectorLook(id).emphasis)).toEqual([STEPPED_BACK, STEPPED_BACK, 1, STEPPED_BACK])
    // The signs never decide what is lit: they are on the stage as they were.
    expect(Object.keys(signs())).toEqual(['agent', 'reviewer'])
    ui().setWaitCard(null)
    watch(0.5)
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([1, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK])
    expect(run().spotlight).toEqual({ nodes: ['tickets'], edges: [] })
  })

  it('in front of a room the chain of a wait\'s card is what is marked, as it is the first of what is lit everywhere (2.8)', () => {
    said.at = () => ({ waits: [wait()], stops: [stop()] })
    lead()
    run().seekBeat(0)
    frame()
    useUI.setState({ presenting: true, roomLight: true })
    ui().setWaitCard({ node: 'reviewer' })
    watch(0.5)
    looks()
    watch(0.5)
    expect(run().motion).toBe('beats')
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([0.7, 1, 0.7, 1, 0.7])
    expect(SHAPES.map((id) => stationLook(id).lit ?? 0)).toEqual([0, 1, 0, 1, 0])
    expect(CONNECTORS.map((id) => connectorLook(id).lit ?? 0)).toEqual([0, 0, 1, 0])
    // The spotlight off: the card lights its chain no more than anything lights anything.
    useUI.setState({ roomLight: false })
    watch(0.5)
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([1, 1, 1, 1, 1])
    expect(SHAPES.map((id) => stationLook(id).lit ?? 0)).toEqual([0, 0, 0, 0, 0])
    useUI.setState({ roomLight: true, presenting: false })
  })

  it('hands out the chain of the card that shows (`chainOfCard`): at the call, the same object while it stands, null with no card, with the signs off and with the run left out', () => {
    said.at = () => ({ waits: [wait()], stops: [stop()] })
    load()
    run().seek(HOUR)
    frame()
    expect(chainOfCard()).toBeNull()
    // A card set the moment before has its chain, with no frame between: what waits, the connector between, what holds it up.
    ui().setWaitCard({ node: 'reviewer' })
    const chain = chainOfCard()
    expect(chain).toEqual({ nodes: ['agent', 'reviewer'], edges: ['toReviewer'] })
    frame()
    expect(chainOfCard()).toBe(chain)
    // The card of the shape that waits, and of the connector that carries the tie: the same chain.
    ui().setWaitCard({ node: 'agent' })
    expect(chainOfCard()).toEqual({ nodes: ['agent', 'reviewer'], edges: ['toReviewer'] })
    ui().setWaitCard({ edge: 'toReviewer' })
    expect(chainOfCard()).toEqual({ nodes: ['agent', 'reviewer'], edges: ['toReviewer'] })
    // A shape nothing waits at lights nothing.
    ui().setWaitCard({ node: 'tickets' })
    expect(chainOfCard()).toBeNull()
    ui().setWaitCard({ node: 'reviewer' })
    expect(chainOfCard()).not.toBeNull()
    useUI.setState({ waits: false })
    expect(chainOfCard()).toBeNull()
    useUI.setState({ waits: true })
    expect(chainOfCard()).not.toBeNull()
    hideRun(true)
    expect(chainOfCard()).toBeNull()
    hideRun(false)
    ui().setWaitCard(null)
    expect(chainOfCard()).toBeNull()
  })

  it('in a picture nothing is lit for a card: what it had lit is given back at once, with no time going by', () => {
    said.at = () => ({ waits: [wait()], stops: [stop()] })
    load()
    run().seek(HOUR)
    frame()
    useRun.setState({ spotlight: { nodes: ['tickets'], edges: [] } })
    watch(0.5)
    ui().setWaitCard({ node: 'reviewer' })
    watch(0.5)
    looks()
    watch(0.5)
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([STEPPED_BACK, 1, STEPPED_BACK, 1, STEPPED_BACK])
    // A picture is taken with the pointer still resting there: its frames are drawn with no time going by.
    useUI.setState({ exporting: true })
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([1, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK])
    expect(CONNECTORS.map((id) => connectorLook(id).emphasis)).toEqual([STEPPED_BACK, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK])
    advancePlayback(0, true)
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([1, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK])
    // The scene takes its card back in the first drawing: nothing changes for it.
    ui().setWaitCard(null)
    advancePlayback(0, true)
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([1, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK])
    // The signs are part of the picture: they stay.
    expect(Object.keys(signs())).toEqual(['agent', 'reviewer'])
    // A card that went a moment before the picture: its ease is not left half way either.
    useUI.setState({ exporting: false })
    ui().setWaitCard({ node: 'reviewer' })
    watch(1)
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([STEPPED_BACK, 1, STEPPED_BACK, 1, STEPPED_BACK])
    ui().setWaitCard(null)
    watch(0.05)
    expect(stationLook('agent').emphasis).toBeGreaterThan(STEPPED_BACK)
    expect(stationLook('agent').emphasis).toBeLessThan(1)
    useUI.setState({ exporting: true })
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([1, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK])
    // After the picture the stage is as a view's spotlight has it, and a card lights its chain again.
    useUI.setState({ exporting: false })
    watch(0.5)
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([1, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK])
    ui().setWaitCard({ node: 'reviewer' })
    watch(1)
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([STEPPED_BACK, 1, STEPPED_BACK, 1, STEPPED_BACK])
    ui().setWaitCard(null)
    watch(0.5)
    expect(SHAPES.map((id) => stationLook(id).emphasis)).toEqual([1, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK, STEPPED_BACK])
  })

  it('has a card for a shape, for a connector that carries a tie and a line more for a piece of work', () => {
    said.at = () => ({ waits: [wait()], stops: [stop()] })
    load()
    run().seek(HOUR)
    frame()
    expect(waitCard({ node: 'reviewer' })).toEqual({ title: 'reviewer holds up 403', lines: ['Closed until Mon 09:00.', 'Who waits.', 'A third line.'] })
    expect(waitCard({ node: 'agent' })).toEqual({ title: '3 wait in agent', lines: ['For Reviewer.'] })
    expect(waitCard({ edge: 'toReviewer' })).toEqual({ title: 'agent waits for reviewer', lines: ['By way of nothing.'] })
    expect(waitCard({ edge: 'toAgent' })).toBeNull()
    expect(waitCard({ node: 'tickets' })).toBeNull()
    const item = run().run!.items[0]
    expect(waitCard({ item: item.id })).toEqual({ title: '', lines: [`Work ${item.case} waits.`] })
  })

  it('leaves the card of a shape that holds work up and also waits as its own sentences say it: the line about its own wait is not written over', () => {
    // Reviewer holds work up and waits itself, for Merged: `sayStop` says both (its third line).
    said.at = () => ({ waits: [wait(), wait({ at: 'reviewer', end: 'merged', via: ['toMerged'], cases: [7] })], stops: [stop(), stop({ at: 'merged', cause: 'full', cases: 1, from: ['reviewer'] })] })
    load()
    run().seek(HOUR)
    frame()
    expect(stationLook('reviewer').wait).toMatchObject({ sign: 'holds' })
    expect(waitCard({ node: 'reviewer' })).toEqual({ title: 'reviewer holds up 403', lines: ['Closed until Mon 09:00.', 'Who waits.', 'A third line.'] })
  })

  it('says where the other end is when it is not on the stage, and draws a stub toward it', () => {
    said.at = () => ({ waits: [wait()], stops: [stop()] })
    load()
    run().seek(HOUR)
    frame()
    ui().showOnly(['tickets', 'agent', 'model', 'merged'], 'person')
    frame()
    expect('tie' in connectorLook('toReviewer')).toBe(false)
    expect(stageTies()).toMatchObject([{ id: 'agent>reviewer', from: 'agent', to: 'reviewer', end: 'away', away: 'Left out by show only', never: false }])
    expect(stageTies().length).toBe(1)
    expect(Object.keys(signs())).toEqual(['agent'])
    // And the card of what waits says where the other end is, by its name (T6.3).
    expect(waitCard({ node: 'agent' })).toEqual({ title: '3 wait in agent', lines: ['For Reviewer.', 'Reviewer, left out by show only.'] })
    // The legend's sentence, for a picture nobody can point at: what the sign waits for, and where that is.
    expect(stageWaits().says).toBe('reviewer holds up: 403. Left out by show only.')
    ui().showOnly(null)
    frame()
    expect(waitCard({ node: 'agent' })).toEqual({ title: '3 wait in agent', lines: ['For Reviewer.'] })
    expect(stageWaits().says).toBe('reviewer holds up: 403.')
    // A shape a story has not brought onto the stage yet is in no sentence, and neither is one nothing on the stage waits for.
    ui().showOnly(['tickets', 'agent', 'model', 'merged'], 'story')
    frame()
    expect(stageWaits().says).toBeNull()
    ui().showOnly(['tickets', 'model', 'merged'], 'person')
    frame()
    expect(signs()).toEqual({})
    expect(stageWaits()).toMatchObject({ any: false, causes: [], shown: null, says: null })
    ui().showOnly(null)
    frame()
  })

  it('says "Tried: one more at once here" only of a what-if that IS one more at once there: never of one that changes the shape another way (T2.6, T5.5)', () => {
    said.at = () => ({ waits: [], stops: [stop({ cases: 40 }), stop({ at: 'agent', cause: 'full', cases: 186 })] })
    const agent = { node: 'agent' }
    // Coding agent is drawn with four at once.
    const whatIfs: WhatIf[] = [
      { id: 'w_two', name: 'Two agents at once', changes: [{ target: agent, set: { workers: 2 } }] },
      { id: 'w_five', name: 'Five agents at once', changes: [{ target: agent, set: { workers: 5 } }] },
      { id: 'w_six', name: 'Six agents at once', changes: [{ target: agent, set: { workers: 6 } }] },
      { id: 'w_play', name: 'One more at once', play: 'oneMore', changes: [{ target: agent, set: { workers: 6 } }] },
      { id: 'w_play_fewer', name: 'One more at once', play: 'oneMore', changes: [{ target: agent, set: { workers: 3 } }] },
      { id: 'w_faster', name: 'One more, and faster', changes: [{ target: agent, set: { workers: 5, takes: 300 } }] },
    ]
    const back = registerConstraint(() => NAMED)
    try {
      show([scenario({ id: 's_load', name: 'Load', load: 'stream', clock: { lasts: 4 * HOUR }, whatIfs })])
      ui().setFactoryView('simulate')
      run().setPart('load')
      run().setMotion('time')
      run().ensure()
      watch(0.5)
      vi.advanceTimersByTime(300)
      watch(0.1)
      if (run().constraint === null) useRun.setState({ constraint: NAMED })
      run().seek(HOUR)
      frame()
      const last = (...tried: TriedRun[]): string | undefined => {
        useRun.setState({ tried: [row(null, undefined, 108), ...tried] })
        return waitCard({ node: 'agent' })?.lines[2]
      }
      const NOT_TRIED = 'reviewer sets the pace of this run.'
      // Fewer at once is not one more: the example's own "Two agents at once" (97, was 108) is never worded as one.
      expect(last(row('w_two', 'agent', 97))).toBe(NOT_TRIED)
      // One more than the four in force.
      expect(last(row('w_five', 'agent', 107))).toBe('Tried: one more at once here gets 107 done, was 108.')
      // The newest row that IS one more at once, whatever was run after it.
      expect(last(row('w_five', 'agent', 107), row('w_two', 'agent', 97))).toBe('Tried: one more at once here gets 107 done, was 108.')
      // Two more is not one more; the what-if of the thing to try "One more at once" is, while it still sets more.
      expect(last(row('w_six', 'agent', 110))).toBe(NOT_TRIED)
      expect(last(row('w_play', 'agent', 110))).toBe('Tried: one more at once here gets 110 done, was 108.')
      expect(last(row('w_play_fewer', 'agent', 101))).toBe(NOT_TRIED)
      // A what-if that changes anything else with it is another trial.
      expect(last(row('w_faster', 'agent', 130))).toBe(NOT_TRIED)
      // A what-if that is in no file any more: a trial of "Prove it" by the row's own field, whatever it is called;
      // one a person made and deleted says nothing, though its name begin "Trial: ".
      expect(last({ ...row('w_gone', 'agent', 107), name: 'Trial: Coding agent 5 at once', trial: true })).toBe('Tried: one more at once here gets 107 done, was 108.')
      expect(last({ ...row('w_gone', 'agent', 107), name: 'Coding agent, one more', trial: true })).toBe('Tried: one more at once here gets 107 done, was 108.')
      expect(last({ ...row('w_gone', 'agent', 107), name: 'Trial: Coding agent 5 at once' })).toBe(NOT_TRIED)
      expect(last({ ...row('w_gone', 'agent', 97), name: 'Two agents at once' })).toBe(NOT_TRIED)
      // A trial that is still in the scenario while its run is read (a tenth more from twenty up is no "plus one"): its row says so.
      expect(last({ ...row('w_six', 'agent', 110), trial: true })).toBe('Tried: one more at once here gets 110 done, was 108.')
      // A row of another shape, and a row with no "No what-if" on its ground to compare with.
      expect(last(row('w_five', 'model', 107))).toBe(NOT_TRIED)
      useRun.setState({ tried: [{ ...row(null, undefined, 108), ground: 'another' }, row('w_five', 'agent', 107)] })
      expect(waitCard({ node: 'agent' })?.lines[2]).toBe(NOT_TRIED)
      // The bottleneck's own card says what it says, tried or not.
      expect(last(row('w_five', 'agent', 107)) && waitCard({ node: 'reviewer' })?.lines[2]).toBe('It sets the pace of this run.')
    } finally {
      useRun.setState({ tried: [] })
      back()
    }
  })

  it('counts a trial only on the ground the run on the stage stands on: after the keep the round before says nothing (T5.6, T9.4)', () => {
    said.at = () => ({ waits: [], stops: [stop({ cases: 40 }), stop({ at: 'agent', cause: 'full', cases: 186 })] })
    const agent = { node: 'agent' }
    // What "Keep this change and look for the next bottleneck" made the scenario's own: the ground everything later is tried on.
    const kept = [{ target: { node: 'reviewer' }, set: { workers: 3 } }]
    const here = groundOf({ changes: kept })
    // Coding agent is drawn with four at once.
    const whatIfs: WhatIf[] = [{ id: 'w_five', name: 'Five agents at once', changes: [{ target: agent, set: { workers: 5 } }] }]
    const back = registerConstraint(() => NAMED)
    try {
      show([scenario({ id: 's_load', name: 'Load', load: 'stream', clock: { lasts: 4 * HOUR }, changes: kept, whatIfs })])
      ui().setFactoryView('simulate')
      run().setPart('load')
      run().setMotion('time')
      run().ensure()
      watch(0.5)
      vi.advanceTimersByTime(300)
      watch(0.1)
      if (run().constraint === null) useRun.setState({ constraint: NAMED })
      run().seek(HOUR)
      frame()
      expect(here).not.toBe('')
      expect(run().run?.asDrawn).toBe(false)
      const on = (ground: string, one: TriedRun): TriedRun => ({ ...one, ground })
      const last = (...tried: TriedRun[]): string | undefined => {
        useRun.setState({ tried })
        return waitCard({ node: 'agent' })?.lines[2]
      }
      const NOT_TRIED = 'reviewer sets the pace of this run.'
      // The round before, as drawn: a fifth agent got 107 done where 108 were. This run stands on another ground and gets 308 done.
      const before = [row('w_five', 'agent', 107), row(null, undefined, 108)]
      expect(last(...before, on(here, row(null, undefined, 308)))).toBe(NOT_TRIED)
      // A trial of "Prove it" of the round before counts no more than a what-if of it.
      expect(last({ ...row('w_gone', 'agent', 107), trial: true }, row(null, undefined, 108), on(here, row(null, undefined, 308)))).toBe(NOT_TRIED)
      // Tried on this ground: its own numbers, whatever stands in the trail of the round before and wherever it stands.
      expect(last(...before, on(here, row(null, undefined, 308)), on(here, row('w_five', 'agent', 302)))).toBe('Tried: one more at once here gets 302 done, was 308.')
      expect(last(on(here, row('w_five', 'agent', 302)), on(here, row(null, undefined, 308)), ...before)).toBe('Tried: one more at once here gets 302 done, was 308.')
      // Tried here, with no "No what-if" on this ground to compare with: never against the round before's.
      expect(last(row(null, undefined, 108), on(here, row('w_five', 'agent', 302)))).toBe(NOT_TRIED)
    } finally {
      useRun.setState({ tried: [] })
      back()
    }
  })
})

describe('a budget that is the whole drawing\'s', () => {
  it('puts no sign and no arc on the shapes it stops: the shape that holds the budget says it', () => {
    // The reader says so on the stop (`whole`): the budget's shape stands in no zone.
    const stopped = [wait({ at: 'agent', cause: 'budget', line: false, cases: [], end: 'merged', via: [] }), wait({ at: 'model', cause: 'budget', line: false, cases: [], end: 'merged', via: [] })]
    said.at = () => ({ waits: stopped, stops: [stop({ at: 'merged', cause: 'budget', cases: 28, from: ['agent', 'model'], whole: true })] })
    load()
    run().seek(HOUR)
    frame()
    expect(signs()).toEqual({ merged: 'holds:spent · 28 over budget' })
    expect(stageTies()).toEqual([])
    useUI.setState({ hoveredNodeId: 'agent', selection: { nodeIds: ['merged'], edgeIds: [] } })
    frame()
    expect(stageTies()).toEqual([])
    expect(signs()).toEqual({ merged: 'holds:spent · 28 over budget' })
    expect(stageWaits()).toMatchObject({ any: true, causes: ['budget'], shown: null })
    // A budget of a zone: coins on each shape it stops, and the arc of the one that is pointed at alone;
    // all of them from the shape that holds the budget.
    useUI.setState({ hoveredNodeId: null, selection: { nodeIds: [], edgeIds: [] } })
    said.at = () => ({ waits: stopped, stops: [stop({ at: 'merged', cause: 'budget', cases: 28, from: ['agent', 'model'] })] })
    run().seek(HOUR + 60)
    frame()
    expect(signs()).toEqual({ agent: 'waits:null', model: 'waits:null', merged: 'holds:spent · 28 over budget' })
    expect(stageTies()).toEqual([])
    useUI.setState({ hoveredNodeId: 'model' })
    frame()
    expect(stageTies().map((tie) => tie.id)).toEqual(['model>merged'])
    useUI.setState({ hoveredNodeId: 'merged' })
    frame()
    expect(stageTies().map((tie) => tie.id).sort()).toEqual(['agent>merged', 'model>merged'])
    useUI.setState({ hoveredNodeId: null })
  })


  it('says all the work that stands still for a shape, the lens Waiting\'s own number, where the reader gives it, and "Inside:" on a doorway\'s card', () => {
    // 391 have stood a beat (the bar); 403 stand still for it in all.
    said.at = () => ({ waits: [], stops: [stop({ cases: 391, standing: 403 }), stop({ at: 'agent', cause: 'full', cases: 395, standing: 396, inner: 'agent/compile' })] })
    load()
    run().seek(HOUR)
    frame()
    // The shape inside the doorway is not in this drawing: its places are not known, and a full shape says "busy".
    expect(signs()).toEqual({ agent: 'holds:busy · holds up 396', reviewer: 'holds:closed · holds up 403' })
    expect(stationLook('reviewer').wait!.count).toBe(403)
    // The one that holds most work up is told by the number that is said.
    expect(stageWaits().says).toBe('reviewer holds up: 391.')
    expect(waitCard({ node: 'agent' })?.title).toBe('Inside: agent holds up 395')
    expect(waitCard({ node: 'reviewer' })?.title).toBe('reviewer holds up 391')
  })
})

describe('the card of a shape that holds work up (T2.2, T6.3)', () => {
  const TOO = 'It waits too: 3 tickets are in line here, for Reviewer.'

  it('keeps "It waits too: …" where the shape also waits itself, and the line of what sets the pace gives way there; where a row is left, the pace follows it', () => {
    // The agent holds up work that stands at the tickets, and waits itself: three of its own stand there for the reviewer.
    said.at = () => ({ waits: [wait()], stops: [stop({ cases: 40 }), stop({ at: 'agent', cause: 'full', cases: 186, from: ['tickets'] })] })
    said.card = { title: 'Agent holds up 186', lines: ['Every place is taken.', '186 tickets wait in Tickets.', TOO] }
    load()
    useRun.setState({ constraint: NAMED })
    run().seek(HOUR)
    frame()
    expect(stationLook('agent').wait).toMatchObject({ sign: 'holds', pace: false })
    // Three lines are the most, and the chain of what waits for what is the card's first duty: no line of the pace.
    expect(waitCard({ node: 'agent' })).toEqual({ title: 'Agent holds up 186', lines: ['Every place is taken.', '186 tickets wait in Tickets.', TOO] })
    // What sets the pace is said meanwhile by the bottleneck's sign and by the legend's sentence.
    expect(stationLook('reviewer').wait!.text).toBe('closed · holds up 40\nsets the pace')
    expect(stageWaits().says).toBe('reviewer sets the pace: 40.')
    // A card of two lines has a row left: the pace is said after "It waits too: …", and nothing is cut.
    said.card = { title: 'Agent holds up 186', lines: ['Held for the rest of a batch.', TOO] }
    expect(waitCard({ node: 'agent' })?.lines).toEqual(['Held for the rest of a batch.', TOO, 'reviewer sets the pace of this run.'])
    // The result of a trial is the pace's line too, and gives way the same.
    said.card = { title: 'Agent holds up 186', lines: ['Every place is taken.', '186 tickets wait in Tickets.', TOO] }
    useRun.setState({ tried: [row(null, undefined, 108), { ...row('w_trial', 'agent', 107), name: 'Trial: Coding agent 5 at once', trial: true }] })
    expect(waitCard({ node: 'agent' })?.lines[2]).toBe(TOO)
    useRun.setState({ tried: [] })
    // The bottleneck's own card where it does not wait itself ends with the pace, as before.
    said.card = null
    expect(waitCard({ node: 'reviewer' })?.lines).toEqual(['Closed until Mon 09:00.', 'Who waits.', 'It sets the pace of this run.'])
    // A shape that holds work up and does not wait itself: the pace, as before.
    said.at = () => ({ waits: [], stops: [stop({ cases: 40 }), stop({ at: 'agent', cause: 'full', cases: 186, from: ['tickets'] })] })
    run().seek(HOUR + 60)
    frame()
    expect(waitCard({ node: 'agent' })?.lines).toEqual(['Closed until Mon 09:00.', 'Who waits.', 'reviewer sets the pace of this run.'])
    // The bottleneck itself where it waits too (its own work is held there for an answer): its third line stays.
    said.at = () => ({ waits: [wait({ at: 'reviewer', cause: 'answer', line: false, cases: [7], end: null, via: [] })], stops: [stop({ cases: 40 })] })
    run().seek(HOUR + 120)
    frame()
    expect(stationLook('reviewer').wait).toMatchObject({ sign: 'holds', pace: true })
    expect(waitCard({ node: 'reviewer' })?.lines).toEqual(['Closed until Mon 09:00.', 'Who waits.', 'A third line.'])
  })

  it('begins the card of a doorway "Inside:" whatever the doorway is called, and leaves the title of a budget spent inside it, which says where itself', () => {
    // A doorway NAMED "Inside sales" that holds work up for a shape inside it: the title's first word is its name's.
    said.at = () => ({ waits: [], stops: [stop({ at: 'agent', cause: 'full', cases: 2, from: ['agent'], inner: 'agent/desk' })] })
    said.card = { title: 'Inside sales holds up 2', lines: ['The one place at Desk is taken.'] }
    load()
    run().seek(HOUR)
    frame()
    expect(waitCard({ node: 'agent' })).toEqual({ title: 'Inside: Inside sales holds up 2', lines: ['The one place at Desk is taken.'] })
    // A budget that is spent inside a closed shape: the reader's title names the doorway and the shape that holds the budget.
    said.at = () => ({ waits: [], stops: [stop({ at: 'agent', cause: 'budget', cases: 2, from: [], inner: 'agent/budget' })] })
    said.card = { title: 'Inside Mail team: Monthly budget has spent its whole budget of $5', lines: ['2 pieces of work ended over budget.'] }
    run().seek(HOUR + 60)
    frame()
    expect(waitCard({ node: 'agent' })).toEqual({ title: 'Inside Mail team: Monthly budget has spent its whole budget of $5', lines: ['2 pieces of work ended over budget.'] })
  })
})

describe('the lead, so that it can be seen (T2.6, the lead\'s R9)', () => {
  /** The moment the last move of a step has arrived. */
  const arrives = (index: number): number => {
    const record = run().run!
    return Math.max(...runBeats()[index].moves.map((id) => record.spans.find((span) => span.id === id)!.end))
  }

  it('says how long with the lead alone, and what held it stays on the drawing after it has passed, still', () => {
    lead()
    const last = runBeats().length - 1
    expect(last).toBeGreaterThan(1)
    // The lead stands still from its first step until its last one arrives.
    const mine = wait({ cause: 'answer', line: false, cases: [0], keeps: ['agent'], since: 0, until: arrives(last) })
    const until = arrives(last)
    said.at = (time) => (time < until ? { waits: [mine], stops: [stop({ cases: 1 })] } : { waits: [], stops: [] })
    said.held = [mine]
    const long = formatSpan(arrives(last))
    run().seekBeat(0)
    watch(0.1)
    looks()
    // One sign says how long; what holds one piece of work up says so, with its count. Nothing is past yet.
    expect(signs()).toEqual({ agent: `waits:waits ${long}`, reviewer: 'holds:closed · holds up 1' })
    expect(stationLook('agent').wait).toMatchObject({ past: false, keeps: true, line: false, cause: 'answer' })
    // At the end the lead has passed it: both signs are still there, each with how long, and neither beats.
    run().seekBeat(last)
    watch(0.1)
    looks()
    expect(signs()).toEqual({ agent: `waits:waited ${long}`, reviewer: `holds:closed · ${long}` })
    expect(stationLook('agent').wait).toMatchObject({ sign: 'waits', past: true, beat: 1, cause: 'answer', line: false, keeps: true })
    expect(stationLook('reviewer').wait).toMatchObject({ sign: 'holds', past: true, beat: 1, cause: 'closed' })
    // The tie of the last wait it passed stays; nothing beats at rest for a wait that is over.
    expect(connectorLook('toReviewer').tie).toMatchObject({ toward: 'to', end: 'bar' })
    expect(restBeatsFrom()).toBeNull()
    // Started again: nothing of it is left.
    run().restart()
    watch(0.1)
    looks()
    expect(signs()).toEqual({})
  })

  it('with the lead alone a spent budget says "spent" and no count: the work ended there, nothing is held up', () => {
    lead()
    said.at = () => ({ waits: [], stops: [stop({ cause: 'budget', cases: 1, from: [] })] })
    run().seekBeat(0)
    watch(0.1)
    looks()
    expect(signs()).toEqual({ reviewer: 'holds:spent' })
  })

  it('with the lead alone the count is the stage\'s own, not a fixed one: two parts of it held at one shape say "holds up 2"', () => {
    lead()
    const mine = wait({ cause: 'answer', line: false, cases: [0], keeps: ['agent'], since: 0 })
    said.at = () => ({ waits: [mine], stops: [stop({ cases: 2 })] })
    said.held = [mine]
    run().seekBeat(0)
    watch(0.1)
    looks()
    expect(signs()).toEqual({ agent: `waits:waits ${formatSpan(9 * HOUR)}`, reviewer: 'holds:closed · holds up 2' })
  })

  it('with reduced motion nothing beats and no dash travels, while the steps play', () => {
    lead()
    said.at = () => ({ waits: [wait({ cases: [0] })], stops: [stop({ cases: 1 })] })
    const reduced = vi.spyOn(runInternals, 'reducedMotion').mockReturnValue(true)
    try {
      run().seekBeat(0)
      frame()
      expect(restBeatsFrom()).toBeNull()
      run().play()
      for (let i = 0; i < 90 && run().playing; i++) {
        frame()
        for (const sign of looks()) expect(sign?.beat ?? 1).toBe(1)
        expect(connectorLook('toReviewer').tie?.travel ?? 0).toBe(0)
      }
      expect(Object.keys(signs())).toEqual(['agent', 'reviewer'])
    } finally {
      reduced.mockRestore()
      run().pause()
    }
  })

  it('in Build a step at which work stands still rests for two beats of the sign at least; a step where nothing waits rests as before', () => {
    lead()
    expect(runBeats().length).toBeGreaterThan(2)
    /** Seconds of watching step 1 is on the stage while the playback plays: its glide and its rest. */
    const onStage = (still: boolean): number => {
      said.at = (time) => (still && time === arrives(1) ? { waits: [], stops: [stop({ cases: 1 })] } : { waits: [], stops: [] })
      run().seekBeat(0)
      frame()
      run().play()
      let seconds = 0
      for (let i = 0; i < 1200 && run().beat < 2; i++) {
        frame()
        if (run().beat === 1) seconds += FRAME
      }
      run().pause()
      frame()
      return seconds
    }
    const plain = onStage(false)
    const withSign = onStage(true)
    // With no caption a step glides 0.9 s and rests 1.2 s; with a sign on it the rest is two beats, 3.2 s.
    expect(plain).toBeGreaterThan(2)
    expect(plain).toBeLessThan(2.2)
    expect(withSign - plain).toBeGreaterThan(1.9)
    expect(withSign - plain).toBeLessThan(2.1)
    // Story's rest is its caption's: with a caption on the stage the term is not there.
    useRun.setState({ caption: { text: 'Waits.' } })
    expect(Math.abs(onStage(true) - plain)).toBeLessThan(0.4)
    useRun.setState({ caption: null })
    // And in another view than Build the rest is as it was.
    ui().setFactoryView('observe')
    run().setMotion('beats')
    watch(0.2)
    expect(Math.abs(onStage(true) - plain)).toBeLessThan(0.1)
  })
})

describe('what the stage has shown of the run on it, for the legend', () => {
  /** The signs for waiting work the stage has shown; the ring of a shape at work is held by its own case. */
  const signsSeen = (): string[] => stageWaits().seen.filter((one) => one !== 'work')
  /** Work stands still from the second hour of the run on, and not before. */
  const fromTheSecondHour =
    (waits: Wait[], stops: Stop[]) =>
    (time: number): { waits: unknown[]; stops: unknown[] } =>
      time >= HOUR ? { waits, stops } : { waits: [], stops: [] }

  it('has seen nothing while nothing has waited, sees each sign from its first time on the stage, and keeps it when nothing waits any more', () => {
    said.at = fromTheSecondHour([], [stop()])
    load()
    frame()
    expect(signs()).toEqual({})
    expect(signsSeen()).toEqual([])
    // A shape that holds work up, and nothing on the stage that waits for it: its sign alone.
    run().seek(HOUR)
    watch(0.3)
    expect(signs()).toEqual({ reviewer: 'holds:closed · holds up 403' })
    expect(signsSeen()).toEqual(['holds'])
    // Work stands still for it: the other sign and the tie between them, told after the one that came first.
    said.at = fromTheSecondHour([wait()], [stop()])
    run().seek(2 * HOUR)
    watch(0.3)
    expect(Object.keys(signs())).toEqual(['agent', 'reviewer'])
    expect(signsSeen()).toEqual(['holds', 'waits', 'tie'])
    // Back where nothing waits: no sign is on the stage, and what was seen is still said.
    run().seek(0.5 * HOUR)
    watch(3)
    expect(signs()).toEqual({})
    expect(stageWaits()).toMatchObject({ any: false, causes: [], shown: null, says: null })
    expect(signsSeen()).toEqual(['holds', 'waits', 'tie'])
  })

  it('begins with nothing seen again when another run comes', () => {
    said.at = fromTheSecondHour([wait()], [stop()])
    load()
    run().seek(HOUR)
    watch(0.3)
    expect(signsSeen()).toEqual(['holds', 'waits', 'tie'])
    const before = run().run
    load()
    expect(run().run).not.toBe(before)
    // Nothing of the run before is said of this one: not its signs, and not the ring its shapes wore.
    expect(stageWaits().seen).toEqual([])
    frame()
    expect(signs()).toEqual({})
    expect(signsSeen()).toEqual([])
  })

  it('sees no sign while the signs are turned off, and keeps what it saw before', () => {
    said.at = () => ({ waits: [wait()], stops: [stop()] })
    load()
    ui().setWaits(false)
    run().seek(HOUR)
    watch(0.3)
    expect(signs()).toEqual({})
    expect(signsSeen()).toEqual([])
    ui().setWaits(true)
    watch(0.3)
    expect(signsSeen()).toEqual(['holds', 'waits', 'tie'])
    ui().setWaits(false)
    watch(0.3)
    expect(signs()).toEqual({})
    expect(signsSeen()).toEqual(['holds', 'waits', 'tie'])
  })

  it('sees the ring of a shape at work from the first one a shape wears, with the signs turned off too', () => {
    load()
    ui().setWaits(false)
    // No shape has been handed its look yet: the stage has shown no ring of this run.
    expect(stageWaits().seen).toEqual([])
    frame()
    expect(SHAPES.some((id) => stationLook(id).working !== undefined)).toBe(true)
    expect(stageWaits().seen).toEqual(['work'])
    // And it is kept where no shape is at work any more: at the end of the run.
    run().seek(4 * HOUR)
    watch(3)
    looks()
    expect(stageWaits().seen).toEqual(['work'])
  })

  /** Opens a view, whose motion the run takes by itself (steps in Build and Story, time in the others), and draws one frame of it. */
  const open = (view: 'build' | 'story' | 'simulate' | 'observe'): void => {
    ui().setFactoryView(view)
    frame()
  }

  it('says of Build\'s board nothing that Observe\'s board showed, and says it again when Observe is back', () => {
    said.at = fromTheSecondHour([wait()], [stop()])
    load()
    open('observe')
    run().seek(HOUR)
    watch(0.3)
    expect(Object.keys(signs())).toEqual(['agent', 'reviewer'])
    expect(signsSeen()).toEqual(['holds', 'waits', 'tie'])
    // Build opens in steps, before the first: no sign stands on its board, and none is said of it.
    open('build')
    expect(signs()).toEqual({})
    expect(signsSeen()).toEqual([])
    // Observe's board is said as it was left, in the order its signs first came.
    open('observe')
    expect(signsSeen()).toEqual(['holds', 'waits', 'tie'])
  })

  it('sees at once a sign that stands on the board as another view opens in the same motion', () => {
    said.at = fromTheSecondHour([wait()], [stop()])
    load()
    run().seek(HOUR)
    watch(0.3)
    expect(signsSeen()).toEqual(['holds', 'waits', 'tie'])
    // Nothing is laid on the stage anew by the change of view alone: the signs stand as they stood.
    ui().setFactoryView('observe')
    expect(signsSeen()).toEqual(['holds', 'waits', 'tie'])
    expect(Object.keys(signs())).toEqual(['agent', 'reviewer'])
  })

  it('says of the board that opens no sign that stood on the board it leaves while the run played, though the legend asks at every change of the run', () => {
    said.at = fromTheSecondHour([wait()], [stop()])
    load()
    open('observe')
    run().seek(HOUR)
    run().play()
    watch(0.3)
    expect(run().playing).toBe(true)
    expect(Object.keys(signs())).toEqual(['agent', 'reviewer'])
    // The run rests and then takes Build's steps, two changes of its store: the legend asks at each.
    const asked: string[][] = []
    const stopAsking = useRun.subscribe(() => asked.push(signsSeen()))
    ui().setFactoryView('build')
    stopAsking()
    expect(asked.length).toBeGreaterThan(1)
    frame()
    expect(run().playing).toBe(false)
    expect(signs()).toEqual({})
    expect(signsSeen()).toEqual([])
  })

  it('sees the ring of a shape at work by the view too', () => {
    lead()
    frame()
    expect(SHAPES.some((id) => stationLook(id).working !== undefined)).toBe(true)
    expect(stageWaits().seen).toEqual(['work'])
    // At the last step no shape is at work: the board of a view that opens there has shown no ring.
    run().seekBeat(runBeats().length - 1)
    watch(3)
    open('story')
    expect(SHAPES.some((id) => stationLook(id).working !== undefined)).toBe(false)
    expect(stageWaits().seen).toEqual([])
    open('build')
    expect(stageWaits().seen).toEqual(['work'])
  })

  /* The rows from here on go into the diagram inside a shape. "A doorway" is on the stage for them: work reaches
     the diagram that "Build" and "Build again" share, so the one record of the run is read in every diagram. */

  /** "Build" waits for "Build again", which holds its work up: three signs on the main diagram. */
  const above = { waits: [wait({ at: 'first', end: 'second', via: ['d2'], then: 'second' })], stops: [stop({ at: 'second', from: ['second', 'first'] })] }
  /** "Test" holds work up inside a shape: one sign on the diagram in there. */
  const heldInside = (shape: string): { waits: Wait[]; stops: Stop[] } => ({ waits: [], stops: [stop({ at: `${shape}/test`, from: [`${shape}/test`] })] })
  const shapesOnStage = (): string[] => Object.keys(useDoc.getState().doc.nodes)
  /** One frame of the diagram on the stage, and the sign that each of its shapes then wears. */
  const signsOnStage = (): Record<string, string> => {
    advancePlayback(FRAME, true)
    return Object.fromEntries(shapesOnStage().flatMap((id) => (stationLook(id).wait ? [[id, `${stationLook(id).wait?.sign}`]] : [])))
  }
  const someShapeAtWork = (): boolean => shapesOnStage().some((id) => stationLook(id).working !== undefined)
  /** Goes into the diagram inside a shape; the run stays the one of the whole drawing. */
  const goInside = (shape: string): void => {
    const whole = run().run
    expect(useDoc.getState().enterDiagram(shape)).toBe(true)
    expect(run().run).toBe(whole)
  }
  const goBackAbove = (): void => {
    useDoc.getState().exitDiagram()
  }

  it('says inside a shape nothing that the diagram above showed, and says it again in its order when that diagram is back', () => {
    // On the main diagram a wait and its tie come first, and what holds the work up an hour later.
    said.at = (time) => (time >= 2 * HOUR ? above : time >= HOUR ? { waits: above.waits, stops: [] } : { waits: [], stops: [] })
    load(doorway())
    run().seek(HOUR)
    watch(0.3)
    expect(signsSeen()).toEqual(['waits', 'tie'])
    run().seek(2 * HOUR)
    watch(0.3)
    expect(signsOnStage()).toEqual({ first: 'waits', second: 'holds' })
    expect(signsSeen()).toEqual(['waits', 'tie', 'holds'])
    // Back where nothing waits, and into "Build": its diagram has shown no sign, and none is said of it.
    run().seek(0.5 * HOUR)
    watch(3)
    goInside('first')
    expect(signsOnStage()).toEqual({})
    expect(signsSeen()).toEqual([])
    // The main diagram is said as it was left, in the order in which its signs first came.
    goBackAbove()
    expect(signsOnStage()).toEqual({})
    expect(signsSeen()).toEqual(['waits', 'tie', 'holds'])
  })

  it('says inside a shape what its diagram has shown, each time it is opened, and the diagram above does not gain it', () => {
    said.at = fromTheSecondHour([], heldInside('first').stops)
    load(doorway())
    goInside('first')
    run().seek(HOUR)
    watch(0.3)
    expect(signsOnStage()).toEqual({ test: 'holds' })
    expect(signsSeen()).toEqual(['holds'])
    // Back where nothing waits, and out: the main diagram has shown no sign.
    run().seek(0.5 * HOUR)
    watch(3)
    goBackAbove()
    expect(signsOnStage()).toEqual({})
    expect(signsSeen()).toEqual([])
    goInside('first')
    expect(signsSeen()).toEqual(['holds'])
  })

  it('sees at once a sign that stands on the diagram inside a shape as it opens, and no other', () => {
    // First the three signs of the main diagram; from the third hour on, only what stands still inside "Build".
    said.at = (time) => (time >= 2 * HOUR ? heldInside('first') : time >= HOUR ? above : { waits: [], stops: [] })
    load(doorway())
    run().seek(HOUR)
    watch(0.3)
    expect(signsSeen()).toEqual(['holds', 'waits', 'tie'])
    run().seek(2 * HOUR)
    watch(0.3)
    // The shape wears the sign of what stands still inside it.
    expect(signsOnStage()).toEqual({ first: 'holds' })
    goInside('first')
    expect(signsSeen()).toEqual(['holds'])
    expect(signsOnStage()).toEqual({ test: 'holds' })
  })

  it('says of the diagram that opens no sign that stood on the diagram it leaves while the run played, though the legend asks at every change of the run', () => {
    said.at = fromTheSecondHour(above.waits, above.stops)
    load(doorway())
    run().seek(HOUR)
    run().play()
    watch(0.3)
    expect(run().playing).toBe(true)
    expect(signsOnStage()).toEqual({ first: 'waits', second: 'holds' })
    // The run plays on while the diagram opens: the legend asks at each change of the drawing and of the run.
    const asked: string[][] = []
    const stopAsking = [useDoc.subscribe(() => asked.push(signsSeen())), useRun.subscribe(() => asked.push(signsSeen()))]
    goInside('first')
    watch(0.3)
    for (const stopOne of stopAsking) stopOne()
    expect(asked.length).toBeGreaterThan(1)
    expect(asked.flat()).toEqual([])
    expect(signsOnStage()).toEqual({})
    expect(signsSeen()).toEqual([])
  })

  it('keeps a list for each shape that opens a diagram which two shapes share', () => {
    said.at = fromTheSecondHour([], heldInside('first').stops)
    load(doorway())
    goInside('first')
    run().seek(HOUR)
    watch(0.3)
    expect(signsOnStage()).toEqual({ test: 'holds' })
    expect(signsSeen()).toEqual(['holds'])
    // "Build again" opens the same diagram, and nothing stands still in it there.
    goBackAbove()
    goInside('second')
    expect(shapesOnStage()).toEqual(['start', 'build', 'test'])
    expect(signsOnStage()).toEqual({})
    expect(signsSeen()).toEqual([])
  })

  it('sees the ring of a shape at work by the diagram too', () => {
    load(doorway())
    ui().setWaits(false)
    advancePlayback(FRAME, true)
    expect(someShapeAtWork()).toBe(true)
    expect(stageWaits().seen).toEqual(['work'])
    // Between two pieces of work no shape is at work: the diagram inside "Build", opened there, has shown no ring.
    run().seek(300)
    watch(3)
    goInside('first')
    advancePlayback(FRAME, true)
    expect(someShapeAtWork()).toBe(false)
    expect(stageWaits().seen).toEqual([])
    goBackAbove()
    expect(stageWaits().seen).toEqual(['work'])
  })
})
