import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryOf } from '../model/factory'
import type { ArchDocument, FactoryRun, ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { readFactory, simulate } from './engine'
import { doorway, waitInLine } from './engine/testcases'
import { factoryDoc } from './engine/testkit'
import * as runtime from './index'
import { advancePlayback } from './playback'
import { editableScenario, HANDED_REFUSALS, openScenario, playhead, REDO_DELAY, registerConstraint, runBeats, runInternals, runReader, useRun } from './runStore'
import type { Constraint } from './waits'

/**
 * A record from outside on the stage (`useRun.load`, `unload`, `handed`, `HANDED_REFUSALS`): it is on the stage
 * like any other run, is never worked out again, refuses in one sentence what only a simulated run can be asked,
 * and gives way to `unload`, another `load`, another scenario in hand and another document.
 *
 * On the engine itself, on a fixture of the engine's (`waitInLine`: three tickets at once for a desk that takes
 * one at a time, 100 s each, so a record of 300 s with three pieces of work). The record that is handed in is one
 * the engine makes of that drawing; the test says of it that it was recorded (`source`), as a file's reader would.
 */

const FRAME = 1 / 60
const run = () => useRun.getState()
const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

function drawing(): ArchDocument {
  const spec = waitInLine()
  return factoryDoc(spec.shapes, spec.connectors)
}

/** The scenario in hand: three tickets at once, with one what-if (two at the desk at once). */
function threeTickets(): ID {
  const id = useDoc.getState().addScenario({ name: 'Three tickets', starts: [{ at: { node: 'src' }, when: 0, count: 3 }] })
  useDoc.getState().updateScenario(id, (draft) => {
    draft.whatIfs = [{ id: 'two', name: 'Two at the desk', changes: [{ target: { node: 'desk' }, set: { workers: 2 } }] }]
  })
  useUI.getState().setScenario(id)
  return id
}

/**
 * A record the engine makes of the drawing on the stage, of `count` tickets at once (a record of `count` times
 * 100 s), under a scenario of its own, as a record from outside has: said to be recorded here.
 */
function recorded(count = 3): FactoryRun {
  const { whatIfs: _whatIfs, ...rest } = openScenario()
  const record = simulate(readFactory(useDoc.getState().doc), { ...rest, id: 'from-outside', name: 'From outside', starts: [{ at: { node: 'src' }, when: 0, count }], changes: [] })
  record.source = 'recorded'
  return record
}

/** The moment after the last change of a what-if, a part or what was sent, when a simulated run is worked out again (5.5). */
function moment(): void {
  vi.advanceTimersByTime(REDO_DELAY)
}

/** Idle time (a timer stands in for it where there is no browser), and a second more. */
function idle(): void {
  vi.advanceTimersByTime(1000)
}

/** A bottleneck named at the desk, as the rule of T4.1 answers. */
function named(): Constraint {
  return { none: null, at: 'desk', seenAt: null, kind: 'tooFew', rule: false, limits: 'done', share: 0, closedShare: 0, also: null, second: null, room: [], moment: 0, usual: false }
}

let takeBack: Array<() => void> = []
/** Hands a reading of the bottleneck in, as the Bottleneck view does, and takes it out again when the test is over. */
function handIn() {
  const read = vi.fn((_record: FactoryRun): Constraint => named())
  takeBack.push(registerConstraint(read))
  return read
}

/** Everything the store says, to hold against what it says later. */
function said() {
  return { ...run() }
}

beforeEach(() => {
  vi.useFakeTimers()
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'observe', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
  useDoc.getState().setDocument(drawing())
  threeTickets()
  useRun.setState({ speed: 1, motion: 'time', lightBeats: true, cameraHeld: false })
  useRun.getState().wantPart('keep')
  useRun.getState().setPart('load')
})

afterEach(() => {
  for (const back of takeBack) back()
  takeBack = []
  useRun.getState().unload()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a record from outside comes onto the stage', () => {
  it('is the record itself, ready and read, writes no row and names no bottleneck, also with a reading registered', () => {
    const reading = handIn()
    run().ensure()
    idle()
    expect(run().status).toBe('ready')
    expect(run().handed).toBe(false)
    expect(run().run?.source).toBe('simulated')
    // The scenario's own run wrote its row, and its bottleneck was read.
    expect(run().tried).toHaveLength(1)
    expect(run().constraint).toEqual(named())
    const trail = run().tried

    const record = recorded()
    reading.mockClear()
    expect(run().load(record)).toBe(true)
    expect(run().handed).toBe(true)
    expect(run().run).toBe(record)
    expect(run().status).toBe('ready')
    expect(run().progress).toBeNull()
    expect(run().alone).toBe(false)
    expect(run().time).toBe(0)
    expect(playhead().time).toBe(0)
    // The reader reads it, on the drawing as it stands; the beats are its own.
    expect(runReader()?.cases()).toHaveLength(3)
    expect(runReader()?.totals().done).toBe(record.totals.done)
    expect(run().beats).toBe(runBeats().length)
    expect(run().beats).toBeGreaterThan(0)
    expect(runInternals.limit()).toBe(record.ended)
    expect(runInternals.isWorking()).toBe(false)
    // No row more, no bottleneck, and the reading is never asked of it, in idle time or later.
    expect(run().tried).toBe(trail)
    expect(run().constraint).toBeNull()
    idle()
    expect(reading).not.toHaveBeenCalled()
    expect(run().tried).toBe(trail)
    expect(run().constraint).toBeNull()
    // Another reading handed in while it is on the stage is not asked of it either.
    const second = handIn()
    idle()
    expect(second.mock.calls.some(([asked]) => asked === record)).toBe(false)
    expect(run().constraint).toBeNull()
    expect(run().tried).toHaveLength(1)
    expect(run().lastChange).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('lets go of what belonged to the run before: what it was compared with, the what-if, what was sent, what was followed, what was being said of the last change', () => {
    run().ensure()
    run().setWhatIf('two')
    moment()
    expect(run().run?.whatIf?.id).toBe('two')
    // A what-if on the stage is set beside "No what-if" unasked.
    expect(run().comparing?.what).toBe('noWhatIf')
    run().sendOne()
    moment()
    expect(run().run?.totals.started).toBe(4)
    run().follow(runReader()!.cases()[1].case, { camera: false })
    run().play()
    expect(run().playing).toBe(true)

    const record = recorded()
    expect(run().load(record)).toBe(true)
    expect(run().run).toBe(record)
    expect(run().comparing).toBeNull()
    expect(runtime.baselineReader()).toBeNull()
    expect(run().whatIf).toBeNull()
    expect(run().followCase).toBeNull()
    expect(run().lastChange).toBeNull()
    expect(run().playing).toBe(false)
    expect(run().time).toBe(0)
    // Nothing is worked out a moment later: what was sent by hand is gone, and the record stays.
    idle()
    expect(run().run).toBe(record)
    expect(run().status).toBe('ready')
  })

  it('stops what was being worked out', () => {
    run().ensure()
    run().setWhatIf('two')
    // The run is old and is due a moment from now: the record comes first, and nothing follows it.
    expect(run().status).toBe('old')
    const record = recorded()
    run().load(record)
    expect(run().status).toBe('ready')
    idle()
    expect(run().run).toBe(record)
    expect(run().status).toBe('ready')
    expect(run().whatIf).toBeNull()
    expect(runInternals.isWorking()).toBe(false)
    expect(runInternals.hasSlices()).toBe(false)
  })

  it('plays, pauses, steps and seeks like any run, and the playhead ends at the record’s end', () => {
    const record = recorded()
    run().load(record)
    run().play()
    expect(run().playing).toBe(true)
    for (let i = 0; i < 60; i++) advancePlayback(FRAME)
    expect(playhead().time).toBeGreaterThan(0)
    run().pause()
    expect(run().playing).toBe(false)
    const paused = playhead().time
    run().stepForward()
    expect(playhead().time).toBeGreaterThan(paused)
    run().stepBack()
    expect(playhead().time).toBeLessThanOrEqual(paused)
    run().seek(120)
    expect(run().time).toBe(120)
    run().seek(1e9)
    expect(run().time).toBe(record.ended)
    run().seekBeat(0)
    expect(run().beat).toBe(0)
    run().setSpeed(4)
    expect(run().speed).toBe(4)
    const second = runReader()!.cases()[1].case
    run().follow(second)
    expect(run().followCase).toBe(second)
    expect(run().cameraHeld).toBe(true)
    run().holdCamera(false)
    expect(run().cameraHeld).toBe(false)
    run().setSpotlight({ nodes: ['desk'], edges: [] })
    run().setCallouts('test', [{ id: 'one', at: { node: 'desk' }, text: 'Here' }])
    run().setCaption({ text: 'A caption' })
    expect(run().spotlight).toEqual({ nodes: ['desk'], edges: [] })
    expect(run().callouts).toHaveLength(1)
    expect(run().caption?.text).toBe('A caption')
    // Play at the end starts over, as a player does.
    run().seek(record.ended)
    run().play()
    expect(playhead().time).toBe(0)
    run().pause()
    run().setCallouts('test', [])
    run().setCaption(null)
    run().setSpotlight(null)
    expect(run().run).toBe(record)
    expect(run().status).toBe('ready')
    expect(run().handed).toBe(true)
  })

  it('comes and goes in one write each: no listener sees a handed record beside what belonged to the run before, or a stage that says it was handed a run and has none', () => {
    run().ensure()
    run().setWhatIf('two')
    moment()
    expect(run().comparing?.what).toBe('noWhatIf')
    const own = run().run
    const record = recorded()
    const wrong: string[] = []
    let writes = 0
    const stop = useRun.subscribe((state) => {
      writes++
      if (state.handed && state.run !== record) wrong.push('handed, and another run on the stage')
      if (!state.handed && state.run === record) wrong.push('the record on the stage, and not said to be handed')
      if (state.handed && (state.whatIf !== null || state.comparing !== null || state.lastChange !== null || state.constraint !== null)) wrong.push('handed, beside what belonged to the run before')
      if (state.handed && state.status !== 'ready') wrong.push('handed, and not ready')
    })
    takeBack.push(stop)
    run().load(record)
    // Nothing was followed, so nothing was let go before the record came: the record and all it says are one write.
    expect(writes).toBe(1)
    expect(run().run).toBe(record)
    run().unload()
    expect(run().run).toBeNull()
    expect(run().whatIf).toBe('two')
    expect(wrong).toEqual([])
    expect(own).not.toBe(record)
  })

  it('answers false in Basic, and nothing changes', () => {
    run().ensure()
    useUI.getState().setAppMode('basic')
    const before = said()
    const reader = runReader()
    expect(run().load(recorded())).toBe(false)
    expect(said()).toEqual(before)
    expect(run().handed).toBe(false)
    expect(runReader()).toBe(reader)
    expect(toasts()).toEqual([])
  })

  it('answers false for a record that cannot be read, and nothing changes', () => {
    run().ensure()
    const before = said()
    const reader = runReader()
    const broken = { ...recorded(), spans: null } as unknown as FactoryRun
    expect(run().load(broken)).toBe(false)
    expect(said()).toEqual(before)
    expect(runReader()).toBe(reader)
    expect(run().handed).toBe(false)
  })
})

describe('a handed run is never worked out again', () => {
  it('a shape’s number, a shape deleted, an undo and 400 ms each leave the run, its status and the playhead as they were', () => {
    run().ensure()
    const record = recorded()
    run().load(record)
    run().seek(120)
    const reader = runReader()
    const trail = run().tried.length

    const stands = (): void => {
      vi.advanceTimersByTime(400)
      expect(run().run).toBe(record)
      expect(run().status).toBe('ready')
      expect(run().handed).toBe(true)
      expect(run().time).toBe(120)
      expect(playhead().time).toBe(120)
      expect(runReader()).toBe(reader)
      expect(run().progress).toBeNull()
      expect(run().lastChange).toBeNull()
      expect(run().constraint).toBeNull()
      expect(run().tried.length).toBeLessThanOrEqual(trail)
      expect(runInternals.isWorking()).toBe(false)
    }
    useDoc.getState().updateNode('desk', { factory: { takes: 50 } })
    stands()
    useDoc.getState().removeNodes(['out'])
    stands()
    useDoc.getState().undo()
    stands()
    useDoc.getState().updateNode('desk', { label: 'Front desk' })
    stands()
    expect(toasts()).toEqual([])
  })

  it('another diagram opened inside a shape, and left again, leaves the record: no run of that diagram alone is made', () => {
    const spec = doorway()
    useUI.getState().setScenario(null)
    useDoc.getState().setDocument(factoryDoc(spec.shapes, spec.connectors, spec.inner))
    // The built-in scenario is in hand: an hour of it is the record.
    const hour = openScenario()
    const record = simulate(readFactory(useDoc.getState().doc), { ...hour, id: 'from-outside', name: 'From outside', clock: { ...hour.clock, lasts: 3600 } })
    record.source = 'recorded'
    expect(run().load(record)).toBe(true)
    run().seek(600)
    const reader = runReader()
    const stands = (): void => {
      idle()
      expect(run().run).toBe(record)
      expect(run().status).toBe('ready')
      expect(run().handed).toBe(true)
      expect(run().alone).toBe(false)
      expect(run().time).toBe(600)
      expect(runReader()).toBe(reader)
      expect(runInternals.isWorking()).toBe(false)
    }
    expect(useDoc.getState().enterDiagram('first')).toBe(true)
    expect(runtime.stageScope()).toBe('first')
    stands()
    useDoc.getState().exitDiagram()
    expect(runtime.stageScope()).toBe('')
    stands()
    expect(toasts()).toEqual([])
  })

  it('what there is to fix in the drawing is still published', () => {
    run().load(recorded())
    const before = JSON.stringify(run().problems)
    // The desk goes: the tickets lead nowhere.
    useDoc.getState().removeNodes(['desk'])
    expect(JSON.stringify(run().problems)).not.toBe(before)
    expect(run().status).toBe('ready')
    expect(run().handed).toBe(true)
  })

  it('a copy of the run on the stage that is said to be recorded writes no row and names no bottleneck; nor does the store’s own record handed back in', () => {
    handIn()
    run().ensure()
    idle()
    const own = run().run!
    const trail = run().tried
    expect(trail).toHaveLength(1)
    expect(run().constraint).toEqual(named())

    // Whatever the store writes while a record is handed in, no listener ever sees a bottleneck beside it.
    const named_: unknown[] = []
    const stop = useRun.subscribe((state) => {
      if (state.handed && state.constraint !== null) named_.push(state.constraint)
    })
    takeBack.push(stop)

    // The same scenario, the same drawing, the same part: everything a row asks for, but for where it came from.
    const copy: FactoryRun = { ...own, source: 'recorded' }
    expect(run().load(copy)).toBe(true)
    idle()
    expect(run().tried).toBe(trail)
    expect(run().constraint).toBeNull()
    run().setPart('lead')
    expect(run().constraint).toBeNull()
    run().setPart('load')
    expect(run().constraint).toBeNull()
    expect(run().tried).toBe(trail)

    // The very record the store made and read, handed back in.
    run().unload()
    expect(run().load(own)).toBe(true)
    idle()
    expect(run().constraint).toBeNull()
    run().setPart('lead')
    expect(run().constraint).toBeNull()
    run().setPart('load')
    expect(run().constraint).toBeNull()
    const again = handIn()
    idle()
    expect(run().constraint).toBeNull()
    expect(again.mock.calls.some(([asked]) => asked === own)).toBe(false)
    expect(run().tried).toHaveLength(1)
    expect(named_).toEqual([])
  })
})

describe('what only a simulated run can be asked is refused, once, in one sentence', () => {
  let kept: ID = ''
  const asks: Array<[string, keyof typeof HANDED_REFUSALS, () => void]> = [
    ['rerun', 'again', () => run().rerun()],
    ['rerun with other luck', 'again', () => run().rerun({ reseed: true })],
    ['setWhatIf with an id', 'whatIf', () => run().setWhatIf('two')],
    ['sendOne', 'send', () => run().sendOne()],
    ['changeNow', 'send', () => run().changeNow({ target: { node: 'desk' }, set: { workers: 2 } })],
    ['keep', 'keep', () => run().keep('Mine')],
    ['compare with the scenario as drawn', 'compare', () => run().compare('asDrawn')],
    ['compare with no what-if', 'compare', () => run().compare('noWhatIf')],
    ['compare with a what-if', 'compare', () => run().compare({ whatIf: 'two' })],
    ['compare with a kept run', 'compare', () => run().compare({ kept })],
    ['compare with a kept run by its id', 'compare', () => run().compare(kept)],
  ]

  it.each(asks)('%s', (_name, why, ask) => {
    run().ensure()
    run().keep('Before')
    kept = factoryOf(useDoc.getState().doc).kept[0].id
    const record = recorded()
    run().load(record)
    run().seek(120)
    useUI.setState({ toasts: [] })
    const before = said()
    const doc = useDoc.getState().doc
    const reader = runReader()

    ask()
    expect(toasts()).toEqual([`${HANDED_REFUSALS[why]}.`])
    // Asked again while the sentence is up: it is not said twice.
    ask()
    expect(toasts()).toEqual([`${HANDED_REFUSALS[why]}.`])
    idle()
    expect(said()).toEqual(before)
    expect(run().run).toBe(record)
    expect(run().whatIf).toBeNull()
    expect(playhead().time).toBe(120)
    expect(runReader()).toBe(reader)
    // Nothing was written into the document: no kept run more.
    expect(useDoc.getState().doc).toBe(doc)
    expect(factoryOf(useDoc.getState().doc).kept).toHaveLength(1)
    expect(runInternals.hasSlices()).toBe(false)
  })

  it('a record in hand is set beside it, and comparing is turned off, as built', () => {
    run().ensure()
    const own = run().run!
    const record = recorded()
    run().load(record)
    run().compare({ run: own, name: 'This scenario, simulated' })
    expect(run().comparing).toMatchObject({ what: 'run', name: 'This scenario, simulated', run: own })
    expect(runtime.baselineReader()).not.toBeNull()
    expect(run().run).toBe(record)
    run().compare(null)
    expect(run().comparing).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('no what-if, asked of a stage that has none, is nothing asked', () => {
    run().load(recorded())
    const before = said()
    run().setWhatIf(null)
    run().setWhatIf('not-one-of-its-what-ifs')
    expect(said()).toEqual(before)
    expect(toasts()).toEqual([])
  })

  it('the five reasons are one table with no full stop, passed on by the folder', () => {
    expect(runtime.HANDED_REFUSALS).toBe(HANDED_REFUSALS)
    expect(HANDED_REFUSALS).toEqual({
      again: 'A recorded run happened once: it cannot be run again',
      whatIf: 'A what-if changes a simulated run: close the recorded run first',
      send: 'Work cannot be sent into a recorded run',
      keep: 'A recorded run is kept as a file: Save this run as a file',
      compare: 'A recorded run is not worked out, so there is no other run of it to compare with',
    })
    expect(Object.isFrozen(HANDED_REFUSALS)).toBe(true)
  })
})

describe('a part is noted, not played', () => {
  it('setPart and wantPart leave the handed run where it is, ensure does nothing, and the next run that is worked out is of the part that was noted', () => {
    run().ensure()
    expect(run().part).toBe('load')
    const record = recorded()
    run().load(record)
    run().seek(120)
    const reader = runReader()
    const stands = (): void => {
      idle()
      expect(run().run).toBe(record)
      expect(run().status).toBe('ready')
      expect(run().handed).toBe(true)
      expect(run().time).toBe(120)
      expect(runReader()).toBe(reader)
      expect(run().constraint).toBeNull()
    }
    run().setPart('lead')
    expect(run().part).toBe('lead')
    stands()
    run().wantPart('load')
    expect(run().part).toBe('load')
    stands()
    run().setPart('lead')
    stands()
    run().ensure()
    stands()
    run().clearExtra()
    stands()
    expect(toasts()).toEqual([])

    run().unload()
    run().ensure()
    expect(run().status).toBe('ready')
    expect(run().handed).toBe(false)
    expect(run().run?.source).toBe('simulated')
    expect(run().run?.part).toBe('lead')
  })

  it('a scenario that loses its load while a record is on the stage leaves the record and its playhead', () => {
    run().ensure()
    const record = recorded()
    run().load(record)
    run().seek(120)
    run().play()
    // One ticket in place of three: the scenario has no load any more, and the part that is wished is the lead.
    useDoc.getState().updateScenario(openScenario().id, (draft) => {
      draft.starts = [{ at: { node: 'src' }, when: 0, count: 1 }]
    })
    expect(run().part).toBe('lead')
    expect(run().run).toBe(record)
    expect(run().handed).toBe(true)
    expect(run().playing).toBe(true)
    expect(playhead().time).toBe(120)
    run().pause()
  })
})

describe('a handed run gives way', () => {
  it('to unload: no run, the what-if that was on the stage is back, nothing is asked; ensure then makes the scenario’s own run with it', () => {
    run().ensure()
    run().setWhatIf('two')
    moment()
    run().sendOne()
    moment()
    expect(run().run?.totals.started).toBe(4)
    run().load(recorded())
    run().seek(120)
    run().compare({ run: recorded(1), name: 'Another' })
    useUI.setState({ toasts: [] })

    run().unload()
    expect(run().run).toBeNull()
    expect(run().status).toBe('none')
    expect(run().handed).toBe(false)
    expect(run().beats).toBe(0)
    expect(run().beat).toBe(-1)
    expect(run().time).toBe(0)
    expect(playhead().time).toBe(0)
    expect(run().playing).toBe(false)
    expect(run().comparing).toBeNull()
    expect(run().followCase).toBeNull()
    expect(run().constraint).toBeNull()
    expect(runReader()).toBeNull()
    expect(runtime.baselineReader()).toBeNull()
    expect(runBeats()).toHaveLength(0)
    expect(run().whatIf).toBe('two')
    // Nothing is asked: no run comes by itself.
    idle()
    expect(run().run).toBeNull()
    expect(run().status).toBe('none')
    expect(toasts()).toEqual([])

    run().ensure()
    expect(run().status).toBe('ready')
    expect(run().run?.source).toBe('simulated')
    expect(run().run?.whatIf?.id).toBe('two')
    // Work that was sent by hand before the record came is gone, as after any other scenario was in hand.
    expect(run().run?.totals.started).toBe(3)
  })

  it('unload with nothing handed in does nothing', () => {
    const none = said()
    run().unload()
    expect(said()).toEqual(none)
    run().ensure()
    const own = said()
    const reader = runReader()
    run().unload()
    expect(said()).toEqual(own)
    expect(runReader()).toBe(reader)
  })

  it('to another load: the what-if that is back after unload is the one that was on the stage when the first came', () => {
    run().ensure()
    run().setWhatIf('two')
    moment()
    const first = recorded()
    const second = recorded(1)
    run().load(first)
    run().load(second)
    expect(run().run).toBe(second)
    expect(run().handed).toBe(true)
    expect(run().whatIf).toBeNull()
    expect(runInternals.limit()).toBe(second.ended)
    run().unload()
    expect(run().whatIf).toBe('two')
  })

  it('a what-if that the scenario no longer has is not put back', () => {
    run().ensure()
    run().setWhatIf('two')
    moment()
    run().load(recorded())
    useDoc.getState().updateScenario(openScenario().id, (draft) => {
      draft.whatIfs = []
    })
    expect(run().handed).toBe(true)
    run().unload()
    expect(run().whatIf).toBeNull()
  })

  it('to another scenario taken in hand: it is taken off, and that scenario’s own run is worked out a moment later', () => {
    run().ensure()
    run().setWhatIf('two')
    moment()
    const record = recorded()
    run().load(record)
    run().seek(120)
    // A scenario more in the document is not another scenario in hand.
    const other = useDoc.getState().addScenario({ name: 'One ticket', starts: [{ at: { node: 'src' }, when: 0, count: 1 }] })
    expect(run().run).toBe(record)
    expect(run().handed).toBe(true)

    useUI.getState().setScenario(other)
    expect(run().handed).toBe(false)
    expect(run().run).toBeNull()
    expect(run().status).toBe('none')
    // The what-if that was put aside was the other scenario's.
    expect(run().whatIf).toBeNull()
    moment()
    expect(run().status).toBe('ready')
    expect(run().run?.source).toBe('simulated')
    expect(run().run?.scenario.id).toBe(other)
    expect(run().run?.totals.started).toBe(1)
    expect(run().time).toBe(0)
    // Nothing is left to take off.
    const after = said()
    run().unload()
    expect(said()).toEqual(after)
  })

  it('the copy that the first edit makes of a built-in scenario is that scenario: the record stays', () => {
    useUI.getState().setScenario(null)
    useDoc.getState().setDocument(drawing())
    expect(openScenario().id).toBe('builtin:day')
    const record = recorded(2)
    run().load(record)
    const copy = editableScenario('builtin:day')
    expect(openScenario().id).toBe(copy)
    expect(copy).not.toBe('builtin:day')
    idle()
    expect(run().run).toBe(record)
    expect(run().handed).toBe(true)
    expect(run().status).toBe('ready')
  })

  it('to another document: no run, nothing handed, and what was put aside is gone', () => {
    run().ensure()
    run().setWhatIf('two')
    moment()
    run().load(recorded())
    useDoc.getState().setDocument(drawing())
    expect(run().handed).toBe(false)
    expect(run().run).toBeNull()
    expect(run().status).toBe('none')
    expect(run().whatIf).toBeNull()
    const after = said()
    run().unload()
    expect(said()).toEqual(after)
    expect(run().whatIf).toBeNull()
  })

  it('to another document also where the same scenario is in hand there (the built-in one): the store is its own again', () => {
    useUI.getState().setScenario(null)
    useDoc.getState().setDocument(drawing())
    expect(openScenario().id).toBe('builtin:day')
    run().load(recorded(2))
    expect(run().handed).toBe(true)
    useDoc.getState().setDocument(drawing())
    expect(openScenario().id).toBe('builtin:day')
    expect(run().handed).toBe(false)
    expect(run().run).toBeNull()
    expect(run().status).toBe('none')
    // A run is made when it is asked for, and can be worked out again with other luck: nothing is refused.
    run().ensure()
    expect(run().status).toBe('ready')
    expect(run().run?.source).toBe('simulated')
    const luck = run().run?.seed
    run().rerun({ reseed: true })
    expect(run().run?.seed).not.toBe(luck)
    expect(toasts()).toEqual([])
  })

  it('leaving the AI factory interface pauses, and coming back it is still there', () => {
    const record = recorded()
    run().load(record)
    run().seek(120)
    run().play()
    useUI.getState().setAppMode('basic')
    expect(run().playing).toBe(false)
    expect(run().run).toBe(record)
    expect(run().handed).toBe(true)
    idle()
    useUI.getState().setAppMode('factory')
    idle()
    expect(run().run).toBe(record)
    expect(run().handed).toBe(true)
    expect(run().status).toBe('ready')
    expect(playhead().time).toBe(120)
  })

  it('not to an exporter that gives the playback back: a record handed in while a capture held a stage that had no run stays, and is still the handed run', () => {
    // A capture finds no run on the stage; before it ends a record is handed in.
    expect(run().run).toBeNull()
    const found = runtime.snapshotPlayback()
    const record = recorded()
    expect(run().load(record)).toBe(true)
    run().seek(120)
    run().play()
    const wrong: string[] = []
    takeBack.push(
      useRun.subscribe((state) => {
        if (state.handed && state.run !== record) wrong.push('handed, and another run on the stage')
        if (!state.handed && state.run === record) wrong.push('the record on the stage, and not said to be handed')
      }),
    )
    runtime.restorePlayback(found)
    // The record is no run that a clip made for a stage that had none: it stays, the playback as the capture found it.
    expect(wrong).toEqual([])
    expect(run().run).toBe(record)
    expect(run().handed).toBe(true)
    expect(run().status).toBe('ready')
    expect(runReader()).not.toBeNull()
    expect(run().beats).toBe(runBeats().length)
    expect(run().beats).toBeGreaterThan(0)
    expect(run().playing).toBe(false)
    expect(playhead().time).toBe(0)
    // It is still never worked out again, and what only a simulated run can be asked is still refused.
    useDoc.getState().updateNode('desk', { factory: { takes: 50 } })
    vi.advanceTimersByTime(400)
    expect(run().run).toBe(record)
    expect(run().status).toBe('ready')
    run().rerun({ reseed: true })
    expect(toasts()).toEqual([`${HANDED_REFUSALS.again}.`])
    expect(run().run).toBe(record)
    // And it gives way to unload as ever: the scenario's own run is made when it is asked for, and takes other luck.
    useUI.setState({ toasts: [] })
    run().unload()
    expect(run().handed).toBe(false)
    expect(run().run).toBeNull()
    run().ensure()
    expect(run().run?.source).toBe('simulated')
    const luck = run().run?.seed
    run().rerun({ reseed: true })
    expect(run().run?.seed).not.toBe(luck)
    expect(toasts()).toEqual([])
  })

  it('a run that a clip made for a stage that had none is taken off as built once the record is gone; a record handed in over a run stays through the restore', () => {
    // The record came and went while the capture held the stage; the clip then made the run it needed.
    const found = runtime.snapshotPlayback()
    run().load(recorded())
    run().unload()
    run().ensure()
    expect(run().run?.source).toBe('simulated')
    runtime.restorePlayback(found)
    expect(run().run).toBeNull()
    expect(run().status).toBe('none')
    expect(run().handed).toBe(false)
    // A capture that found a run: a record handed in since stays, at the moment the capture found the playback at.
    run().ensure()
    run().seek(120)
    const withRun = runtime.snapshotPlayback()
    const record = recorded()
    run().load(record)
    runtime.restorePlayback(withRun)
    expect(run().run).toBe(record)
    expect(run().handed).toBe(true)
    expect(run().status).toBe('ready')
    expect(playhead().time).toBe(120)
  })

  it('what was followed stays through an exporter’s restore only when the run on the stage has that piece of work', () => {
    // A capture begins on the scenario's own run of three pieces of work, the third followed, the camera held on it.
    run().ensure()
    const third = runReader()!.cases()[2].case
    run().follow(third)
    const found = runtime.snapshotPlayback()
    // A record of ONE piece of work is handed in while the capture holds the stage: it has no third.
    const one = recorded(1)
    expect(one.items.some((item) => item.case === third)).toBe(false)
    expect(run().load(one)).toBe(true)
    runtime.restorePlayback(found)
    expect(run().run).toBe(one)
    expect(run().handed).toBe(true)
    expect(run().followCase).toBeNull()
    // Its beats are its own, not the empty list of a piece of work it does not have; the camera's hold is as it was found.
    expect(runBeats()).toBe(runReader()!.beats())
    expect(run().beats).toBe(runBeats().length)
    expect(run().beats).toBeGreaterThan(0)
    expect(run().cameraHeld).toBe(true)
    // A record that has the piece: everything as it was, the beats the hops of that piece of work.
    const three = recorded(3)
    expect(run().load(three)).toBe(true)
    runtime.restorePlayback(found)
    expect(run().run).toBe(three)
    expect(run().followCase).toBe(third)
    expect(runBeats()).toBe(runReader()!.beats({ case: third }))
    expect(run().beats).toBe(runBeats().length)
    expect(run().beats).toBeGreaterThan(0)
    // A stage with no run is left as it was found, what was followed there too…
    run().unload()
    run().follow(third, { camera: false })
    const empty = runtime.snapshotPlayback()
    run().follow(null)
    runtime.restorePlayback(empty)
    expect(run().run).toBeNull()
    expect(run().followCase).toBe(third)
    // …and a record of one piece of work that came since is not followed at it.
    expect(run().load(one)).toBe(true)
    runtime.restorePlayback(empty)
    expect(run().run).toBe(one)
    expect(run().followCase).toBeNull()
    expect(run().beats).toBeGreaterThan(0)
    // It is so for any run that changed under a capture: the scenario's own, worked out again for one ticket.
    run().unload()
    run().ensure()
    run().follow(third, { camera: false })
    const own = runtime.snapshotPlayback()
    useDoc.getState().updateScenario(openScenario().id, (draft) => {
      draft.starts = [{ at: { node: 'src' }, when: 0, count: 1 }]
    })
    idle()
    expect(run().handed).toBe(false)
    expect(run().status).toBe('ready')
    expect(run().run?.items.some((item) => item.case === third)).toBe(false)
    runtime.restorePlayback(own)
    expect(run().run?.source).toBe('simulated')
    expect(run().followCase).toBeNull()
    expect(run().beats).toBe(runBeats().length)
    expect(run().beats).toBeGreaterThan(0)
  })

  it('a run that is still being worked out when an exporter gives the playback back keeps what was followed: that piece of work may be yet to come', () => {
    // Twelve thousand tickets at once and one that comes late, on a clock that steps: the first slice ends short of the late one.
    const count = 12_000
    const many = useDoc.getState().addScenario({
      name: 'Many, and one late',
      starts: [
        { at: { node: 'src' }, when: 0, count },
        { at: { node: 'src' }, when: count * 100 + 1_000, count: 1 },
      ],
    })
    useUI.getState().setScenario(many)
    let clock = 0
    const steps = vi.spyOn(performance, 'now').mockImplementation(() => (clock += 5))
    try {
      run().follow(count, { camera: false })
      run().ensure()
      expect(run().status).toBe('working')
      expect(run().run?.items.some((item) => item.case === count)).toBe(false)
      const found = runtime.snapshotPlayback()
      run().follow(null)
      runtime.restorePlayback(found)
      expect(run().followCase).toBe(count)
      // Worked out to its end, the run has the piece of work that was followed all along.
      for (let rounds = 0; run().status !== 'ready' && rounds < 400; rounds++) vi.advanceTimersByTime(40)
      expect(run().status).toBe('ready')
      expect(run().run?.items.some((item) => item.case === count)).toBe(true)
      expect(run().followCase).toBe(count)
    } finally {
      steps.mockRestore()
    }
  })
})

describe('load with keep', () => {
  it('keeps the playhead’s moment, also past the end of a shorter record, where it stops at the end; without it the playhead goes to the start', () => {
    const long = recorded(3)
    run().load(long)
    run().seek(250)
    const again = recorded(3)
    expect(run().load(again, { keep: true })).toBe(true)
    expect(run().run).toBe(again)
    expect(run().time).toBe(250)
    expect(playhead().time).toBe(250)
    const short = recorded(1)
    expect(short.ended).toBeLessThan(250)
    run().load(short, { keep: true })
    expect(run().run).toBe(short)
    expect(run().time).toBe(short.ended)
    expect(playhead().time).toBe(short.ended)
    run().load(long)
    expect(run().time).toBe(0)
    expect(playhead().time).toBe(0)
  })

  it('goes on playing with keep, and is paused without', () => {
    const long = recorded(3)
    run().load(long)
    run().seek(100)
    run().play()
    run().load(recorded(3), { keep: true })
    expect(run().playing).toBe(true)
    expect(run().time).toBe(100)
    run().load(long)
    expect(run().playing).toBe(false)
  })

  it('what was followed stays when the record still has that piece of work, else nothing is followed', () => {
    const long = recorded(3)
    run().load(long)
    const third = runReader()!.cases()[2].case
    run().follow(third, { camera: false })
    const followed = runBeats().length
    const again = recorded(3)
    run().load(again, { keep: true })
    expect(run().followCase).toBe(third)
    // The beats are the hops of that piece of work in the record that came.
    expect(runBeats()).toBe(runReader()!.beats({ case: third }))
    expect(run().beats).toBe(followed)
    // A record of one ticket has no third.
    run().load(recorded(1), { keep: true })
    expect(run().followCase).toBeNull()
    expect(runBeats()).toBe(runReader()!.beats())
    // Without keep nothing is followed, whatever the record has.
    run().load(long)
    run().follow(third, { camera: false })
    run().load(again)
    expect(run().followCase).toBeNull()
  })

  it('answers false for a record that cannot be read while a piece of work is followed, and nothing changes', () => {
    const long = recorded(3)
    run().load(long)
    run().seek(120)
    run().follow(runReader()!.cases()[2].case, { camera: false })
    const before = said()
    const reader = runReader()
    const beats = runBeats()
    // A record with no list of work (what is followed is looked for in it), and one the reader throws on.
    for (const broken of [{ ...recorded(3), items: null }, { ...recorded(3), spans: null }]) {
      expect(run().load(broken as unknown as FactoryRun, { keep: true })).toBe(false)
      expect(said()).toEqual(before)
      expect(run().run).toBe(long)
      expect(run().handed).toBe(true)
      expect(runReader()).toBe(reader)
      expect(runBeats()).toBe(beats)
    }
    expect(toasts()).toEqual([])
  })

  it('the same record placed again on a drawing that has changed is read on the drawing as it stands', () => {
    const record = recorded()
    run().load(record)
    run().seek(120)
    const reader = runReader()
    useDoc.getState().updateNode('desk', { label: 'Front desk' })
    expect(runReader()).toBe(reader)
    run().load(record, { keep: true })
    expect(run().run).toBe(record)
    expect(runReader()).not.toBe(reader)
    expect(runInternals.graph()).toBe(runtime.factoryGraph())
    expect(run().time).toBe(120)
  })
})

describe('a recorded record set beside a simulated run', () => {
  it('is there, nothing worked out; the trail and the bottleneck are as before, with a reading registered too', () => {
    const reading = handIn()
    run().ensure()
    idle()
    const own = run().run!
    const trail = run().tried
    const constraint = run().constraint
    expect(trail).toHaveLength(1)
    expect(constraint).toEqual(named())

    const record = recorded()
    reading.mockClear()
    run().compare({ run: record, name: 'Recorded' })
    expect(run().comparing).toMatchObject({ what: 'run', name: 'Recorded', run: record })
    expect(run().comparing?.summary.totals).toEqual(record.totals)
    expect(run().run).toBe(own)
    expect(run().handed).toBe(false)
    idle()
    expect(run().tried).toBe(trail)
    expect(run().constraint).toBe(constraint)
    expect(reading).not.toHaveBeenCalled()
    // Another reading handed in while it stands beside: asked of the run on the stage, never of the record beside it.
    const second = handIn()
    idle()
    expect(second.mock.calls.some(([asked]) => asked === own)).toBe(true)
    expect(second.mock.calls.some(([asked]) => asked === record)).toBe(false)
    expect(run().tried).toHaveLength(1)
    expect(run().constraint).toEqual(named())
    expect(runInternals.hasSlices()).toBe(false)
  })
})
