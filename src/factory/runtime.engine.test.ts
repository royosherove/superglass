import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument, FactoryRun } from '../model/types'
import { docOf } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { Finding } from './advice/types'
import * as engine from './engine'
import { lineWithReviewer } from './engine/testcases'
import { DAY, factoryDoc, scenario } from './engine/testkit'
import { BEAT_REST, BEAT_SECONDS, factoryGraph, playhead, REDO_DELAY, registerAdvice, runBeats, runReader, useRun } from './runStore'
import { advancePlayback, connectorLook, playbackIsAnimating, stagePicture, stationLook } from './stage'
import { runHeadline, workName } from './words'
import { BACKGROUNDS } from '../model/defaults'
import { dimLevel } from './dim'
/** What steps back keeps of its opacity on these tests' drawings, which have a new document's background: its level (dim.ts), where it was a fixed quarter before. */
const STEPPED_BACK = dimLevel(BACKGROUNDS[0].color)

/**
 * The runtime on the engine itself (the other tests of this folder use a stand-in for it): a small line whose
 * run can be checked by hand. Trigger → Agent → CI → Review, each visit exactly as long as it is set.
 */
function line(): ArchDocument {
  const doc = docOf(
    [
      { id: 'a', x: 0, label: 'Trigger' },
      { id: 'b', x: 240, label: 'Agent' },
      { id: 'c', x: 480, label: 'CI' },
      { id: 'd', x: 720, label: 'Review' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
      { id: 'cd', source: 'c', target: 'd' },
    ],
  )
  doc.nodes.a.factory = { role: 'source', every: 600, varies: 0 }
  doc.nodes.b.factory = { role: 'work', takes: 100, varies: 0, workers: 1 }
  doc.nodes.c.factory = { role: 'work', takes: 200, varies: 0 }
  doc.nodes.d.factory = { role: 'work', takes: 300, varies: 0 }
  // One piece of work from the trigger, so that a run can be checked by hand: with no scenario of its own the
  // line would play the built-in working day, a stream for eight hours.
  doc.factory = { scenarios: [{ id: 's_one', name: 'One piece of work', about: '', load: 'one', starts: [], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } }], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

const FRAME = 1 / 60
const run = () => useRun.getState()

/** The moment after the last change of a what-if, a part or what was sent, when the run is worked out again (5.5). */
function moment(): void {
  vi.advanceTimersByTime(REDO_DELAY)
}

beforeEach(() => {
  vi.useFakeTimers()
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], lens: { build: 'setup', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' } })
  useDoc.getState().setDocument(line())
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
  // No view has said what it plays.
  useRun.getState().wantPart('keep')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the runtime on the real engine', () => {
  it('works one piece of work out on Play, and says what it came to', () => {
    expect(run().status).toBe('none')
    run().play()
    expect(useUI.getState().toasts).toEqual([])
    expect(run().status).toBe('ready')
    expect(run().run?.stopped).toBe('finished')
    expect(run().run?.ended).toBe(600)
    expect(run().run?.totals.done).toBe(1)
    expect(run().beats).toBe(3)
    expect(runHeadline(run().run!, factoryGraph())).toBe('Done in 10 min')
  })

  it('steps land on the hops of the work, and the picture shows where it is', () => {
    const at: number[] = []
    for (let i = 0; i < 3; i++) {
      run().stepForward()
      for (let frame = 0; frame < Math.round(BEAT_SECONDS / FRAME) + 2; frame++) advancePlayback(FRAME, true)
      at.push(playhead().time)
      expect(playhead().cursor).toMatchObject({ at: 'beat', progress: 1 })
    }
    expect(at).toEqual([0, 100, 300])
    expect(runReader()?.beats().map((beat) => beat.edges)).toEqual([['ab'], ['bc'], ['cd']])
    expect([...(stagePicture()?.stations.keys() ?? [])].sort()).toEqual(['a', 'b', 'c', 'd'])
    expect(stationLook('d').now?.working).toBe(1)
    expect(connectorLook('cd').now?.passed).toBe(1)
    expect(connectorLook('cd').role).toBe('flow')
    // The beat in hand is lit: the hop from CI to Review.
    expect(stationLook('a').emphasis).toBe(STEPPED_BACK)
    expect(stationLook('d').emphasis).toBe(1)
  })

  it('an edit of a run property redoes the run with the playhead kept; a move redoes nothing', () => {
    run().setMotion('time')
    run().seek(150)
    const first = run().run
    useDoc.getState().updateNode('b', { position: { x: 300, z: 50 } })
    useDoc.getState().updateNode('b', { label: 'Coding agent' })
    expect(run().status).toBe('ready')
    vi.advanceTimersByTime(1000)
    expect(run().run).toBe(first)
    useDoc.getState().updateNode('c', { factory: { takes: 50 } })
    expect(run().status).toBe('old')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().run).not.toBe(first)
    expect(run().run?.ended).toBe(450)
    expect(playhead().time).toBe(150)
  })

  it('compares with the factory as drawn on the same seed, and keeps a run', () => {
    const id = useDoc.getState().addScenario({ name: 'Slow review', changes: [{ target: { node: 'd' }, set: { takes: 900 } }] })
    useUI.getState().setScenario(id)
    run().play()
    expect(run().run?.scenario.id).toBe(id)
    expect(run().run?.ended).toBe(1200)
    run().compare('asDrawn')
    expect(run().comparing?.run?.ended).toBe(600)
    expect(run().comparing?.run?.seed).toBe(run().run?.seed)
    run().keep('With a slow review')
    expect(useDoc.getState().doc.factory?.kept.map((kept) => kept.name)).toEqual(['With a slow review'])
  })

  /** Frames as the scene draws them, until the beat in hand has glided in: what pulsed and glowed in each. */
  function glideIn(nodes: readonly string[], edge: string): Array<{ progress: number; pulse: number[]; glow: number }> {
    const seen: Array<{ progress: number; pulse: number[]; glow: number }> = []
    for (let i = 0; i < 200; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
      const { cursor } = playhead()
      const progress = cursor.at === 'beat' ? cursor.progress : 1
      seen.push({ progress, pulse: nodes.map((id) => stationLook(id).pulse), glow: connectorLook(edge).glow })
      if (progress >= 1) break
    }
    return seen
  }

  it('a step pulses the shape the work leaves, then the shape it reaches, and the connector settles afterwards', () => {
    run().stepForward()
    const first = glideIn(['a', 'b'], 'ab')
    expect(first[0].pulse).toEqual([1, 0])
    expect(first[first.length - 1].pulse[1]).toBe(1)
    for (let i = 0; i < 90; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
    }
    run().stepForward()
    const second = glideIn(['b', 'c'], 'bc')
    expect(second[0].pulse).toEqual([1, 0])
    expect(second.slice(0, -1).every((frame) => frame.glow === 1 && frame.pulse[1] === 0)).toBe(true)
    expect(second[second.length - 1].pulse[1]).toBe(1)
    // A fifth of a second on: the pulse and the glow are fading, neither has gone out.
    for (let i = 0; i < 12; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
    }
    expect(stationLook('c').pulse).toBeGreaterThan(0.2)
    expect(stationLook('c').pulse).toBeLessThan(0.5)
    expect(connectorLook('bc').glow).toBeGreaterThan(0.4)
    expect(connectorLook('bc').glow).toBeLessThan(1)
  })

  it('a slideshow pulses each shape as the work is drawn arriving there, the first beat too', () => {
    run().play()
    const first = glideIn(['a', 'b'], 'ab')
    expect(first[0].pulse).toEqual([1, 0])
    expect(first[first.length - 1].pulse[1]).toBe(1)
    for (let i = 0; i < Math.round(BEAT_REST / FRAME) - 1; i++) {
      advancePlayback(FRAME, true)
      stagePicture()
    }
    const second = glideIn(['b', 'c', 'd'], 'bc')
    expect(run().beat).toBe(1)
    expect(second[0].pulse).toEqual([1, 0, 0])
    expect(second[second.length - 1].pulse).toEqual([0, 1, 0])
  })

  it('a change the engine cannot take is not left in hand, and with less motion nothing goes on playing in time', () => {
    run().setMotion('time')
    run().seek(120)
    run().changeNow({ at: { node: 'd' } } as never)
    moment()
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['That change could not be made: the run cannot be worked out with it.'])
    run().rerun({ reseed: true })
    expect(run().run?.seed).toBe(2)
    run().sendOne()
    moment()
    expect(new Set(run().run?.items.map((item) => item.case)).size).toBe(2)
    expect(useUI.getState().toasts.length).toBe(1)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    run().setMotion('beats')
    run().restart()
    run().play()
    expect(run().playing).toBe(true)
    useUI.getState().setFactoryView('simulate')
    expect(run().motion).toBe('time')
    expect(run().playing).toBe(false)
    const before = playhead().time
    for (let i = 0; i < 120; i++) advancePlayback(FRAME)
    expect(playhead().time).toBe(before)
  })

  it('what shapes show is read from the run', () => {
    run().setMotion('time')
    run().seek(50)
    useUI.getState().setLens('load')
    expect(stationLook('b').badge).toEqual({ text: '100% busy', tone: 'plain', fill: 1 })
    useUI.getState().setLens('setup')
    expect(stationLook('b').badge?.text).toBe('1 at once, 1.7 min')
    expect(stationLook('a').badge?.text).toBe('starts every 10 min')
  })
})

describe('what the views asked of the runtime, on the real engine', () => {
  /** A scenario of the line with a what-if that makes the review take 15 minutes, and one that makes the agent take 10 seconds. */
  function withWhatIfs(): string {
    const id = useDoc.getState().addScenario({ name: 'A ticket' })
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = [
        { id: 'slow', name: 'A slow review', changes: [{ target: { node: 'd' }, set: { takes: 900 }, from: 100, until: 200, say: 'Review takes longer' }] },
        { id: 'fast', name: 'A fast agent', changes: [{ target: { node: 'b' }, set: { takes: 10 } }] },
      ]
    })
    useUI.getState().setScenario(id)
    return id
  }

  it('a what-if on the stage holds for the whole run and leaves no mark; "No what-if" is the run without it', () => {
    const id = withWhatIfs()
    run().setMotion('time')
    run().seek(150)
    expect(run().run?.ended).toBe(600)
    run().setWhatIf('slow')
    moment()
    expect(useUI.getState().toasts).toEqual([])
    expect(run().status).toBe('ready')
    // 100 + 200 + 900: the change holds from the start, whatever its `from` and `until` say.
    expect(run().run?.ended).toBe(1200)
    expect(run().run?.marks).toEqual([])
    expect(run().run?.asDrawn).toBe(false)
    // Asked with the what-if alone (5.3): the record names it, and its own copy of the scenario lists none of its changes.
    expect(run().run?.whatIf).toEqual({ id: 'slow', name: 'A slow review' })
    expect(run().run?.scenario.changes).toEqual([])
    expect(playhead().time).toBe(150)
    run().compare('noWhatIf')
    expect(run().comparing).toMatchObject({ what: 'noWhatIf', whatIf: null })
    expect(run().comparing?.run?.ended).toBe(600)
    expect(run().comparing?.run?.seed).toBe(run().run?.seed)
    expect(run().comparing?.summary.name).toBe('A ticket, no what-if')
    run().compare({ whatIf: 'fast' })
    expect(run().comparing).toMatchObject({ what: 'whatIf', whatIf: 'fast' })
    expect(run().comparing?.run?.ended).toBe(510)
    expect(run().comparing?.summary.name).toBe('A ticket, A fast agent')
    // Renaming the other what-if and editing it: the run on the stage is the same record, still ready.
    const record = run().run
    useDoc.getState().updateScenario(id, (draft) => {
      const other = draft.whatIfs?.find((whatIf) => whatIf.id === 'fast')
      if (other) {
        other.name = 'A very fast agent'
        other.changes = [{ target: { node: 'b' }, set: { takes: 5 } }]
      }
    })
    vi.advanceTimersByTime(REDO_DELAY * 4)
    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    // Deleting the one on the stage: the stage lets go of it and the run is worked out without it.
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = draft.whatIfs?.filter((whatIf) => whatIf.id !== 'slow')
    })
    expect(run().whatIf).toBeNull()
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().run?.ended).toBe(600)
  })

  it('a fault dropped in while watching wins over the what-if while it is in force, and both runs have the work sent by hand once', () => {
    withWhatIfs()
    run().setMotion('time')
    run().setWhatIf('slow')
    moment()
    run().seek(120)
    run().sendOne()
    moment()
    const sent = new Set(run().run?.items.map((item) => item.case)).size
    expect(sent).toBe(2)
    run().compare('noWhatIf')
    expect(new Set(run().comparing?.run?.items.map((item) => item.case)).size).toBe(2)
    run().compare('asDrawn')
    expect(new Set(run().comparing?.run?.items.map((item) => item.case)).size).toBe(2)
    expect(run().comparing?.run?.asDrawn).toBe(true)
    // The same work in both: the scenario's own piece at the start, and the one sent by hand at two minutes.
    const entered = (record: FactoryRun | null | undefined): number[] => (record?.items ?? []).filter((item) => item.parent === null).map((item) => item.born)
    expect(entered(run().run)).toEqual([0, 120])
    expect(entered(run().comparing?.run)).toEqual([0, 120])
    expect(run().comparing?.run?.ended).toBe(720)
    // Review takes 15 minutes with the what-if; from now on a fault makes it take 30 seconds.
    run().changeNow({ target: { node: 'd' }, set: { takes: 30 }, say: 'A reviewer who waves it through' })
    moment()
    expect(run().run?.marks.map((mark) => mark.say)).toEqual(['A reviewer who waves it through'])
    expect(run().run?.ended).toBeLessThan(1200)
    // The record's copy of the scenario lists what was dropped in by hand, and not the what-if's change.
    expect(run().run?.scenario.changes.map((change) => change.say)).toEqual(['A reviewer who waves it through'])
    expect(run().whatIf).toBe('slow')
    expect(useUI.getState().toasts).toEqual([])
  })

  it('the record a run is compared with follows an edit of its what-if; a run kept with a what-if on is worked out again with it', () => {
    const id = withWhatIfs()
    run().seekBeat(0)
    run().setWhatIf('slow')
    moment()
    const staged = run().run
    expect(staged?.ended).toBe(1200)
    run().compare({ whatIf: 'fast' })
    expect(run().comparing?.run?.ended).toBe(510)
    useDoc.getState().updateScenario(id, (draft) => {
      const fast = draft.whatIfs?.find((whatIf) => whatIf.id === 'fast')
      if (fast) fast.changes = [{ target: { node: 'b' }, set: { takes: 400 } }]
    })
    expect(run().comparing?.run?.ended).toBe(510)
    vi.advanceTimersByTime(REDO_DELAY)
    // 400 + 200 + 300, on the seed of the run on the stage, which is the same record and was ready all along.
    expect(run().comparing?.run?.ended).toBe(900)
    expect(run().comparing?.summary.totals.leadTime?.typical).toBe(900)
    expect(run().comparing?.run?.seed).toBe(staged?.seed)
    expect(run().run).toBe(staged)
    expect(run().status).toBe('ready')
    // Kept with the what-if on the stage: the summary says which (`RunSummary.whatIf`), so the same run is
    // worked out again and its record stands beside the run.
    run().keep('With a slow review')
    run().setWhatIf(null)
    moment()
    const kept = useDoc.getState().doc.factory?.kept ?? []
    expect(kept[0].whatIf).toEqual({ id: 'slow', name: 'A slow review' })
    run().compare(kept[0].id)
    expect(run().comparing).toMatchObject({ what: 'kept', whatIf: null })
    expect(run().comparing?.summary.totals.leadTime?.typical).toBe(1200)
    expect(run().comparing?.run?.ended).toBe(1200)
    expect(run().comparing?.run?.whatIf?.id).toBe('slow')
    // Kept as the scenario has it: the whole record is beside the run.
    run().keep('Plain')
    run().compare({ kept: useDoc.getState().doc.factory?.kept.at(-1)?.id ?? '' })
    expect(run().comparing?.what).toBe('kept')
    expect(run().comparing?.run?.ended).toBe(600)
    expect(useUI.getState().toasts).toEqual([])
  })

  it('why a change is made reaches the mark it left on the timeline, the run kept; words taken away work the run out again', () => {
    const id = useDoc.getState().addScenario({
      name: 'A slow afternoon',
      changes: [
        { target: { node: 'd' }, set: { takes: 900 }, from: 5, say: 'First words' },
        { target: { node: 'c' }, set: { takes: 400 }, from: 5, say: 'CI is slow too' },
        { target: { node: 'b' }, set: { workers: 2 }, say: 'From the start: no mark' },
      ],
    })
    useUI.getState().setScenario(id)
    run().setMotion('time')
    run().seek(50)
    expect(run().run?.ended).toBe(100 + 400 + 900)
    run().changeNow({ target: { node: 'b' }, set: { takes: 100 }, say: 'Dropped in by hand' })
    moment()
    const said = (): string[] => (run().run?.marks ?? []).filter((mark) => mark.kind === 'change').map((mark) => mark.say)
    expect(said()).toEqual(['First words', 'CI is slow too', 'Dropped in by hand'])
    const record = run().run
    const say = (index: number, words: string | undefined): void =>
      useDoc.getState().updateScenario(id, (draft) => {
        if (words === undefined) delete draft.changes[index].say
        else draft.changes[index].say = words
      })
    say(1, 'Other words')
    expect(run().status).toBe('ready')
    expect(said()).toEqual(['First words', 'Other words', 'Dropped in by hand'])
    expect(run().run?.scenario.changes[1].say).toBe('Other words')
    say(0, 'Reviewers are away')
    say(2, 'Two agents')
    expect(said()).toEqual(['Reviewers are away', 'Other words', 'Dropped in by hand'])
    vi.advanceTimersByTime(REDO_DELAY * 4)
    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    // Words taken away: the engine says such a change in words of its own, so the run is worked out again,
    // with the playhead and what was dropped in by hand kept.
    say(0, undefined)
    expect(run().status).toBe('old')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().run).not.toBe(record)
    expect(said()[0]).toContain('Review')
    expect(said().slice(1)).toEqual(['Other words', 'Dropped in by hand'])
    expect(playhead().time).toBe(50)
    expect(useUI.getState().toasts).toEqual([])
  })

  it('typing a caption of a told scenario keeps the run, and the beats say the new words', () => {
    const id = useDoc.getState().addScenario({
      name: 'A ticket',
      steps: [
        { id: 's1', hops: [{ edge: 'ab' }], say: 'The ticket arrives.' },
        { id: 's2', hops: [{ edge: 'bc' }], say: 'CI runs.', title: 'CI' },
        { id: 's3', hops: [{ edge: 'cd' }], say: 'A person reads it.' },
      ],
    })
    useUI.getState().setScenario(id)
    run().seekBeat(1)
    expect(run().beats).toBe(3)
    expect(runBeats().map((beat) => beat.say)).toEqual(['The ticket arrives.', 'CI runs.', 'A person reads it.'])
    const record = run().run
    const said = (text: string): void =>
      useDoc.getState().updateScenario(id, (draft) => {
        draft.steps[1].say = text
      })
    // Letter by letter, as a person types.
    for (const text of ['C', 'CI', 'CI r', 'CI runs the tests, and they pass.']) {
      said(text)
      expect(run().status).toBe('ready')
      expect(run().run).toBe(record)
    }
    useDoc.getState().updateScenario(id, (draft) => {
      draft.steps[1].title = 'The tests'
      draft.name = 'A ticket becomes a release'
    })
    vi.advanceTimersByTime(REDO_DELAY * 4)
    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    expect(run().beat).toBe(1)
    expect(runBeats().map((beat) => beat.say)).toEqual(['The ticket arrives.', 'CI runs the tests, and they pass.', 'A person reads it.'])
    expect(runBeats()[1].title).toBe('The tests')
    expect(runBeats()).toBe(runBeats())
    const { cursor } = playhead()
    expect(cursor.at === 'beat' && cursor.beat).toBe(runBeats()[1])
    expect(runHeadline(run().run!, factoryGraph())).toBe('Done in 10 min')
    // What a step moves is not words: another hop works the run out again.
    useDoc.getState().updateScenario(id, (draft) => {
      draft.steps = draft.steps.slice(0, 2)
    })
    expect(run().status).toBe('old')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().run).not.toBe(record)
    expect(run().beats).toBe(2)
  })

  it('a caption emptied or written folds a step into the stop before it or gives it a stop of its own: the count follows, and the playhead stays on its step (4.6, 5.6)', () => {
    const id = useDoc.getState().addScenario({
      name: 'A ticket',
      steps: [
        { id: 's1', hops: [{ edge: 'ab' }], say: 'The ticket arrives.' },
        { id: 's2', hops: [{ edge: 'bc' }], say: 'CI runs.' },
        { id: 's3', hops: [{ edge: 'cd' }], say: 'A person reads it.' },
      ],
    })
    useUI.getState().setScenario(id)
    const say = (text: string): void =>
      useDoc.getState().updateScenario(id, (draft) => {
        draft.steps[1].say = text
      })
    run().seekBeat(2)
    expect(run().beats).toBe(3)
    expect(runBeats()[2].steps).toEqual(['s3'])
    const record = run().run
    // The caption of the second step is emptied: words only, and it is told in the stop of the first.
    say('')
    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    expect(runBeats().map((beat) => beat.steps)).toEqual([['s1', 's2'], ['s3']])
    // The count is said again, and the playhead is still on the third step, one stop earlier.
    expect(run().beats).toBe(2)
    expect(run().beat).toBe(1)
    const { cursor } = playhead()
    expect(cursor.at === 'beat' && cursor.beat).toBe(runBeats()[1])
    // Written again: a stop of its own again, the playhead still on the third step.
    say('CI runs.')
    expect(run().run).toBe(record)
    expect(run().beats).toBe(3)
    expect(run().beat).toBe(2)
    expect(runBeats()[run().beat].steps).toEqual(['s3'])
    // On the step whose caption is emptied: the stop that tells it now.
    run().seekBeat(1)
    say('')
    expect(run().beats).toBe(2)
    expect(run().beat).toBe(0)
    expect(runBeats()[0].steps).toEqual(['s1', 's2'])
    // An undo is words too: three stops again, and the playhead on the stop of the first step the stop in hand told.
    useDoc.getState().undo()
    expect(run().run).toBe(record)
    expect(run().beats).toBe(3)
    expect(run().beat).toBe(0)
    expect(runBeats()[0].steps).toEqual(['s1'])
    expect(useUI.getState().toasts).toEqual([])
  })

  it('when a glow has faded the last picture says nothing glows: no residue is left standing', () => {
    // In time, the work is seen on its first connector for a moment after it sets off; then the playhead is
    // put where nothing travels, so the connector's glow fades from the last frame it carried the work.
    run().setMotion('time')
    run().play()
    for (let i = 0; i < 12; i++) {
      advancePlayback(FRAME)
      stagePicture()
      connectorLook('ab')
    }
    expect(connectorLook('ab').glow).toBe(1)
    run().pause()
    run().seek(50)
    let frames = 0
    const seen: number[] = []
    // As the scene does: a frame for as long as the run asks for one, and the looks read in each.
    do {
      advancePlayback(FRAME)
      stagePicture()
      seen.push(connectorLook('ab').glow)
      for (const id of ['a', 'b', 'c', 'd']) stationLook(id)
      frames++
    } while (playbackIsAnimating() && frames < 2000)
    expect(frames).toBeGreaterThan(30)
    expect(frames).toBeLessThan(2000)
    expect(Math.max(...seen)).toBeGreaterThan(0.5)
    // The scene rests now. What it last read is what stays on the screen: exactly nothing.
    expect(connectorLook('ab').glow).toBe(0)
    expect(['a', 'b', 'c', 'd'].map((id) => stationLook(id).pulse)).toEqual([0, 0, 0, 0])
  })

  it('what is spent in the diagram inside a shape is said at the shape (the cost overlay)', () => {
    // The agent gets a diagram inside: an inbox, and a model call that costs 25 cents a visit.
    useDoc.getState().createSubDiagram('b')
    useDoc.getState().enterDiagram('b')
    const layerId = useDoc.getState().doc.layers[0].id
    useDoc.getState().addNode({ id: 'b1', x: 0, z: 0, label: 'Inbox', layerId })
    useDoc.getState().updateNode('b1', { factory: { role: 'source', every: 600, varies: 0 } })
    useDoc.getState().addNode({ id: 'b2', x: 260, z: 0, label: 'Model call', layerId })
    useDoc.getState().updateNode('b2', { factory: { role: 'work', takes: 40, varies: 0, cost: 0.25, tokens: 2000 } })
    useDoc.getState().addEdge({ id: 'b12', source: 'b1', target: 'b2' })
    useDoc.getState().exitDiagram()
    run().setMotion('time')
    run().seek(100_000)
    const stations = run().run?.stations ?? {}
    const inside = Object.keys(stations).filter((id) => id.startsWith('b/'))
    const spentInside = inside.reduce((sum, id) => sum + stations[id].cost, 0)
    expect(spentInside).toBe(0.25)
    // Nothing is spent at the shape itself: it had no badge for what was spent inside it.
    expect(stations.b?.cost ?? 0).toBe(0)
    useUI.getState().setLens('cost')
    expect(stationLook('b').badge?.text).toBe('$0.25, 2,000 tokens')
    expect(stationLook('b').badge?.fill).toBe(1)
    expect(stationLook('c').badge).toBeNull()
  })

  it('advice gives the one list of findings, and a piece of work has one name', () => {
    run().play()
    run().pause()
    const own = run().problems
    // Until advice has registered: the engine's problems, with no fixes.
    const plain = run().advice
    expect(plain.map((one) => [one.code, one.say, one.fixes])).toEqual(own.map((problem) => [problem.code, problem.say, []]))
    const finding = (level: Finding['level'], code: Finding['code'], node: string, say: string): Finding => ({ id: `${code}:${node}`, code, level, at: { node }, all: [{ node }], title: '', say, involves: { nodes: [], edges: [] }, fixes: [], intendedAt: null })
    const forget = registerAdvice((doc, graph) => [
      finding('warning', 'releaseWithoutReview', 'c', `Nothing checks the work of ${Object.keys(doc.nodes).length} shapes`),
      finding('hint', 'storeNeverRead', 'b', `${graph.entries.length} place where work starts`),
    ])
    expect(run().advice.map((one) => one.say)).toEqual(['Nothing checks the work of 4 shapes', '1 place where work starts'])
    // The engine's own list stays beside it, as it was.
    expect(run().problems).toEqual(own)
    useUI.getState().setLens('setup')
    // What is wrong with a shape is its mark (6.3), never the tone of its line: amber while Build's dock is open.
    useUI.setState((ui) => ({ dock: { ...ui.dock, build: { ...ui.dock.build, open: true } } }))
    expect(stationLook('c').mark).toBe('warn')
    forget()
    expect(run().advice).toEqual(plain)
    expect(run().problems).toEqual(own)
    expect(workName(useDoc.getState().doc, run().run!, run().run!.items[0].case)).toBe('Task 1')
  })
})

describe('the two parts of a scenario, a tour and a step kept by its id, on the real engine (2.3, 5.3, 5.6)', () => {
  it('the lead is one piece of work, the load forty; back on the lead it is the same record on the beat it was left on', () => {
    const id = useDoc.getState().addScenario({ name: 'Forty at once', starts: [{ at: { node: 'a' }, when: 0, count: 40 }] })
    useUI.getState().setScenario(id)
    // Build opens: it plays the lead, and makes its run at the first step.
    run().wantPart('lead')
    run().stepForward()
    run().stepForward()
    expect(run().part).toBe('lead')
    const lead = run().run
    expect(lead?.part).toBe('lead')
    expect(runReader()?.cases().length).toBe(1)
    expect(runReader()?.cases()[0].lead).toBe(true)
    expect(run().beat).toBe(1)
    // Simulate opens: the load, a moment later, from its start.
    run().setPart('load')
    expect(run().status).toBe('old')
    moment()
    expect(run().run?.part).toBe('load')
    expect(runReader()?.cases().length).toBe(40)
    expect(runReader()?.cases().filter((one) => one.lead).length).toBe(1)
    expect(run().beat).toBe(-1)
    const load = run().run
    run().stepForward()
    // Back and forth costs nothing and loses no playhead.
    run().setPart('lead')
    expect(run().run).toBe(lead)
    expect(run().status).toBe('ready')
    expect(run().beat).toBe(1)
    run().setPart('load')
    expect(run().run).toBe(load)
    expect(run().beat).toBe(0)
    expect(useUI.getState().toasts).toEqual([])
  })

  it("a tour's run of the lead is empty: Story has its beats, and nothing is said", () => {
    const id = useDoc.getState().addScenario({
      name: 'The line, part by part',
      starts: [],
      steps: [
        { id: 't1', hops: [], say: 'Work starts at the trigger.', at: { node: 'a' } },
        { id: 't2', hops: [], say: 'The agent writes the change.', at: { node: 'b' } },
        { id: 't3', hops: [], say: 'Review is the last gate.', at: { node: 'd' } },
      ],
    })
    useUI.getState().setScenario(id)
    run().wantPart('lead')
    run().ensure()
    expect(run().status).toBe('ready')
    expect(run().run?.part).toBe('lead')
    expect(run().run?.items).toEqual([])
    expect(runBeats().map((beat) => beat.say)).toEqual(['Work starts at the trigger.', 'The agent writes the change.', 'Review is the last gate.'])
    expect(run().beats).toBe(3)
    // A tour has no load: asking for it leaves the lead.
    run().setPart('load')
    expect(run().part).toBe('lead')
    run().stepForward()
    expect(run().beat).toBe(0)
    expect(useUI.getState().toasts).toEqual([])
  })

  it('a run worked out again keeps the playhead on the step it was on, wherever that step now is; when the step is gone, on the beat before', () => {
    const id = useDoc.getState().addScenario({
      name: 'A ticket, told',
      steps: [
        { id: 's1', hops: [{ edge: 'ab' }], say: 'The ticket arrives.' },
        { id: 's2', hops: [{ edge: 'bc' }], say: 'The agent hands its change to CI.' },
        { id: 's3', hops: [{ edge: 'cd' }], say: 'CI hands it to review.' },
      ],
    })
    useUI.getState().setScenario(id)
    run().wantPart('lead')
    run().seekBeat(1)
    expect(runBeats()[run().beat].steps).toContain('s2')
    // The agent's `set_scenario`, an undo, another tab: a step is inserted before the one on the stage.
    useDoc.getState().updateScenario(id, (draft) => {
      draft.steps.splice(1, 0, { id: 's0', hops: [], say: 'Nothing moves while the agent thinks.', at: { node: 'b' } })
    })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(runBeats().length).toBe(4)
    expect(run().beat).toBe(2)
    expect(runBeats()[run().beat].steps).toContain('s2')
    // The step on the stage is removed: the beat before it.
    useDoc.getState().updateScenario(id, (draft) => {
      draft.steps = draft.steps.filter((step) => step.id !== 's2')
    })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().beat).toBe(1)
    expect(runBeats()[run().beat].steps).toContain('s0')
  })
})

describe('a what-if is asked of the engine by its id alone (5.3), on the real engine', () => {
  it('the engine gives the same record with the what-if alone as with its changes laid over as well: a week of "a line with a reviewer", both parts', () => {
    const spec = lineWithReviewer()
    const graph = engine.readFactory(factoryDoc(spec.shapes, spec.connectors, spec.inner))
    const week = scenario({
      load: 'stream',
      clock: { lasts: 5 * DAY },
      changes: [{ target: { node: 'agent' }, set: { workers: 2 } }],
      whatIfs: [
        { id: 'second', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 }, from: 3600, until: 7200, say: 'One more reviewer' }] },
        { id: 'faster', name: 'A faster agent', changes: [{ target: { node: 'agent' }, set: { takes: 60 } }] },
      ],
    })
    const differs: string[] = []
    for (const part of ['lead', 'load'] as const) {
      for (const whatIf of week.whatIfs ?? []) {
        // As the store laid them over until now: each for the whole run, without its `from` and `until`.
        const laid = whatIf.changes.map(({ from: _from, until: _until, ...change }) => change)
        const alone = engine.simulate(graph, week, { part, whatIf: whatIf.id })
        const both = engine.simulate(graph, week, { part, whatIf: whatIf.id, extra: { changes: laid } })
        const without = engine.simulate(graph, week, { part })
        expect(alone.whatIf).toEqual({ id: whatIf.id, name: whatIf.name })
        // Every piece of work, every visit and hop, every mark, the totals and each shape's: the same record.
        expect(alone.items).toEqual(both.items)
        expect(alone.spans).toEqual(both.spans)
        expect(alone.marks).toEqual(both.marks)
        expect(alone.totals).toEqual(both.totals)
        expect(alone.stations).toEqual(both.stations)
        expect(alone.checks).toEqual(both.checks)
        expect(alone.ended).toBe(both.ended)
        expect(alone.stopped).toBe(both.stopped)
        // Its own copy of the scenario lists the scenario's changes alone; laid over, the what-if's were in it too.
        expect(alone.scenario.changes).toEqual(week.changes)
        expect(both.scenario.changes.length).toBe(week.changes.length + laid.length)
        if (JSON.stringify(alone.totals) !== JSON.stringify(without.totals)) differs.push(`${part}/${whatIf.id}`)
      }
    }
    // And the what-if is in the run: a faster agent shortens the lead, and either changes a week of the load. (One
    // piece of work never waits for the reviewer, so a second reviewer is nothing to the lead.)
    expect(differs).toEqual(['lead/faster', 'load/second', 'load/faster'])
  })
})

describe('a what-if renamed, and a duplicate of the scenario in hand, on the real engine (4.8, 5.3)', () => {
  /** Forty tickets at once on the line, with a what-if that makes the review slow and one that makes the agent fast. */
  function forty(): string {
    const id = useDoc.getState().addScenario({
      name: 'Forty at once',
      starts: [{ at: { node: 'a' }, when: 0, count: 40 }],
      whatIfs: [
        { id: 'slow', name: 'A slow review', changes: [{ target: { node: 'd' }, set: { takes: 900 } }] },
        { id: 'fast', name: 'A fast agent', changes: [{ target: { node: 'b' }, set: { takes: 10 } }] },
      ],
    })
    useUI.getState().setScenario(id)
    // Everything the scenario sends, whichever part a test before this one left on the stage.
    run().setPart('load')
    return id
  }

  it('a what-if renamed while it is on the stage or beside the run: both records name it as it is called now, and so does a run kept afterwards', () => {
    const id = forty()
    run().play()
    run().pause()
    run().setWhatIf('slow')
    moment()
    const record = run().run
    expect(record?.whatIf).toEqual({ id: 'slow', name: 'A slow review' })
    run().compare({ whatIf: 'fast' })
    const beside = run().comparing?.run
    expect(beside?.whatIf).toEqual({ id: 'fast', name: 'A fast agent' })
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs![0].name = 'Review takes a quarter of an hour'
      draft.whatIfs![1].name = 'An agent in a hurry'
    })
    vi.advanceTimersByTime(1000)
    // A name makes no run old (4.8): the same two records, each naming its what-if as it is called now.
    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    expect(run().comparing?.run).toBe(beside)
    expect(run().run?.whatIf).toEqual({ id: 'slow', name: 'Review takes a quarter of an hour' })
    expect(run().comparing?.name).toBe('An agent in a hurry')
    expect(run().comparing?.run?.whatIf).toEqual({ id: 'fast', name: 'An agent in a hurry' })
    expect(run().comparing?.summary.whatIf).toEqual({ id: 'fast', name: 'An agent in a hurry' })
    run().keep('Kept after the rename')
    expect(useDoc.getState().doc.factory?.kept.at(-1)?.whatIf).toEqual({ id: 'slow', name: 'Review takes a quarter of an hour' })
    // The record beside a run that is old answers to the name too, before it is worked out again with the run.
    useDoc.getState().updateNode('c', { factory: { takes: 150 } })
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs![1].name = 'A fast agent again'
    })
    expect(run().status).toBe('old')
    expect(run().comparing?.run?.whatIf).toEqual({ id: 'fast', name: 'A fast agent again' })
    expect(run().comparing?.summary.whatIf).toEqual({ id: 'fast', name: 'A fast agent again' })
    moment()
    expect(run().status).toBe('ready')
    expect(run().comparing?.run?.whatIf).toEqual({ id: 'fast', name: 'A fast agent again' })
  })

  it('a duplicate of the scenario in hand is another scenario: what was sent stays behind with the one before, and comparing turned off is forgotten', () => {
    const id = forty()
    run().play()
    run().pause()
    run().setWhatIf('slow')
    moment()
    expect(run().comparing?.what).toBe('noWhatIf')
    // Turned off by the person: remembered while this scenario is in hand.
    run().compare(null)
    run().setWhatIf(null)
    moment()
    run().setWhatIf('fast')
    moment()
    expect(run().comparing).toBeNull()
    run().setWhatIf(null)
    moment()
    run().sendOne()
    moment()
    expect(runReader()?.cases().length).toBe(41)
    // "Duplicate" in the picker: the same scenario under another id and name, taken in hand.
    const { id: _id, ...rest } = structuredClone(useDoc.getState().doc.factory!.scenarios.find((one) => one.id === id)!)
    const copy = useDoc.getState().addScenario({ ...rest, name: 'Forty at once, a copy' })
    useUI.getState().setScenario(copy)
    moment()
    expect(run().status).toBe('ready')
    expect(run().run?.scenario.id).toBe(copy)
    expect(runReader()?.cases().length).toBe(40)
    expect(run().beat).toBe(-1)
    // Back on the first one: a what-if is set beside "No what-if" unasked again.
    useUI.getState().setScenario(id)
    moment()
    expect(runReader()?.cases().length).toBe(40)
    run().setWhatIf('slow')
    moment()
    expect(run().comparing?.what).toBe('noWhatIf')
    expect(useUI.getState().toasts).toEqual([])
  })
})
