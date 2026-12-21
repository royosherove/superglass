import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { selectedByGoing } from '../../../commands/selectedByGoing'
import { factoryGraph, openScenario, REDO_DELAY, runBeats, useRun } from '../../../factory'
import type { Finding, Fix } from '../../../factory/advice'
import { factoryDoc } from '../../../factory/engine/testkit'
import { KEEP_ARRIVING_FIRST } from '../../../factory/words/loadTitles'
import { createEdge } from '../../../model/defaults'
import { flattenToRoot } from '../../../model/diagrams'
import { factoryOf } from '../../../model/factory'
import type { ArchDocument, FactoryRun, ID, NodeFactory, Scenario, ScenarioChange } from '../../../model/types'
import { parseDocument } from '../../../model/validate'
import { openDiagramOf, useDiagramTransition } from '../../../scene/diagramTransition'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import type { MenuActionItem, MenuItem } from '../../kit'
import { useShell } from '../shell'
import { shapeToChange } from './model/verdict'
import { adoptPatches, WHAT_IF_LIMITS, whatIfsOf } from './model/whatIf'
import type { WhatIf } from './model/whatIf'
import * as session from './session'
import { initialSimulate, useSimulate } from './store'

/**
 * The actions of the Simulate view on the real stores and the real engine (docs/design/ai-factory-spec.md, 2.3,
 * 5.2, 5.3, 5.6, 10.3, 10.4, 10.6 and 10.8; the view's own design for what the first wave built beyond it):
 * what each writes, that it is one undo step, and what is on the stage after it.
 *
 * The runtime puts a what-if on the stage itself (`useRun.whatIf`, `setWhatIf`, a run compared with "No
 * what-if" or with another what-if), so "on the stage" below is what `useRun` says.
 */

/** A line that falls behind twice: tickets every 10 min, an agent that takes 15, a reviewer who takes 20. */
function line(): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 600, makes: 'task' },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 900 },
      { id: 'review', label: 'Reviewer', by: 'person', workers: 1, takes: 1200 },
      { id: 'merge', label: 'Merge' },
    ],
    [
      { id: 'e1', from: 'src', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'review' },
      { id: 'e3', from: 'review', to: 'merge' },
    ],
  )
}

/** The same with a diagram inside the agent: a doorway anything may go through, and a tool call that takes a while. */
function nested(): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 600, makes: 'task' },
      { id: 'door', label: 'Coding agent', by: 'agent', inside: 'in' },
      { id: 'merge', label: 'Merge', takes: 5 },
    ],
    [
      { id: 'e1', from: 'src', to: 'door' },
      { id: 'e2', from: 'door', to: 'merge' },
    ],
    {
      in: {
        shapes: [
          { id: 'start', label: 'Start', role: 'source', by: 'system', makes: 'task' },
          { id: 'build', label: 'Tool call', workers: 1, takes: 900 },
        ],
        connectors: [{ id: 'i1', from: 'start', to: 'build' }],
      },
    },
  )
}

/** A line that stands in an inbox: tickets every 10 min go to an inbox, and one reviewer who takes 20 serves it. */
function inboxLine(): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 600, makes: 'task' },
      { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
      { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, hours: 'always' },
      { id: 'merge', label: 'Merge' },
    ],
    [
      { id: 'e1', from: 'src', to: 'inbox' },
      { id: 'e2', from: 'inbox', to: 'reviewer' },
      { id: 'e3', from: 'reviewer', to: 'merge' },
    ],
  )
}

/** Two doorways side by side that share one diagram inside, where a tool call takes longer than tickets arrive; and a reviewer after them. */
function shared(): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 300, makes: 'task' },
      { id: 'mails', label: 'Mails', role: 'source', by: 'system', every: 300, makes: 'task' },
      { id: 'first', label: 'Build', by: 'code', inside: 'in' },
      { id: 'second', label: 'Build again', by: 'code', inside: 'in' },
      { id: 'review', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, hours: 'always' },
      { id: 'merge', label: 'Merge' },
    ],
    [
      { id: 'e1', from: 'src', to: 'first' },
      { id: 'e2', from: 'mails', to: 'second' },
      { id: 'e3', from: 'first', to: 'review' },
      { id: 'e4', from: 'second', to: 'review' },
      { id: 'e5', from: 'review', to: 'merge' },
    ],
    {
      in: {
        shapes: [
          { id: 'start', label: 'Start', role: 'source', by: 'system', makes: 'task' },
          { id: 'build', label: 'Tool call', workers: 1, takes: 600 },
        ],
        connectors: [{ id: 'i1', from: 'start', to: 'build' }],
      },
    },
  )
}

const told = (name: string): Partial<Omit<Scenario, 'id'>> => ({ name, load: 'one' })
const stream = (name: string): Partial<Omit<Scenario, 'id'>> => ({ name, load: 'stream', clock: { day: 0, hour: 9, lasts: 8 * 3600, seed: 1 } })

const docs = () => useDoc.getState()
const hand = () => openScenario()
const own = () => factoryOf(docs().doc).scenarios
const whatIfs = () => whatIfsOf(hand())
const names = () => whatIfs().map((whatIf) => whatIf.name)
const changesOf = (whatIf: WhatIf | null | undefined) => whatIf?.changes.map((change) => ({ target: change.target, set: change.set }))
const steps = () => docs().past.length
const undo = () => docs().undo()
const redo = () => docs().redo()
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const quiet = () => useUI.setState({ toasts: [] })
/** The run follows the document a quarter of a second after the last change. */
const settle = () => vi.advanceTimersByTime(REDO_DELAY + 50)
const factoryAt = (id: ID) => docs().doc.nodes[id].factory as Partial<NodeFactory>

/** Puts a document on the stage, with scenarios of its own when asked, Build open. */
function open(doc: ArchDocument, scenarios: Array<Partial<Omit<Scenario, 'id'>>> = []): ID[] {
  useUI.setState({ factoryView: 'build' })
  docs().setDocument(doc)
  const ids = scenarios.map((scenario) => docs().addScenario(scenario))
  docs().setDocument(docs().doc)
  useSimulate.setState(initialSimulate())
  useUI.setState({ toasts: [], selection: { nodeIds: [], edgeIds: [] } })
  return ids
}

/** Opens Simulate as the shell does (`lifecycle.ts`): the view says it plays the load, and its first run is made. */
function enter(): void {
  useUI.getState().setFactoryView('simulate')
  useRun.getState().wantPart('load')
  useRun.getState().ensure()
  settle()
}

let stopSync: () => void

beforeAll(() => {
  stopSync = startStoreSync()
})

afterAll(() => {
  stopSync()
})

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null })
  open(line())
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the scenario in hand never changes by itself (2.3, 10.1)', () => {
  it('opening the view takes nothing in hand: a scenario of one piece of work stays, and so does the built-in one', () => {
    expect(hand().id).toBe('builtin:day')
    enter()
    expect(hand().id).toBe('builtin:day')
    expect(useUI.getState().scenarioId).toBeNull()
    expect(steps()).toBe(0)

    const [story, monday] = open(line(), [told('A ticket, step by step'), stream('Monday')])
    expect(hand().id).toBe(story)
    enter()
    expect(hand().id).toBe(story)
    expect(own().map((scenario) => scenario.id)).toEqual([story, monday])
    // It plays what that scenario sends: its lead, and nothing else.
    expect(useRun.getState().run?.scenario.id).toBe(story)
    expect(useRun.getState().run?.totals.started).toBe(1)
    expect(steps()).toBe(0)
  })

  it('has no action that takes a scenario in hand or goes back to one, and another document changes nothing of that', () => {
    // What served "Simulate plays a stream. Back to …" is gone with it (2.3; 10.1, "Refused for good").
    for (const gone of ['takeInHand', 'backToCameFrom', 'noteMany', 'sendsOne', 'opened']) expect(gone in session).toBe(false)
    const [story] = open(line(), [told('A ticket, step by step'), stream('Monday')])
    enter()
    expect(hand().id).toBe(story)
    expect('cameFrom' in useSimulate.getState()).toBe(false)
    // Another document arrives while the view is open: nothing is taken in hand, and what was counted for the last one is forgotten.
    useSimulate.setState({ waitsMostRank: 2 })
    docs().setDocument(line())
    expect(hand().id).toBe('builtin:day')
    expect(useUI.getState().scenarioId).toBeNull()
    expect(useSimulate.getState().waitsMostRank).toBe(0)
    expect('cameFrom' in useSimulate.getState()).toBe(false)
    expect(steps()).toBe(0)
  })
})

describe('keeping work arriving (2.3, 5.3, 10.3; check 19)', () => {
  it('gives the same scenario a stream for a working day: its name and its steps stay, and nothing else is in hand', () => {
    const [story] = open(line(), [{ ...told('What people see'), clock: { day: 0, hour: 9, lasts: 0, seed: 1 }, about: 'One ticket.' }])
    enter()
    expect(hand().load).toBe('one')
    expect(hand().clock.lasts).toBe(0)
    session.setLoad('stream')
    expect(hand().id).toBe(story)
    expect(hand().name).toBe('What people see')
    expect(hand().about).toBe('One ticket.')
    expect(hand().load).toBe('stream')
    expect(hand().clock).toEqual({ day: 0, hour: 9, lasts: 8 * 3600, seed: 1 })
    expect(own()).toHaveLength(1)
    expect(steps()).toBe(1)
    // One step back: one piece of work, until it is done.
    undo()
    expect(hand().load).toBe('one')
    expect(hand().clock.lasts).toBe(0)
    expect(hand().name).toBe('What people see')
  })

  it('keeps the length a scenario has, and lets a name that was a length\'s follow the working day', () => {
    const [week, done] = open(line(), [
      { name: 'The week before the release', load: 'one', clock: { day: 2, hour: 8, lasts: 5 * 86_400, seed: 3 } },
      { name: 'Until the work is done', load: 'one', clock: { day: 0, hour: 9, lasts: 0, seed: 1 } },
    ])
    enter()
    session.setLoad('stream')
    expect(hand().id).toBe(week)
    expect(hand().clock).toEqual({ day: 2, hour: 8, lasts: 5 * 86_400, seed: 3 })
    expect(hand().name).toBe('The week before the release')
    useUI.getState().setScenario(done)
    session.setLoad('stream')
    expect(hand().id).toBe(done)
    expect(hand().clock.lasts).toBe(8 * 3600)
    expect(hand().name).toBe('A working day')
    // What is so already writes nothing.
    const before = steps()
    session.setLoad('stream')
    expect(steps()).toBe(before)
  })

  it('says nothing to the runtime about the part: the runtime applies what the view plays again, and the load is on the stage', () => {
    const [story] = open(line(), [told('What people see')])
    enter()
    expect(useRun.getState().part).toBe('lead')
    expect(useRun.getState().run?.totals.started).toBe(1)
    const setPart = vi.spyOn(useRun.getState(), 'setPart')
    const rerun = vi.spyOn(useRun.getState(), 'rerun')
    session.setLoad('stream')
    expect(setPart).not.toHaveBeenCalled()
    expect(rerun).not.toHaveBeenCalled()
    settle()
    expect(hand().id).toBe(story)
    expect(useRun.getState().part).toBe('load')
    expect(useRun.getState().run?.part).toBe('load')
    expect(useRun.getState().run?.totals.started).toBeGreaterThan(10)
    // And back: only what is listed is one piece of work again, the lead.
    session.setLoad('one')
    settle()
    expect(useRun.getState().part).toBe('lead')
    expect(useRun.getState().run?.totals.started).toBe(1)
  })
})

describe('keeping work arriving leaves the lead as it was (2.3; check 19)', () => {
  /** Opens a view that plays the lead, as the shell does for Build and Story. */
  const lead = () => {
    useUI.getState().setFactoryView('story')
    useRun.getState().wantPart('lead')
    useRun.getState().ensure()
    settle()
    const { run, part } = useRun.getState()
    return { part, runPart: run?.part, totals: run?.totals, ended: run?.ended, beats: runBeats().length }
  }

  it('the lead ends at the same time, for the same sum and in as many steps, before the button and after it', () => {
    const [story] = open(line(), [{ ...told('What people see'), clock: { day: 0, hour: 9, lasts: 0, seed: 1 } }])
    const before = lead()
    expect(before.part).toBe('lead')
    expect(before.totals?.started).toBe(1)
    expect(before.totals?.done).toBe(1)
    expect(before.beats).toBeGreaterThan(1)
    enter()
    session.setLoad('stream')
    settle()
    expect(useRun.getState().part).toBe('load')
    expect(useRun.getState().run?.totals.started).toBeGreaterThan(10)
    // Back in Story: the same scenario, the same piece of work, the same sums.
    const after = lead()
    expect(hand().id).toBe(story)
    expect(after).toEqual(before)
  })
})

describe('the scenario in hand: Load (10.4)', () => {
  beforeEach(enter)

  it('copies a built-in scenario into the document once, in the same undo step as its first edit', () => {
    session.setLength('week')
    expect(own().map((scenario) => scenario.name)).toEqual(['A working week'])
    expect(hand().id).toBe(own()[0].id)
    expect(hand().clock).toEqual({ day: 0, hour: 9, lasts: 5 * 86_400, seed: 1 })
    expect(hand().load).toBe('stream')
    expect(steps()).toBe(1)

    session.setLength('month')
    session.setLoad('one')
    session.setLoad('stream')
    expect(own().map((scenario) => scenario.name)).toEqual(['A month'])
    expect(steps()).toBe(4)
  })

  it('one step back takes the copy with it and puts the built-in scenario in hand again; one forward the copy', () => {
    session.setLength('week')
    const copy = hand().id
    undo()
    expect(docs().doc.factory?.scenarios ?? []).toEqual([])
    expect(hand().id).toBe('builtin:day')
    expect(useUI.getState().scenarioId).toBe('builtin:day')
    expect(steps()).toBe(0)
    redo()
    expect(hand().id).toBe(copy)
    expect(hand().name).toBe('A working week')
    undo()
    expect(hand().id).toBe('builtin:day')
  })

  it('keeps a name a person typed when the length changes', () => {
    session.setLength('week')
    docs().updateScenario(hand().id, { name: 'The week before the release' })
    session.setLength('day')
    expect(hand().name).toBe('The week before the release')
    expect(hand().clock.lasts).toBe(8 * 3600)
  })

  it('writes nothing, and copies nothing, for what is so already or is not a length', () => {
    session.setLoad('stream')
    session.setLength('day')
    session.setLength('decade')
    session.setLoad('flood' as never)
    session.dropOwnChange(0)
    session.setSourceRate({ node: 'src' }, 'asDrawn')
    session.setSourceRate({ node: 'src' }, 'hourly')
    session.setSourceRate({ node: 'nowhere' }, 'twice')
    expect(own()).toEqual([])
    expect(hand().id).toBe('builtin:day')
    expect(steps()).toBe(0)
  })

  it('sets the rate of a source as a change of the scenario’s own, and takes it out again', () => {
    session.setSourceRate({ node: 'src' }, 'twice')
    expect(hand().changes).toEqual([{ target: { node: 'src' }, set: { every: 300 } }])
    expect(steps()).toBe(1)
    session.setSourceRate({ node: 'src' }, 'ten')
    expect(hand().changes).toEqual([{ target: { node: 'src' }, set: { every: 60 } }])
    session.setSourceRate({ node: 'src' }, 'ten')
    expect(steps()).toBe(2)
    session.setSourceRate({ node: 'src' }, 'stops')
    expect(hand().changes).toEqual([{ target: { node: 'src' }, set: { every: 0 } }])
    session.setSourceRate({ node: 'src' }, 'asDrawn')
    expect(hand().changes).toEqual([])
    expect(steps()).toBe(4)
    undo()
    expect(hand().changes).toEqual([{ target: { node: 'src' }, set: { every: 0 } }])
    undo()
    undo()
    expect(hand().changes).toEqual([{ target: { node: 'src' }, set: { every: 300 } }])
    undo()
    expect(own()).toEqual([])
    expect(hand().id).toBe('builtin:day')
  })

  it('leaves a fault for a while and the other numbers of a change alone when it sets a rate', () => {
    const fault: ScenarioChange = { target: { node: 'src' }, set: { every: 60 }, from: 3600, until: 7200 }
    const [monday] = open(line(), [{ ...stream('Monday'), changes: [fault, { target: { node: 'src' }, set: { every: 450, varies: 1 } }] }])
    enter()
    expect(hand().id).toBe(monday)
    session.setSourceRate({ node: 'src' }, 'half')
    expect(hand().changes).toEqual([fault, { target: { node: 'src' }, set: { every: 1200, varies: 1 } }])
    session.setSourceRate({ node: 'src' }, 'asDrawn')
    expect(hand().changes).toEqual([fault, { target: { node: 'src' }, set: { varies: 1 } }])
    session.dropOwnChange(0)
    expect(hand().changes).toEqual([{ target: { node: 'src' }, set: { varies: 1 } }])
    session.dropOwnChange(5)
    session.dropOwnChange(-1)
    expect(hand().changes).toHaveLength(1)
    undo()
    expect(hand().changes).toHaveLength(2)
  })

  it('takes an expectation of the scenario away, the one at that place, in one undo step', () => {
    const expects: Scenario['expects'] = [
      { measure: 'done', is: 'over', value: 200 },
      { measure: 'leadTimeSlow', is: 'under', value: 5 * 86_400 },
      { measure: 'escaped', is: 'under', value: 6 },
    ]
    const [monday] = open(line(), [{ ...stream('Monday'), expects }])
    enter()
    expect(hand().id).toBe(monday)
    const steps = useDoc.getState().past.length
    session.dropExpectation(1)
    expect(hand().expects).toEqual([expects[0], expects[2]])
    expect(useDoc.getState().past.length).toBe(steps + 1)
    // A place that names none does nothing, and is no undo step.
    session.dropExpectation(2)
    session.dropExpectation(-1)
    session.dropExpectation(0.5)
    expect(hand().expects).toEqual([expects[0], expects[2]])
    expect(useDoc.getState().past.length).toBe(steps + 1)
    session.dropExpectation(0)
    expect(hand().expects).toEqual([expects[2]])
    undo()
    expect(hand().expects).toEqual([expects[0], expects[2]])
    undo()
    expect(hand().expects).toEqual(expects)
    // Nothing else of the scenario moved.
    expect(hand().name).toBe('Monday')
  })

  it('writes nothing when a change of the scenario throws, and the built-in scenario stays in hand', () => {
    expect(() =>
      session.editScenario((draft) => {
        draft.name = 'Half done'
        throw new Error('no')
      }),
    ).toThrow('no')
    expect(own()).toEqual([])
    expect(hand().id).toBe('builtin:day')
    expect(steps()).toBe(0)
    expect(docs().inGesture()).toBe(false)
    expect(session.editScenario((draft) => void (draft.about = 'A day like any other'))).toBe(own()[0].id)
    expect(steps()).toBe(1)
  })

  it('turns "Until the work is done" down for a stream, whoever asks, and takes it for what is listed', () => {
    session.setLength('untilDone')
    expect(own()).toEqual([])
    expect(hand().clock.lasts).toBe(8 * 3600)
    expect(steps()).toBe(0)
    expect(said()).toEqual(['Work that keeps arriving is never done. "Until the work is done" needs a scenario that sends only the work it lists.'])
    quiet()
    session.setLoad('one')
    session.setLength('untilDone')
    expect(hand().load).toBe('one')
    expect(hand().clock.lasts).toBe(0)
    expect(hand().name).toBe('Until the work is done')
    expect(said()).toEqual([])
    expect(steps()).toBe(2)
  })
})

describe('what-ifs (10.6)', () => {
  beforeEach(enter)

  it('says the selection as what a change names', () => {
    expect(session.targetsOfSelection()).toEqual([])
    useUI.getState().select({ nodeIds: ['agent', 'gone', 'review'], edgeIds: ['e2', 'gone'] })
    expect(session.targetsOfSelection()).toEqual([{ node: 'agent' }, { node: 'review' }, { edge: 'e2' }])
  })

  it('rule 1: an edit with "No what-if" on the stage makes a what-if, names it and puts it on the stage, in one step', () => {
    expect(session.onStage()).toBeNull()
    useUI.getState().select({ nodeIds: ['agent'] })
    session.tryHere({ workers: 2 })
    expect(names()).toEqual(['Coding agent: 2 at once'])
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'agent' }, set: { workers: 2 } }])
    expect(session.onStage()?.id).toBe(whatIfs()[0].id)
    expect(useSimulate.getState().lastWhatIf).toEqual({ [hand().id]: whatIfs()[0].id })
    expect('before' in useSimulate.getState()).toBe(false)
    // The built-in scenario was copied for it, in the same step; the drawing is as it was.
    expect(own()).toHaveLength(1)
    expect(hand().name).toBe('A working day')
    expect(factoryAt('agent').workers).toBe(1)
    expect(steps()).toBe(1)
    undo()
    expect(own()).toEqual([])
    expect(hand().id).toBe('builtin:day')
    expect(session.onStage()).toBeNull()
  })

  it('rules 2 and 3: the next edit changes the number it holds, another number joins it, the drawn number leaves it', () => {
    const agent = [{ node: 'agent' }]
    session.tryHere({ workers: 2 }, agent)
    const id = whatIfs()[0].id
    settle()
    expect(useRun.getState().status).toBe('ready')

    session.tryHere({ workers: 3 }, agent)
    expect(names()).toEqual(['Coding agent: 3 at once'])
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'agent' }, set: { workers: 3 } }])
    // What the edit did to the run is the strip's to say (5.4): nothing of the run before it is kept here.
    expect('before' in useSimulate.getState()).toBe(false)

    session.tryHere({ takes: 600 }, agent)
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'agent' }, set: { workers: 3, takes: 600 } }])
    expect('before' in useSimulate.getState()).toBe(false)

    session.tryHere({ takes: 900 }, agent)
    session.tryHere({ workers: 1 }, agent)
    expect(whatIfs()).toHaveLength(1)
    expect(whatIfs()[0].changes).toEqual([])
    expect(session.onStage()?.id).toBe(id)
    expect(steps()).toBe(5)
    undo()
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'agent' }, set: { workers: 3 } }])
    expect(steps()).toBe(4)
  })

  it('remembers nothing of the run before an edit, however the number is changed: that is the strip\'s (5.4)', () => {
    const agent = { node: 'agent' }
    session.tryChanges([{ target: agent, set: { workers: 2 } }])
    settle()
    session.tryChanges([{ target: agent, set: { workers: 3 } }])
    expect('before' in useSimulate.getState()).toBe(false)
    settle()
    session.tryPreset('agent.more', [agent])
    expect('before' in useSimulate.getState()).toBe(false)
    settle()
    session.beginTry()
    session.tryHere({ workers: 5 }, [agent])
    session.tryHere({ workers: 6 }, [agent])
    session.commitTry()
    expect(changesOf(whatIfs()[0])).toEqual([{ target: agent, set: { workers: 6 } }])
    expect('before' in useSimulate.getState()).toBe(false)
  })

  it('makes nothing of an edit that sets what is in force already, or names nothing', () => {
    session.tryHere({ workers: 1 }, [{ node: 'agent' }])
    session.tryHere({ takes: 900, workers: 1 }, [{ node: 'agent' }])
    session.tryHere({ workers: 2 }, [{ node: 'nowhere' }])
    session.tryHere({ workers: 2 }, [])
    session.tryHere({ workers: Number.NaN }, [{ node: 'agent' }])
    session.tryHere({}, [{ node: 'agent' }])
    session.tryChanges([])
    session.resetHere([{ node: 'agent' }])
    expect(own()).toEqual([])
    expect(hand().id).toBe('builtin:day')
    expect(steps()).toBe(0)
    expect(said()).toEqual([])
  })

  it('keeps a number inside what a file is held to', () => {
    session.tryHere({ workers: 5_000_000, takes: -4 }, [{ node: 'agent' }])
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'agent' }, set: { workers: 100_000, takes: 0 } }])
    session.tryHere({ times: 5000, share: 7 }, [{ edge: 'e2' }])
    // 1,000 times at most; a share of 1 is what is drawn, so it is no change at all.
    expect(changesOf(whatIfs()[0])?.[1]).toEqual({ target: { edge: 'e2' }, set: { times: 1000 } })
  })

  it('keeps whole what a file keeps whole, and leaves out what should be a number and is none', () => {
    session.tryHere({ workers: 2.5, takes: 90.5 }, [{ node: 'agent' }])
    session.tryHere({ holds: 3.4, gathers: 1.5, laps: 2.2 }, [{ node: 'review' }])
    session.tryHere({ times: 2.6 }, [{ edge: 'e2' }])
    expect(changesOf(whatIfs()[0])).toEqual([
      { target: { node: 'agent' }, set: { workers: 3, takes: 90.5 } },
      { target: { node: 'review' }, set: { holds: 3, gathers: 2, laps: 2 } },
      { target: { edge: 'e2' }, set: { times: 3 } },
    ])
    // A fraction that rounds to what is in force is no edit, and neither is a text where a number belongs.
    const before = steps()
    session.tryHere({ workers: 3.2 }, [{ node: 'agent' }])
    session.tryHere({ workers: '7' } as never, [{ node: 'agent' }])
    session.tryHere({ takes: Number.POSITIVE_INFINITY, laps: Number.NaN }, [{ node: 'agent' }])
    expect(steps()).toBe(before)
    // What was written is what a file keeps: nothing comes back repaired after a reload.
    expect(parseDocument(JSON.parse(JSON.stringify(docs().doc))).warnings).toEqual([])
  })

  it('rule 12 over a number the scenario itself changes: the toast says that the scenario still has its own', () => {
    const [monday] = open(line(), [{ ...stream('Monday'), changes: [{ target: { node: 'agent' }, set: { workers: 2 } }] }])
    enter()
    expect(hand().id).toBe(monday)
    session.tryHere({ workers: 4, takes: 600 }, [{ node: 'agent' }])
    quiet()
    session.adoptWhatIf(whatIfs()[0].id)
    expect(factoryAt('agent')).toMatchObject({ workers: 4, takes: 600 })
    // Rule 12 leaves the scenario's own changes alone, so its runs go on with 2 at once.
    expect(hand().changes).toEqual([{ target: { node: 'agent' }, set: { workers: 2 } }])
    expect(said()).toHaveLength(1)
    expect(said()[0]).toMatch(/^Written into the drawing: .* This scenario still has its own number there, so its runs stay as they were\.$/)
    // With nothing of the scenario's own in the way the toast says what was done and no more.
    session.tryHere({ workers: 3 }, [{ node: 'review' }])
    quiet()
    session.adoptWhatIf(whatIfs()[0].id)
    expect(said()).toEqual(['Written into the drawing: Reviewer is now 3 at once.'])
  })

  it('rule 5: with several shapes selected a change is made for each, in the same undo step', () => {
    useUI.getState().select({ nodeIds: ['agent', 'review'] })
    session.tryHere({ workers: 2 })
    expect(names()).toEqual(['Coding agent: 2 at once and 1 more'])
    expect(changesOf(whatIfs()[0])).toEqual([
      { target: { node: 'agent' }, set: { workers: 2 } },
      { target: { node: 'review' }, set: { workers: 2 } },
    ])
    expect(steps()).toBe(1)
    session.tryHere({ workers: 4 })
    expect(changesOf(whatIfs()[0])?.map((change) => change.set)).toEqual([{ workers: 4 }, { workers: 4 }])
    expect(steps()).toBe(2)
    undo()
    undo()
    expect(own()).toEqual([])
  })

  it('rule 4: a held arrow is one step, whatever it passes on the way', () => {
    const agent = [{ node: 'agent' }]
    session.beginTry()
    session.tryHere({ workers: 2 }, agent)
    session.tryHere({ workers: 3 }, agent)
    session.tryHere({ workers: 4 }, agent)
    session.commitTry()
    expect(names()).toEqual(['Coding agent: 4 at once'])
    expect(steps()).toBe(1)
    session.beginTry()
    session.tryHere({ workers: 5 }, agent)
    session.tryHere({ workers: 6 }, agent)
    session.commitTry()
    expect(steps()).toBe(2)
    undo()
    expect(names()).toEqual(['Coding agent: 4 at once'])
    undo()
    expect(own()).toEqual([])
    expect(hand().id).toBe('builtin:day')
    expect(docs().inGesture()).toBe(false)
  })

  it('takes a change of a concept as one for every shape of it', () => {
    const doc = line()
    doc.nodes.agent.concept = 'coding-agent'
    doc.nodes.review.concept = 'coding-agent'
    open(doc)
    enter()
    session.tryChanges([{ target: { concept: 'coding-agent' }, set: { workers: 3 }, from: 60, until: 120, say: 'for a while' }])
    expect(changesOf(whatIfs()[0])).toEqual([
      { target: { node: 'agent' }, set: { workers: 3 } },
      { target: { node: 'review' }, set: { workers: 3 } },
    ])
    expect(whatIfs()[0].changes.every((change) => change.from === undefined && change.until === undefined)).toBe(true)
    expect(steps()).toBe(1)
  })

  it('takes the changes of what is selected out of the what-if on the stage', () => {
    session.tryHere({ workers: 2 }, [{ node: 'agent' }, { node: 'review' }])
    useUI.getState().select({ nodeIds: ['agent'] })
    session.resetHere()
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'review' }, set: { workers: 2 } }])
    expect(names()).toEqual(['Reviewer: 2 at once'])
    expect(steps()).toBe(2)
    session.resetHere()
    expect(steps()).toBe(2)
    undo()
    expect(whatIfs()[0].changes).toHaveLength(2)
  })

  it('makes an empty what-if with its name ready to type, renames, duplicates and deletes', () => {
    session.newWhatIf()
    expect(whatIfs()).toHaveLength(1)
    expect(whatIfs()[0].changes).toEqual([])
    expect(session.onStage()?.id).toBe(whatIfs()[0].id)
    expect(useSimulate.getState().asked).toEqual({ what: 'name', tick: 1 })
    expect(steps()).toBe(1)
    const id = whatIfs()[0].id

    session.nameWhatIf(id, '  A second \n reviewer ')
    expect(names()).toEqual(['A second reviewer'])
    session.nameWhatIf(id, '   ')
    session.nameWhatIf(id, 'A second reviewer')
    session.nameWhatIf('nobody', 'Someone')
    expect(names()).toEqual(['A second reviewer'])
    expect(steps()).toBe(2)
    session.nameWhatIf(id, 'x'.repeat(80))
    expect(names()).toEqual(['x'.repeat(WHAT_IF_LIMITS.name)])
    undo()

    // A name a person typed is never replaced by an edit.
    session.tryHere({ workers: 2 }, [{ node: 'review' }])
    expect(names()).toEqual(['A second reviewer'])

    session.copyWhatIf(id)
    expect(names()).toEqual(['A second reviewer', 'A second reviewer copy'])
    expect(session.onStage()?.name).toBe('A second reviewer copy')
    expect(changesOf(whatIfs()[1])).toEqual(changesOf(whatIfs()[0]))
    const steps4 = steps()
    undo()
    expect(names()).toEqual(['A second reviewer'])
    // The copy that was on the stage is gone, so "No what-if" is: a step through the history puts nothing else there.
    expect(session.onStage()).toBeNull()
    redo()
    // The step that brings it back puts it where it was.
    expect(session.onStage()?.name).toBe('A second reviewer copy')
    expect(steps()).toBe(steps4)

    session.dropChange(id, 0)
    expect(whatIfs()[0].changes).toEqual([])
    session.dropChange(id, 0)
    session.dropChange('nobody', 0)
    expect(steps()).toBe(steps4 + 1)

    const copy = whatIfs()[1].id
    session.dropWhatIf(copy)
    expect(names()).toEqual(['A second reviewer'])
    expect(session.onStage()).toBeNull()
    session.dropWhatIf(copy)
    expect(steps()).toBe(steps4 + 2)
    undo()
    expect(names()).toEqual(['A second reviewer', 'A second reviewer copy'])
  })

  it('puts a what-if on the stage, "No what-if", and nothing the scenario does not have', () => {
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    const first = whatIfs()[0].id
    session.putOnStage(null)
    expect(session.onStage()).toBeNull()
    session.tryHere({ workers: 2 }, [{ node: 'review' }])
    const second = whatIfs()[1].id
    expect(names()).toEqual(['Coding agent: 2 at once', 'Reviewer: 2 at once'])
    expect(session.onStage()?.id).toBe(second)
    session.putOnStage(first)
    expect(session.onStage()?.id).toBe(first)
    session.putOnStage('nobody')
    expect(session.onStage()).toBeNull()
    expect(useSimulate.getState().lastWhatIf[hand().id]).toBeNull()
    // Putting one on the stage is no edit.
    expect(steps()).toBe(2)
  })

  it('Shift+8 and Shift+9 go through the what-ifs; before the first and after the last is "No what-if"', () => {
    session.stepWhatIf(1)
    expect(said()).toEqual(['This scenario has no what-if yet.'])
    quiet()
    for (const node of ['agent', 'review', 'merge']) {
      session.putOnStage(null)
      session.tryHere({ workers: 7 }, [{ node }])
    }
    const [a, b, c] = whatIfs().map((whatIf) => whatIf.id)
    const walk = (by: 1 | -1, times: number) =>
      Array.from({ length: times }, () => {
        session.stepWhatIf(by)
        return session.onStage()?.id ?? null
      })
    session.putOnStage(null)
    expect(walk(1, 5)).toEqual([a, b, c, null, a])
    expect(walk(-1, 5)).toEqual([null, c, b, a, null])
    expect(steps()).toBe(3)
    expect(said()).toEqual([])
  })

  it('a step through the history leaves the stage as the person left it; a what-if the step brings back is where it was', () => {
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    const first = whatIfs()[0].id
    session.putOnStage(null)
    session.tryHere({ workers: 2 }, [{ node: 'review' }])
    const second = whatIfs()[1].id
    docs().updateNode('merge', { label: 'Merged' })
    expect(session.onStage()?.id).toBe(second)
    undo()
    expect(session.onStage()?.id).toBe(second)
    undo()
    // The second is gone, and it was on the stage: "No what-if" is.
    expect(names()).toEqual(['Coding agent: 2 at once'])
    expect(session.onStage()).toBeNull()
    undo()
    expect(own()).toEqual([])
    expect(session.onStage()).toBeNull()
    redo()
    // The first is back, but it was not on the stage when it went: the person had put "No what-if" there.
    expect(session.onStage()).toBeNull()
    redo()
    expect(session.onStage()?.id).toBe(second)
    session.putOnStage(first)
    redo()
    // A step that changes nothing of the scenario leaves on the stage what the person put there since.
    expect(docs().doc.nodes.merge.label).toBe('Merged')
    expect(session.onStage()?.id).toBe(first)
  })

  it('an undo or a redo of an edit that is not about what-ifs changes neither what is on the stage nor what it is compared with (the core, 2.5)', () => {
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    session.putOnStage(null)
    session.tryHere({ workers: 2 }, [{ node: 'review' }])
    const [a, b] = whatIfs().map((whatIf) => whatIf.id)
    session.putOnStage(a)
    docs().updateNode('merge', { label: 'Merged' })
    // The person looks at the other one, beside the first, and then takes the rename back.
    session.putOnStage(b)
    session.compareWith({ whatIf: a })
    settle()
    undo()
    settle()
    expect(docs().doc.nodes.merge.label).toBe('Merge')
    expect(useRun.getState().whatIf).toBe(b)
    expect(useRun.getState().comparing?.what).toBe('whatIf')
    expect(useRun.getState().comparing?.whatIf).toBe(a)
    session.compareWith('asDrawn')
    redo()
    settle()
    expect(docs().doc.nodes.merge.label).toBe('Merged')
    expect(useRun.getState().whatIf).toBe(b)
    expect(session.comparedName()).toBe('As drawn')
    // "No what-if", chosen by the person, stays too.
    session.putOnStage(null)
    undo()
    expect(useRun.getState().whatIf).toBeNull()
    redo()
    expect(useRun.getState().whatIf).toBeNull()
    expect(useSimulate.getState().lastWhatIf[hand().id]).toBeNull()
  })

  it('a what-if that an undo brings back is compared with what the person compares with now, else with what it was compared with', () => {
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    const id = whatIfs()[0].id
    settle()
    // Compared with "No what-if" when it was written into the drawing: the runtime stops that by itself, and the undo starts it again.
    session.adoptWhatIf(id)
    expect(useRun.getState().comparing).toBeNull()
    undo()
    expect(useRun.getState().whatIf).toBe(id)
    expect(useRun.getState().comparing?.what).toBe('noWhatIf')
    // Compared with the factory as drawn by the person's choice: that stays through both.
    session.compareWith('asDrawn')
    session.adoptWhatIf(id)
    expect(useRun.getState().comparing?.what).toBe('asDrawn')
    undo()
    expect(useRun.getState().whatIf).toBe(id)
    expect(useRun.getState().comparing?.what).toBe('asDrawn')
    // Comparing turned off: it stays off.
    session.compareWith(null)
    session.dropWhatIf(id)
    undo()
    expect(useRun.getState().whatIf).toBe(id)
    expect(useRun.getState().comparing).toBeNull()
    // One that was not on the stage when it was deleted is not put there by the undo.
    session.putOnStage(null)
    session.dropWhatIf(id)
    undo()
    expect(names()).toEqual(['Coding agent: 2 at once'])
    expect(useRun.getState().whatIf).toBeNull()
  })

  it('somebody else takes the what-if on the stage out of the scenario: "No what-if" is there and nothing of it is remembered', () => {
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    settle()
    session.tryHere({ workers: 3 }, [{ node: 'agent' }])
    // An edit that is not this file's, as an agent's `set_scenario` makes it.
    docs().updateScenario(hand().id, (draft) => {
      delete draft.whatIfs
    })
    expect(session.onStage()).toBeNull()
    expect(useRun.getState().whatIf).toBeNull()
    expect(useRun.getState().comparing).toBeNull()
    expect(useSimulate.getState().lastWhatIf[hand().id]).toBeNull()
    expect(said()).toEqual([])
  })

  it('leaves nothing behind in what it remembers when an undo takes back the copy of a built-in scenario', () => {
    expect(hand().id).toBe('builtin:day')
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    const copy = hand().id
    const id = whatIfs()[0].id
    expect(useSimulate.getState().lastWhatIf).toEqual({ [copy]: id })
    undo()
    expect(hand().id).toBe('builtin:day')
    expect(useSimulate.getState().lastWhatIf).toEqual({})
    redo()
    expect(hand().id).toBe(copy)
    expect(useRun.getState().whatIf).toBe(id)
    expect(useSimulate.getState().lastWhatIf).toEqual({ [copy]: id })
  })

  it('rule 13: makes a what-if part of the scenario, and "No what-if" is on the stage', () => {
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    const id = whatIfs()[0].id
    session.keepWhatIf(id)
    expect(hand().changes).toEqual([{ target: { node: 'agent' }, set: { workers: 2 } }])
    expect(whatIfs()).toEqual([])
    expect(session.onStage()).toBeNull()
    expect(steps()).toBe(2)
    session.keepWhatIf(id)
    expect(steps()).toBe(2)
    undo()
    expect(hand().changes).toEqual([])
    expect(names()).toEqual(['Coding agent: 2 at once'])
    expect(session.onStage()?.id).toBe(id)
    // What it is tried in is the scenario's own from now on: the same number again is no what-if.
    redo()
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    expect(whatIfs()).toEqual([])
    session.tryHere({ workers: 3 }, [{ node: 'agent' }])
    expect(names()).toEqual(['Coding agent: 3 at once'])
  })

  it('rule 12: writes the what-if into the drawing: the drawing is written, the what-if is gone, a toast says what was done, in one step', () => {
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    const id = whatIfs()[0].id
    const before = steps()
    session.adoptWhatIf(id)
    expect(factoryAt('agent').workers).toBe(2)
    expect(whatIfs()).toEqual([])
    expect(session.onStage()).toBeNull()
    expect(said()).toEqual(['Written into the drawing: Coding agent is now 2 at once.'])
    expect(steps()).toBe(before + 1)
    undo()
    expect(factoryAt('agent').workers).toBe(1)
    expect(names()).toEqual(['Coding agent: 2 at once'])
    expect(session.onStage()?.id).toBe(id)
    expect(steps()).toBe(before)
    redo()
    expect(factoryAt('agent').workers).toBe(2)
    expect(session.onStage()).toBeNull()
    undo()

    // Several changes, a connector among them.
    expect(session.onStage()?.id).toBe(id)
    session.tryHere({ takes: 300 }, [{ node: 'review' }])
    session.tryHere({ share: 0.5 }, [{ edge: 'e2' }])
    quiet()
    session.adoptWhatIf(id)
    expect(factoryAt('agent').workers).toBe(2)
    expect(factoryAt('review').takes).toBe(300)
    expect(docs().doc.edges.e2.factory?.share).toBe(0.5)
    expect(whatIfs()).toEqual([])
    expect(said()).toHaveLength(1)
    expect(said()[0]).toMatch(/^Written into the drawing: /)
    undo()
    expect(factoryAt('review').takes).toBe(1200)
    expect(docs().doc.edges.e2.factory?.share).toBe(1)
    expect(whatIfs()).toHaveLength(1)
  })

  it('makes nothing so of a what-if with nothing in it, or whose shape is gone: it stays, and says why', () => {
    session.newWhatIf()
    const empty = whatIfs()[0].id
    session.adoptWhatIf(empty)
    session.adoptWhatIf('nobody')
    expect(names()).toHaveLength(1)
    expect(said()).toEqual(['Nothing was written: this what-if changes nothing that is in the drawing.'])
    quiet()

    session.tryHere({ workers: 2 }, [{ node: 'merge' }])
    const before = steps()
    docs().removeNodes(['merge'])
    session.adoptWhatIf(empty)
    expect(whatIfs()).toHaveLength(1)
    expect(said()).toEqual(['Nothing was written: this what-if changes nothing that is in the drawing.'])
    expect(steps()).toBe(before + 1)
    // Nothing is tried on a shape that is gone.
    session.tryHere({ workers: 3 }, [{ node: 'merge' }])
    expect(steps()).toBe(before + 1)
  })

  it('writes the what-if into a diagram that is not the one on the stage', () => {
    open(nested())
    enter()
    session.tryHere({ workers: 3 }, [{ node: 'build', diagram: 'in' }])
    session.tryHere({ takes: 60 }, [{ node: 'merge' }])
    expect(whatIfs()).toHaveLength(1)
    expect(changesOf(whatIfs()[0])).toEqual([
      { target: { node: 'build', diagram: 'in' }, set: { workers: 3 } },
      { target: { node: 'merge' }, set: { takes: 60 } },
    ])
    const before = steps()
    session.adoptWhatIf(whatIfs()[0].id)
    expect(docs().doc.diagrams?.in.nodes.build.factory?.workers).toBe(3)
    expect(factoryAt('merge').takes).toBe(60)
    expect(whatIfs()).toEqual([])
    expect(steps()).toBe(before + 1)
    undo()
    expect(docs().doc.diagrams?.in.nodes.build.factory?.workers).toBe(1)
    expect(factoryAt('merge').takes).toBe(5)
    expect(whatIfs()).toHaveLength(1)

    // With the inner diagram on the stage, the main one is underneath it.
    expect(docs().enterDiagram('door')).toBe(true)
    useUI.getState().select({ nodeIds: ['build'] })
    expect(session.targetsOfSelection()).toEqual([{ node: 'build', diagram: 'in' }])
    session.adoptWhatIf(whatIfs()[0].id)
    expect(factoryAt('build').workers).toBe(3)
    expect(flattenToRoot(docs().doc).nodes.merge.factory?.takes).toBe(60)
    expect(flattenToRoot(docs().doc).diagrams?.in.nodes.build.factory?.workers).toBe(3)
    expect(steps()).toBe(before + 1)
    undo()
    expect(flattenToRoot(docs().doc).nodes.merge.factory?.takes).toBe(5)
    expect(flattenToRoot(docs().doc).diagrams?.in.nodes.build.factory?.workers).toBe(1)
  })

  it('writing a what-if into the drawing through the document store writes what the pure half says it will, an inner shape included, in one step (3.4)', () => {
    const doc = nested()
    doc.nodes.merge.concept = 'merge-queue'
    open(doc)
    enter()
    session.tryChanges([
      { target: { node: 'build', diagram: 'in' }, set: { workers: 3, takes: 300 } },
      { target: { concept: 'merge-queue' }, set: { takes: 60, cost: 0.5 } },
      { target: { edge: 'e2' }, set: { share: 0.4 } },
    ])
    const whatIf = whatIfs()[0]
    expect(whatIf.changes).toHaveLength(3)
    // What will be written, and the sentence, as the pure half works them out from the drawing as it is.
    const patches = adoptPatches(whatIf, factoryGraph())
    expect(patches.nodes.map((patch) => patch.at)).toEqual([{ node: 'build', diagram: 'in' }, { node: 'merge' }])
    expect(patches.edges.map((patch) => patch.at)).toEqual([{ edge: 'e2' }])
    const drawn = () => {
      const root = flattenToRoot(docs().doc)
      const content = (diagram: ID | undefined) => (diagram === undefined ? root : root.diagrams?.[diagram])
      return {
        nodes: patches.nodes.map(({ at }) => content(at.diagram)?.nodes[at.node].factory),
        edges: patches.edges.map(({ at }) => content(at.diagram)?.edges[at.edge].factory),
      }
    }
    const was = drawn()
    const adopt = vi.spyOn(docs(), 'adoptWhatIf')
    const before = steps()
    quiet()
    session.adoptWhatIf(whatIf.id)
    // The one implementation does the writing (the store's, over the model's `adoptChanges`): the session writes no shape itself.
    expect(adopt).toHaveBeenCalledExactlyOnceWith(hand().id, whatIf.id)
    adopt.mockRestore()
    const now = drawn()
    patches.nodes.forEach((patch, at) => expect(now.nodes[at]).toMatchObject(patch.factory))
    patches.edges.forEach((patch, at) => expect(now.edges[at]).toMatchObject(patch.factory))
    // Nothing else of those shapes changed: what they held beside the patch is what they held before.
    patches.nodes.forEach((patch, at) => expect(now.nodes[at]).toEqual({ ...was.nodes[at], ...patch.factory }))
    patches.edges.forEach((patch, at) => expect(now.edges[at]).toEqual({ ...was.edges[at], ...patch.factory }))
    expect(whatIfs()).toEqual([])
    expect(session.onStage()).toBeNull()
    expect(said()).toEqual([patches.say])
    expect(steps()).toBe(before + 1)
    undo()
    expect(drawn()).toEqual(was)
    expect(whatIfs()).toHaveLength(1)
    expect(steps()).toBe(before)
  })

  it('a shape that the what-if on the stage changes is deleted: its change leaves the what-if in the same step, and nothing throws (5.6)', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    session.tryHere({ workers: 2 }, [{ node: 'agent' }, { node: 'review' }])
    settle()
    const id = whatIfs()[0].id
    expect(names()).toEqual(['Coding agent: 2 at once and 1 more'])
    const before = steps()
    // Somebody else's edit: the Delete key, an agent's operation.
    docs().removeNodes(['review'])
    settle()
    expect(steps()).toBe(before + 1)
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'agent' }, set: { workers: 2 } }])
    // The what-if is still the scenario's, so it is still on the stage, and its run stands.
    expect(session.onStage()?.id).toBe(id)
    expect(useRun.getState().whatIf).toBe(id)
    expect(useRun.getState().status).toBe('ready')
    expect(useSimulate.getState().lastWhatIf[hand().id]).toBe(id)
    // Nothing is tried, taken back or drawn on a shape that is gone.
    session.tryHere({ workers: 5 }, [{ node: 'review' }])
    session.resetHere([{ node: 'review' }])
    expect(session.selectStation('review')).toBe(false)
    expect(steps()).toBe(before + 1)
    // The last shape it changes goes too: it stays in the list with nothing in it, on the stage.
    docs().removeNodes(['agent'])
    settle()
    expect(whatIfs()).toHaveLength(1)
    expect(whatIfs()[0].changes).toEqual([])
    expect(session.onStage()?.id).toBe(id)
    // One step back each: the shape and its change come back together.
    undo()
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'agent' }, set: { workers: 2 } }])
    undo()
    expect(changesOf(whatIfs()[0])).toHaveLength(2)
    expect(session.onStage()?.id).toBe(id)
    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })

  it('an undo, a redo or somebody else\'s edit takes the what-if on the stage away: "No what-if" is there, and nothing throws (5.6)', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    session.setLength('week')
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    settle()
    const id = whatIfs()[0].id
    expect(useRun.getState().whatIf).toBe(id)
    expect(session.comparedName()).toBe('No what-if')
    // An undo takes back the edit that made it.
    undo()
    settle()
    expect(whatIfs()).toEqual([])
    expect(session.onStage()).toBeNull()
    expect(useRun.getState().whatIf).toBeNull()
    expect(session.comparedName()).toBeNull()
    expect(useRun.getState().status).toBe('ready')
    expect(useRun.getState().run?.whatIf).toBeUndefined()
    redo()
    settle()
    expect(session.onStage()?.id).toBe(id)
    // An outside change of the scenario replaces its what-ifs with another list (an agent's `set_scenario`).
    docs().updateScenario(hand().id, { whatIfs: [{ id: 'other', name: 'Somebody else\'s', changes: [{ target: { node: 'review' }, set: { workers: 3 } }] }] })
    settle()
    expect(names()).toEqual(['Somebody else\'s'])
    expect(session.onStage()).toBeNull()
    expect(useRun.getState().whatIf).toBeNull()
    expect(session.comparedName()).toBeNull()
    expect(useSimulate.getState().lastWhatIf[hand().id]).toBeNull()
    expect(useRun.getState().run?.whatIf).toBeUndefined()
    // The scenario itself goes: the built-in one is in hand, with "No what-if".
    session.putOnStage('other')
    settle()
    expect(session.onStage()?.id).toBe('other')
    docs().removeScenario(hand().id)
    settle()
    expect(hand().id).toBe('builtin:day')
    expect(session.onStage()).toBeNull()
    expect(useRun.getState().whatIf).toBeNull()
    expect(said().filter((message) => /could not/.test(message))).toEqual([])
    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })

  it('holds a scenario to 24 what-ifs, and says so', () => {
    for (let i = 0; i < WHAT_IF_LIMITS.whatIfs; i++) session.newWhatIf()
    expect(whatIfs()).toHaveLength(24)
    const before = steps()
    const last = session.onStage()?.id
    session.newWhatIf()
    session.copyWhatIf(whatIfs()[0].id)
    session.putOnStage(null)
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    session.push()
    expect(whatIfs()).toHaveLength(24)
    expect(steps()).toBe(before)
    expect(said()).toEqual(['A scenario holds 24 what-ifs at most. Delete one to make another.'])
    // One that is there can still be changed.
    session.putOnStage(last ?? null)
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    expect(session.onStage()?.changes).toHaveLength(1)
  })
})

describe('Push it (4.6)', () => {
  beforeEach(enter)

  it('makes "Twice the work", puts it on the stage, and doubles it again up to 64 times', () => {
    session.push()
    expect(names()).toEqual(['Twice the work'])
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'src' }, set: { every: 300 } }])
    expect(session.onStage()?.name).toBe('Twice the work')
    expect(own()).toHaveLength(1)
    expect(steps()).toBe(1)

    const seen: string[] = []
    for (let i = 0; i < 5; i++) {
      session.push()
      seen.push(names().join())
    }
    expect(seen).toEqual(['4 times the work', '8 times the work', '16 times the work', '32 times the work', '64 times the work'])
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'src' }, set: { every: 600 / 64 } }])
    expect(steps()).toBe(6)

    // With it on the stage a press says how far doubling goes and writes nothing. From "No what-if" a press is twice the work again (./commands.test.ts).
    session.push()
    expect(names()).toEqual(['64 times the work'])
    expect(session.onStage()?.name).toBe('64 times the work')
    expect(steps()).toBe(6)
    expect(said()).toEqual(['64 times the work is as far as doubling goes.'])

    undo()
    expect(names()).toEqual(['32 times the work'])
    for (let i = 0; i < 5; i++) undo()
    expect(own()).toEqual([])
    expect(hand().id).toBe('builtin:day')
  })

  it('keeps the load and pushes again on top of it (walk 1, steps 5 to 8)', () => {
    session.setLength('week')
    session.push()
    const twice = whatIfs()[0].id
    session.keepWhatIf(twice)
    expect(hand().changes).toEqual([{ target: { node: 'src' }, set: { every: 300 } }])
    expect(session.onStage()).toBeNull()

    useUI.getState().select({ nodeIds: ['agent'] })
    session.tryHere({ workers: 2 })
    session.tryHere({ workers: 3 })
    session.tryHere({ workers: 2 })
    expect(names()).toEqual(['Coding agent: 2 at once'])
    session.adoptWhatIf(whatIfs()[0].id)
    expect(factoryAt('agent').workers).toBe(2)
    expect(whatIfs()).toEqual([])

    session.push()
    expect(names()).toEqual(['Twice the work'])
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'src' }, set: { every: 150 } }])
    expect(own().map((scenario) => scenario.name)).toEqual(['A working week'])
    expect(steps()).toBe(8)
    for (let i = 0; i < 8; i++) undo()
    expect(own()).toEqual([])
    expect(factoryAt('agent').workers).toBe(1)
    expect(hand().id).toBe('builtin:day')
  })

  it('says so when nothing sends work, and writes nothing', () => {
    const doc = line()
    doc.nodes.src.factory = { ...doc.nodes.src.factory, every: 0 }
    open(doc)
    enter()
    session.push()
    expect(own()).toEqual([])
    expect(hand().id).toBe('builtin:day')
    expect(steps()).toBe(0)
    expect(said()).toEqual(['Nothing sends work here, so there is no work to double.'])
  })

  it('says so for a scenario that sends only what is listed, and makes no what-if that would change nothing', () => {
    const [forty] = open(line(), [{ name: 'Forty at once', load: 'one', starts: [{ at: { node: 'src' }, when: 0, count: 40 }] }])
    enter()
    expect(hand().id).toBe(forty)
    const doc = docs().doc
    session.push()
    expect(docs().doc).toBe(doc)
    expect(whatIfs()).toEqual([])
    expect(session.onStage()).toBeNull()
    expect(said()).toEqual([`This scenario sends only the work it lists, so no work arrives by itself to double. ${KEEP_ARRIVING_FIRST}.`])
    // As a stream it is pushed like any other.
    quiet()
    session.setLoad('stream')
    session.push()
    expect(names()).toEqual(['Twice the work'])
    expect(said()).toEqual([])
  })

  it('doubles what is on the stage when that sends less than twice the work: “No what-if” over half the work, a what-if of its own over one made on the card', () => {
    // Tickets every 20 min for every 10: half the work. Twice that is the scenario itself, so nothing is written.
    session.tryHere({ every: 1200 }, [{ node: 'src' }])
    const half = whatIfs()[0]
    expect(session.onStage()?.id).toBe(half.id)
    const before = steps()
    session.push()
    expect(session.onStage()).toBeNull()
    expect(whatIfs()).toEqual([half])
    expect(steps()).toBe(before)
    expect(said()).toEqual(['The scenario itself sends twice that work, so “No what-if” is shown now.'])

    // One and a half times the work, made on the card: it stays as it is, and three times the work is a what-if of its own.
    quiet()
    session.tryHere({ every: 400 }, [{ node: 'src' }])
    const card = session.onStage()
    expect(changesOf(card)).toEqual([{ target: { node: 'src' }, set: { every: 400 } }])
    session.push()
    expect(names()).toEqual([half.name, card?.name, '3 times the work'])
    expect(whatIfs()[1]).toBe(card)
    expect(session.onStage()?.name).toBe('3 times the work')
    expect(changesOf(session.onStage())).toEqual([{ target: { node: 'src' }, set: { every: 200 } }])
    expect(said()).toEqual([])
  })
})

describe('ready-made what-ifs (7.1, 7.2)', () => {
  beforeEach(enter)

  it('a row for a shape joins the what-if on the stage as an edit does', () => {
    session.tryPreset('agent.more', [{ node: 'agent' }])
    expect(names()).toEqual(['Coding agent: 2 at once'])
    session.tryPreset('agent.more', [{ node: 'agent' }])
    expect(names()).toEqual(['Coding agent: 3 at once'])
    useUI.getState().select({ nodeIds: ['agent'] })
    session.tryPreset('agent.sixteen')
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'agent' }, set: { workers: 16 } }])
    expect(steps()).toBe(3)
    session.tryPreset('nothing.like.it')
    expect(steps()).toBe(3)
  })

  it('a row for the whole factory makes a what-if of its own, with its name; asked for again it is the one that is there', () => {
    const doc = line()
    doc.nodes.review.concept = 'reviewer'
    open(doc)
    enter()
    const id = FACTORY_ROW('A second reviewer')
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    session.tryPreset(id)
    expect(names()).toEqual(['Coding agent: 2 at once', 'A second reviewer'])
    expect(changesOf(whatIfs()[1])).toEqual([{ target: { node: 'review' }, set: { workers: 2 } }])
    expect(session.onStage()?.name).toBe('A second reviewer')
    expect(steps()).toBe(2)
    session.putOnStage(null)
    session.tryPreset(id)
    expect(names()).toHaveLength(2)
    expect(session.onStage()?.name).toBe('A second reviewer')
    expect(steps()).toBe(2)
    undo()
    expect(names()).toEqual(['Coding agent: 2 at once'])
    // The one that was on the stage is gone: "No what-if" is there.
    expect(session.onStage()).toBeNull()
  })

  it('one that fits nothing says why and writes nothing', () => {
    session.tryPreset(FACTORY_ROW('A second reviewer'))
    expect(own()).toEqual([])
    expect(steps()).toBe(0)
    expect(said()).toHaveLength(1)
    expect(said()[0]).toMatch(/reviewer/)
  })

  it('offers them as a kit menu: one that does not fit is greyed, with the reason, and a row runs it', () => {
    const rows = actions(session.presetMenuItems([{ node: 'agent' }]))
    expect(rows.map((item) => item.label)).toContain('One more at once')
    expect(rows.every((item) => typeof item.onSelect === 'function')).toBe(true)
    rows.find((item) => item.label === 'One more at once')?.onSelect?.()
    expect(names()).toEqual(['Coding agent: 2 at once'])

    const whole = actions(session.presetMenuItems([]))
    expect(whole.map((item) => item.label)).toContain('Twice the work')
    const reviewer = whole.find((item) => item.label === 'A second reviewer')
    expect(reviewer?.disabled).toBe(true)
    expect(reviewer?.description).toMatch(/reviewer/)
    expect(whole.find((item) => item.label === 'Twice the work')?.disabled).toBeUndefined()
    // With nothing selected the menu is the whole factory's.
    expect(actions(session.presetMenuItems()).map((item) => item.id)).toEqual(whole.map((item) => item.id))
  })

  it('judges a row by the number in force, as it then makes it: the what-if on the stage counts', () => {
    const review = [{ node: 'review' }]
    const fewer = () => actions(session.presetMenuItems(review)).find((item) => item.label === 'One person fewer')
    // One reviewer is drawn: there is nobody to take away.
    expect(fewer()?.disabled).toBe(true)
    session.tryPreset('person.fewer', review)
    expect(said()).toEqual(['There is only one person here.'])
    expect(steps()).toBe(0)
    quiet()
    // Five in the what-if on the stage: one fewer is four, and the row says nothing against it.
    session.tryHere({ workers: 5 }, review)
    expect(fewer()?.disabled).toBeUndefined()
    fewer()?.onSelect?.()
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'review' }, set: { workers: 4 } }])
    expect(said()).toEqual([])
  })
})

describe('the one list behind every "What if" and every "+" (10.4, 10.6, 10.8)', () => {
  beforeEach(enter)

  const FIVE = ['Twice the work', 'A second reviewer', 'No human review', 'A slower model', 'Free their place while waiting for people']
  const labels = (items: MenuItem[]) => items.flatMap((item) => (item.type === 'label' ? [item.label] : []))

  it('lists an empty what-if, then the five of 10.6 in its order, one that fits nothing greyed with its reason', () => {
    const items = session.whatIfMenuItems()
    const rows = actions(items)
    expect(rows[0]).toMatchObject({ id: 'empty', label: 'An empty what-if' })
    expect(rows.slice(1, 6).map((item) => item.label)).toEqual(FIVE)
    // Nothing stands between them: no rule, no heading.
    expect(items.slice(0, 6).every((item) => item.type === undefined || item.type === 'item')).toBe(true)
    // This line has a source that sends, and no reviewer, no model and no call to a person.
    expect(rows.slice(1, 6).map((item) => [item.disabled === true, item.description])).toEqual([
      [false, undefined],
      [true, 'This diagram has no reviewer.'],
      [true, 'This diagram has no reviewer.'],
      [true, 'This diagram has no model.'],
      [true, 'Nothing here asks a person or a waiting place.'],
    ])
  })

  it('then, under a rule, what the first wave lists beyond the five and keeps: the other rows for the whole factory', () => {
    const items = session.whatIfMenuItems()
    expect(items[6]).toEqual({ type: 'separator' })
    expect(items[7]).toEqual({ type: 'label', label: 'More for the whole factory' })
    const whole = actions(session.presetMenuItems([]))
    expect(whole.slice(0, 5).map((item) => item.label)).toEqual(FIVE)
    expect(whole.length).toBeGreaterThan(5)
    expect(actions(items.slice(8)).map((item) => item.id)).toEqual(whole.slice(5).map((item) => item.id))
    // No row twice, and with nothing selected nothing "for what is selected".
    const ids = actions(items).map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(labels(items)).toEqual(['More for the whole factory'])
    expect(items.filter((item) => item.type === 'separator')).toHaveLength(1)
  })

  it('with something selected, the ready-made changes for it come last, under a rule of their own', () => {
    useUI.getState().select({ nodeIds: ['agent'] })
    const items = session.whatIfMenuItems()
    const here = session.presetMenuItems([{ node: 'agent' }])
    expect(actions(here).map((item) => item.label)).toContain('One more at once')
    // The same rows as the selection's own menu, last, after a rule; a list in one group is headed "For what is selected".
    expect(actions(items).slice(-actions(here).length).map((item) => item.id)).toEqual(actions(here).map((item) => item.id))
    const head = items.length - here.length - 1
    expect(items[here[0].type === 'label' ? head : head - 1]).toEqual({ type: 'separator' })
    if (here[0].type !== 'label') expect(items[head]).toEqual({ type: 'label', label: 'For what is selected' })
    expect(labels(items)[0]).toBe('More for the whole factory')
    // A row of it changes what is selected, as an edit does.
    actions(items).find((item) => item.label === 'One more at once')?.onSelect?.()
    expect(names()).toEqual(['Coding agent: 2 at once'])
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'agent' }, set: { workers: 2 } }])
    expect(steps()).toBe(1)
  })

  it('its rows do what they say: an empty what-if with its name ready to type, a ready-made one with its name', () => {
    const doc = line()
    doc.nodes.review.concept = 'reviewer'
    open(doc)
    enter()
    const row = (label: string) => actions(session.whatIfMenuItems()).find((item) => item.label === label)
    expect(row('A second reviewer')?.disabled).toBeUndefined()
    row('A second reviewer')?.onSelect?.()
    expect(names()).toEqual(['A second reviewer'])
    expect(changesOf(whatIfs()[0])).toEqual([{ target: { node: 'review' }, set: { workers: 2 } }])
    expect(session.onStage()?.name).toBe('A second reviewer')
    expect(steps()).toBe(1)
    row('An empty what-if')?.onSelect?.()
    expect(names()).toEqual(['A second reviewer', 'New what-if'])
    expect(whatIfs()[1].changes).toEqual([])
    expect(session.onStage()?.id).toBe(whatIfs()[1].id)
    expect(useSimulate.getState().asked?.what).toBe('name')
    expect(steps()).toBe(2)
    // A greyed row that is run all the same says why and writes nothing.
    quiet()
    row('A slower model')?.onSelect?.()
    expect(said()).toEqual(['This diagram has no model.'])
    expect(steps()).toBe(2)
  })

  it('greys "Twice the work" in a scenario that only lists its work, and says where the number is (10.6)', () => {
    open(line(), [{ name: 'Forty at once', load: 'one', starts: [{ at: { node: 'src' }, when: 0, count: 40 }] }])
    enter()
    const twice = actions(session.whatIfMenuItems())[1]
    expect(twice.label).toBe('Twice the work')
    expect(twice.disabled).toBe(true)
    expect(twice.description).toBe('This scenario lists its work. Change how many under Load.')
  })
})

describe('going places (10.3, 10.4, 10.8)', () => {
  beforeEach(enter)

  const selected = () => useUI.getState().selection.nodeIds
  const openDiagram = () => docs().doc.openDiagramId ?? null
  /** A way into another diagram is the app's own move and takes real time (call `vi.useRealTimers()` before it starts): waits until `what` holds. */
  const until = async (what: () => boolean): Promise<void> => {
    for (let tries = 0; tries < 600 && !what(); tries++) await new Promise((resolve) => setTimeout(resolve, 10))
    // What follows the move in the same turn (the selection, the toast) has happened too.
    await new Promise((resolve) => setTimeout(resolve, 30))
  }
  /** The stage is at rest in a diagram, with one shape selected. */
  const at = (diagram: string | null, nodeId: string) => () =>
    useDiagramTransition.getState().steady && openDiagram() === diagram && selected().length === 1 && selected()[0] === nodeId
  const ranked = () => {
    const stations = useRun.getState().run?.stations ?? {}
    return Object.entries(stations)
      .filter(([, totals]) => totals.waited > 0)
      .sort(([, a], [, b]) => b.waited - a.waited)
      .map(([id]) => id)
  }

  it('selects a shape of the diagram on the stage at once; false for one the document does not have', () => {
    expect(session.selectStation('review')).toBe(true)
    expect(useUI.getState().selection).toEqual({ nodeIds: ['review'], edgeIds: [] })
    expect(session.selectStation('nowhere')).toBe(false)
    expect(session.selectStation('review/inner')).toBe(false)
    expect(session.selectStation('')).toBe(false)
    expect(useUI.getState().selection).toEqual({ nodeIds: ['review'], edgeIds: [] })
    expect(said()).toEqual([])
    expect(steps()).toBe(0)
  })

  it('is a going: the shape gone to is selected by a going until the store selects, also where its diagram was opened first; a shape that the document does not have selects nothing', async () => {
    const byGoing = (): boolean => selectedByGoing(useUI.getState().selection)
    expect(session.selectStation('review')).toBe(true)
    expect(byGoing()).toBe(true)
    useUI.getState().select({ nodeIds: ['review'] })
    expect(byGoing()).toBe(false)
    expect(session.selectStation('nowhere')).toBe(false)
    expect(selected()).toEqual(['review'])
    expect(byGoing()).toBe(false)
    session.goToWaitsMost()
    expect(selected()).toEqual(['agent'])
    expect(byGoing()).toBe(true)
    open(nested())
    enter()
    vi.useRealTimers()
    expect(session.selectStation('door/build')).toBe(true)
    await until(at('in', 'build'))
    expect(byGoing()).toBe(true)
  })

  it('opens the diagram a shape is in, and the main one again for a shape that is there (10.4)', async () => {
    open(nested())
    enter()
    vi.useRealTimers()
    expect(session.selectStation('door/build')).toBe(true)
    await until(at('in', 'build'))
    expect(openDiagram()).toBe('in')
    expect(selected()).toEqual(['build'])
    expect(said()).toEqual(['Tool call is inside Coding agent.'])
    quiet()
    // A shape of the diagram that is open now is selected at once, with nothing said.
    expect(session.selectStation('door/start')).toBe(true)
    expect(selected()).toEqual(['start'])
    expect(said()).toEqual([])
    // From inside, a shape of the main diagram: back out, and it is selected there.
    expect(session.selectStation('merge')).toBe(true)
    await until(at(null, 'merge'))
    expect(openDiagram()).toBeNull()
    expect(selected()).toEqual(['merge'])
    expect(said()).toEqual(['Merge is in the main diagram.'])
    // Going somewhere is no edit.
    expect(steps()).toBe(0)
  })

  it('a shape of another diagram asked for while the stage is on its way somewhere waits its turn, and is not said to have failed', async () => {
    open(nested())
    enter()
    vi.useRealTimers()
    expect(session.selectStation('door/build')).toBe(true)
    // The way in is under way, and the app makes one such move at a time. Another shape in there is asked for meanwhile.
    await Promise.resolve()
    expect(useDiagramTransition.getState().steady).toBe(false)
    expect(openDiagram()).toBeNull()
    // The app itself turns a second move down while one is under way: so a second ask has to wait, not to try.
    expect(await openDiagramOf('door', { create: false })).toBe(false)
    expect(openDiagram()).toBeNull()
    expect(session.selectStation('door/start')).toBe(true)
    await until(at('in', 'start'))
    expect(openDiagram()).toBe('in')
    expect(selected()).toEqual(['start'])
    // The first was gone to, then the second from there: nothing "could not be opened".
    expect(said()).toEqual(['Tool call is inside Coding agent.'])
    quiet()
    // Out again and straight back in, asked in one breath: each in its turn, and the last one asked for is where the stage ends.
    expect(session.selectStation('merge')).toBe(true)
    await Promise.resolve()
    expect(useDiagramTransition.getState().steady).toBe(false)
    await until(() => openDiagram() === null)
    expect(session.selectStation('door/build')).toBe(true)
    await until(at('in', 'build'))
    expect(selected()).toEqual(['build'])
    expect(said()).toEqual(['Merge is in the main diagram.', 'Tool call is inside Coding agent.'])
    expect(steps()).toBe(0)
  })

  it('a row is one station: a diagram two shapes share is left and opened again through the doorway that was asked for (4.7, 10.4)', async () => {
    open(shared())
    enter()
    const doors = () => (docs().doc.trail ?? []).map((frame) => frame.viaNodeId)
    // The one tool call is two stations of the run, one for each doorway, and the table has a row for each.
    const stations = useRun.getState().run?.stations ?? {}
    expect(stations['first/build'].arrived).toBeGreaterThan(0)
    expect(stations['second/build'].arrived).toBeGreaterThan(0)
    vi.useRealTimers()
    expect(session.selectStation('first/build')).toBe(true)
    await until(at('in', 'build'))
    expect(doors()).toEqual(['first'])
    expect(said()).toEqual(['Tool call is inside Build.'])
    quiet()
    // The same shape through the other doorway is another row: out to where the two ways part, and in by the door asked for.
    expect(session.selectStation('second/build')).toBe(true)
    await until(() => at('in', 'build')() && doors()[0] === 'second')
    expect(doors()).toEqual(['second'])
    expect(selected()).toEqual(['build'])
    expect(said()).toEqual(['Tool call is inside Build again.'])
    quiet()
    // Another station behind the door that is open is there already: selected at once, with nothing said.
    expect(session.selectStation('second/start')).toBe(true)
    expect(selected()).toEqual(['start'])
    expect(doors()).toEqual(['second'])
    expect(said()).toEqual([])
    expect(steps()).toBe(0)
  })

  it('a shape of the diagram on the stage that is asked for while the stage is on its way elsewhere waits its turn too: the stage ends at the one asked for last (10.4)', async () => {
    open(shared())
    enter()
    vi.useRealTimers()
    expect(session.selectStation('first/build')).toBe(true)
    expect(session.selectStation('review')).toBe(true)
    // Not selected on a stage that is about to show another diagram: it would be left behind there.
    expect(selected()).toEqual([])
    await until(at(null, 'review'))
    expect(openDiagram()).toBeNull()
    expect(selected()).toEqual(['review'])
    // Each was gone to in the order it was asked for.
    expect(said()).toEqual(['Tool call is inside Build.', 'Reviewer is in the main diagram.'])
    quiet()
    // With the stage at rest a shape of the diagram on it is selected at once, as ever.
    expect(session.selectStation('merge')).toBe(true)
    expect(selected()).toEqual(['merge'])
    expect(said()).toEqual([])
    expect(steps()).toBe(0)
  })

  it('what was asked for in one document is not gone to in the next, and holds nothing up there', async () => {
    open(nested())
    enter()
    // The way in begins and, with the clock held, does not end.
    expect(session.selectStation('door/build')).toBe(true)
    await Promise.resolve()
    await Promise.resolve()
    expect(useDiagramTransition.getState().steady).toBe(false)
    open(line())
    enter()
    // Another document: a shape of the diagram on the stage is selected at once, whatever was under way for the last one.
    expect(session.selectStation('review')).toBe(true)
    expect(selected()).toEqual(['review'])
    // The move that was under way ends: nothing of the last document is selected or said in this one.
    await vi.advanceTimersByTimeAsync(2000)
    expect(useDiagramTransition.getState().steady).toBe(true)
    expect(openDiagram()).toBeNull()
    expect(selected()).toEqual(['review'])
    expect(said()).toEqual([])
  })

  it('a way through several doors stops where it is when another document arrives: no door of the last one is opened in the next', async () => {
    const start = { id: 'start', label: 'Start', role: 'source', by: 'system', makes: 'task' } as const
    const deep = { shapes: [start, { id: 'leaf', label: 'Unit tests', workers: 1, takes: 60 }], connectors: [{ id: 'd1', from: 'start', to: 'leaf' }] }
    // Tests inside checks inside the agent; and another drawing that has the same checks, with the same tests inside, in its main diagram.
    const twoDoors = factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 600, makes: 'task' },
        { id: 'door', label: 'Coding agent', by: 'agent', inside: 'in' },
      ],
      [{ id: 'e1', from: 'src', to: 'door' }],
      { in: { shapes: [start, { id: 'mid', label: 'Checks', by: 'code', inside: 'deep' }], connectors: [{ id: 'i1', from: 'start', to: 'mid' }] }, deep },
    )
    const other = factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 600, makes: 'task' },
        { id: 'mid', label: 'Checks', by: 'code', inside: 'deep' },
      ],
      [{ id: 'e1', from: 'src', to: 'mid' }],
      { deep },
    )
    open(twoDoors)
    enter()
    expect(session.selectStation('door/mid/leaf')).toBe(true)
    await Promise.resolve()
    await Promise.resolve()
    expect(useDiagramTransition.getState().steady).toBe(false)
    open(other)
    enter()
    await vi.advanceTimersByTimeAsync(3000)
    expect(useDiagramTransition.getState().steady).toBe(true)
    // The second door of the way, "Checks", is a shape of this document too: it is not gone through here.
    expect(openDiagram()).toBeNull()
    expect(selected()).toEqual([])
    expect(said()).toEqual([])
  })

  it('shows the layer of a shape on a hidden layer, as one undo step, and says so (10.4)', () => {
    const layer = docs().doc.layers[0]
    docs().updateLayer(layer.id, { visible: false })
    const before = steps()
    expect(session.selectStation('review')).toBe(true)
    expect(docs().doc.layers[0].visible).toBe(true)
    expect(selected()).toEqual(['review'])
    expect(steps()).toBe(before + 1)
    expect(said()).toEqual([`The layer ${layer.name} is shown again, to show Reviewer.`])
    undo()
    expect(docs().doc.layers[0].visible).toBe(false)
  })

  it('leaves "show only" when the shape is not among what is shown, and only then (10.4)', () => {
    useUI.getState().showOnly(['agent', 'merge'])
    expect(session.selectStation('agent')).toBe(true)
    expect(useUI.getState().shownNodeIds).toEqual(['agent', 'merge'])
    expect(said()).toEqual([])
    expect(session.selectStation('review')).toBe(true)
    expect(useUI.getState().shownNodeIds).toBeNull()
    expect(selected()).toEqual(['review'])
    expect(said()).toEqual(['Every shape is shown again, to show Reviewer.'])
  })

  it('goes to the shape to change; again: the next, and round again (10.8)', () => {
    expect(ranked()).toEqual(['agent', 'review'])
    expect(useRun.getState().run?.totals.bottleneck).toBe('agent')
    session.goToWaitsMost()
    expect(selected()).toEqual(['agent'])
    expect(useSimulate.getState().waitsMostRank).toBe(1)
    session.goToWaitsMost()
    expect(selected()).toEqual(['review'])
    expect(useSimulate.getState().waitsMostRank).toBe(2)
    session.goToWaitsMost()
    expect(selected()).toEqual(['agent'])
    expect(useSimulate.getState().waitsMostRank).toBe(1)
    // Something else selected in between: it starts at the first again.
    session.goToWaitsMost()
    useUI.getState().select({ nodeIds: ['merge'] })
    expect(useSimulate.getState().waitsMostRank).toBe(0)
    session.goToWaitsMost()
    expect(selected()).toEqual(['agent'])
    expect(said()).toEqual([])
  })

  it('for a line that stands in an inbox, goes to whoever serves it: the shape to change (10.3; the walk, e)', () => {
    open(inboxLine())
    enter()
    const run = useRun.getState().run as FactoryRun
    // The line is seen in the inbox, and nothing can be changed there: one more at once belongs to the reviewer.
    expect(run.totals.bottleneck).toBe('inbox')
    expect(run.stations.inbox.waited).toBeGreaterThan(run.stations.reviewer.waited)
    expect(shapeToChange(run, factoryGraph(), null)).toBe('reviewer')
    session.goToWaitsMost()
    expect(selected()).toEqual(['reviewer'])
    // Again, as often as asked: never the inbox itself.
    for (let press = 0; press < 4; press++) {
      session.goToWaitsMost()
      expect(selected()).not.toEqual(['inbox'])
      expect(selected()).toHaveLength(1)
    }
    expect(said()).toEqual([])
  })

  it('starts at the first again for another run', () => {
    session.goToWaitsMost()
    session.setSourceRate({ node: 'src' }, 'twice')
    settle()
    session.goToWaitsMost()
    expect(selected()).toEqual(['agent'])
    expect(useSimulate.getState().waitsMostRank).toBe(1)
  })

  it('says so when there is no run, and when nothing waits', () => {
    // Nothing has a limit on how many at once, and people work all hours: nothing can wait.
    const idle = line()
    idle.nodes.src.factory = { ...idle.nodes.src.factory, every: 3600 }
    idle.nodes.agent.factory = { ...idle.nodes.agent.factory, workers: 0 }
    idle.nodes.review.factory = { ...idle.nodes.review.factory, workers: 0, hours: 'always' }
    open(idle)
    enter()
    session.goToWaitsMost()
    expect(said()).toEqual(['Nothing waits anywhere in this run.'])
    expect(selected()).toEqual([])

    useUI.setState({ factoryView: 'build' })
    open(line())
    expect(useRun.getState().run).toBeNull()
    session.goToWaitsMost()
    expect(said()).toEqual(['There is no run to read yet.'])
  })

  it('goes into the diagram where work waits most, and counts the next press from there', async () => {
    open(nested())
    enter()
    expect(ranked()[0]).toBe('door/build')
    vi.useRealTimers()
    session.goToWaitsMost()
    await until(at('in', 'build'))
    expect(openDiagram()).toBe('in')
    expect(selected()).toEqual(['build'])
    expect(said()).toEqual(['Tool call is inside Coding agent.'])
    // The way in changed the selection more than once: none of it was the person's, so the count stands.
    expect(useSimulate.getState().waitsMostRank).toBe(1)
  })

  it('goes to each shape of the document once, however many doorways lead to it', async () => {
    open(shared())
    enter()
    // The two doorways share one diagram: what waits at the tool call is two rows of the run and one shape of the drawing.
    expect(ranked().filter((id) => id.endsWith('/build')).sort()).toEqual(['first/build', 'second/build'])
    expect(ranked()).toContain('review')
    vi.useRealTimers()
    session.goToWaitsMost()
    const first = selected()[0] === 'review' ? at(null, 'review') : at('in', 'build')
    await until(first)
    const one = `${openDiagram() ?? ''}/${selected()[0]}`
    session.goToWaitsMost()
    await until(one === 'in/build' ? at(null, 'review') : at('in', 'build'))
    const two = `${openDiagram() ?? ''}/${selected()[0]}`
    // The second press goes to another shape of the document, not to the same tool call through the other doorway.
    expect([one, two].sort()).toEqual(['/review', 'in/build'])
    expect(useSimulate.getState().waitsMostRank).toBe(2)
  })
})

describe('"See", and a fix beside a finding (10.3, 8.5, 5.7)', () => {
  beforeEach(enter)

  const finding = (id: string, level: Finding['level'], at: Finding['at']): Finding => ({
    id,
    code: id.split(':')[0],
    level,
    at,
    all: 'scenario' in at ? [] : [at],
    title: 'No way on',
    say: 'Reviewer can end as failed, and failed work has no way on.',
    involves: { nodes: [], edges: [] },
    fixes: [],
    intendedAt: null,
  })
  const wanted = () => useShell.getState().wantedFinding
  const selected = () => useUI.getState().selection
  const wayBack = (say = 'Failed work now goes back to Coding agent.'): Fix => ({
    id: 'sendBack',
    label: 'Send failed work back to Coding agent',
    say,
    apply: (draft) => {
      draft.edges.back = createEdge({ id: 'back', source: 'review', target: 'agent' })
      return { nodes: [], edges: ['back'] }
    },
  })

  beforeEach(() => {
    useShell.setState({ wantedFinding: null })
  })

  it('"See them in Build" opens Build on the first thing that will not run; with none, Build alone', () => {
    useRun.setState({
      advice: [finding('badEndsHere:review:failed', 'warning', { node: 'review' }), finding('callIntoNothing:agent', 'error', { node: 'agent' }), finding('innerWithoutEntry:merge', 'error', { node: 'merge' })],
    })
    session.seeInBuild()
    expect(wanted()).toBe('callIntoNothing:agent')
    expect(useUI.getState().factoryView).toBe('build')
    expect(useUI.getState().dock.build.open).toBe(true)

    useUI.getState().setFactoryView('simulate')
    useShell.setState({ wantedFinding: null })
    useRun.setState({ advice: [finding('badEndsHere:review:failed', 'warning', { node: 'review' })] })
    session.seeInBuild(null)
    expect(wanted()).toBeNull()
    expect(useUI.getState().factoryView).toBe('build')
  })

  it('"See" beside a shape opens the finding at that shape; where the drawing has none, the shape is selected and Build opens', () => {
    useRun.setState({ advice: [finding('callIntoNothing:agent', 'error', { node: 'agent' }), finding('badEndsHere:review:failed', 'warning', { node: 'review' })] })
    session.seeInBuild('review')
    expect(wanted()).toBe('badEndsHere:review:failed')
    expect(useUI.getState().factoryView).toBe('build')

    useUI.getState().setFactoryView('simulate')
    useShell.setState({ wantedFinding: null })
    session.seeInBuild('merge')
    expect(wanted()).toBeNull()
    expect(selected().nodeIds).toEqual(['merge'])
    expect(useUI.getState().factoryView).toBe('build')
  })

  it('applies a fix in one undo step, selects what it made and says what it did', () => {
    const before = steps()
    session.applyFix(wayBack(), 'review')
    expect(docs().doc.edges.back).toBeDefined()
    expect(selected()).toEqual({ nodeIds: [], edgeIds: ['back'] })
    expect(said()).toEqual(['Failed work now goes back to Coding agent.'])
    expect(steps()).toBe(before + 1)
    undo()
    expect(docs().doc.edges.back).toBeUndefined()
    expect(steps()).toBe(before)
  })

  it('what a fix made is selected by the store: no going, though the shape was gone to first', () => {
    expect(session.selectStation('review')).toBe(true)
    expect(selectedByGoing(selected())).toBe(true)
    session.applyFix(wayBack(), 'review')
    expect(selected()).toEqual({ nodeIds: [], edgeIds: ['back'] })
    expect(selectedByGoing(selected())).toBe(false)
  })

  it('never applies a fix that is a place to go, applies the first choice of one that asks, and says so when a fix fails', () => {
    const before = steps()
    const apply = vi.fn(() => ({ nodes: [], edges: [] }))
    session.applyFix({ id: 'open', label: 'Open it', say: 'Opened.', apply, go: { inside: { node: 'agent' } } }, 'agent')
    expect(apply).not.toHaveBeenCalled()
    expect(said()).toEqual([])
    expect(selected().nodeIds).toEqual([])

    session.applyFix({ id: 'trigger', label: 'Add a trigger', say: '', apply, choices: [wayBack('The first of them.'), wayBack('The second.')] }, 'review')
    expect(apply).not.toHaveBeenCalled()
    expect(docs().doc.edges.back).toBeDefined()
    expect(said()).toEqual(['The first of them.'])
    expect(steps()).toBe(before + 1)
    quiet()

    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const broken: Fix = {
      id: 'broken',
      label: 'Broken',
      say: 'Done.',
      apply: (draft) => {
        delete draft.edges.e1
        throw new Error('no')
      },
    }
    session.applyFix(broken, 'review')
    expect(docs().doc.edges.e1).toBeDefined()
    expect(said()).toEqual(['That fix did not work: nothing was changed.'])
    expect(steps()).toBe(before + 1)
    expect(error).toHaveBeenCalledTimes(1)
    error.mockRestore()
    quiet()
    session.applyFix(wayBack(), 'nowhere')
    expect(said()).toEqual(['That shape is not in the drawing any more, so nothing was changed.'])
  })

  it('brings the shape onto the stage first: a fix changes the diagram that is open (8.5)', async () => {
    open(nested())
    enter()
    const inner: Fix = {
      id: 'limit',
      label: 'Give it 2 at once',
      say: 'Tool call now works on 2 at once.',
      apply: (draft) => {
        // The open diagram's own shapes: `build` is there only once its diagram is on the stage.
        draft.nodes.build.factory = { ...draft.nodes.build.factory, workers: 2 }
        return { nodes: ['build'], edges: [] }
      },
    }
    vi.useRealTimers()
    session.applyFix(inner, 'door/build')
    for (let tries = 0; tries < 600 && docs().doc.nodes.build?.factory?.workers !== 2; tries++) await new Promise((resolve) => setTimeout(resolve, 10))
    expect(docs().doc.openDiagramId).toBe('in')
    expect(docs().doc.nodes.build.factory?.workers).toBe(2)
    expect(selected().nodeIds).toEqual(['build'])
    expect(said()).toEqual(['Tool call is inside Coding agent.', 'Tool call now works on 2 at once.'])
  })

  it('at a shape on a hidden layer the layer is shown and the fix is made in one undo step: one press, one step back (8.5)', () => {
    const layer = docs().doc.layers[0]
    docs().updateLayer(layer.id, { visible: false })
    const before = steps()
    session.applyFix(wayBack(), 'review')
    expect(docs().doc.layers[0].visible).toBe(true)
    expect(docs().doc.edges.back).toBeDefined()
    expect(selected()).toEqual({ nodeIds: [], edgeIds: ['back'] })
    expect(said()).toEqual([`The layer ${layer.name} is shown again, to show Reviewer.`, 'Failed work now goes back to Coding agent.'])
    expect(steps()).toBe(before + 1)
    // One step back takes the connector with it and hides the layer again; one forward brings both.
    undo()
    expect(docs().doc.edges.back).toBeUndefined()
    expect(docs().doc.layers[0].visible).toBe(false)
    expect(steps()).toBe(before)
    redo()
    expect(docs().doc.edges.back).toBeDefined()
    expect(docs().doc.layers[0].visible).toBe(true)

    // A fix that fails there leaves the layer shown, as one step of its own, and says that the fix did nothing.
    undo()
    quiet()
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    session.applyFix({ id: 'broken', label: 'Broken', say: 'Done.', apply: () => { throw new Error('no') } }, 'review')
    error.mockRestore()
    expect(docs().doc.layers[0].visible).toBe(true)
    expect(docs().doc.edges.back).toBeUndefined()
    expect(said()).toEqual([`The layer ${layer.name} is shown again, to show Reviewer.`, 'That fix did not work: nothing was changed.'])
    expect(steps()).toBe(before + 1)
  })

  it('the same inside a shape: the way in, the layer and the fix, and one step back takes the layer and the fix (8.5)', async () => {
    const doc = nested()
    const inside = doc.diagrams?.in
    if (inside) inside.layers = inside.layers.map((layer) => ({ ...layer, visible: false }))
    open(doc)
    enter()
    const inner: Fix = {
      id: 'limit',
      label: 'Give it 2 at once',
      say: 'Tool call now works on 2 at once.',
      apply: (draft) => {
        draft.nodes.build.factory = { ...draft.nodes.build.factory, workers: 2 }
        return { nodes: ['build'], edges: [] }
      },
    }
    const before = steps()
    vi.useRealTimers()
    session.applyFix(inner, 'door/build')
    for (let tries = 0; tries < 600 && docs().doc.nodes.build?.factory?.workers !== 2; tries++) await new Promise((resolve) => setTimeout(resolve, 10))
    expect(docs().doc.openDiagramId).toBe('in')
    expect(docs().doc.layers[0].visible).toBe(true)
    expect(docs().doc.nodes.build.factory?.workers).toBe(2)
    expect(selected().nodeIds).toEqual(['build'])
    expect(said()).toEqual(['The layer Layer 1 is shown again, to show Tool call.', 'Tool call is inside Coding agent.', 'Tool call now works on 2 at once.'])
    expect(steps()).toBe(before + 1)
    undo()
    expect(docs().doc.nodes.build.factory?.workers).toBe(1)
    expect(docs().doc.layers[0].visible).toBe(false)
  })
})

describe.runIf(session.canStage())('on the stage: the run and what it is compared with (11.1)', () => {
  const staged = () => useRun.getState().whatIf
  /** 'asDrawn', 'noWhatIf', 'kept', the id of the what-if it is compared with, or null. */
  const compared = () => {
    const { comparing } = useRun.getState()
    return comparing === null ? null : comparing.what === 'whatIf' ? (comparing.whatIf ?? null) : comparing.what
  }
  const totals = () => useRun.getState().run?.totals

  beforeEach(enter)

  it('can stage', () => {
    expect(session.canStage()).toBe(true)
    expect(session.onStage()).toBeNull()
    expect(session.comparedName()).toBeNull()
    expect(session.canSwap()).toBe(false)
  })

  it('a what-if that is made is in the run on the stage, beside the run with no what-if', () => {
    const before = totals()
    session.push()
    const id = whatIfs()[0].id
    expect(staged()).toBe(id)
    expect(compared()).toBe('noWhatIf')
    expect(session.onStage()?.name).toBe('Twice the work')
    expect(session.comparedName()).toBe('No what-if')
    expect(useSimulate.getState().lastWhatIf[hand().id]).toBe(id)
    settle()
    // Tickets every 5 minutes for 8 hours in place of every 10: about twice the work (the count is the engine's).
    const was = before?.started ?? 0
    const twice = totals()?.started ?? 0
    expect(was).toBeGreaterThan(40)
    expect(twice / was).toBeGreaterThan(1.8)
    expect(twice / was).toBeLessThan(2.2)
    expect(useRun.getState().comparing?.run?.totals).toEqual(before)

    // Doubling the one that is there leaves it on the stage, and the run follows.
    session.push()
    settle()
    expect(staged()).toBe(id)
    expect(compared()).toBe('noWhatIf')
    expect((totals()?.started ?? 0) / twice).toBeGreaterThan(1.8)
    expect(useRun.getState().comparing?.run?.totals).toEqual(before)

    // "Keep this load and try fixes": the same numbers, now with "No what-if" on the stage and nothing beside it.
    const pushed = totals()
    session.keepWhatIf(id)
    settle()
    expect(staged()).toBeNull()
    expect(compared()).toBeNull()
    expect(session.comparedName()).toBeNull()
    expect(totals()).toEqual(pushed)
  })

  it('an edit joins the what-if on the stage and leaves what it is compared with as the person chose', () => {
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    session.putOnStage(null)
    session.tryHere({ workers: 2 }, [{ node: 'review' }])
    const [first, second] = whatIfs().map((whatIf) => whatIf.id)
    expect(staged()).toBe(second)
    expect(compared()).toBe('noWhatIf')
    session.compareWith({ whatIf: first })
    expect(compared()).toBe(first)
    expect(session.comparedName()).toBe('Coding agent: 2 at once')
    session.tryHere({ workers: 3 }, [{ node: 'review' }])
    settle()
    expect(staged()).toBe(second)
    expect(compared()).toBe(first)
    session.compareWith(null)
    session.tryHere({ workers: 4 }, [{ node: 'review' }])
    settle()
    expect(compared()).toBeNull()
    // Comparing was turned off by the person: asking for it on the stage again does not turn it on.
    session.putOnStage(second)
    expect(compared()).toBeNull()
  })

  it('Shift+M off stays off, whichever what-if goes on the stage, until the person compares again (5.3)', () => {
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    session.putOnStage(null)
    session.tryHere({ workers: 2 }, [{ node: 'review' }])
    const [first, second] = whatIfs().map((whatIf) => whatIf.id)
    expect([staged(), compared()]).toEqual([second, 'noWhatIf'])
    // What `run.compare` (Shift+M) does while comparing: it asks the runtime, not this file.
    useRun.getState().compare(null)
    expect(compared()).toBeNull()
    session.putOnStage(first)
    expect([staged(), compared()]).toEqual([first, null])
    session.stepWhatIf(1)
    expect([staged(), compared()]).toEqual([second, null])
    session.putOnStage(null)
    session.putOnStage(second)
    expect(compared()).toBeNull()
    // A what-if that is made now is not compared either, and neither is a ready-made one or a push.
    session.putOnStage(null)
    session.tryHere({ workers: 3 }, [{ node: 'merge' }])
    expect(whatIfs()).toHaveLength(3)
    expect(compared()).toBeNull()
    session.push()
    expect(session.onStage()?.name).toBe('Twice the work')
    expect(compared()).toBeNull()
    // Shift+M again: on. From then on a what-if that goes on the stage is compared as before.
    useRun.getState().compare('noWhatIf')
    expect(compared()).toBe('noWhatIf')
    session.putOnStage(null)
    expect(compared()).toBeNull()
    session.putOnStage(first)
    expect([staged(), compared()]).toEqual([first, 'noWhatIf'])
  })

  it('forgets that comparing was off when another scenario is taken in hand, and for another document', () => {
    const [monday, friday] = open(line(), [stream('Monday'), stream('Friday')])
    enter()
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    useRun.getState().compare(null)
    session.putOnStage(null)
    session.putOnStage(whatIfs()[0].id)
    expect(compared()).toBeNull()
    useUI.getState().setScenario(friday)
    session.tryHere({ workers: 2 }, [{ node: 'review' }])
    expect(hand().id).toBe(friday)
    expect(compared()).toBe('noWhatIf')
    // Back on the first: it is a scenario taken in hand anew.
    useUI.getState().setScenario(monday)
    session.putOnStage(whatIfs()[0].id)
    expect(compared()).toBe('noWhatIf')
  })

  it('leaves a comparison the person chose when a what-if goes on the stage (5.3)', () => {
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    session.putOnStage(null)
    session.tryHere({ workers: 2 }, [{ node: 'review' }])
    const [first, second] = whatIfs().map((whatIf) => whatIf.id)
    session.compareWith('asDrawn')
    expect(compared()).toBe('asDrawn')
    session.putOnStage(first)
    expect([staged(), compared()]).toEqual([first, 'asDrawn'])
    session.stepWhatIf(1)
    expect([staged(), compared()]).toEqual([second, 'asDrawn'])
    // A kept run beside it stays too, also when "No what-if" goes on the stage.
    useRun.getState().keep('Monday as it was')
    session.compareWith({ kept: factoryOf(docs().doc).kept[0].id })
    session.putOnStage(null)
    session.putOnStage(first)
    expect(compared()).toBe('kept')
    expect(session.comparedName()).toBe('Monday as it was')
  })

  it('compares with "No what-if", another what-if, a kept run and the factory as drawn; never with itself', () => {
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    session.putOnStage(null)
    session.tryHere({ workers: 2 }, [{ node: 'review' }])
    const [first, second] = whatIfs().map((whatIf) => whatIf.id)
    session.compareWith({ whatIf: second })
    session.compareWith({ whatIf: 'nobody' })
    expect(compared()).toBe('noWhatIf')
    session.compareWith({ whatIf: first })
    session.nameWhatIf(first, 'A second agent')
    expect(compared()).toBe(first)
    expect(session.comparedName()).toBe('A second agent')
    session.compareWith('asDrawn')
    expect(session.comparedName()).toBe('As drawn')
    session.compareWith('noWhatIf')
    expect(session.comparedName()).toBe('No what-if')
    useRun.getState().keep('Monday as it was')
    const kept = factoryOf(docs().doc).kept[0].id
    session.compareWith({ kept })
    expect(compared()).toBe('kept')
    expect(session.comparedName()).toBe('Monday as it was')
    session.compareWith({ kept: 'nobody' })
    expect(session.comparedName()).toBe('Monday as it was')
    session.compareWith(null)
    expect(session.comparedName()).toBeNull()
    // "No what-if" on the stage is not compared with itself.
    session.compareWith('noWhatIf')
    session.putOnStage(null)
    expect(staged()).toBeNull()
    expect(compared()).toBeNull()
    session.compareWith('noWhatIf')
    expect(compared()).toBeNull()
  })

  it('Shift+Z swaps the two runs when the other is a what-if or "No what-if"', () => {
    expect(session.canSwap()).toBe(false)
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    session.putOnStage(null)
    session.tryHere({ workers: 2 }, [{ node: 'review' }])
    settle()
    const [first, second] = whatIfs().map((whatIf) => whatIf.id)
    const withSecond = totals()
    const without = useRun.getState().comparing?.run?.totals
    expect(session.canSwap()).toBe(true)
    session.swapRuns()
    settle()
    expect(staged()).toBeNull()
    expect(compared()).toBe(second)
    expect(session.onStage()).toBeNull()
    expect(session.comparedName()).toBe('Reviewer: 2 at once')
    expect(useSimulate.getState().lastWhatIf[hand().id]).toBeNull()
    expect(totals()).toEqual(without)
    expect(useRun.getState().comparing?.run?.totals).toEqual(withSecond)
    session.swapRuns()
    expect(staged()).toBe(second)
    expect(compared()).toBe('noWhatIf')
    // Two what-ifs.
    session.compareWith({ whatIf: first })
    session.swapRuns()
    expect(staged()).toBe(first)
    expect(compared()).toBe(second)
    // A kept run and the factory as drawn cannot go on the stage; nor can a what-if that is gone.
    session.compareWith('asDrawn')
    expect(session.canSwap()).toBe(false)
    session.swapRuns()
    expect(staged()).toBe(first)
    session.compareWith({ whatIf: second })
    session.dropWhatIf(second)
    expect(compared()).toBeNull()
    session.swapRuns()
    expect(staged()).toBe(first)
  })

  it('Shift+8 and Shift+9 put each on the stage beside "No what-if"', () => {
    for (const node of ['agent', 'review']) {
      session.putOnStage(null)
      session.tryHere({ workers: 7 }, [{ node }])
    }
    const [a, b] = whatIfs().map((whatIf) => whatIf.id)
    session.putOnStage(null)
    const walk = (by: 1 | -1) => {
      session.stepWhatIf(by)
      return [staged(), compared()]
    }
    expect([walk(1), walk(1), walk(1), walk(-1)]).toEqual([
      [a, 'noWhatIf'],
      [b, 'noWhatIf'],
      [null, null],
      [b, 'noWhatIf'],
    ])
  })

  it('one step back takes a what-if that was made off the stage; one forward puts it back', () => {
    session.setLength('week')
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    const id = whatIfs()[0].id
    undo()
    expect(whatIfs()).toEqual([])
    expect(staged()).toBeNull()
    expect(compared()).toBeNull()
    expect(useSimulate.getState().lastWhatIf[hand().id]).toBeNull()
    redo()
    expect(staged()).toBe(id)
    expect(compared()).toBe('noWhatIf')
    expect(useSimulate.getState().lastWhatIf[hand().id]).toBe(id)
    // Writing it into the drawing and deleting it leave "No what-if"; a step back brings back what was being looked at.
    session.adoptWhatIf(id)
    expect(staged()).toBeNull()
    expect(compared()).toBeNull()
    undo()
    expect(staged()).toBe(id)
    expect(compared()).toBe('noWhatIf')
    session.dropWhatIf(id)
    expect(staged()).toBeNull()
    expect(compared()).toBeNull()
  })

  it('leaves the what-if of another scenario to whoever opens the view: only what the scenario in hand has is on the stage', () => {
    const [monday, friday] = open(line(), [stream('Monday'), stream('Friday')])
    enter()
    expect(hand().id).toBe(monday)
    session.tryHere({ workers: 2 }, [{ node: 'agent' }])
    const id = whatIfs()[0].id
    useUI.getState().setScenario(friday)
    expect(staged()).toBeNull()
    expect(session.onStage()).toBeNull()
    expect(useSimulate.getState().lastWhatIf).toEqual({ [monday]: id })
    useUI.getState().setScenario(monday)
    expect(session.onStage()).toBeNull()
    session.putOnStage(useSimulate.getState().lastWhatIf[monday] ?? null)
    expect(staged()).toBe(id)
  })

  it('a fault dropped in while watching stays while what-ifs are made, in a scenario of the document', () => {
    open(line(), [stream('Monday')])
    enter()
    const sound = totals()
    useRun.getState().changeNow({ target: { node: 'review' }, set: { takes: 3000 } })
    settle()
    const faulty = totals()
    expect(faulty).not.toEqual(sound)
    session.tryHere({ workers: 2 }, [{ node: 'review' }])
    settle()
    expect(totals()?.done).toBeGreaterThan(faulty?.done ?? 0)
    // The run it is compared with has the fault too: the two differ by the what-if alone.
    expect(useRun.getState().comparing?.run?.totals).toEqual(faulty)
    session.putOnStage(null)
    settle()
    expect(totals()).toEqual(faulty)
  })
})

describe('with the shell following the scenarios too, as it does in the app', () => {
  it('one step back puts the built-in scenario in hand again and one forward its copy, whoever else follows the step', async () => {
    vi.useRealTimers()
    vi.resetModules()
    // Fresh stores, with the listeners in the order the app has them: the runtime's, the shell's, the stores' own
    // tidying (started when the app boots), and this file's last (the view's folder loads after the app has started).
    const ui = (await import('../../../store/uiStore')).useUI
    const document = (await import('../../../store/docStore')).useDoc
    await import('../shell')
    const stop = (await import('../../../store/sync')).startStoreSync()
    const fresh = await import('./session')
    const store = (await import('./store')).useSimulate
    const inHand = (await import('../../../factory')).openScenario
    try {
      ui.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null })
      // A document with a scenario of its own, and the built-in one picked: without the session the stores would
      // fall back to the document's first when the copy goes.
      document.getState().setDocument(line())
      const monday = document.getState().addScenario(stream('Monday'))
      ui.getState().setFactoryView('simulate')
      ui.getState().setScenario('builtin:day')
      expect(inHand().id).toBe('builtin:day')
      fresh.setLength('week')
      const copy = inHand().id
      expect(copy).not.toBe('builtin:day')
      expect(copy).not.toBe(monday)
      document.getState().undo()
      // The shell notes what is in hand once the copy has left, a moment later.
      await Promise.resolve()
      expect(inHand().id).toBe('builtin:day')
      document.getState().redo()
      expect(inHand().id).toBe(copy)
      expect('cameFrom' in store.getState()).toBe(false)
    } finally {
      stop()
    }
  })
})

/** The rows of a kit menu that do something. */
function actions(items: MenuItem[]): MenuActionItem[] {
  return items.filter((item): item is MenuActionItem => item.type === undefined || item.type === 'item')
}

/** The id of a row of 7.2 by its name. */
function FACTORY_ROW(name: string): string {
  const item = actions(session.presetMenuItems([])).find((row) => row.label === name)
  if (!item) throw new Error(`no ready-made what-if named ${name}`)
  return item.id
}
