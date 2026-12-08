import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FACTORY_DOC } from '../model/factory'
import type { Scenario } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { askKeepsPlace, budgetSpent, lineWithReviewer, machineStarts, waitForBatch, waitForMachine, waitForParts, waitInLine } from './engine/testcases'
import type { CaseSpec } from './engine/testcases'
import { factoryDoc, scenario } from './engine/testkit'
import { useRun } from './runStore'
import { advancePlayback, connectorLook, hideRun, stagePicture, stageTies, stageWaits, stationLook, waitCard } from './stage'

/**
 * A load in time, with nothing standing in: the engine's own fixtures of why work waits (`engine/testcases.ts`),
 * the one reader (`src/factory/waits`) and the stage (ai-factory-toc.md, T2.2, T2.3 and T2.6): the signs of work
 * held for a machine and of a line at a full shape, and the lens Waiting's line, which gains held work and
 * ", closed", says no time of a wait of under a second, and takes over the text of the sign of its shape, while a
 * sign whose shape has no such line keeps its text.
 */

const FRAME = 1 / 60
const run = () => useRun.getState()

function watch(seconds: number): void {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) advancePlayback(FRAME, true)
}

/** A fixture on the stage with its load, in time, at a moment. */
function load(spec: CaseSpec, told: Scenario, time: number): void {
  const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
  doc.factory = { scenarios: [told], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
  useDoc.getState().setDocument(doc)
  watch(0.5)
  useUI.getState().setFactoryView('simulate')
  run().setPart('load')
  run().setMotion('time')
  run().ensure()
  watch(0.5)
  expect(run().run?.part).toBe('load')
  run().seek(time)
  watch(0.3)
}

const sign = (id: string): string | null => {
  const wait = stationLook(id).wait
  return wait ? `${wait.sign} ${wait.cause} ${wait.line ? 'line' : 'held'}${wait.keeps ? ' lock' : ''}: ${wait.text}` : null
}

beforeEach(() => {
  vi.useFakeTimers()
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
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: false, cameraHeld: false, lensGroups: null, spotlight: null, caption: null })
})

afterEach(() => {
  hideRun(false)
  if (run().playing) run().pause()
  vi.useRealTimers()
})

describe('a load in time, on the engine\'s fixtures and the real reader', () => {
  it('held for a machine: a dotted sign on the shape that visits, a filled one on the lender, the use between them dashed toward it', () => {
    const spec = waitForMachine()
    load(spec, scenario({ id: 's_machine', name: 'Machine', ...spec.scenario }), spec.time)
    expect(sign('agent')).toBe('waits machine held lock: 2 wait')
    expect(sign('computer')).toBe('holds machine held: no machine · holds up 2')
    expect(sign('src')).toBeNull()
    expect(sign('out')).toBeNull()
    expect(connectorLook('u').tie).toMatchObject({ toward: 'to', end: 'bar', never: false })
    expect('tie' in connectorLook('a')).toBe(false)
    expect(stageTies()).toEqual([])
    expect(stageWaits()).toMatchObject({ any: true, causes: ['machine'], shown: null })
  })

  it('the lens Waiting\'s line says the held work with what for and how long, and the sign of that shape drops its text; the lender\'s, whose line has nothing to say, keeps it', () => {
    const spec = waitForMachine()
    load(spec, scenario({ id: 's_machine', name: 'Machine', ...spec.scenario }), spec.time)
    useUI.getState().setLens('waiting')
    watch(0.3)
    expect(stagePicture()?.stations.get('agent')).toMatchObject({ held: 2, waiting: 0 })
    expect(stationLook('agent').badge).toMatchObject({ text: '2 held for a machine, 50 s', tone: 'plain', fill: null })
    expect(sign('agent')).toBe('waits machine held lock: null')
    // No work stands at the computer itself, so the lens's line says nothing there: its sign still says what it
    // holds up. One place says a thing, and no thing is said nowhere.
    expect(stationLook('computer').badge).toBeNull()
    expect(sign('computer')).toBe('holds machine held: no machine · holds up 2')
  })

  it('a wait of under a second says no time in the lens Waiting\'s line, in line and held alike ("2 waiting", never "2 waiting, 0 s")', () => {
    // Three tickets at once for a desk with one place: two stand in line from the first moment.
    const line = waitInLine()
    load(line, scenario({ id: 's_line', name: 'Line', ...line.scenario }), 0)
    useUI.getState().setLens('waiting')
    const [desk] = line.holdsUp
    const said = (id: string, time: number): string | undefined => {
      run().seek(time)
      watch(0.3)
      return stationLook(id).badge?.text
    }
    for (const time of [0, 0.004, 0.25, 0.99]) expect(said(desk, time), `${time} s`).toBe('2 waiting')
    expect(said(desk, 1)).toBe('2 waiting, 1 s')
    expect(said(desk, 1.2)).toBe('2 waiting, 1.2 s')
    expect(said(desk, 50)).toBe('2 waiting, 50 s')
    // Held work the same: what for from the first moment, how long from one second on.
    useUI.getState().setLens('none')
    const machine = waitForMachine()
    load(machine, scenario({ id: 's_machine', name: 'Machine', ...machine.scenario }), 0)
    useUI.getState().setLens('waiting')
    for (const time of [0, 0.004, 0.25, 0.99]) expect(said('agent', time), `${time} s`).toBe('2 held for a machine')
    expect(said('agent', 1)).toBe('2 held for a machine, 1 s')
    expect(said('agent', 50)).toBe('2 held for a machine, 50 s')
  })

  it('while a machine is starting and none is free the lender keeps its sign and its count: it does not blink off at a start (T12, check 4)', () => {
    // Three agents on one computer that takes 40 s to start: at 20 s it is starting for the first, and two wait for it.
    const spec = machineStarts()
    load(spec, scenario({ id: 's_starts', name: 'Starts', ...spec.scenario }), spec.time)
    expect(sign('computer')).toBe('holds machine held: no machine · holds up 2')
    // The two that wait for it are told at the agent. The third, whose computer only starts, is held 40 s in
    // all: under the bar of a minute, it is not told (T2.1), and it is not in the lender's count either.
    expect(sign('agent')).toBe('waits machine held lock: 2 wait')
    expect(connectorLook('u').tie).toMatchObject({ toward: 'to', end: 'bar' })
  })

  it('in line, every place taken: the filled sign with its own line, and no tie', () => {
    const spec = waitInLine()
    load(spec, scenario({ id: 's_line', name: 'Line', ...spec.scenario }), spec.time)
    const [at] = spec.holdsUp
    expect(sign(at)).toBe('holds full line: busy · holds up 2')
    for (const id of Object.keys(useDoc.getState().doc.edges)) expect('tie' in connectorLook(id)).toBe(false)
    expect(stageTies()).toEqual([])
    useUI.getState().setLens('waiting')
    watch(0.3)
    expect(stationLook(at).badge?.text).toBe('2 waiting, 50 s')
  })

  it('the budget is spent: coins with no text on the shape that stopped, the filled coins on the shape that holds the budget, an arc only while one of them is pointed at or selected', () => {
    const spec = budgetSpent()
    load(spec, scenario({ id: 's_budget', name: 'Budget', ...spec.scenario }), spec.time)
    expect(sign('agent')).toBe('waits budget held: null')
    expect(sign('purse')).toBe('holds budget held: spent · 2 over budget')
    expect(sign('src')).toBeNull()
    expect(stageTies()).toEqual([])
    expect(stageWaits()).toMatchObject({ any: true, causes: ['budget'], shown: null })
    useUI.setState({ hoveredNodeId: 'agent' })
    watch(0.2)
    expect(stageTies()).toMatchObject([{ id: 'agent>purse', from: 'agent', to: 'purse', end: 'bar', away: null, never: false }])
    useUI.setState({ hoveredNodeId: null, selection: { nodeIds: ['purse'], edgeIds: [] } })
    watch(0.2)
    expect(stageTies().map((tie) => tie.id)).toEqual(['agent>purse'])
    useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
    watch(0.2)
    expect(stageTies()).toEqual([])
  })

  it('held for the rest of a batch: the filled sign says how many are here of how many it gathers (T2.2)', () => {
    // A packer passes four orders on as one; at 300 s three are held there for the fourth.
    const spec = waitForBatch()
    load(spec, scenario({ id: 's_batch', name: 'Batch', ...spec.scenario }), spec.time)
    expect(sign('pack')).toBe('holds batch line: batch · 3 of 4')
    expect(stationLook('pack').wait).toMatchObject({ count: 3, pace: false, never: false })
    expect(sign('src')).toBeNull()
    for (const id of Object.keys(useDoc.getState().doc.edges)) expect('tie' in connectorLook(id)).toBe(false)
    expect(stageWaits()).toMatchObject({ any: true, causes: ['batch'], shown: null })
  })

  it('an asker that keeps its place with work in line behind it: the one sign of the shape is the asker\'s, with its lock, never the hatch of the line with a lock (T2.3)', () => {
    // Task 1 has the lead agent's one place and its ask is out; Task 2 stands in line behind it: two waits at one shape.
    const spec = askKeepsPlace()
    load(spec, scenario({ id: 's_keeps', name: 'Keeps', ...spec.scenario }), spec.time)
    expect(sign('lead')).toBe('waits answer held lock: 2 wait')
    expect(stationLook('lead').wait).toMatchObject({ sign: 'waits', cause: 'answer', line: false, keeps: true, count: 2 })
    expect(sign('inbox')).toBe('waits closed line: 1 waits')
    expect(sign('person')).toBe('holds closed held: closed · holds up 2')
    // One card a shape, and it says both: the work in line behind the place that is kept, and the ask that is out.
    const card = waitCard({ node: 'lead' })
    expect(card?.title).toBe('2 wait at Lead agent')
    expect(card?.lines.join(' ')).toMatch(/Every place here is kept by work that waits for Reviewer/)
    expect(card?.lines.join(' ')).toMatch(/Task 1 waits too, for an answer/)
  })

  it('the lens Waiting\'s line says the work that keeps its place while its ask is out, which the record calls work; the same with the signs turned off (T2.3, T2.6)', () => {
    const spec = askKeepsPlace()
    load(spec, scenario({ id: 's_keeps', name: 'Keeps', ...spec.scenario }), spec.time)
    // Under another lens the sign says it: two wait at Lead agent, one in line behind the place the other keeps.
    expect(sign('lead')).toBe('waits answer held lock: 2 wait')
    useUI.getState().setLens('waiting')
    watch(0.3)
    // The picture counts one in line and none held: the asker that keeps its place is recorded as working.
    expect(stagePicture()?.stations.get('lead')).toMatchObject({ waiting: 1, held: 0 })
    expect(sign('lead')).toBe('waits answer held lock: null')
    const line = stationLook('lead').badge?.text
    expect(line).toMatch(/^1 waiting, [^,;]+; 1 held for an answer, [^,;]+$/)
    // The tool the ask went through and the inbox it stands in say no held work: the asker says it (one sign, one line).
    for (const id of ['inbox', 'person']) expect(stationLook(id).badge?.text ?? '').not.toMatch(/held/)
    // The line is the lens's, not the signs': with the signs turned off it says the same, and no sign is drawn.
    useUI.setState({ waits: false })
    watch(0.3)
    expect(stationLook('lead').wait).toBeUndefined()
    expect(stationLook('lead').badge?.text).toBe(line)
    expect(stageWaits()).toMatchObject({ any: false, causes: [], shown: null, says: null })
    expect(waitCard({ node: 'lead' })).toBeNull()
    // Under another lens with the signs off the reader is not asked, and nothing is said.
    useUI.getState().setLens('none')
    watch(0.3)
    expect(stationLook('lead').badge?.text ?? null).not.toBe(line)
    useUI.setState({ waits: true })
  })

  it('held for the other parts: the dotted sign on the join says how many parts are still to come, of how many (T2.2)', () => {
    // Two pull requests, each read in three lanes and joined; at 300 s the join holds two parts of each and the third is at Security review.
    const spec = waitForParts()
    load(spec, scenario({ id: 's_parts', name: 'Parts', ...spec.scenario }), spec.time)
    expect(sign('join')).toMatch(/^waits parts held( lock)?: 1 of 3 missing$/)
    expect(stationLook('join').wait).toMatchObject({ sign: 'waits', cause: 'parts', line: false, count: 2 })
    // The third part of the second pull request stands in line at Security review, which is at work on the first's.
    expect(sign('security')).toBe('holds full line: busy · holds up 1')
    // The way of the missing part, against the hand-off it will come by: the dashes travel toward Security review.
    expect(connectorLook('r5').tie).toMatchObject({ toward: 'from' })
  })

  it('the lens Waiting\'s line says ", closed" where work stands in line at a shape outside its hours', () => {
    // Tickets from two in the afternoon; the reviewer keeps office hours.
    load(lineWithReviewer(), scenario({ id: 's_evening', name: 'Evening', load: 'stream', clock: { day: 0, hour: 14, lasts: 8 * 3600 } }), 3 * 3600)
    useUI.getState().setLens('waiting')
    watch(0.3)
    const now = stagePicture()?.stations.get('reviewer')
    expect(now).toMatchObject({ state: 'closed' })
    expect(now!.waiting).toBeGreaterThan(0)
    expect(stationLook('reviewer').badge?.text).toMatch(new RegExp(`^${now!.waiting} waiting, .+, closed$`))
    // The sign is the moon's, and under this lens the line says it: the sign carries no text.
    expect(sign('reviewer')).toBe('holds closed line: null')
    useUI.getState().setLens('none')
    watch(0.3)
    expect(sign('reviewer')).toBe(`holds closed line: closed · holds up ${stationLook('reviewer').wait!.count}`)
    expect(stationLook('reviewer').badge).toBeNull()
  })
})
