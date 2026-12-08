import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryGraph, openScenario, pickScenario, REDO_DELAY, runReader, useRun } from '../../../factory'
import { factoryDoc } from '../../../factory/engine/testkit'
import { factoryOf, scenariosOf } from '../../../model/factory'
import type { ArchDocument, ID, Scenario, ScenarioChange } from '../../../model/types'
import { serializeDocument } from '../../../model/validate'
import { loadSample } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { WHAT_IFS_NOT_READY, whatIfActions } from '../whatIfActions'
import { scorecard } from './model/score'
import { WHAT_IF_LIMITS, whatIfsOf } from './model/whatIf'
import * as session from './session'
import { initialSimulate, useSimulate } from './store'

/**
 * One action for two views (ai-factory-toc.md, T5.4, T5.5 and T9.7), on the real stores and the real engine:
 * Simulate hands its session's own actions to the shell; a Try takes a name, the thing to try that made it and
 * `alone`; "Prove it" puts its trials on the stage one after the other as one undo step; and at 24 what-ifs
 * each of them says the session's one sentence and tries nothing.
 */

/** A line that falls behind twice: tickets every 10 min, an agent that takes 15, a reviewer who takes 20, in office hours. */
function line(): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Tickets', role: 'source', by: 'system', every: 600, makes: 'task' },
      { id: 'agent', label: 'Coding agent', by: 'agent', workers: 1, takes: 900 },
      { id: 'review', label: 'Reviewer', by: 'person', workers: 1, takes: 1200, hours: 'office' },
      { id: 'merge', label: 'Merge' },
    ],
    [
      { id: 'e1', from: 'src', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'review' },
      { id: 'e3', from: 'review', to: 'merge' },
    ],
  )
}

const stream = (name: string): Partial<Omit<Scenario, 'id'>> => ({ name, load: 'stream', clock: { day: 0, hour: 9, lasts: 8 * 3600, seed: 1 } })

const docs = () => useDoc.getState()
const hand = () => openScenario()
const whatIfs = () => whatIfsOf(hand())
const names = () => whatIfs().map((whatIf) => whatIf.name)
const steps = () => docs().past.length
const staged = () => useRun.getState().whatIf
const stagedName = () => whatIfs().find((whatIf) => whatIf.id === staged())?.name ?? null
const compared = () => useRun.getState().comparing?.what ?? null
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const quiet = () => useUI.setState({ toasts: [] })
/** The run follows the document a quarter of a second after the last change. */
const settle = () => vi.advanceTimersByTime(REDO_DELAY + 50)

const reviewers = (workers: number): ScenarioChange[] => [{ target: { node: 'review' }, set: { workers } }]
const agents = (workers: number): ScenarioChange[] => [{ target: { node: 'agent' }, set: { workers } }]
const allHours: ScenarioChange[] = [{ target: { node: 'review' }, set: { hours: 'always' } }]

/** Puts the line on the stage with a stream of its own in hand, Simulate open and its first run made. */
function open(): ID {
  useUI.setState({ factoryView: 'build' })
  docs().setDocument(line())
  const id = docs().addScenario(stream('Monday'))
  docs().setDocument(docs().doc)
  useSimulate.setState(initialSimulate())
  useUI.setState({ toasts: [], selection: { nodeIds: [], edgeIds: [] } })
  useUI.getState().setFactoryView('simulate')
  useRun.getState().wantPart('load')
  useRun.getState().ensure()
  settle()
  return id
}

/** Fills the scenario in hand up to as many what-ifs as a file keeps, less `room`. */
function fill(room: number): void {
  docs().updateScenario(hand().id, (draft) => {
    draft.whatIfs = Array.from({ length: WHAT_IF_LIMITS.whatIfs - room }, (_, at) => ({ id: `full${at}`, name: `What-if ${at + 1}`, changes: [{ target: { node: 'merge' }, set: { takes: at + 1 } }] }))
  })
  settle()
}

/** Lets the clock run until the trials are over: each run follows its what-if a moment later, and each trial waits a moment for its row of the trail. */
async function over(trials: Promise<void>): Promise<void> {
  let done = false
  void trials.then(() => {
    done = true
  })
  for (let turn = 0; turn < 400 && !done; turn++) await vi.advanceTimersByTimeAsync(50)
  expect(done).toBe(true)
  await trials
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
  open()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Simulate hands its actions to the shell (T9.7)', () => {
  it('once its folder has loaded, both views call the session\'s own: nothing says "still loading" any more', async () => {
    await import('./index')
    const actions = whatIfActions()
    expect(actions.tryChanges).toBe(session.tryChanges)
    expect(actions.tryTrials).toBe(session.tryTrials)
    expect(actions.putOnStage).toBe(session.putOnStage)
    expect(actions.stepWhatIf).toBe(session.stepWhatIf)
    expect(actions.dropWhatIf).toBe(session.dropWhatIf)
    expect(actions.adoptWhatIf).toBe(session.adoptWhatIf)
    expect(actions.keepWhatIf).toBe(session.keepWhatIf)
    expect(actions.dropOwnChange).toBe(session.dropOwnChange)
    expect(actions.selectStation).toBe(session.selectStation)
    expect(actions.applyFix).toBe(session.applyFix)
    // A Try through the shell is Simulate's Try: the what-if is made, on the stage, in one undo step.
    const before = steps()
    actions.tryChanges(reviewers(2))
    expect(names()).toEqual(['Reviewer: 2 at once'])
    expect(stagedName()).toBe('Reviewer: 2 at once')
    expect(steps()).toBe(before + 1)
    actions.putOnStage(null)
    expect(staged()).toBeNull()
    // "Keep work arriving for the whole run" gives the scenario in hand its load: here it has one already, and nothing is written.
    actions.sendStream()
    expect(hand().load).toBe('stream')
    expect(steps()).toBe(before + 1)
    expect(said()).not.toContain(WHAT_IFS_NOT_READY)
  })
})

describe('tryChanges takes a name, a thing to try and `alone` (T5.4, T9.7)', () => {
  it('as before with nothing said: the what-if is named by its change and carries no thing to try', () => {
    session.tryChanges(reviewers(2))
    expect(whatIfs()).toEqual([{ id: expect.any(String), name: 'Reviewer: 2 at once', changes: reviewers(2) }])
    expect(whatIfs()[0]).not.toHaveProperty('play')
    expect(compared()).toBe('noWhatIf')
  })

  it('with "No what-if" on the stage, the what-if it makes takes the name and the thing to try, in the same undo step', () => {
    const before = steps()
    session.tryChanges(reviewers(2), { name: 'One more at once', play: 'oneMore' })
    expect(whatIfs()).toEqual([{ id: expect.any(String), name: 'One more at once', play: 'oneMore', changes: reviewers(2) }])
    expect(stagedName()).toBe('One more at once')
    expect(compared()).toBe('noWhatIf')
    expect(steps()).toBe(before + 1)
    // The name is kept as a person's: a number changed afterwards leaves it, and the what-if stays under its thing to try.
    session.tryChanges(reviewers(3))
    expect(whatIfs()).toEqual([{ id: expect.any(String), name: 'One more at once', play: 'oneMore', changes: reviewers(3) }])
    docs().undo()
    docs().undo()
    expect(whatIfs()).toEqual([])
  })

  it('joining the what-if on the stage, that one keeps its own name and its own thing to try', () => {
    session.tryChanges(reviewers(2), { name: 'One more at once', play: 'oneMore' })
    session.tryChanges(allHours, { name: 'Open when work is waiting', play: 'allHours' })
    expect(whatIfs()).toHaveLength(1)
    expect(whatIfs()[0]).toMatchObject({ name: 'One more at once', play: 'oneMore' })
    expect(whatIfs()[0].changes).toEqual([{ target: { node: 'review' }, set: { workers: 2, hours: 'always' } }])
  })

  it('a thing to try that is no id is left out, and a name is one line as long as a file keeps', () => {
    session.tryChanges(reviewers(2), { name: `  Open   when\nwork is waiting ${'x'.repeat(80)}`, play: 'not an id!' })
    expect(whatIfs()[0]).not.toHaveProperty('play')
    expect(whatIfs()[0].name.length).toBeLessThanOrEqual(WHAT_IF_LIMITS.name)
    expect(whatIfs()[0].name.startsWith('Open when work is waiting x')).toBe(true)
  })

  it('alone: a what-if of its own goes on the stage in place of what was there, compared with "No what-if", in one undo step', () => {
    session.tryChanges(reviewers(2))
    const first = staged()
    const before = steps()
    session.tryChanges(allHours, { name: 'Open when work is waiting', play: 'allHours', alone: true })
    expect(names()).toEqual(['Reviewer: 2 at once', 'Open when work is waiting'])
    // The one that was there is untouched, and off the stage.
    expect(whatIfs()[0]).toEqual({ id: first, name: 'Reviewer: 2 at once', changes: reviewers(2) })
    expect(whatIfs()[1]).toEqual({ id: expect.any(String), name: 'Open when work is waiting', play: 'allHours', changes: allHours })
    expect(stagedName()).toBe('Open when work is waiting')
    expect(compared()).toBe('noWhatIf')
    expect(steps()).toBe(before + 1)
    // The run that follows is worked out with it alone: all hours, and one reviewer as drawn.
    settle()
    expect(useRun.getState().run?.whatIf?.name).toBe('Open when work is waiting')
    docs().undo()
    expect(names()).toEqual(['Reviewer: 2 at once'])
  })

  it('alone, beside another what-if: it is compared with "No what-if" all the same', () => {
    session.tryChanges(reviewers(2))
    const first = staged()
    session.tryChanges(agents(2), { alone: true })
    session.compareWith({ whatIf: first as ID })
    expect(compared()).toBe('whatIf')
    session.tryChanges(allHours, { name: 'Open when work is waiting', play: 'allHours', alone: true })
    expect(stagedName()).toBe('Open when work is waiting')
    expect(compared()).toBe('noWhatIf')
  })

  it('alone: a what-if of the scenario that holds exactly these changes is used as it is, and nothing is written', () => {
    // The example's own: named by the person, with no thing to try on it.
    docs().updateScenario(hand().id, (draft) => {
      draft.whatIfs = [{ id: 'own', name: 'Two agents at once', changes: agents(2) }, { id: 'other', name: 'Three reviewers', changes: reviewers(3) }]
    })
    settle()
    const before = docs().doc
    const stepsBefore = steps()
    session.tryChanges(agents(2), { name: 'Start no more than it finishes', play: 'startLess', alone: true })
    expect(staged()).toBe('own')
    expect(compared()).toBe('noWhatIf')
    expect(docs().doc).toBe(before)
    expect(steps()).toBe(stepsBefore)
    expect(names()).toEqual(['Two agents at once', 'Three reviewers'])
    // One number off is another what-if: it is made, beside the example's own.
    session.tryChanges(agents(3), { name: 'Start no more than it finishes', play: 'startLess', alone: true })
    expect(names()).toEqual(['Two agents at once', 'Three reviewers', 'Start no more than it finishes'])
    expect(stagedName()).toBe('Start no more than it finishes')
  })

  it('alone: changes that set nothing to anything but what holds without a what-if make nothing', () => {
    session.tryChanges(reviewers(2))
    const first = staged()
    const before = docs().doc
    // One reviewer is what is drawn: with "No what-if" that is no change, whatever the what-if on the stage says.
    session.tryChanges(reviewers(1), { name: 'As drawn', alone: true })
    expect(docs().doc).toBe(before)
    expect(staged()).toBe(first)
    expect(said()).toEqual([])
  })
})

describe('at 24 what-ifs a Try says the session\'s sentence and tries nothing (T5.4)', () => {
  const SENTENCE = 'A scenario holds 24 what-ifs at most. Delete one to make another.'

  it('the sentence is the one the session always said', () => {
    expect(session.TOO_MANY_WHAT_IFS).toBe(SENTENCE)
    expect(WHAT_IF_LIMITS.whatIfs).toBe(24)
  })

  it('a Try with "No what-if" on the stage, and a Try that stands alone: nothing is written, nothing of the person\'s is dropped', () => {
    fill(0)
    expect(whatIfs()).toHaveLength(24)
    const before = docs().doc
    session.tryChanges(reviewers(2), { name: 'One more at once', play: 'oneMore' })
    expect(said()).toEqual([SENTENCE])
    quiet()
    session.putOnStage('full3')
    session.tryChanges(reviewers(2), { name: 'One more at once', play: 'oneMore', alone: true })
    expect(said()).toEqual([SENTENCE])
    expect(docs().doc).toBe(before)
    expect(staged()).toBe('full3')
    // A Try that joins the what-if on the stage makes none, and is still taken.
    quiet()
    session.tryChanges(reviewers(2))
    expect(said()).toEqual([])
    expect(whatIfs()).toHaveLength(24)
    expect(whatIfs()[3].changes).toContainEqual({ target: { node: 'review' }, set: { workers: 2 } })
  })

  it('"Prove it" with no room for what stays and one place for what passes: the sentence, and nothing is tried', async () => {
    fill(1)
    const before = docs().doc
    const ready: Array<string | undefined> = []
    const stop = useRun.subscribe((state, prev) => {
      if (state.run !== prev.run && state.status === 'ready') ready.push(state.run?.whatIf?.name)
    })
    // One stays (it has a thing to try) and one passes: two places are needed, and there is one.
    await over(session.tryTrials([{ name: 'Open when work is waiting', changes: allHours, play: 'allHours' }, { name: 'Trial: Reviewer 2 at once', changes: reviewers(2), play: null }]))
    stop()
    expect(said()).toEqual([SENTENCE])
    expect(docs().doc).toBe(before)
    expect(ready).toEqual([])
    expect(staged()).toBeNull()
  })

  it('"Prove it" in a full scenario whose trials all pass: one place is needed, and there is none', async () => {
    fill(0)
    const before = docs().doc
    await over(session.tryTrials([{ name: 'Trial: Reviewer 2 at once', changes: reviewers(2), play: null }]))
    expect(said()).toEqual([SENTENCE])
    expect(docs().doc).toBe(before)
  })
})

describe('tryTrials: "Prove it" (T5.5, T9.7)', () => {
  const asks = [
    { name: 'Open when work is waiting', changes: allHours, play: 'allHours' },
    { name: 'Trial: Reviewer 2 at once', changes: reviewers(2), play: null },
    { name: 'Trial: Coding agent 2 at once', changes: agents(2), play: null },
  ]

  /** Notes every whole run that comes onto the stage by the what-if it was worked out with (null: "No what-if"). */
  function watch(): { ready: Array<string | null>; stop: () => void } {
    const ready: Array<string | null> = []
    const stop = useRun.subscribe((state, prev) => {
      if (state.run !== prev.run && state.status === 'ready') ready.push(state.run?.whatIf?.name ?? null)
    })
    return { ready, stop }
  }

  it('each goes on the stage, is run and goes off again; the one with a thing to try stays, the others leave the scenario; one undo step in all', async () => {
    const before = docs().doc
    const stepsBefore = steps()
    const { ready, stop } = watch()
    const seen: Array<string | null> = []
    const stopSeen = useRun.subscribe((state, prev) => {
      if (state.whatIf !== prev.whatIf) seen.push(stagedName())
    })
    await over(session.tryTrials(asks))
    settle()
    stop()
    stopSeen()
    // On the stage one after the other, each with a run of its own, and "No what-if" again at the end.
    expect(seen).toEqual(['Open when work is waiting', 'Trial: Reviewer 2 at once', 'Trial: Coding agent 2 at once', null])
    expect(ready).toEqual(['Open when work is waiting', 'Trial: Reviewer 2 at once', 'Trial: Coding agent 2 at once', null])
    expect(staged()).toBeNull()
    expect(compared()).toBeNull()
    // Nothing named "Trial" stays; the trial of the own lever is that thing to try's what-if, as a Try would leave it.
    expect(whatIfs()).toEqual([{ id: expect.any(String), name: 'Open when work is waiting', play: 'allHours', changes: allHours }])
    expect(said()).toEqual([])
    // The runtime's trail tells the two that left by a field, never by their names; the one that stays is no trial.
    expect(useRun.getState().tried.filter((row) => row.trial === true).map((row) => row.name)).toEqual(['Trial: Reviewer 2 at once', 'Trial: Coding agent 2 at once'])
    // One undo step takes all of it back, and one redo brings it again.
    expect(steps()).toBe(stepsBefore + 1)
    docs().undo()
    expect(docs().doc).toBe(before)
    expect(whatIfs()).toEqual([])
    docs().redo()
    expect(names()).toEqual(['Open when work is waiting'])
  })

  it('what was on the stage before is there again, beside what it was compared with', async () => {
    session.tryChanges(agents(3))
    const mine = staged()
    settle()
    expect(compared()).toBe('noWhatIf')
    const stepsBefore = steps()
    await over(session.tryTrials(asks))
    expect(staged()).toBe(mine)
    expect(compared()).toBe('noWhatIf')
    expect(names()).toEqual(['Coding agent: 3 at once', 'Open when work is waiting'])
    expect(steps()).toBe(stepsBefore + 1)
  })

  it('a trial whose changes a what-if of the scenario holds exactly uses that what-if and leaves it; one that changes nothing is passed over', async () => {
    docs().updateScenario(hand().id, (draft) => {
      draft.whatIfs = [{ id: 'own', name: 'A second reviewer', changes: reviewers(2) }]
    })
    settle()
    const before = docs().doc
    const stepsBefore = steps()
    const { ready, stop } = watch()
    // One reviewer is what is drawn: no trial. Two is the scenario's own what-if.
    await over(session.tryTrials([{ name: 'Trial: Reviewer 1 at once', changes: reviewers(1), play: null }, { name: 'Trial: Reviewer 2 at once', changes: reviewers(2), play: null }]))
    settle()
    stop()
    expect(ready).toEqual(['A second reviewer', null])
    // The person's what-if is where it was, by its own name, and nothing was written: no undo step.
    expect(docs().doc).toBe(before)
    expect(steps()).toBe(stepsBefore)
    expect(staged()).toBeNull()
  })

  it('trials that all leave again are no undo step: the document is the one it was', async () => {
    const before = docs().doc
    const stepsBefore = steps()
    const { ready, stop } = watch()
    await over(session.tryTrials([asks[1], asks[2]]))
    settle()
    stop()
    expect(ready).toEqual(['Trial: Reviewer 2 at once', 'Trial: Coding agent 2 at once', null])
    expect(whatIfs()).toEqual([])
    expect(docs().doc).toBe(before)
    expect(steps()).toBe(stepsBefore)
    expect(docs().dirty).toBe(false)
  })

  it('asked again while its trials are on their way, it does nothing; and with no run on the stage there is nothing to try on', async () => {
    const first = session.tryTrials(asks)
    await session.tryTrials(asks)
    await over(first)
    expect(names()).toEqual(['Open when work is waiting'])
    // Another document, no run yet: nothing is written and nothing waits.
    useUI.setState({ factoryView: 'build' })
    docs().setDocument(line())
    expect(useRun.getState().run).toBeNull()
    const before = docs().doc
    await session.tryTrials(asks)
    expect(docs().doc).toBe(before)
    expect(factoryOf(docs().doc).scenarios).toEqual([])
  })

  it('a stage the person changes meanwhile is theirs: the rest is not tried, and what passed is still taken out', async () => {
    session.tryChanges(agents(3))
    const mine = staged() as ID
    session.putOnStage(null)
    settle()
    const trials = session.tryTrials([asks[1], asks[2]])
    // The first trial is on the stage; before its run stands the person puts their own what-if there.
    expect(stagedName()).toBe('Trial: Reviewer 2 at once')
    session.putOnStage(mine)
    await over(trials)
    expect(staged()).toBe(mine)
    expect(names()).toEqual(['Coding agent: 3 at once'])
  })

  it('another scenario taken in hand meanwhile: the trial leaves the one it was made in all the same, and nothing named "Trial" stays in the file', async () => {
    const monday = hand().id
    const tuesday = docs().addScenario(stream('Tuesday'))
    useUI.getState().setScenario(monday)
    settle()
    /** Every scenario of the file with the names of its what-ifs. */
    const kept = () => factoryOf(docs().doc).scenarios.map((one) => [one.name, whatIfsOf(one).map((whatIf) => whatIf.name)])
    /** Lets the clock run until the trial that is to leave again is on the stage. */
    const untilTrial = async (): Promise<void> => {
      for (let turn = 0; turn < 400 && stagedName() !== 'Trial: Reviewer 2 at once'; turn++) await vi.advanceTimersByTimeAsync(50)
      expect(stagedName()).toBe('Trial: Reviewer 2 at once')
    }
    const before = docs().doc
    const stepsBefore = steps()
    expect(kept()).toEqual([['Monday', []], ['Tuesday', []]])

    // Trials that all leave: the first is on the stage, and before its run stands the person takes the other scenario in hand.
    const trials = session.tryTrials([asks[1], asks[2]])
    await untilTrial()
    useUI.getState().setScenario(tuesday)
    await over(trials)
    settle()
    expect(hand().name).toBe('Tuesday')
    expect(kept()).toEqual([['Monday', []], ['Tuesday', []]])
    // Nothing is left of them: the document is the one it was, and there is no undo step.
    expect(docs().doc).toBe(before)
    expect(steps()).toBe(stepsBefore)
    expect(docs().inGesture()).toBe(false)
    expect(said()).toEqual([])

    // After a trial that stays: the one step holds what stayed and nothing named "Trial", and one undo takes it back.
    useUI.getState().setScenario(monday)
    settle()
    const again = session.tryTrials(asks)
    await untilTrial()
    useUI.getState().setScenario(tuesday)
    await over(again)
    settle()
    expect(hand().name).toBe('Tuesday')
    expect(kept()).toEqual([['Monday', ['Open when work is waiting']], ['Tuesday', []]])
    expect(steps()).toBe(stepsBefore + 1)
    docs().undo()
    expect(docs().doc).toBe(before)
  })

  describe('what the person does to the file while a trial is on the stage', () => {
    /** Every scenario of the file with the names of its what-ifs. */
    const kept = () => factoryOf(docs().doc).scenarios.map((one) => [one.name, whatIfsOf(one).map((whatIf) => whatIf.name)])
    /** What is named "Trial" in the file as it is written. */
    const inFile = () => serializeDocument(docs().doc).match(/Trial: [^"\\]*/g) ?? []
    /** Lets the clock run until the trial that is to leave again is on the stage. */
    const untilTrial = async (): Promise<void> => {
      for (let turn = 0; turn < 400 && stagedName() !== 'Trial: Reviewer 2 at once'; turn++) await vi.advanceTimersByTimeAsync(50)
      expect(stagedName()).toBe('Trial: Reviewer 2 at once')
    }
    /** A step of the person's own, begun and closed (a held arrow key or a slider let go): the store has one open step, and this closes it. */
    const rename = (label: string): void => {
      docs().begin()
      docs().updateNode('merge', { label })
      docs().commit()
    }

    it('a copy of the scenario carries the trial with its id ("Duplicate the scenario"): the trial leaves the copy and the scenario it was made in', async () => {
      const before = docs().doc
      const stepsBefore = steps()
      const trials = session.tryTrials(asks)
      await untilTrial()
      // What the command does: the store's copy, taken in hand.
      pickScenario(docs().duplicateScenario(hand().id) as ID)
      expect(kept()).toEqual([['Monday', ['Open when work is waiting', 'Trial: Reviewer 2 at once']], ['Monday copy', ['Open when work is waiting', 'Trial: Reviewer 2 at once']]])
      await over(trials)
      settle()
      expect(hand().name).toBe('Monday copy')
      expect(kept()).toEqual([['Monday', ['Open when work is waiting']], ['Monday copy', ['Open when work is waiting']]])
      expect(inFile()).toEqual([])
      expect(said()).toEqual([])
      // One undo step in all, the copy with it.
      expect(docs().inGesture()).toBe(false)
      expect(steps()).toBe(stepsBefore + 1)
      docs().undo()
      expect(docs().doc).toBe(before)
    })

    it('a new scenario made from the one in hand carries it too (a new scenario for a working day): nothing named "Trial" stays in either', async () => {
      const stepsBefore = steps()
      const trials = session.tryTrials([asks[1], asks[2]])
      await untilTrial()
      const { id: _id, ...source } = hand()
      pickScenario(docs().addScenario({ ...source, name: 'Monday, a working day' }, 1))
      await over(trials)
      settle()
      expect(hand().name).toBe('Monday, a working day')
      expect(kept()).toEqual([['Monday', []], ['Monday, a working day', []]])
      expect(inFile()).toEqual([])
      expect(steps()).toBe(stepsBefore + 1)
    })

    it('a step of their own closed meanwhile closes the one step of "Prove it" with the trial in the file: it is one undo step in all the same, and no undo brings a trial back', async () => {
      const before = docs().doc
      const stepsBefore = steps()
      const trials = session.tryTrials(asks)
      await untilTrial()
      rename('Merge queue')
      // The step is in the history now, and the trial in the scenario: the rest is tried all the same.
      expect(docs().inGesture()).toBe(false)
      expect(steps()).toBe(stepsBefore + 1)
      expect(names()).toEqual(['Open when work is waiting', 'Trial: Reviewer 2 at once'])
      await over(trials)
      settle()
      expect(useRun.getState().tried.filter((row) => row.trial === true).map((row) => row.name)).toEqual(['Trial: Reviewer 2 at once', 'Trial: Coding agent 2 at once'])
      expect(names()).toEqual(['Open when work is waiting'])
      expect(docs().doc.nodes.merge.label).toBe('Merge queue')
      expect(inFile()).toEqual([])
      expect(staged()).toBeNull()
      // One step holds what stayed and what the person did; nothing is left to do again.
      expect(docs().inGesture()).toBe(false)
      expect(steps()).toBe(stepsBefore + 1)
      expect(docs().future).toEqual([])
      docs().undo()
      expect(docs().doc).toBe(before)
      docs().redo()
      expect(names()).toEqual(['Open when work is waiting'])
      expect(docs().doc.nodes.merge.label).toBe('Merge queue')
      expect(inFile()).toEqual([])
    })

    it('with trials that all leave again, the one step is the person\'s own; where they changed nothing, there is none', async () => {
      const before = docs().doc
      const stepsBefore = steps()
      const trials = session.tryTrials([asks[1], asks[2]])
      await untilTrial()
      rename('Merge queue')
      await over(trials)
      settle()
      expect(kept()).toEqual([['Monday', []]])
      expect(docs().doc.nodes.merge.label).toBe('Merge queue')
      expect(steps()).toBe(stepsBefore + 1)
      docs().undo()
      expect(docs().doc).toBe(before)
      expect(inFile()).toEqual([])

      // A step that is closed with nothing of the person's in it: the file is as it was written, and there is no step.
      const again = session.tryTrials([asks[1], asks[2]])
      await untilTrial()
      docs().begin()
      docs().commit()
      expect(steps()).toBe(stepsBefore + 1)
      await over(again)
      settle()
      expect(docs().doc).toEqual(before)
      expect(steps()).toBe(stepsBefore)
      expect(docs().future).toEqual([])
      expect(docs().inGesture()).toBe(false)
    })

    it('an undo after such a step takes the trial out of the file and ends "Prove it": no redo brings the trial back', async () => {
      const before = docs().doc
      const stepsBefore = steps()
      const trials = session.tryTrials(asks)
      await untilTrial()
      rename('Merge queue')
      docs().undo()
      expect(docs().doc).toBe(before)
      await over(trials)
      settle()
      expect(staged()).toBeNull()
      expect(kept()).toEqual([['Monday', []]])
      expect(steps()).toBe(stepsBefore)
      expect(docs().future).toEqual([])
      docs().redo()
      expect(docs().doc).toBe(before)
      expect(inFile()).toEqual([])
      // And it can be asked again.
      await over(session.tryTrials(asks))
      expect(names()).toEqual(['Open when work is waiting'])
      expect(steps()).toBe(stepsBefore + 1)
    })
  })
})

describe('Shift+Y goes where it went, while the things to try go to the bottleneck (T4.4; check 12 of T12)', () => {
  it('on "Review becomes the bottleneck" with "Reviewer agents take the routine ones": the card\'s buttons are for Reviewers, and "Go to where work waits most" selects Coding agents', () => {
    const doc = loadSample('review-bottleneck')
    expect(doc).not.toBeNull()
    if (!doc) return
    useUI.setState({ factoryView: 'build' })
    docs().setDocument(doc)
    useSimulate.setState(initialSimulate())
    const week = scenariosOf(doc).find((one) => one.name === 'One pull request in a busy week')
    expect(week).toBeTruthy()
    if (!week) return
    pickScenario(week.id)
    useUI.getState().setFactoryView('simulate')
    useRun.getState().wantPart('load')
    useRun.getState().ensure()
    settle()
    session.putOnStage((week.whatIfs ?? []).find((one) => one.name === 'Reviewer agents take the routine ones')?.id ?? null)
    // The run with it, whole: a week's record is worked out a slice at a time.
    for (let turn = 0; turn < 400 && (useRun.getState().status !== 'ready' || useRun.getState().run?.whatIf?.name !== 'Reviewer agents take the routine ones'); turn++) vi.advanceTimersByTime(50)
    const { run } = useRun.getState()
    const reader = runReader()
    expect(run?.whatIf?.name).toBe('Reviewer agents take the routine ones')
    if (!run || !reader) return
    const graph = factoryGraph()
    const label = (nodeId: ID | undefined) => (nodeId === undefined ? null : docs().doc.nodes[nodeId]?.label)

    const card = scorecard({ run, graph, scenario: hand(), whatIf: session.onStage(), compared: null, problems: [], reader, doc: docs().doc })
    expect(card.tries.map((one) => [one.label, label('node' in one.changes[0].target ? one.changes[0].target.node : undefined)])).toEqual([['Try: works all hours', 'Reviewers'], ['Try: one more at once', 'Reviewers']])
    expect(card.tries[0].above).toBe('What gets done is set at Reviewers.')
    expect(card.rows.find((row) => row.id === 'waitsMost')?.value).toBe('Coding agents')

    session.goToWaitsMost()
    settle()
    expect(useUI.getState().selection.nodeIds.map(label)).toEqual(['Coding agents'])

    // Check 9 of T12: a Try that stands alone and asks for what the example's own "Two agents at once" holds
    // puts that what-if on the stage as it is, and writes nothing.
    const agents = Object.values(docs().doc.nodes).find((node) => node.label === 'Coding agents')
    const before = docs().doc
    session.tryChanges([{ target: { node: agents?.id ?? '' }, set: { workers: 2 } }], { name: 'Start no more than it finishes', play: 'startLess', alone: true })
    expect(stagedName()).toBe('Two agents at once')
    expect(compared()).toBe('noWhatIf')
    expect(docs().doc).toBe(before)
    expect(names()).not.toContain('Start no more than it finishes')
    // And a click on the row: the shape the row names.
    useUI.getState().select({ nodeIds: [] })
    const row = card.rows.find((one) => one.id === 'waitsMost')
    expect(session.selectStation(row?.toChange ?? '')).toBe(true)
    settle()
    expect(useUI.getState().selection.nodeIds.map(label)).toEqual(['Coding agents'])
  })
})
