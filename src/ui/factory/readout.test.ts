import { describe, expect, it } from 'vitest'
import { chipWords } from '../../factory'
import { simulate } from '../../factory/engine'
import { factory, scenario } from '../../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../factory/engine/testkit'
import type { FactoryRun, RunTotals } from '../../model/types'
import { flowReadout } from '../../sim/bar/readout'
import { chipButton, flowStands, MOST_NOTCHES, playheadWords, restsAtEnd, runOnStage, runStands, scrubberOf, scrubStep, speedLabel, whatIfName } from './readout'
import type { FlowFacts, RunFacts } from './readout'

const MIN = 60
const HOUR = 3600

const totals: RunTotals = {
  started: 1,
  done: 1,
  failed: 0,
  dropped: 0,
  open: 0,
  leadTime: { typical: 49 * MIN, slow: 49 * MIN },
  time: { working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 },
  escaped: 0,
  cost: 1.47,
  tokens: 0,
  costPerDone: 1.47,
  peopleTime: 0,
  touches: 0,
  laps: 0,
  bottleneck: null,
}

/** A record with what the words read from it: its totals, its length and the clock it started on. */
/** A record of a story: its scenario has a step of its own. `steps`: none, for a scenario nobody told. */
const run = (change: Partial<RunTotals> = {}, ended = 49 * MIN, steps: unknown[] = [{ id: 's1', hops: [], say: 'It begins.' }]): FactoryRun =>
  ({ totals: { ...totals, ...change }, ended, scenario: { clock: { day: 0, hour: 9, lasts: 0, seed: 1 }, steps } }) as FactoryRun

/**
 * Whether a run is on the stage for the playback bar (2.2, 6.3), on drawings and records the engine makes: the
 * bar is three buttons while this says no.
 */
describe('runOnStage', () => {
  const LINE: ShapeSpec[] = [
    { id: 'in', role: 'source', by: 'system', makes: 'request' },
    { id: 'agent', by: 'agent', takes: 60 },
  ]
  const HAND_OFF: ConnectorSpec[] = [{ id: 'e1', from: 'in', to: 'agent' }]
  /** Shapes of the drawing that take no part in a run: a note beside a frame. */
  const SCENERY: ShapeSpec[] = [
    { id: 'note', role: 'none' },
    { id: 'frame', role: 'none' },
  ]
  /** What the strip says of the same drawing and record: the bar and the chip must not disagree. */
  const chip = (graph: ReturnType<typeof factory>, run: FactoryRun | null) =>
    chipWords({ run, status: run ? 'ready' : 'none', graph, scenario: scenario(), part: 'lead', advice: [], whatIf: null, alone: false, lastChange: null, now: 0 }).text

  it('is not, while the store holds no record', () => {
    expect(runOnStage(null, factory(LINE, HAND_OFF))).toBe(false)
    expect(runOnStage(null, factory([], []))).toBe(false)
  })

  it('is, once a piece of work has run', () => {
    const graph = factory(LINE, HAND_OFF)
    const run = simulate(graph, scenario())
    expect(run.totals.started).toBe(1)
    expect(runOnStage(run, graph)).toBe(true)
  })

  it('is not, for the record a press of Play leaves on an empty diagram: nothing started and no shape takes part', () => {
    const graph = factory([], [])
    const run = simulate(graph, scenario())
    expect([run.totals.started, run.items.length]).toEqual([0, 0])
    expect(runOnStage(run, graph)).toBe(false)
    // The strip says so of the same record: nothing ran, and nothing can.
    expect(chip(graph, run)).toBe('Nothing to run yet')
  })

  it('is not, on a drawing of scenery alone: shapes that take no part in a run', () => {
    const graph = factory(SCENERY, [])
    const run = simulate(graph, scenario())
    expect(run.totals.started).toBe(0)
    expect(runOnStage(run, graph)).toBe(false)
    expect(chip(graph, run)).toBe('Nothing to run yet')
  })

  it('is, where a shape takes part and no work came in: that is a run, and the strip speaks of one', () => {
    // An agent nothing leads to, and a scenario that starts its work at a shape that is not there.
    const graph = factory([{ id: 'agent', by: 'agent', takes: 60 }, ...SCENERY], [])
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'gone' }, when: 0 }] }))
    expect(run.totals.started).toBe(0)
    expect(runOnStage(run, graph)).toBe(true)
    expect(chip(graph, run)).not.toBe('Nothing to run yet')
  })

  it('is, for a record that is still being worked out: it has work in it and no totals yet', () => {
    const graph = factory([], [])
    const whole = simulate(factory(LINE, HAND_OFF), scenario())
    const working = { ...whole, totals: { ...whole.totals, started: 0 } }
    expect(working.items.length).toBeGreaterThan(0)
    expect(runOnStage(working, graph)).toBe(true)
  })
})

describe('playheadWords', () => {
  it('says nothing while no run is on the stage', () => {
    expect(playheadWords({ run: null, motion: 'time', time: 0, beat: -1, beats: 0 })).toBeNull()
  })

  it('says the day, the hour and how far in, in time', () => {
    expect(playheadWords({ run: run(), motion: 'time', time: 42 * MIN, beat: 3, beats: 14 })).toBe('Mon 09:42, 42 min in')
    expect(playheadWords({ run: run(), motion: 'time', time: 30 * HOUR, beat: 3, beats: 14 })).toBe('Tue 15:00, 1.3 days in')
  })

  it('counts whole minutes with the clock in the first hour, so the two never disagree', () => {
    expect(playheadWords({ run: run(), motion: 'time', time: 1907, beat: 3, beats: 14 })).toBe('Mon 09:31, 31 min in')
    expect(playheadWords({ run: run(), motion: 'time', time: 119, beat: 3, beats: 14 })).toBe('Mon 09:01, 1 min in')
    expect(playheadWords({ run: run(), motion: 'time', time: 42, beat: 3, beats: 14 })).toBe('Mon 09:00, 42 s in')
    expect(playheadWords({ run: run(), motion: 'time', time: 5400, beat: 3, beats: 14 })).toBe('Mon 10:30, 1.5 h in')
  })

  it('calls the first half second the start', () => {
    expect(playheadWords({ run: run(), motion: 'time', time: 0, beat: -1, beats: 14 })).toBe('Mon 09:00, at the start')
    expect(playheadWords({ run: run(), motion: 'time', time: 0.4, beat: 0, beats: 14 })).toBe('Mon 09:00, at the start')
    expect(playheadWords({ run: run(), motion: 'time', time: -3, beat: 0, beats: 14 })).toBe('Mon 09:00, at the start')
  })

  it('counts steps from one, in beats', () => {
    expect(playheadWords({ run: run(), motion: 'beats', time: 0, beat: 3, beats: 14 })).toBe('Step 4 of 14')
    expect(playheadWords({ run: run(), motion: 'beats', time: 0, beat: 13, beats: 14 })).toBe('Step 14 of 14')
    // A beat past the last (a record that got shorter under the playhead) is still the last step.
    expect(playheadWords({ run: run(), motion: 'beats', time: 0, beat: 20, beats: 14 })).toBe('Step 14 of 14')
  })

  it('calls the place before the first step the start, and says how many steps there are', () => {
    expect(playheadWords({ run: run(), motion: 'beats', time: 0, beat: -1, beats: 14 })).toBe('The start, 14 steps')
    expect(playheadWords({ run: run(), motion: 'beats', time: 0, beat: -1, beats: 1 })).toBe('The start, 1 step')
    expect(playheadWords({ run: run(), motion: 'beats', time: 0, beat: -1, beats: 0 })).toBe('No steps')
  })

  it('counts stops, not steps, for a scenario with no steps of its own: the stage steps through the work\'s own path', () => {
    const untold = run({}, 49 * MIN, [])
    expect(playheadWords({ run: untold, motion: 'beats', time: 0, beat: -1, beats: 52 })).toBe('The start, 52 stops')
    expect(playheadWords({ run: untold, motion: 'beats', time: 0, beat: -1, beats: 1 })).toBe('The start, 1 stop')
    expect(playheadWords({ run: untold, motion: 'beats', time: 0, beat: 2, beats: 52 })).toBe('Stop 3 of 52')
    expect(playheadWords({ run: untold, motion: 'beats', time: 0, beat: 60, beats: 52 })).toBe('Stop 52 of 52')
    expect(playheadWords({ run: untold, motion: 'beats', time: 0, beat: -1, beats: 0 })).toBe('No steps')
    // In time the bar says the clock, whoever told what.
    expect(playheadWords({ run: untold, motion: 'time', time: 42 * MIN, beat: 3, beats: 52 })).toBe('Mon 09:42, 42 min in')
  })
})

/**
 * How a run stands, for whoever says it in a word: playing, paused, at the end, or nothing to say. The facts are
 * handed in; the rows take a run of five steps that a person has in hand, paused on its third step, and turn one
 * fact at a time.
 */
describe('runStands', () => {
  const paused: RunFacts = { playing: false, inHand: true, stopSpeaks: false, run: run(), status: 'ready', motion: 'beats', time: 0, beat: 2, beats: 5 }
  const stands = (change: Partial<RunFacts>) => runStands({ ...paused, ...change })

  it('says playing while the command of Play says so, whatever else is so: with no run on the stage, where the loops play alone; with a run nobody has in hand; at the start; while a stop is said; while the run is worked out or out of date', () => {
    const cases: Partial<RunFacts>[] = [{}, { run: null, status: 'none', beat: -1, beats: 0, inHand: false }, { inHand: false }, { beat: -1 }, { stopSpeaks: true }, { status: 'working' }, { status: 'old' }]
    expect(cases.map((change) => stands({ ...change, playing: true }))).toEqual(cases.map(() => 'playing'))
  })

  it('says paused of a run in hand that does not play, from its first step to the one before its last', () => {
    expect([0, 1, 2, 3].map((beat) => stands({ beat }))).toEqual(['paused', 'paused', 'paused', 'paused'])
  })

  it('says at the end of a run in hand that does not play, with the playhead on its last step; a run of one step is at its end on that step', () => {
    expect([stands({ beat: 4 }), stands({ beat: 0, beats: 1 })]).toEqual(['atEnd', 'atEnd'])
  })

  it('has nothing to say while no run is on the stage', () => {
    expect(stands({ run: null, status: 'none', beat: -1, beats: 0 })).toBeNull()
  })

  it('has nothing to say of a run that nobody played, stepped or stopped, wherever a view left its playhead: in the middle, or on the last step', () => {
    expect([stands({ inHand: false }), stands({ inHand: false, beat: 4 })]).toEqual([null, null])
  })

  it('has nothing to say at the start: before the first Play, after “Back to the start”, and with the playhead dragged back there', () => {
    expect(stands({ beat: -1 })).toBeNull()
  })

  it('has nothing to say of a run with no step: no step is its last', () => {
    expect(stands({ beat: -1, beats: 0 })).toBeNull()
    expect(stands({ beat: 0, beats: 0 })).toBeNull()
  })

  it('has nothing to say while a stop at a breakpoint is said beside it: the stop says where the run stands', () => {
    expect([stands({ stopSpeaks: true }), stands({ stopSpeaks: true, beat: 4 })]).toEqual([null, null])
  })

  it('has nothing to say while the run is worked out, or out of date, and nothing plays', () => {
    expect([stands({ status: 'working' }), stands({ status: 'old' }), stands({ status: 'old', beat: 4 })]).toEqual([null, null, null])
  })

  /* By the clock: a run of 49 minutes, paused 20 minutes in. Its steps say nothing there: none is counted. */
  const END = 49 * MIN
  const byClock = (change: Partial<RunFacts>) => stands({ motion: 'time', time: 20 * MIN, beat: -1, beats: 0, ...change })

  it('by the clock, says playing while the command of Play says so, whatever else is so: at the start, at the end, with a run nobody has in hand, while a stop is said, while the run is worked out or out of date', () => {
    const cases: Partial<RunFacts>[] = [{}, { time: 0 }, { time: END }, { inHand: false }, { stopSpeaks: true }, { status: 'working' }, { status: 'old' }]
    expect(cases.map((change) => byClock({ ...change, playing: true }))).toEqual(cases.map(() => 'playing'))
  })

  it('by the clock, says paused of a run in hand that does not play, with the playhead between the start and the end of the run', () => {
    expect([0.5, 1, 20 * MIN, END - 0.1].map((time) => byClock({ time }))).toEqual(['paused', 'paused', 'paused', 'paused'])
  })

  it('by the clock, says at the end of a run in hand that does not play, with the playhead at the end of the run or past it', () => {
    expect([END, END + 1].map((time) => byClock({ time }))).toEqual(['atEnd', 'atEnd'])
  })

  it('by the clock, has nothing to say at the start, which is where the run bar says “at the start”: under half a second in', () => {
    const times = [-1, 0, 0.49, 0.5, 2]
    expect(times.map((time) => byClock({ time }))).toEqual([null, null, null, 'paused', 'paused'])
    expect(times.map((time) => playheadWords({ run: run(), motion: 'time', time, beat: -1, beats: 0 })?.endsWith('at the start'))).toEqual([true, true, true, false, false])
  })

  it('by the clock, has nothing to say while no run is on the stage, of a run that nobody played, stepped or stopped, wherever a view left its playhead, while a stop is said, and while the run is worked out or out of date and nothing plays', () => {
    const cases: Partial<RunFacts>[] = [{ run: null, status: 'none' }, { inHand: false }, { inHand: false, time: END }, { stopSpeaks: true }, { stopSpeaks: true, time: END }, { status: 'working' }, { status: 'old', time: END }]
    expect(cases.map(byClock)).toEqual(cases.map(() => null))
  })

  it('tells the end from a pause by one answer that asks nothing of who has the run in hand (`restsAtEnd`): the last step, or the end of the clock; never with no run on the stage or with a run of no step', () => {
    const nobodys = { ...paused, inHand: false, stopSpeaks: true }
    expect([restsAtEnd({ ...nobodys, beat: 4 }), restsAtEnd({ ...nobodys, beat: 3, time: END }), restsAtEnd({ ...nobodys, motion: 'time', time: END }), restsAtEnd({ ...nobodys, motion: 'time', time: END - 0.1, beat: 4 })]).toEqual([true, false, true, false])
    expect([restsAtEnd({ ...paused, run: null, beat: 4 }), restsAtEnd({ ...paused, beat: -1, beats: 0 })]).toEqual([false, false])
  })

  it('asks the steps nothing where the run goes by the clock, and the clock nothing where it goes by steps', () => {
    expect([byClock({ beat: 4, beats: 5 }), byClock({ beat: 0, beats: 1 }), byClock({ time: END, beat: 2, beats: 5 })], 'by the clock').toEqual(['paused', 'paused', 'atEnd'])
    expect([stands({ time: END }), stands({ time: 20 * MIN, beat: -1 }), stands({ time: 0, beat: 4 })], 'by steps').toEqual(['paused', null, 'atEnd'])
  })
})

/**
 * How the data flow of a plain diagram stands, for whoever says it in a word: playing, paused, or nothing to say.
 * The facts are handed in; the rows take a flow that was played and paused with three packets held on their way,
 * and turn one fact at a time. Each row reads the flow bar's own line beside the answer: the two say one state.
 */
describe('flowStands', () => {
  const held: Parameters<typeof flowReadout>[1] = { moving: 0, inFlight: 3, delivered: 2, emitted: 5, throughput: 0 }
  const paused: FlowFacts = { playing: false, stopSpeaks: false, stats: held }
  const stands = (change: Partial<FlowFacts>) => flowStands({ ...paused, ...change })
  /** The counters of that flow with some of them turned. */
  const counters = (change: Partial<typeof held>): typeof held => ({ ...held, ...change })
  /** What the flow bar says of a flow that does not play, beside what the answer is. */
  const barAndAnswer = (change: Partial<typeof held>) => [flowReadout(false, counters(change)), stands({ stats: counters(change) })]

  it('says playing while the command of “Play data flow” says so, whatever else is so: with nothing sent yet, with packets on their way, with every packet delivered, and while a stop is said', () => {
    const cases: Partial<FlowFacts>[] = [{}, { stats: counters({ inFlight: 0, delivered: 0, emitted: 0 }) }, { stats: counters({ moving: 3 }) }, { stats: counters({ inFlight: 0, delivered: 5 }) }, { stopSpeaks: true }]
    expect(cases.map((change) => stands({ ...change, playing: true }))).toEqual(cases.map(() => 'playing'))
  })

  it('says paused of a flow that does not play while the flow bar says it paused: packets are held on their way, whether or not one was delivered', () => {
    expect(barAndAnswer({})).toEqual(['Paused with 3 on the way, 2 delivered', 'paused'])
    expect(barAndAnswer({ inFlight: 1, delivered: 0, emitted: 1 })).toEqual(['Paused with 1 on the way, 0 delivered', 'paused'])
  })

  it('has nothing to say of a flow at rest: before the first Play, after a pause that came before anything was sent, and after “Stop and reset data flow”', () => {
    expect(barAndAnswer({ inFlight: 0, delivered: 0, emitted: 0 })).toEqual([null, null])
  })

  it('has nothing to say of packets that travel while nothing plays, sent by a burst or by a live event, nor once they were delivered: nobody paused them', () => {
    expect(barAndAnswer({ moving: 2, inFlight: 2, delivered: 0, emitted: 2 })).toEqual(['2 moving, 0 delivered, 0.0 per second', null])
    expect(barAndAnswer({ inFlight: 0, delivered: 2, emitted: 2 })).toEqual(['2 delivered', null])
  })

  it('has nothing to say after a pause once every packet was delivered: the flow bar says what was delivered, not paused', () => {
    expect(barAndAnswer({ inFlight: 0, delivered: 5 })).toEqual(['5 delivered', null])
  })

  it('has nothing to say while a stop at a breakpoint is said beside it: the stop says where the flow stands', () => {
    expect([flowReadout(false, held), stands({ stopSpeaks: true })]).toEqual(['Paused with 3 on the way, 2 delivered', null])
  })

  it('says paused exactly where the flow bar’s line begins with “Paused”, over every case of the bar: playing or not, packets moving or none, in flight or none, delivered or none', () => {
    const counts = [0, 2]
    const cases = [true, false].flatMap((playing) => counts.flatMap((moving) => counts.flatMap((inFlight) => counts.map((delivered) => ({ playing, stats: counters({ moving, inFlight, delivered, emitted: inFlight + delivered }) })))))
    const differ = cases.filter(({ playing, stats }) => (stands({ playing, stats }) === 'paused') !== (flowReadout(playing, stats)?.startsWith('Paused') === true))
    expect([cases.length, cases.filter((one) => stands(one) === 'paused').length, differ]).toEqual([16, 2, []])
  })

  it('never says the end: a data flow has none', () => {
    const every = [true, false].flatMap((playing) => [true, false].flatMap((stopSpeaks) => [held, counters({ inFlight: 0 }), counters({ moving: 1 })].map((stats) => stands({ playing, stopSpeaks, stats }))))
    expect(every.filter((answer) => answer !== 'playing' && answer !== 'paused' && answer !== null)).toEqual([])
  })
})

describe('scrubberOf', () => {
  it('is disabled while there is no run', () => {
    expect(scrubberOf({ run: null, motion: 'time', time: 0, beat: -1, beats: 0 }, 0)).toMatchObject({ disabled: true, value: 0 })
  })

  it('goes over the length of the run, in time', () => {
    const scrub = scrubberOf({ run: run(), motion: 'time', time: 600, beat: 2, beats: 14 }, 49 * MIN)
    expect(scrub).toMatchObject({ min: 0, max: 49 * MIN, value: 600, notches: 0, disabled: false })
    expect(scrub.step).toBe(scrubStep(49 * MIN))
  })

  it('keeps the playhead inside the run', () => {
    expect(scrubberOf({ run: run(), motion: 'time', time: 99_999, beat: 2, beats: 14 }, 100).value).toBe(100)
    expect(scrubberOf({ run: run(), motion: 'time', time: -5, beat: 2, beats: 14 }, 100).value).toBe(0)
  })

  it('has one stop a beat and one before the first, in beats', () => {
    const scrub = scrubberOf({ run: run(), motion: 'beats', time: 0, beat: 3, beats: 14 }, 49 * MIN)
    expect(scrub).toMatchObject({ min: 0, max: 14, step: 1, value: 4, notches: 14, disabled: false })
    expect(scrubberOf({ run: run(), motion: 'beats', time: 0, beat: -1, beats: 14 }, 0).value).toBe(0)
    expect(scrubberOf({ run: run(), motion: 'beats', time: 0, beat: 13, beats: 14 }, 0).value).toBe(14)
  })

  it('draws no notches where there would be too many to tell apart, and none without beats', () => {
    expect(scrubberOf({ run: run(), motion: 'beats', time: 0, beat: 0, beats: MOST_NOTCHES }, 0).notches).toBe(MOST_NOTCHES)
    expect(scrubberOf({ run: run(), motion: 'beats', time: 0, beat: 0, beats: MOST_NOTCHES + 1 }, 0).notches).toBe(0)
    expect(scrubberOf({ run: run(), motion: 'beats', time: 0, beat: -1, beats: 0 }, 0)).toMatchObject({ notches: 0, disabled: true })
  })
})

describe('scrubStep', () => {
  it('is a round number of seconds, about three hundred stops in the run', () => {
    expect(scrubStep(20)).toBe(0.1)
    expect(scrubStep(49 * MIN)).toBe(10)
    expect(scrubStep(8 * HOUR)).toBe(300)
    expect(scrubStep(7 * 24 * HOUR)).toBe(3600)
    expect(scrubStep(0)).toBe(1)
    expect(scrubStep(Number.NaN)).toBe(1)
  })
})

describe('speedLabel', () => {
  it('prints a speed with its sign', () => {
    expect(speedLabel(1)).toBe('1×')
    expect(speedLabel(0.25)).toBe('0.25×')
    expect(speedLabel(16)).toBe('16×')
  })
})

describe('whatIfName', () => {
  const scenario = { whatIfs: [{ id: 'w1', name: 'A second reviewer' }, { id: 'w2', name: 'Reviewer: 2 at once' }] }

  it('names the what-if on the stage as the scenario in hand names it', () => {
    expect(whatIfName(scenario, 'w1')).toBe('A second reviewer')
    expect(whatIfName(scenario, 'w2')).toBe('Reviewer: 2 at once')
  })

  it('has no name for none on the stage, nor for one the scenario does not have', () => {
    expect(whatIfName(scenario, null)).toBeNull()
    expect(whatIfName(scenario, 'gone')).toBeNull()
    expect(whatIfName({}, 'w1')).toBeNull()
  })
})

describe('chipButton', () => {
  const advice = [
    { id: 'idea:a', level: 'hint' },
    { id: 'worth:a', level: 'warning' },
    { id: 'broken:a', level: 'error' },
    { id: 'worth:b', level: 'warning' },
    { id: 'broken:b', level: 'error' },
  ] as const

  it('is nothing where the words say nothing is to fix', () => {
    expect(chipButton({ toFix: false, tone: 'plain', after: '' }, advice, false)).toBeNull()
    expect(chipButton({ toFix: false, tone: 'bad', after: '3 worth fixing' }, advice, true)).toBeNull()
  })

  it('before a run, is the words that say what will not run, on the first finding that will not', () => {
    expect(chipButton({ toFix: true, tone: 'bad', after: '' }, advice, false)).toEqual({ part: 'text', finding: 'broken:a', level: 'error' })
    // "2 will not run" with "2 worth fixing" after it: what will not run comes first.
    expect(chipButton({ toFix: true, tone: 'bad', after: '2 worth fixing' }, advice, false)).toEqual({ part: 'text', finding: 'broken:a', level: 'error' })
  })

  it('otherwise is what stands after the headline, on the first finding worth fixing', () => {
    const worth = [advice[0], advice[1], advice[3]]
    expect(chipButton({ toFix: true, tone: 'plain', after: '2 worth fixing' }, worth, false)).toEqual({ part: 'after', finding: 'worth:a', level: 'warning' })
    expect(chipButton({ toFix: true, tone: 'plain', after: '2 worth fixing' }, worth, true)).toEqual({ part: 'after', finding: 'worth:a', level: 'warning' })
    // A run whose headline is in the bad tone (a lead that failed) is not what says there is something to fix.
    expect(chipButton({ toFix: true, tone: 'bad', after: '2 worth fixing' }, advice, true)).toEqual({ part: 'after', finding: 'worth:a', level: 'warning' })
  })

  it('with a run on the stage and nothing after the headline, is the headline, on what will not run', () => {
    const broken = [advice[0], advice[2]]
    expect(chipButton({ toFix: true, tone: 'plain', after: '' }, broken, true)).toEqual({ part: 'text', finding: 'broken:a', level: 'error' })
  })

  it('opens the other level only when the advice has none of the level the words speak of, and never an idea', () => {
    expect(chipButton({ toFix: true, tone: 'bad', after: '' }, [advice[0], advice[1]], false)).toEqual({ part: 'text', finding: 'worth:a', level: 'warning' })
    expect(chipButton({ toFix: true, tone: 'plain', after: '1 worth fixing' }, [advice[0], advice[2]], true)).toEqual({ part: 'after', finding: 'broken:a', level: 'error' })
    expect(chipButton({ toFix: true, tone: 'plain', after: '1 worth fixing' }, [advice[0]], true)).toBeNull()
    expect(chipButton({ toFix: true, tone: 'bad', after: '' }, [], false)).toBeNull()
  })

  it('with no headline before a run the button is the words after it, never an empty headline', () => {
    const graph = factory([{ id: 'in', role: 'source', by: 'system', makes: 'request' }, { id: 'agent', by: 'agent', takes: 60 }], [{ id: 'e1', from: 'in', to: 'agent' }])
    /** The chip's words before a run, as `chipWords` writes them of these findings. */
    const said = (found: ReadonlyArray<(typeof advice)[number]>) =>
      chipWords({ run: null, status: 'none', graph, scenario: scenario(), part: 'lead', advice: found, whatIf: null, alone: false, lastChange: null, now: 0 })
    const worth = [advice[0], advice[1], advice[3]]
    expect(said(worth)).toMatchObject({ text: '', after: '2 worth fixing', toFix: true })
    expect(chipButton(said(worth), worth, false)).toEqual({ part: 'after', finding: 'worth:a', level: 'warning' })
    // Each mix of an idea, a finding worth fixing and one that will not run: where no headline is written, the headline is not the button.
    for (const bits of [0, 1, 2, 3, 4, 5, 6, 7]) {
      const mix = advice.slice(0, 3).filter((_, at) => (bits >> at) % 2 === 1)
      expect([said(mix).text, chipButton(said(mix), mix, false)?.part], JSON.stringify(mix)).not.toEqual(['', 'text'])
    }
  })
})
