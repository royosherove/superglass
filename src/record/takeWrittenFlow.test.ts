// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument, CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import type { FlowPacket, FlowSnapshot } from '../sim/engine'
import { swapParkedRuns } from '../sim/runtime'
import { advanceFlow, flowEngine, setFlowSpeed, useSim } from '../sim/simStore'
import { docOf, snapshot } from '../sim/testkit'
import { FLOW_LIMITS } from '../sim/topology'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { play } from './player'
import { beginTake } from './recorder'
import { FLOW_FRAME } from './replayTestkit'
import { TAKE_CONTROLS_MOST, TAKE_MOST_MS } from './take'
import type { At, FlowControl, Take } from './take'
import { readTake, TAKE_MOST_FLOW, writeTake } from './takeWritten'
import { MADE, PROTO, refusal, richTake, taken, turned, written } from './takeWrittenTestkit'
import type { Raw } from './takeWrittenTestkit'

/** The data flow of a take in its written form: what is written, what a text from anybody may hold, and that it flows again as it flowed. */

const FRAME_MS = FLOW_FRAME * 1000
const POSE: CameraPose = { position: [0, 40, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }

/** Pump, tank and drain in a row: the pump sends four packets a second and each rests in the tank for a while. */
function plant(): ArchDocument {
  return docOf(
    [
      { id: 'pump', x: 0, label: 'Pump', sim: { rate: 4 } },
      { id: 'tank', x: 240, label: 'Tank', sim: { delay: 0.4 } },
      { id: 'drain', x: 480, label: 'Drain' },
    ],
    [
      { id: 'piped', source: 'pump', target: 'tank' },
      { id: 'drained', source: 'tank', target: 'drain' },
    ],
  )
}

const sim = () => useSim.getState()

/** The flow of the stage plays and has packets on connectors and at rest in the tank. */
function flows(): void {
  sim().play()
  for (let frame = 0; frame < 30; frame += 1) advanceFlow(FLOW_FRAME, true)
}

/** Records a take of `frames` frames by a clock of the row's own: before a frame, `asks` does what a person does then. */
function recorded(frames: number, asks: Record<number, () => void> = {}): Take {
  let clock = 0
  const taking = beginTake(() => clock)
  for (let frame = 0; frame < frames; frame += 1) {
    asks[frame]?.()
    taking.look()
    advanceFlow(FLOW_FRAME, true)
    clock += FRAME_MS
  }
  return taking.end()
}

/** Shows a take frame by frame as a film does, and says the packets after each frame. */
function shown(take: Take, frames: number): FlowPacket[][] {
  const replay = play(take, { stepped: true })
  if (!replay) throw new Error('the replay did not begin')
  const seen: FlowPacket[][] = []
  for (let frame = 0; frame < frames; frame += 1) {
    replay.at(frame * FRAME_MS)
    advanceFlow(FLOW_FRAME, true)
    seen.push(snapshot(flowEngine.packets))
  }
  replay.end()
  return seen
}

/** A take of two seconds whose flow played at the press: paused, a burst sent alone, played on and stopped. */
function flowing(): Take {
  flows()
  return recorded(40, { 6: () => sim().pause(), 10: () => sim().burst(['pump']), 16: () => sim().play(), 30: () => sim().stop() })
}

/** The run at the press of a take that holds one. */
function runOf(take: Take): FlowSnapshot {
  const run = take.flow?.run
  if (!run) throw new Error('the take holds no run')
  return run
}

interface RunRaw {
  flights: Raw[]
  waits: Raw[]
  emitters: Raw[]
  turns: unknown[]
  colourTurns: unknown[]
  handled: unknown[]
  pulses: unknown[]
  numbers: Raw
}
/** The run at the press of a written take, as its text holds it. */
const runIn = (raw: Raw): RunRaw => ((raw.start as Raw).flow as Raw).run as RunRaw

/** A written take with the run at its press turned. */
const runTurned = (take: Take, turn: (run: RunRaw) => void): string => turned(take, (raw) => turn(runIn(raw)))

/** A number of the run at the press of a written take: the entry that holds it and its field. */
type Place = readonly [entry: (run: RunRaw) => Raw, field: string]

/** A written take with these numbers of the run at its press spelled by these letters, as a text may spell a number. */
function spelled(take: Take, places: readonly Place[], letters: string): string {
  const here = 'the number is spelled here'
  return runTurned(take, (run) => places.forEach(([entry, field]) => void (entry(run)[field] = here))).replaceAll(JSON.stringify(here), letters)
}

const LARGEST = '1.7976931348623157e308'
/** Numbers below nought as a text may spell them: the largest, one between and the least. */
const BELOW_NOUGHT = [`-${LARGEST}`, '-100000', '-5e-324']
const FROM_NOUGHT = ['0', '-0', LARGEST]
/** The times of a run that the simulation lays into the frame that it steps. */
const TIMES: Record<string, Place> = {
  'the time left of a wait': [(run) => run.waits[0], 'remaining'],
  'the time to the next packet of a shape that sends': [(run) => run.emitters[0], 'untilNext'],
}

/** A written take with these events alone. */
const withEvents = (take: Take, events: unknown[]): string => turned(take, (raw) => void (raw.events = events))

const flowEvent = (ms: number, control: unknown): Raw => ({ ms, kind: 'flow', control })

/** The work of the flow that reading a text does, counted, and the sentence where it is refused. */
function flowWork(text: string): { flow: number; said: string } {
  let flow = 0
  const answer = readTake(text, (what, many) => void (what === 'flow' && (flow += many)))
  return { flow, said: answer.ok ? 'read' : answer.why }
}

/** The sentence with which a take is not kept. */
function notKept(take: Take): string {
  const answer = writeTake(take, { made: MADE })
  return answer.ok ? 'it was written' : answer.why
}

/** An entry of a run without the mark of the simulation that it is spent: no run that is handed out holds a spent entry. */
function bare(entry: unknown): Raw {
  const copy = { ...(entry as Raw) }
  delete copy.gone
  return copy
}

const sizes = (lists: ReadonlyArray<{ readonly length: number } | { readonly size: number }>): number => lists.reduce((all, one) => all + ('size' in one ? one.size : one.length), 0)

const START_DAMAGED = 'This recording is damaged: its start is not as a recording is written.'
const TOO_MUCH = 'This recording holds more of a data flow than Superglass reads.'

beforeEach(() => {
  bridge.camera = { getPose: () => POSE, setPose: () => Promise.resolve(), setInputEnabled: () => undefined } as unknown as CameraApi
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  useUI.setState({ appMode: 'basic', record: true, presenting: false, exporting: false, diagramTransition: null, viewMode: '2d', projection: 'perspective', toasts: [] })
  useDoc.getState().setDocument(plant())
  sim().stop()
  swapParkedRuns(new Map())
})

describe('the data flow of a take as it is written', () => {
  it('lays the flow at the press in the start, after the camera: whether it played, and the run as plain data without its topology', () => {
    const take = flowing()
    const run = runOf(take)
    const raw = JSON.parse(written(take)) as Raw
    expect(Object.keys(raw.start as Raw)).toEqual(['drawing', 'way', 'pose', 'flow'])
    expect(Object.keys((raw.start as Raw).flow as Raw)).toEqual(['playing', 'run'])
    expect(((raw.start as Raw).flow as Raw).playing).toBe(true)
    const laid = runIn(raw)
    expect(Object.keys(laid)).toEqual(['flights', 'waits', 'emitters', 'turns', 'colourTurns', 'handled', 'pulses', 'numbers'])
    expect([laid.flights, laid.waits, laid.emitters]).toEqual([run.flights.map(bare), run.waits.map(bare), run.emitters])
    expect(laid.numbers).toEqual(run.numbers)
  })

  it('writes every table of a run that is kept by keys as a list of pairs, a table of tables as pairs of pairs', () => {
    const take = flowing()
    const run = runOf(take)
    const laid = runIn(JSON.parse(written(take)) as Raw)
    expect([laid.turns, laid.colourTurns, laid.handled]).toEqual([[...run.turns], [...run.colourTurns], [...run.handled]])
    expect(laid.pulses).toEqual([...run.pulses].map(([shape, levels]) => [shape, [...levels]]))
    expect(sizes([run.handled, run.pulses])).toBeGreaterThan(2)
  })

  it('writes every field that the simulation hands out of a packet, of a wait and of a shape that sends: a field that the simulation gains is laid here', () => {
    flows()
    // Packets handed to the simulation at once leave one after the other: those behind the first wait, at a shape or on a connector.
    flowEngine.inject('pump', 3, { color: '#00aa88', size: 9 })
    flowEngine.injectOnEdge('piped', { count: 3, color: '#ff8800', reverse: true, terminal: true })
    const take = recorded(1)
    const run = runOf(take)
    const laid = runIn(JSON.parse(written(take)) as Raw)
    const fields = (list: readonly unknown[]): string[] => [...new Set(list.flatMap((entry) => Object.keys(bare(entry))))].sort()
    for (const list of ['flights', 'waits', 'emitters'] as const) {
      expect(run[list].length, list).toBeGreaterThan(0)
      expect(fields(laid[list]), list).toEqual(fields(run[list]))
    }
    expect([...new Set(run.waits.map((wait) => (wait as Raw).kind))].sort()).toEqual([0, 1, 2])
    expect(taken(written(take)).flow?.run).toMatchObject({ flights: run.flights, waits: run.waits, emitters: run.emitters })
    expect(Object.keys(laid.numbers).sort()).toEqual(Object.keys(run.numbers).sort())
    expect(['topology', ...Object.keys(laid)].sort()).toEqual(Object.keys(run).sort())
  })

  it('writes each thing asked of the flow as an event of the kind flow at its time, a burst with its shapes and whether it travelled alone', () => {
    const raw = JSON.parse(written(flowing())) as { events: Raw[] }
    expect(raw.events.filter((event) => event.kind === 'flow')).toEqual([
      flowEvent(6 * FRAME_MS, { kind: 'pause' }),
      flowEvent(10 * FRAME_MS, { kind: 'burst', from: ['pump'], alone: true }),
      flowEvent(16 * FRAME_MS, { kind: 'play' }),
      flowEvent(30 * FRAME_MS, { kind: 'stop' }),
    ])
  })

  it('lays what is asked of the flow after a state, a pose and a way of looking of the same time', () => {
    const take: Take = { ...richTake(), flow: { run: null, playing: false, controls: [{ ms: 120, is: { kind: 'play' } }, { ms: 200, is: { kind: 'pause' } }] } }
    const raw = JSON.parse(written(take)) as { start: Raw; events: Raw[] }
    expect(raw.start.flow).toEqual({ playing: false, run: null })
    expect(raw.events.slice(1, 6).map((event) => [event.ms, event.kind])).toEqual([[120, 'look'], [120, 'flow'], [133.5, 'moved'], [150, 'pose'], [200, 'state']])
    expect(raw.events[6]).toEqual(flowEvent(200, { kind: 'pause' }))
    expect(taken(written(take)).flow).toEqual(take.flow)
  })

  it('writes a take that holds no flow, and one whose flow stood still, to the text of a take of before the flow was noted', () => {
    const take = richTake()
    const before = written(take)
    expect(before).not.toContain('"flow"')
    expect(written({ ...take, flow: { run: null, playing: false, controls: [] } })).toBe(before)
    expect(taken(before).flow).toBeUndefined()
  })

  it('writes nothing that a run or a control carries beside what they hold', () => {
    const take = flowing()
    const run = runOf(take)
    const more = { ...run, typed: 'a key', flights: run.flights.map((flight) => ({ ...(flight as Raw), field: 'a text' })), numbers: { ...run.numbers, more: 4 } }
    const beside = { command: 'sim.play' }
    const controls = (take.flow?.controls ?? []).map(({ ms, is }): At<FlowControl> => ({ ms, is: { ...is, ...beside } }))
    expect(written({ ...take, flow: { run: more, playing: true, controls } })).toBe(written(take))
  })

  it('writes of a run what stands on the drawing at the press and no more: a take recorded after a shape was deleted is written with no entry of that shape, and read back to the same film', () => {
    flows()
    useDoc.getState().apply((draft) => {
      delete draft.nodes.drain
      delete draft.edges.drained
    })
    const take = recorded(40)
    expect(runOf(take).handled.has('drain'), 'the simulation keeps the count of a shape that left').toBe(true)
    const text = written(take)
    const run = runIn(JSON.parse(text) as Raw)
    const placed = [run.flights.map((flight) => flight.edgeId), run.waits.map((wait) => [wait.nodeId, wait.edgeId]), run.emitters.map((emitter) => emitter.nodeId), run.turns, run.colourTurns, run.handled, run.pulses]
    expect(JSON.stringify(placed)).not.toMatch(/"drain(ed)?"/)
    expect(written(taken(text))).toBe(text)
    expect(shown(taken(text), 40)).toEqual(shown(take, 40))
  })
})

describe('the data flow of a take read back', () => {
  it('shows the same packets as the take that was written: 200 moments of a take with a pause, a burst, a change of speed and a stop', () => {
    flows()
    const take = recorded(200, {
      20: () => sim().pause(),
      32: () => sim().burst(['pump']),
      44: () => sim().play(),
      70: () => setFlowSpeed(2),
      120: () => sim().stop(),
      135: () => sim().play(),
      150: () => sim().burst(),
    })
    const read = taken(written(take))
    const was = shown(take, 200)
    expect(shown(read, 200)).toEqual(was)
    expect(was.filter((packets) => packets.length > 0).length).toBeGreaterThan(150)
    expect(read.flow?.controls).toEqual(take.flow?.controls)
    expect(read.flow?.playing).toBe(true)
  })

  it('is the same text when it is written again', () => {
    const text = written(flowing())
    expect(written(taken(text))).toBe(text)
  })

  it('stands on the settings of the drawing at the press and on none of its shapes: the stage reads the connectors anew', () => {
    const take = flowing()
    const { topology } = runOf(taken(written(take)))
    const { speed, maxPackets, seed } = runOf(take).topology
    expect({ speed: topology.speed, maxPackets: topology.maxPackets, seed: topology.seed }).toEqual({ speed, maxPackets, seed })
    expect([topology.nodes.size, topology.edges.size, topology.sources.length]).toEqual([0, 0, 0])
  })

  it('reads the flow of a take whose flow began in the take: no run at the press, and what was asked', () => {
    const take = recorded(12, { 3: () => sim().play(), 8: () => sim().burst() })
    expect(take.flow).toMatchObject({ run: null, playing: false })
    expect(taken(written(take)).flow).toEqual(take.flow)
  })

  it('reads what was asked of the flow where the start says nothing of it: the flow stood still at the press', () => {
    const text = turned(flowing(), (raw) => {
      delete (raw.start as Raw).flow
      raw.events = [flowEvent(40, { kind: 'play' })]
    })
    expect(taken(text).flow).toEqual({ run: null, playing: false, controls: [{ ms: 40, is: { kind: 'play' } }] })
  })
})

describe('the data flow of a text from anybody', () => {
  it('drops what is placed where the drawing at the press has no shape or connector for it, as the simulation drops it when a run is put back', () => {
    const take = flowing()
    const text = runTurned(take, (run) => {
      const [flight] = run.flights
      const [wait] = run.waits
      run.flights.push({ ...flight, edgeId: 'ghost' })
      run.waits.push({ ...wait, kind: 0, nodeId: 'ghost' }, { ...wait, kind: 1, nodeId: 'ghost' }, { ...wait, kind: 2, edgeId: 'ghost' })
      run.emitters.push({ nodeId: 'ghost', rate: 1, untilNext: 1 })
      for (const table of [run.turns, run.colourTurns, run.handled]) table.push(['ghost', 3])
      run.pulses.push(['ghost', [[null, 1]]])
    })
    expect(runOf(taken(text))).toEqual(runOf(taken(written(take))))
  })

  it('keeps the shapes that a packet came from and has been through, and the connector of a reply, whatever the drawing has: the simulation only compares them', () => {
    const take = flowing()
    const text = runTurned(take, (run) => {
      run.flights = [{ ...run.flights[0], origin: 'ghost', seen: ['ghost', 'pump'] }]
      run.waits = [{ ...run.waits[0], origin: '', via: 'ghost' }]
    })
    const run = runOf(taken(text))
    expect(run.flights).toMatchObject([{ origin: 'ghost', seen: ['ghost', 'pump'], gone: false }])
    expect(run.waits).toMatchObject([{ origin: '', via: 'ghost', gone: false }])
  })

  it('drops from a burst the shapes that the drawing on the stage at that time does not have', () => {
    const text = withEvents(flowing(), [flowEvent(5, { kind: 'burst', from: ['ghost', 'pump', 'drain'], alone: false }), flowEvent(6, { kind: 'burst', from: ['ghost'], alone: true })])
    expect(taken(text).flow?.controls).toEqual([
      { ms: 5, is: { kind: 'burst', from: ['pump', 'drain'], alone: false } },
      { ms: 6, is: { kind: 'burst', from: [], alone: true } },
    ])
  })

  it('takes the time left of a wait and the time to the next packet of a shape that sends from nought on: one that was due before the press is refused', () => {
    const take = flowing()
    for (const [what, place] of Object.entries(TIMES)) {
      for (const letters of BELOW_NOUGHT) expect(refusal(spelled(take, [place], letters)), `${what} ${letters}`).toBe(START_DAMAGED)
      for (const letters of FROM_NOUGHT) expect(refusal(spelled(take, [place], letters)), `${what} ${letters}`).toBe('it was read')
    }
  })

  it('plays a run with the least and with the largest time that is read for ten simulated minutes, and never shows more packets than the drawing lets flow', () => {
    flows()
    const take = { ...recorded(2), length: TAKE_MOST_MS }
    const timed = (letters: string): string => spelled(take, Object.values(TIMES), letters)
    const least = Object.values(TIMES).map((place) => [...BELOW_NOUGHT, ...FROM_NOUGHT].find((letters) => readTake(spelled(take, [place], letters)).ok))
    expect(least, 'the least that is read of each time is nought: a time below it is never played').toEqual(['0', '0'])
    const frames = TAKE_MOST_MS / FRAME_MS
    for (const letters of ['0', LARGEST]) {
      const most = shown(taken(timed(letters)), frames).reduce((all, packets) => Math.max(all, packets.length), 0)
      expect(most, letters).toBeGreaterThan(0)
      expect(most, letters).toBeLessThanOrEqual(take.drawing.settings.sim.maxPackets)
    }
  })

  it('takes the kind of a wait as a whole number from 0 to 2, however a text spells it: a kind between two kinds is refused', () => {
    const take = flowing()
    const kind = (letters: string): string => spelled(take, [[(run) => Object.assign(run.waits[0], { edgeId: 'piped' }), 'kind']], letters)
    for (const letters of ['0.5', '1.5']) expect(refusal(kind(letters)), letters).toBe(START_DAMAGED)
    for (const letters of ['2.0', '1e0', '-0']) {
      const read = taken(kind(letters))
      // Nought is added so that nought below itself counts as nought, which it is to the simulation.
      expect(Number((runOf(read).waits[0] as Raw).kind) + 0, letters).toBe(Math.abs(Number(letters)))
      expect(shown(read, 40), letters).toHaveLength(40)
    }
  })

  it('takes every number that the simulation counts with, or takes for a kind, as a whole number: half of one is refused wherever a run holds it', () => {
    const take = flowing()
    const counts: Record<string, Place> = {
      'the id of a packet': [(run) => run.flights[0], 'id'],
      'the connectors that a packet has gone through': [(run) => run.flights[0], 'hops'],
      'the kind of a wait': [(run) => run.waits[0], 'kind'],
      'the packet of a wait': [(run) => run.waits[0], 'packetId'],
      'the connectors that the packet of a wait has gone through': [(run) => run.waits[0], 'hops'],
      ...Object.fromEntries(['nextId', 'emitted', 'delivered', 'dropped', 'looped', 'refused'].map((count): [string, Place] => [`the number ${count}`, [(run) => run.numbers, count]])),
    }
    for (const [what, place] of Object.entries(counts)) expect(refusal(spelled(take, [place], '0.5')), what).toBe(START_DAMAGED)
    for (const table of ['turns', 'colourTurns', 'handled'] as const) expect(refusal(runTurned(take, (run) => void (run[table] = [['pump', 0.5]]))), table).toBe(START_DAMAGED)
  })

  it('is refused in the standing sentence where the flow at its press is not as it is written, and no text of it stands in the sentence', () => {
    const take = flowing()
    const flowOf = (raw: Raw): Raw => (raw.start as Raw).flow as Raw
    const turns: Array<[string, (raw: Raw) => void]> = [
      ['the flow is a list', (raw) => void ((raw.start as Raw).flow = [])],
      ['whether it played is a word', (raw) => void (flowOf(raw).playing = 'yes')],
      ['no run and no null', (raw) => void delete flowOf(raw).run],
      ['the run is a list', (raw) => void (flowOf(raw).run = [])],
      ['the packets are a table by ids', (raw) => void ((runIn(raw) as unknown as Raw).flights = { one: runIn(raw).flights[0] })],
      ['a packet is a text', (raw) => void (runIn(raw).flights[0] = 'a packet' as unknown as Raw)],
      ['a packet lacks a field', (raw) => void delete runIn(raw).flights[0].progress],
      ['a packet past the end of its connector', (raw) => void (runIn(raw).flights[0].t = 1.5)],
      ['a colour that is a word', (raw) => void (runIn(raw).flights[0].color = 'crimson, the text of a file')],
      ['a packet of no size', (raw) => void (runIn(raw).flights[0].size = 0)],
      ['a connector by the name that every object has', (raw) => void (runIn(raw).flights[0].edgeId = PROTO)],
      ['the shapes gone through are a text', (raw) => void (runIn(raw).flights[0].seen = 'pump')],
      ['a wait of a fourth kind', (raw) => void (runIn(raw).waits[0].kind = 3)],
      ['a wait whose time is a text', (raw) => void (runIn(raw).waits[0].remaining = '1')],
      ['a shape that sends at a rate below nought', (raw) => void (runIn(raw).emitters[0].rate = -1)],
      ['a pair of three', (raw) => void (runIn(raw).handled = [['pump', 1, 2]])],
      ['a pair that is a table', (raw) => void (runIn(raw).turns = [{ pump: 1 }])],
      ['a key twice', (raw) => void (runIn(raw).handled = [['pump', 1], ['pump', 2]])],
      ['a colour twice at one shape', (raw) => void (runIn(raw).pulses = [['pump', [[null, 0.5], [null, 0.25]]]])],
      ['a pulse above one', (raw) => void (runIn(raw).pulses = [['pump', [[null, 2]]]])],
      ['a number is missing', (raw) => void delete runIn(raw).numbers.rng],
      ['a count below nought', (raw) => void (runIn(raw).numbers.emitted = -1)],
    ]
    for (const [what, turn] of turns) expect(refusal(turned(take, turn)), what).toBe(START_DAMAGED)
    expect(refusal(written(take).replace('"time":', '"time":1e999,"was":')), 'a number past every number').toBe(START_DAMAGED)
  })

  it('is refused in the standing sentence of its event where what was asked of the flow is not as it is written', () => {
    const take = flowing()
    const asks: unknown[] = [undefined, 'play', [], { kind: 'rewind' }, { kind: PROTO }, { kind: 'burst', from: 'pump', alone: true }, { kind: 'burst', from: ['pump'] }, { kind: 'burst', from: [PROTO], alone: false }, { kind: 'burst', from: [7], alone: false }]
    for (const ask of asks) expect(refusal(withEvents(take, [flowEvent(1, { kind: 'play' }), flowEvent(2, ask)])), JSON.stringify(ask)).toBe('This recording is damaged: its event 2 is not as a recording is written.')
    expect(taken(withEvents(take, [flowEvent(1, { kind: 'play', more: 'passed over' })])).flow?.controls).toEqual([{ ms: 1, is: { kind: 'play' } }])
  })

  it('holds what is asked of the flow to the most of a take, at the bound and not after it', () => {
    const take = flowing()
    const asked = (many: number): string => withEvents(take, Array.from({ length: many }, (_, at) => flowEvent(at, { kind: at % 2 === 0 ? 'pause' : 'play' })))
    expect(taken(asked(TAKE_CONTROLS_MOST)).flow?.controls.length).toBe(TAKE_CONTROLS_MOST)
    expect(refusal(asked(TAKE_CONTROLS_MOST + 1))).toBe('This recording plays, pauses, stops and bursts its data flow more often than Superglass reads.')
  })

  it('counts every entry of the flow before its list is walked: packets, waits, shapes that send, pairs, the shapes gone through and the shapes of a burst', () => {
    const take = flowing()
    const run = runOf(take)
    const through = [...run.flights, ...run.waits].map((entry) => (entry as { seen: unknown[] }).seen)
    const inRun = sizes([run.flights, run.waits, run.emitters, run.turns, run.colourTurns, run.handled, run.pulses, ...run.pulses.values(), ...through])
    expect(flowWork(written(take))).toEqual({ flow: inRun + 1, said: 'read' })
    expect(flowWork(written(richTake()))).toEqual({ flow: 0, said: 'read' })
  })

  it('holds the packets and the waits of a run together to the most packets of the simulation, before the list that would pass it is walked', () => {
    const take = flowing()
    const packets = (flights: number, waits: number): string =>
      runTurned(take, (run) => {
        run.flights = Array.from({ length: flights }, () => run.flights[0])
        run.waits = Array.from({ length: waits }, () => run.waits[0])
        run.emitters = []
        run.turns = run.colourTurns = run.handled = run.pulses = []
      })
    const most = FLOW_LIMITS.maxPackets
    expect(flowWork(packets(most - 5, 5))).toEqual({ flow: most + 1, said: 'read' })
    expect(flowWork(packets(most - 5, 6))).toEqual({ flow: most - 5, said: TOO_MUCH })
    expect(flowWork(packets(most + 1, 0))).toEqual({ flow: 0, said: TOO_MUCH })
  })

  it('holds the entries of the flow of a take together to a bound, at the bound and not after it', () => {
    const take = flowing()
    const through = (last: number): string =>
      runTurned(take, (run) => {
        const [flight] = run.flights
        const seen = (many: number): Raw => ({ ...flight, seen: Array.from({ length: many }, () => 'pump') })
        run.flights = [...Array.from({ length: 99 }, () => seen(10_000)), seen(last)]
        run.waits = run.emitters = []
        run.turns = run.colourTurns = run.handled = run.pulses = []
      })
    const full = TAKE_MOST_FLOW - 100 - 99 * 10_000 - 1
    expect(flowWork(through(full))).toEqual({ flow: TAKE_MOST_FLOW, said: 'read' })
    // One shape more: the packets pass, and the one shape of the take's burst does not.
    expect(flowWork(through(full + 1))).toEqual({ flow: TAKE_MOST_FLOW, said: TOO_MUCH })
    expect(flowWork(through(full + 2))).toEqual({ flow: 100 + 99 * 10_000, said: TOO_MUCH })
  })
})

describe('a flow that is not written', () => {
  it('refuses a take that the reader would refuse: more asked of the flow than a take holds, more packets than the simulation lets flow, a run that is not as a run is', () => {
    const take = flowing()
    const run = runOf(take)
    const asked = Array.from({ length: TAKE_CONTROLS_MOST + 1 }, (_, at) => ({ ms: at, is: { kind: 'pause' } as FlowControl }))
    expect(notKept({ ...take, flow: { run, playing: true, controls: asked } })).toBe('This recording plays, pauses, stops and bursts its data flow more often than Superglass keeps.')
    expect(notKept({ ...take, flow: { run: { ...run, flights: Array.from({ length: FLOW_LIMITS.maxPackets + 1 }, () => run.flights[0]) }, playing: true, controls: [] } })).toBe('This recording holds more of a data flow than Superglass keeps.')
    expect(notKept({ ...take, flow: { run: { ...run, numbers: { ...run.numbers, time: Number.NaN } }, playing: true, controls: [] } })).toBe(START_DAMAGED)
    const twice = { kind: 'burst', from: [PROTO], alone: false } as FlowControl
    expect(notKept({ ...take, flow: { run, playing: true, controls: [{ ms: 1, is: twice }] } })).toBe('This recording is damaged: its event 1 is not as a recording is written.')
  })
})
