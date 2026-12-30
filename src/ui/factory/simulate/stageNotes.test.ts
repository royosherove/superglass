import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { playhead, REDO_DELAY, runReader, useRun } from '../../../factory'
import type { Callout } from '../../../factory'
import { DAY, HOUR } from '../../../factory/engine/testkit'
import { findingsOf } from '../../../factory/findings'
import { hold, LATER, TODAY, twoPhases } from '../../../factory/runStore.phasesTestkit'
import { advancePlayback } from '../../../factory/stage'
import type { ID, Scenario, ScenarioChange } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { stageOfRun } from '../stageOfRun'
import { enter, leave } from './enter'
import { lineWithReviewer } from './model/fixtures'
import { startStageNotes } from './stageNotes'
import { initialSimulate, useSimulate } from './store'

/**
 * The plates and the caption this view sets on the stage (docs/design/ai-factory-spec.md, 10.6 "On the stage",
 * 10.9 and 2.3), on the real stores and the real engine: when the plates are looked at, that the stage is told
 * only of a list that has changed, what an export gets, and that stopping, and leaving the view, take all of it
 * off. What the plates say is `model/plates.test.ts`; how they look is checked in the running app.
 */

// The findings about a run are the module's that Simulate shares with Observe: it runs as it is, and is watched.
vi.mock('../../../factory/findings', async (original) => {
  const actual = await original<typeof import('../../../factory/findings')>()
  return { ...actual, findingsOf: vi.fn(actual.findingsOf) }
})

const initialRun = useRun.getState()
const WEEK: Partial<Omit<Scenario, 'id'>> = { name: 'A working week', load: 'stream', clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 7 } }
const SECOND_REVIEWER: ScenarioChange = { target: { node: 'reviewer' }, set: { workers: 2 } }
/** Tuesday at 03:00 and Thursday at 03:00: the reviewer is at home and the line only grows. */
const TUESDAY_NIGHT = DAY + 18 * HOUR
const THURSDAY_NIGHT = 3 * DAY + 18 * HOUR

let stopSync: () => void
let stop: (() => void) | null = null

const plates = (): readonly Callout[] => useRun.getState().callouts
/** The plates the stage has of this view: the store says whose a plate is, and this view's are named after it. */
const own = (): readonly Callout[] => plates().filter((plate) => (plate as { owner?: string }).owner === 'simulate' || plate.id.startsWith('simulate.'))
const waitsMost = (): Callout | undefined => plates().find((plate) => plate.id === 'simulate.waitsMost')
/** The line at the reviewer at the playhead, as the record has it. */
const lineNow = (): number => runReader()!.frameAt(playhead().cursor, { scope: '' }).stations.get('reviewer')?.waiting ?? 0

/** Goes on until the run on the stage is whole (a long one is worked out a slice at a time). */
function settle(): void {
  for (let i = 0; i < 400 && useRun.getState().status !== 'ready'; i++) vi.advanceTimersByTime(REDO_DELAY + 50)
  expect(useRun.getState().status).toBe('ready')
}

/** Puts the small factory on the stage with a week of its own in hand and a run of it worked out. */
function stage(scenario: Partial<Omit<Scenario, 'id'>> = {}): ID {
  useDoc.getState().setDocument(lineWithReviewer())
  const id = useDoc.getState().addScenario({ ...WEEK, ...scenario })
  useUI.getState().setScenario(id)
  useRun.getState().setMotion('time')
  useRun.getState().rerun()
  settle()
  return id
}

/**
 * How often the stage was told a new list of plates since this was called. Each list is counted once: a list
 * that is set while the store tells of another change is told of twice by the store.
 */
function tellings(): () => number {
  const lists = new Set<readonly Callout[]>()
  const off = useRun.subscribe((state, before) => {
    if (state.callouts !== before.callouts) lists.add(state.callouts)
  })
  return () => {
    off()
    return lists.size
  }
}

beforeAll(() => {
  stopSync = startStoreSync()
})

afterAll(() => {
  stopSync()
})

beforeEach(() => {
  vi.useFakeTimers()
  // The signs of what work waits for are turned off: "Waits most" then stands as it did, and these tests follow
  // it. The last block turns them on.
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: null, exporting: false, selection: { nodeIds: [], edgeIds: [] }, toasts: [], waits: false })
  useRun.setState(initialRun, true)
  useSimulate.setState(initialSimulate())
  vi.mocked(findingsOf).mockClear()
})

afterEach(() => {
  stop?.()
  stop = null
  leave()
  useUI.setState({ exporting: false })
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the plates on the stage', () => {
  it('are set when it starts, for the playhead as it stands', () => {
    stage()
    useRun.getState().seek(TUESDAY_NIGHT)
    expect(plates()).toEqual([])
    stop = startStageNotes()
    expect(lineNow()).toBeGreaterThan(3)
    expect(waitsMost()).toMatchObject({ at: { node: 'reviewer' }, title: 'Waits most', tone: 'warn' })
    expect(waitsMost()?.text).toBe(`${lineNow()} waiting now. ${useRun.getState().run!.stations.reviewer.longestLine} by Saturday.`)
    expect(plates().every((plate) => plate.id.startsWith('simulate.'))).toBe(true)
  })

  it('has none before anything has waited, and none with no run', () => {
    stop = startStageNotes()
    expect(plates()).toEqual([])
    stage()
    vi.advanceTimersByTime(1)
    // Monday at 09:00: nothing has arrived yet.
    expect(plates()).toEqual([])
  })

  it('tells the stage only when the list has changed', () => {
    stage()
    useRun.getState().seek(TUESDAY_NIGHT)
    stop = startStageNotes()
    const told = tellings()
    // The look that follows a change of the stores, and looks at the same moment: the same list, said once.
    vi.advanceTimersByTime(600)
    useRun.getState().seek(TUESDAY_NIGHT + 1)
    vi.advanceTimersByTime(600)
    useRun.getState().seek(TUESDAY_NIGHT)
    vi.advanceTimersByTime(600)
    expect(told()).toBe(0)
  })

  it('are looked at again at most twice a second while the playhead moves', () => {
    stage()
    useRun.getState().seek(TUESDAY_NIGHT)
    stop = startStageNotes()
    vi.advanceTimersByTime(600)
    const before = waitsMost()?.text
    const told = tellings()
    // The first move after a rest is looked at straight away …
    useRun.getState().seek(THURSDAY_NIGHT)
    const thursday = `${lineNow()} waiting now.`
    expect(waitsMost()?.text.startsWith(thursday)).toBe(true)
    expect(waitsMost()?.text).not.toBe(before)
    // … the next ones not before half a second has gone by, however many there are.
    for (let i = 1; i <= 4; i++) {
      vi.advanceTimersByTime(100)
      useRun.getState().seek(THURSDAY_NIGHT + i * 4 * HOUR)
    }
    expect(waitsMost()?.text.startsWith(thursday)).toBe(true)
    vi.advanceTimersByTime(99)
    expect(waitsMost()?.text.startsWith(thursday)).toBe(true)
    vi.advanceTimersByTime(1)
    expect(waitsMost()?.text.startsWith(`${lineNow()} waiting now.`)).toBe(true)
    expect(waitsMost()?.text.startsWith(thursday)).toBe(false)
    expect(told()).toBe(2)
  })

  it('follow the what-if on the stage and the run it is compared with', () => {
    const id = stage()
    stop = startStageNotes()
    useDoc.getState().updateScenario(id, { whatIfs: [{ id: 'w1', name: 'A second reviewer', changes: [SECOND_REVIEWER] }] })
    useRun.getState().setWhatIf('w1')
    settle()
    vi.advanceTimersByTime(1)
    // On the shape the what-if changes, with the change in words (the words are `model/plates.ts`'s).
    const whatIf = plates().find((plate) => plate.id === 'simulate.whatIf.reviewer')
    expect(whatIf).toMatchObject({ at: { node: 'reviewer' } })
    expect(`${whatIf?.title ?? ''} ${whatIf?.text ?? ''}`).toContain('2 at once (drawn: 1)')
    useRun.getState().seek(THURSDAY_NIGHT)
    vi.advanceTimersByTime(600)
    // Compared with "No what-if" (the runtime does that when a what-if comes onto the stage): "was" beside each number.
    if (useRun.getState().comparing) expect(waitsMost()?.text).toMatch(/^[\d,]+ waiting now, was [\d,]+\. [\d,]+ by Saturday, was [\d,]+\.$/)
    useRun.getState().compare(null)
    vi.advanceTimersByTime(1)
    expect(waitsMost()?.text).toMatch(/^[\d,]+ waiting now\. [\d,]+ by Saturday\.$/)
    useRun.getState().setWhatIf(null)
    settle()
    vi.advanceTimersByTime(1)
    expect(plates().some((plate) => plate.id.startsWith('simulate.whatIf.'))).toBe(false)
  })

  it('are three at most, and all this view\'s', () => {
    const id = stage()
    useDoc.getState().updateScenario(id, { whatIfs: [{ id: 'w1', name: 'A second reviewer', changes: [SECOND_REVIEWER] }] })
    useRun.getState().setWhatIf('w1')
    settle()
    useRun.getState().seek(THURSDAY_NIGHT)
    stop = startStageNotes()
    vi.advanceTimersByTime(1)
    expect(plates().length).toBeGreaterThan(0)
    expect(plates().length).toBeLessThanOrEqual(3)
    expect(own()).toEqual(plates())
  })

  it('are handed the findings of the run, asked for once for a record and not at every look', () => {
    stage()
    useRun.getState().seek(TUESDAY_NIGHT)
    stop = startStageNotes()
    vi.advanceTimersByTime(1)
    const asked = vi.mocked(findingsOf).mock.calls
    expect(asked).toHaveLength(1)
    expect(asked[0][0]).toBe(useRun.getState().run)
    expect(asked[0][2]).toBe(runReader())
    // The playhead moves, and the plates are looked at again: the findings are the same record's.
    useRun.getState().seek(THURSDAY_NIGHT)
    vi.advanceTimersByTime(600)
    useRun.getState().seek(TUESDAY_NIGHT)
    vi.advanceTimersByTime(600)
    expect(asked).toHaveLength(1)
    // Another record: asked again.
    useRun.getState().rerun()
    settle()
    vi.advanceTimersByTime(1)
    expect(asked.length).toBeGreaterThan(1)
    expect(asked.at(-1)?.[0]).toBe(useRun.getState().run)
  })

  it('stand, and the run goes on, when the findings cannot be read', () => {
    vi.mocked(findingsOf).mockImplementationOnce(() => {
      throw new Error('no findings')
    })
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      stage()
      useRun.getState().seek(TUESDAY_NIGHT)
      stop = startStageNotes()
      expect(waitsMost()).toMatchObject({ at: { node: 'reviewer' } })
    } finally {
      quiet.mockRestore()
    }
  })
})

describe('an export (10.9)', () => {
  it('names the run it is compared with as the runtime does, in a headline that ends "Simulated."', () => {
    const id = stage()
    useDoc.getState().updateScenario(id, { whatIfs: [{ id: 'w1', name: 'A second reviewer', changes: [SECOND_REVIEWER] }] })
    useRun.getState().setWhatIf('w1')
    settle()
    stop = startStageNotes()
    useUI.getState().setExporting(true)
    const text = useRun.getState().caption?.text ?? ''
    expect(text).toMatch(/^A working week, .*second reviewer.*: .+ Simulated\.$/i)
    useUI.getState().setExporting(false)
    expect(useRun.getState().caption).toBeNull()
  })

  it('has the headline as its caption, which ends "Simulated.", and gets back what was there before', () => {
    stage()
    stop = startStageNotes()
    const mine = { text: 'A caption of another view' }
    useRun.getState().setCaption(mine)
    useUI.getState().setExporting(true)
    const caption = useRun.getState().caption
    expect(caption?.text).toMatch(/^A working week: .+ Simulated\.$/)
    useUI.getState().setExporting(false)
    expect(useRun.getState().caption).toBe(mine)
    // Without an export this view sets no caption.
    useRun.getState().setCaption(null)
    useRun.getState().seek(TUESDAY_NIGHT)
    vi.advanceTimersByTime(600)
    expect(useRun.getState().caption).toBeNull()
  })

  it('leaves a caption alone that was set after its own', () => {
    stage()
    stop = startStageNotes()
    useUI.getState().setExporting(true)
    const other = { text: 'Set by something else while the picture was taken' }
    useRun.getState().setCaption(other)
    useUI.getState().setExporting(false)
    expect(useRun.getState().caption).toBe(other)
  })

  it('has the plates of the moment it begins at, not of the last look', () => {
    stage()
    useRun.getState().seek(TUESDAY_NIGHT)
    stop = startStageNotes()
    vi.advanceTimersByTime(600)
    // Two moves within half a second: the second is not looked at yet.
    useRun.getState().seek(TUESDAY_NIGHT + HOUR)
    vi.advanceTimersByTime(100)
    useRun.getState().seek(THURSDAY_NIGHT)
    expect(waitsMost()?.text.startsWith(`${lineNow()} waiting now.`)).toBe(false)
    useUI.getState().setExporting(true)
    expect(waitsMost()?.text.startsWith(`${lineNow()} waiting now.`)).toBe(true)
  })

  it('looks at the plates every time the playhead is published while it lasts: a clip is not held to the clock on the wall', () => {
    stage()
    useRun.getState().seek(TUESDAY_NIGHT)
    stop = startStageNotes()
    useUI.getState().setExporting(true)
    // No time passes on the wall between the frames an exporter steps.
    for (let i = 1; i <= 3; i++) {
      useRun.getState().seek(TUESDAY_NIGHT + i * 8 * HOUR)
      expect(waitsMost()?.text.startsWith(`${lineNow()} waiting now.`)).toBe(true)
    }
    useUI.getState().setExporting(false)
    vi.advanceTimersByTime(600)
    useRun.getState().seek(THURSDAY_NIGHT)
    useRun.getState().seek(THURSDAY_NIGHT + 8 * HOUR)
    expect(waitsMost()?.text.startsWith(`${lineNow()} waiting now.`)).toBe(false)
  })

  it('follows a playhead that moves without being published, frame by frame: a picture taken while the run plays', () => {
    // The frames the browser draws, as this test hands them out.
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    vi.stubGlobal('cancelAnimationFrame', () => frames.splice(0))
    const draw = (): void => {
      for (const callback of frames.splice(0)) callback(0)
    }
    stage()
    useRun.getState().seek(TUESDAY_NIGHT)
    stop = startStageNotes()
    useRun.getState().setSpeed(16)
    useRun.getState().play()
    useUI.getState().setExporting(true)
    const began = waitsMost()?.text
    expect(began?.startsWith(`${lineNow()} waiting now.`)).toBe(true)
    // The exporter waits two frames before it holds the scene still; the run plays on in them, unpublished.
    const published = useRun.getState().time
    for (let i = 0; i < 2; i++) {
      advancePlayback(0.04, true)
      draw()
    }
    expect(useRun.getState().time).toBe(published)
    expect(playhead().time).toBeGreaterThan(published)
    expect(waitsMost()?.text.startsWith(`${lineNow()} waiting now.`)).toBe(true)
    expect(waitsMost()?.text).not.toBe(began)
    // After the export nothing waits for a frame any more.
    useUI.getState().setExporting(false)
    draw()
    expect(frames).toEqual([])
  })
})

describe('stopping', () => {
  it('takes the plates and the caption off, and follows nothing any more', () => {
    stage()
    useRun.getState().seek(TUESDAY_NIGHT)
    stop = startStageNotes()
    useUI.getState().setExporting(true)
    expect(plates().length).toBeGreaterThan(0)
    expect(useRun.getState().caption).not.toBeNull()
    stop()
    stop = null
    expect(plates()).toEqual([])
    expect(useRun.getState().caption).toBeNull()
    useRun.getState().seek(THURSDAY_NIGHT)
    vi.advanceTimersByTime(600)
    expect(plates()).toEqual([])
    useUI.getState().setExporting(false)
    useUI.getState().setExporting(true)
    expect(useRun.getState().caption).toBeNull()
  })

  it('leaves the plates of another view where they are', () => {
    stage()
    useRun.getState().seek(TUESDAY_NIGHT)
    const story: Callout = { id: 'story.step', at: { node: 'agent' }, text: 'A step of a story' }
    useRun.getState().setCallouts('story', [story])
    stop = startStageNotes()
    expect(plates()).toContainEqual(expect.objectContaining(story))
    expect(waitsMost()).toBeDefined()
    stop()
    stop = null
    expect(plates()).toEqual([expect.objectContaining(story)])
    expect(own()).toEqual([])
  })
})

describe('leaving the view (2.3; 16, check 25)', () => {
  it('leaves nothing of it on the stage: no plate of the owner simulate, no caption of this view, no spotlight', () => {
    stage()
    useRun.getState().seek(TUESDAY_NIGHT)
    const story: Callout = { id: 'story.step', at: { node: 'agent' }, text: 'A step of a story' }
    useRun.getState().setCallouts('story', [story])
    enter()
    // A picture is being taken: the caption is this view's. A row of the table has lit a shape.
    useUI.getState().setExporting(true)
    useRun.getState().setSpotlight({ nodes: ['reviewer'], edges: [] })
    expect(own().length).toBeGreaterThan(0)
    expect(useRun.getState().caption?.text).toMatch(/ Simulated\.$/)
    leave()
    expect(own()).toEqual([])
    expect(plates()).toEqual([expect.objectContaining(story)])
    expect(useRun.getState().caption).toBeNull()
    expect(useRun.getState().spotlight).toBeNull()
    // Left, the view follows nothing: neither the playhead nor an export brings anything of it back.
    useRun.getState().seek(THURSDAY_NIGHT)
    vi.advanceTimersByTime(600)
    useUI.getState().setExporting(false)
    useUI.getState().setExporting(true)
    expect(own()).toEqual([])
    expect(useRun.getState().caption).toBeNull()
    expect(useRun.getState().spotlight).toBeNull()
  })

  it('gives back the caption that was there before its own', () => {
    stage()
    const other = { text: 'A caption of another view' }
    useRun.getState().setCaption(other)
    enter()
    useUI.getState().setExporting(true)
    expect(useRun.getState().caption).not.toBe(other)
    leave()
    expect(useRun.getState().caption).toBe(other)
  })
})

describe('one voice about waiting on the stage', () => {
  it('does not draw "Waits most" while the signs of what work waits for are shown, and draws it as it was the moment they are turned off', () => {
    stage()
    useRun.getState().seek(TUESDAY_NIGHT)
    useUI.getState().setWaits(true)
    stop = startStageNotes()
    vi.advanceTimersByTime(1)
    // The line at the reviewer is long enough for the plate, and the sign there says it.
    expect(lineNow()).toBeGreaterThan(3)
    expect(plates()).toEqual([])
    // Alt+W turns the signs off: the plate stands at once, where it stood and with its words.
    const told = tellings()
    useUI.getState().setWaits(false)
    expect(waitsMost()).toMatchObject({ at: { node: 'reviewer' }, title: 'Waits most', tone: 'warn' })
    expect(waitsMost()?.text).toBe(`${lineNow()} waiting now. ${useRun.getState().run!.stations.reviewer.longestLine} by Saturday.`)
    // And on again: the plate goes.
    useUI.getState().setWaits(true)
    expect(plates()).toEqual([])
    vi.advanceTimersByTime(600)
    expect(plates()).toEqual([])
    expect(told()).toBe(2)
  })

  it('stays off while the playhead moves and in an export, as long as the signs are shown', () => {
    stage()
    useRun.getState().seek(TUESDAY_NIGHT)
    useUI.getState().setWaits(true)
    stop = startStageNotes()
    useRun.getState().seek(THURSDAY_NIGHT)
    vi.advanceTimersByTime(600)
    expect(lineNow()).toBeGreaterThan(3)
    expect(waitsMost()).toBeUndefined()
    useUI.getState().setExporting(true)
    expect(waitsMost()).toBeUndefined()
    // The caption of the picture is the headline, as it was.
    expect(useRun.getState().caption?.text).toMatch(/^A working week: .+ Simulated\.$/)
  })

  it('leaves the other plates as they are: the what-if’s stands with the signs shown and with them off', () => {
    const id = stage()
    useUI.getState().setWaits(true)
    stop = startStageNotes()
    useDoc.getState().updateScenario(id, { whatIfs: [{ id: 'w1', name: 'A second reviewer', changes: [SECOND_REVIEWER] }] })
    useRun.getState().setWhatIf('w1')
    settle()
    useRun.getState().seek(THURSDAY_NIGHT)
    vi.advanceTimersByTime(600)
    const whatIf = plates().find((plate) => plate.id === 'simulate.whatIf.reviewer')
    expect(whatIf).toMatchObject({ at: { node: 'reviewer' } })
    expect(plates().map((plate) => plate.id)).toEqual(['simulate.whatIf.reviewer'])
    useUI.getState().setWaits(false)
    expect(plates().map((plate) => plate.id)).toEqual(['simulate.waitsMost', 'simulate.whatIf.reviewer'])
    expect(plates().find((plate) => plate.id === 'simulate.whatIf.reviewer')).toEqual(whatIf)
  })
})

describe('the run as Simulate reads it where a phase holds the stage', () => {
  it('names its shapes in a graph of the phase: no shape and no connector that comes in later, for the whole drawing and for the open diagram run alone', () => {
    // Through Basic and back: the store forgets under which view a run was last asked for.
    useUI.setState({ appMode: 'basic' })
    useUI.setState({ appMode: 'factory', factoryView: 'simulate' })
    useDoc.getState().setDocument(twoPhases())
    const named = (): string[] => {
      const graph = stageOfRun().graph
      return [...graph.stations.keys(), ...graph.links.keys()]
    }
    hold(TODAY)
    useRun.getState().play()
    expect(named()).toContain('w/in1')
    expect(named().filter((id) => LATER.includes(id))).toEqual([])
    hold(null)
    useDoc.getState().apply((doc) => {
      delete doc.edges.toW
    })
    useDoc.getState().enterDiagram('w')
    useRun.getState().play()
    hold(TODAY)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(useRun.getState().alone).toBe(true)
    expect(named()).toContain('in1')
    expect(named().filter((id) => ['in2', 'i1'].includes(id))).toEqual([])
    hold(null)
  })
})
