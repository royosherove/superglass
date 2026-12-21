import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FACTORY_DOC } from '../model/factory'
import type { Scenario } from '../model/types'
import { beatAt } from '../runDebug/working'
import type { WorkingLook } from '../runDebug/working'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { doorway, heldByTimer, lineWithReviewer, ticketToPr, toldTicketSteps, waitingPlace, waitInLine } from './engine/testcases'
import type { RunFrame, RunReader, StationNow } from './engine'
import type { CaseSpec } from './engine/testcases'
import { factoryDoc, scenario } from './engine/testkit'
import { playbackInternals } from './playback'
import { playhead, runBeats, useRun } from './runStore'
import type { RunPart } from './runStore'
import { advancePlayback, hideRun, liveStir, playbackIsAnimating, stagePicture, stationLook, stillPicture } from './stage'
import { leadCase } from './story/path'
import { noteWork, pictureIsSingle, workBeat, workingAt, workShare, workShows, workStill } from './workShown'

/**
 * What the stage shows of a shape at work (`StationLook.working`) and the beat its ring goes by, on records the
 * engine itself makes of its own fixtures (`engine/testcases.ts`), in time and in steps. The rules are tried
 * one by one in `src/runDebug/working.test.ts`; here they are held where a person meets them: at the playhead,
 * under the clock, at a pause, after a seek, with a piece of work in hand.
 */

const FRAME = 1 / 60
const HOUR = 3600
/** The figures a person sees, as the brief gives them: a ring fades through 0.6 s of watching; a beat lasts 1.2 s; three beats play at rest. */
const LEAST = 0.6
const BEAT = 1.2
const REST_BEATS = 3
/** How much of a ring is left the moment its shape's work has ended: the faint one. */
const AFTER = 0.55
const run = () => useRun.getState()
const WHOLE: WorkingLook = { own: false, strength: 1, beats: true }

function watch(seconds: number): void {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) advancePlayback(FRAME, true)
}

/** A fixture on the stage, in time, at a moment: with everything its scenario sends, or with its lead alone. */
function inTime(spec: CaseSpec, told: Scenario, time: number, part: RunPart = 'load'): void {
  const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
  doc.factory = { scenarios: [told], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
  useDoc.getState().setDocument(doc)
  watch(0.5)
  useUI.getState().setFactoryView('simulate')
  run().setPart(part)
  run().setMotion('time')
  run().ensure()
  watch(0.5)
  expect(run().run?.part).toBe(part)
  run().seek(time)
  watch(0.3)
}

const told = (spec: { scenario?: Parameters<typeof scenario>[0] }): Scenario => scenario({ id: 's_told', name: 'Told', ...spec.scenario })
const ring = (id: string): WorkingLook | undefined => stationLook(id).working
const atWorkNow = (id: string): boolean => (stagePicture()?.stations.get(id)?.working ?? 0) > 0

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
  run().follow(null)
})

afterEach(() => {
  hideRun(false)
  stillPicture(false)
  if (run().playing) run().pause()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('a shape at work at the playhead, in time', () => {
  it('wears a whole ring that beats; a source, an end and a shape that neither works nor waits wear none', () => {
    const spec = waitInLine()
    inTime(spec, told(spec), 50)
    expect(ring('desk')).toEqual(WHOLE)
    expect(ring('src')).toBeUndefined()
    expect(ring('out')).toBeUndefined()
  })

  it('is not handed the quiet look: its ring comes with what the picture says of it', () => {
    const spec = waitInLine()
    inTime(spec, told(spec), 50)
    expect(stationLook('desk')).toMatchObject({ now: { working: 1, waiting: 2 }, working: WHOLE })
  })

  it('wears none where work only waits, and none where work is only held', () => {
    const waits = waitingPlace()
    inTime(waits, told(waits), waits.time)
    expect(stagePicture()?.stations.get('inbox')?.waiting).toBe(2)
    expect(ring('inbox')).toBeUndefined()
    expect(ring('reviewer')).toBeUndefined()
    const held = heldByTimer()
    inTime(held, told(held), held.time)
    expect(stagePicture()?.stations.get('pause')?.held).toBe(2)
    expect(ring('pause')).toBeUndefined()
  })
})

describe('with a piece of work in hand', () => {
  it('only the shape that works on that piece beats, and its ring is its own; the others at work stand steady', () => {
    const spec = waitInLine()
    inTime(spec, told(spec), 50)
    const resting = stagePicture()?.resting ?? []
    const atDesk = resting.find((item) => item.doing === 'working')
    const inLine = resting.find((item) => item.doing === 'waiting')
    run().follow(atDesk?.case ?? null)
    expect(ring('desk')).toEqual({ own: true, strength: 1, beats: true })
    run().follow(inLine?.case ?? null)
    expect(ring('desk')).toEqual({ own: false, strength: 1, beats: false })
    run().follow(null)
    expect(ring('desk')).toEqual(WHOLE)
  })

  it('the shape that holds the diagram the piece is in is its own, and inside, the shape the piece is at', () => {
    const spec = doorway()
    inTime(spec, scenario({ id: 's_one', name: 'One' }), 20, 'lead')
    // A run of one piece of work: that piece is in hand with nothing followed.
    expect(run().followCase).toBeNull()
    expect(ring('first')).toEqual({ own: true, strength: 1, beats: true })
    expect(ring('second')).toBeUndefined()
  })

  it('a piece that is worked on while its tile is still drawn on its way has that shape as its own; one that arrives to wait there has not', () => {
    const spec = waitInLine()
    // Three tickets set out at 0: the desk takes one at once and two arrive into its line. A second later all three are still drawn on their connector.
    inTime(spec, told(spec), 1)
    expect(stagePicture()).toMatchObject({ moving: [{ edgeId: 'a' }, { edgeId: 'a' }, { edgeId: 'a' }], resting: [] })
    expect(stagePicture()?.stations.get('desk')).toMatchObject({ working: 1, waiting: 2 })
    const spans = run().run?.spans ?? []
    const taken = spans.find((span) => span.at === 'desk' && span.kind === 'work' && span.start === 0)
    const inLine = spans.find((span) => span.at === 'desk' && span.kind === 'wait' && span.start === 0)
    expect(taken && inLine && taken.case !== inLine.case).toBe(true)
    run().follow(taken?.case ?? null)
    expect(ring('desk')).toEqual({ own: true, strength: 1, beats: true })
    run().follow(inLine?.case ?? null)
    expect(ring('desk')).toEqual({ own: false, strength: 1, beats: false })
  })

  it('goes on being its own while the load plays, for as long as the record has the piece worked on there, wherever its tile is drawn', () => {
    const spec = waitInLine()
    inTime(spec, told(spec), 0)
    const taken = run().run?.spans.find((span) => span.at === 'desk' && span.kind === 'work' && span.start === 0)
    expect(taken).toBeDefined()
    if (!taken) return
    run().follow(taken.case)
    run().play()
    let frames = 0
    let onItsWay = 0
    for (advancePlayback(FRAME, true); playhead().time < taken.end; advancePlayback(FRAME, true)) {
      frames++
      if (stagePicture()?.moving.some((item) => item.case === taken.case)) onItsWay++
      expect(ring('desk'), `at ${playhead().time} s`).toMatchObject({ own: true, beats: true })
    }
    expect(frames).toBeGreaterThan(10)
    expect(onItsWay).toBeGreaterThan(0)
    expect(onItsWay).toBeLessThan(frames)
  })
})

describe('under the clock, in time', () => {
  /** Six requests are read one after another until the reviewer goes home an hour in; the run goes on to Monday. */
  function reviewerGoesHome(): void {
    const spec = waitingPlace()
    inTime(spec, told(spec), HOUR - 200)
    expect(ring('reviewer')).toEqual(WHOLE)
    run().play()
    while (atWorkNow('reviewer')) advancePlayback(FRAME, true)
  }

  it('a shape whose work has just ended keeps a faint ring that fades through 0.6 s of watching and never beats', () => {
    reviewerGoesHome()
    const first = ring('reviewer')
    expect(first?.beats).toBe(false)
    expect(first?.own).toBe(false)
    // The faint one from the picture that first shows the work ended: never as strong as a ring at work.
    expect(first?.strength).toBe(AFTER)
    watch(LEAST / 2)
    const half = ring('reviewer')
    expect(half?.strength).toBeCloseTo(AFTER / 2, 1)
    expect(half?.beats).toBe(false)
    watch(LEAST / 2 + 0.05)
    expect(ring('reviewer')).toBeUndefined()
  })

  it('at a pause the picture says its own moment alone: the faint ring is gone, and does not come back when it plays on', () => {
    reviewerGoesHome()
    expect(ring('reviewer')).toBeDefined()
    run().pause()
    expect(ring('reviewer')).toBeUndefined()
    run().play()
    advancePlayback(FRAME, true)
    expect(ring('reviewer')).toBeUndefined()
  })

  it('a visit that began and ended between two pictures shows: the faint ring that fades, and it never beats', () => {
    const spec = lineWithReviewer()
    inTime(spec, scenario({ id: 's_one', name: 'One' }), 0, 'lead')
    const call = run().run?.spans.findLast((span) => span.kind === 'work' && span.at === 'model')
    expect(call).toBeDefined()
    if (!call) return
    run().seek(call.start - 1)
    watch(0.3)
    expect(atWorkNow('model')).toBe(false)
    expect(ring('model')).toBeUndefined()
    // One frame at sixteen times the pace carries the playhead past the whole call.
    run().setSpeed(16)
    run().play()
    advancePlayback(0.1, true)
    expect(playhead().time).toBeGreaterThan(call.end)
    expect(atWorkNow('model')).toBe(false)
    expect(ring('model')).toEqual({ own: false, strength: AFTER, beats: false })
    // The agent that made the call worked through that stretch: it wears its ring, whole or the one after.
    expect(ring('agent')).toBeDefined()
  })

  it('work that a picture showed for a moment is shown for one whole beat: the ring stays whole until 1.2 s of watching after the picture that first showed it, then fades as any ring does; a pause leaves nothing of it', () => {
    const spec = lineWithReviewer()
    inTime(spec, scenario({ id: 's_one', name: 'One' }), 0, 'lead')
    const call = run().run?.spans.findLast((span) => span.kind === 'work' && span.at === 'model')
    expect(call).toBeDefined()
    if (!call) return
    // The pace at which the call is a few pictures long: shorter than half a beat of watching, longer than three pictures.
    const lasts = (speed: number): number => {
      run().setSpeed(speed)
      run().seek(call.start - 30)
      run().play()
      const from = playhead().time
      advancePlayback(FRAME, true)
      run().pause()
      return ((call.end - call.start) * FRAME) / (playhead().time - from)
    }
    const speed = [1, 2, 4, 8, 16].find((one) => lasts(one) < BEAT / 2 && lasts(one) > 3 * FRAME)
    expect(speed).toBeDefined()
    run().setSpeed(speed ?? 1)
    run().seek(call.start - 0.05)
    watch(0.3)
    expect(ring('model')).toBeUndefined()
    run().play()
    let frames = 0
    while (!atWorkNow('model') && frames++ < 600) advancePlayback(FRAME, true)
    expect(atWorkNow('model')).toBe(true)
    // From the first picture that shows the work, for one beat: whole, whether the work still goes on or not.
    let shown = 0
    let over = 0
    for (; shown < Math.round(BEAT / FRAME) - 1; shown++) {
      expect(ring('model')?.strength, `frame ${shown}`).toBe(1)
      if (!atWorkNow('model')) over++
      advancePlayback(FRAME, true)
    }
    // The work itself was over for most of that beat.
    expect(over).toBeGreaterThan(Math.round(BEAT / FRAME) / 2)
    // The beat is over: the faint ring begins there, and fades through 0.6 s.
    watch(2 * FRAME)
    expect(atWorkNow('model')).toBe(false)
    expect(ring('model')).toEqual({ own: false, strength: expect.closeTo(AFTER, 1), beats: false })
    watch(LEAST / 2)
    expect(ring('model')?.strength).toBeCloseTo(AFTER / 2, 1)
    // At a pause the picture says its own moment alone.
    run().pause()
    expect(ring('model')).toBeUndefined()
  })

  it('a waiting place and a timer that work leaves are never shown, whole or faint, while the shapes that work are', () => {
    const everShown = (spec: CaseSpec & { scenario?: Parameters<typeof scenario>[0] }, ids: readonly string[]): Record<string, boolean> => {
      inTime(spec, told(spec), 0)
      run().setSpeed(4)
      run().play()
      const shown: Record<string, boolean> = Object.fromEntries(ids.map((id) => [id, false]))
      for (let frame = 0; frame < 2000 && run().playing; frame++) {
        advancePlayback(FRAME, true)
        for (const id of ids) if (ring(id)) shown[id] = true
      }
      // Every piece of work has left them by then.
      for (const id of ids) expect(stagePicture()?.stations.get(id)?.finished, id).toBeGreaterThan(0)
      return shown
    }
    expect(everShown(waitingPlace(), ['inbox', 'reviewer'])).toEqual({ inbox: false, reviewer: true })
    expect(everShown(heldByTimer(), ['pause', 'desk'])).toEqual({ pause: false, desk: true })
  })

  it('a seek starts no memory: work that ended between the two moments leaves no ring', () => {
    const spec = waitingPlace()
    inTime(spec, told(spec), HOUR - 200)
    // Found at work at rest, the shape keeps its ring whole through the play that follows.
    expect(ring('reviewer')).toEqual(WHOLE)
    run().play()
    advancePlayback(FRAME, true)
    expect(ring('reviewer')).toEqual(WHOLE)
    run().seek(HOUR + 400)
    if (!run().playing) run().play()
    expect(atWorkNow('reviewer')).toBe(false)
    expect(ring('reviewer')).toBeUndefined()
  })

  it('a step back starts no memory either', () => {
    reviewerGoesHome()
    watch(LEAST + 0.1)
    run().stepBack()
    const back = playhead().time
    expect(ring('reviewer')).toEqual(atWorkNow('reviewer') ? WHOLE : undefined)
    run().seek(back + 2 * HOUR)
    expect(ring('reviewer')).toBeUndefined()
  })
})

describe('a record whose totals cannot be told', () => {
  it('is noted all the same, so that its picture is drawn: the shape whose visit ended wears no ring', () => {
    const now = (finished: number): StationNow => ({ waiting: 0, working: 0, held: 0, inside: 0, load: 0, state: 'idle', oldest: 0, finished, last: null, stirred: null })
    const picture = (time: number, finished: number): RunFrame => ({ time, moving: [], resting: [], stations: new Map([['desk', now(finished)]]), links: new Map(), counts: { started: 0, done: 0, failed: 0, dropped: 0, inside: 0, cost: 0, tokens: 0 } })
    const reader = {
      station: () => {
        throw new Error('no totals at this moment')
      },
    } as unknown as RunReader
    noteWork(picture(10, 0), reader, '', false)
    expect(() => noteWork(picture(20, 1), reader, '', true)).not.toThrow()
    expect(workingAt('desk', now(1))).toBeUndefined()
  })
})

describe('how far a shape is at work, and whether any is: what stands out in front of a room', () => {
  const now = (working: number): StationNow => ({ waiting: 0, working, held: 0, inside: 0, load: 0, state: 'idle', oldest: 0, finished: 0, last: null, stirred: null })
  /** The shapes of a picture, counting how often they are walked. */
  class Walked extends Map<string, StationNow> {
    walks = 0
    override [Symbol.iterator](): MapIterator<[string, StationNow]> {
      this.walks++
      return super[Symbol.iterator]()
    }
  }
  const picture = (time: number, stations: Map<string, StationNow>): RunFrame => ({ time, moving: [], resting: [], stations, links: new Map(), counts: { started: 0, done: 0, failed: 0, dropped: 0, inside: 0, cost: 0, tokens: 0 } })
  const reader = { station: () => ({ worked: 0 }) } as unknown as RunReader
  const vats = (atWork: number | null): Walked => {
    const stations = new Walked()
    for (let i = 0; i < 400; i++) stations.set(`vat${i}`, now(i === atWork ? 1 : 0))
    return stations
  }

  it('is reckoned as the picture is noted: one walk of 400 shapes a picture, however often the two are asked', () => {
    const stations = vats(137)
    noteWork(picture(10, stations), reader, '', false)
    expect(stations.walks).toBe(1)
    for (let asked = 0; asked < 1000; asked++) expect(workShows()).toBe(true)
    for (const [id, at] of stations.entries()) expect(workShare(id, at), id).toBe(id === 'vat137' ? 1 : 0)
    expect(stations.walks).toBe(1)
    const quiet = vats(null)
    noteWork(picture(20, quiet), reader, '', false)
    for (let asked = 0; asked < 1000; asked++) expect(workShows()).toBe(false)
    expect(quiet.walks).toBe(1)
  })

  it('under the clock a shape is whole while it works, goes down evenly through 0.6 s after, and for that long some shape is still shown at work', () => {
    const spec = waitInLine()
    inTime(spec, told(spec), 99)
    const share = (): number => workShare('desk', stagePicture()?.stations.get('desk') ?? null)
    expect(share()).toBe(1)
    expect(workShows()).toBe(true)
    expect(workShare('out', stagePicture()?.stations.get('out') ?? null)).toBe(0)
    run().play()
    const read: number[] = []
    for (let frame = 0; frame < 0.4 / FRAME; frame++) {
      advancePlayback(FRAME, true)
      stagePicture()
      read.push(share())
    }
    for (let i = 1; i < read.length; i++) expect(read[i - 1] - read[i], `frame ${i}`).toBeLessThanOrEqual(FRAME / LEAST + 1e-9)
    // The ring the stage shows at that moment is the faint one, and the share goes with it.
    const ringNow = ring('desk')
    if (ringNow && ringNow.strength < 1) expect(ringNow.strength).toBeCloseTo(AFTER * share(), 9)
    // At a pause the picture says its own moment alone.
    run().pause()
    expect(workShare('out', stagePicture()?.stations.get('out') ?? null)).toBe(0)
  })

  it('a live event from outside is no work of a run: its faint ring brings nothing forward', () => {
    const spec = waitInLine()
    inTime(spec, told(spec), 50)
    liveStir({ node: 'out' })
    expect(ring('out')).toBeDefined()
    expect(workShare('out', stagePicture()?.stations.get('out') ?? null)).toBe(0)
  })
})

describe('in steps', () => {
  it("the scenario's own piece is in hand: at every step the ring is whole exactly where the engine says the shape works, and its own where that piece is worked on", () => {
    const spec = ticketToPr()
    const doc = factoryDoc(spec.shapes, spec.connectors)
    doc.factory = { scenarios: [scenario({ id: 's_told', name: 'Told', steps: [...toldTicketSteps] })], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
    useDoc.getState().setDocument(doc)
    watch(0.5)
    run().setPart('lead')
    run().ensure()
    watch(0.2)
    expect(run().run?.part).toBe('lead')
    expect(run().followCase).toBeNull()
    const lead = leadCase(run().run!)
    const ownAt: string[] = []
    for (let beat = 0; beat < runBeats().length; beat++) {
      run().seekBeat(beat)
      watch(2)
      const picture = stagePicture()
      expect(picture).not.toBeNull()
      for (const [id, now] of picture?.stations ?? []) {
        const own = (picture?.resting ?? []).some((item) => item.nodeId === id && item.case === lead && item.doing === 'working')
        if (own) ownAt.push(`${beat + 1} ${id}`)
        expect(ring(id), `step ${beat + 1}, ${id}`).toEqual(now.working > 0 ? { own, strength: 1, beats: own } : undefined)
      }
    }
    // At the first step the ticket has reached the agent and is not worked on yet; from the second it is.
    expect(ownAt).not.toContain('1 agent')
    expect(ownAt).toContain('2 agent')
    // A call made for the piece is that piece at work, where the call is.
    expect(ownAt).toContain('3 gateway')
    // A shape that takes no time shows at work for the step that reaches it.
    expect(ownAt).toContain('6 pr')
  })

  it('the shape the piece in hand is still gliding to wears its own ring from the moment the engine counts the piece at work there', () => {
    const spec = ticketToPr()
    const doc = factoryDoc(spec.shapes, spec.connectors)
    doc.factory = { scenarios: [scenario({ id: 's_told', name: 'Told', steps: [...toldTicketSteps] })], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
    useDoc.getState().setDocument(doc)
    watch(0.5)
    run().setPart('lead')
    run().ensure()
    watch(0.2)
    const lead = leadCase(run().run!)
    run().seekBeat(0)
    watch(2)
    const glidingInto: string[] = []
    for (let beat = 1; beat < runBeats().length; beat++) {
      run().stepForward()
      advancePlayback(FRAME, true)
      advancePlayback(FRAME, true)
      const picture = stagePicture()
      for (const item of picture?.moving ?? []) {
        const edge = doc.edges[item.edgeId]
        const into = item.back ? edge.source.nodeId : edge.target.nodeId
        if (item.case !== lead || (picture?.stations.get(into)?.working ?? 0) === 0) continue
        glidingInto.push(`${beat + 1} ${into}`)
        expect(ring(into), `step ${beat + 1}, ${into}`).toEqual({ own: true, strength: 1, beats: true })
      }
      watch(2)
    }
    // The call glides to the gateway at the third step, and the ticket to the pull request at the sixth.
    expect(glidingInto).toContain('3 gateway')
    expect(glidingInto).toContain('6 pr')
  })

  it('a load stepped by a followed piece: the shape it glides to is its own where it is taken at once, and not where it arrives to stand in line', () => {
    const spec = waitInLine()
    inTime(spec, told(spec), 0)
    const spans = run().run?.spans ?? []
    const taken = spans.find((span) => span.at === 'desk' && span.kind === 'work' && span.start === 0)
    const inLine = spans.find((span) => span.at === 'desk' && span.kind === 'wait' && span.start === 0)
    expect(taken && inLine && taken.case !== inLine.case).toBe(true)
    /** The ring of the desk while the first hop of a followed piece is shown again: its tile on the way there, the desk at work. */
    const whileItGlidesIn = (piece: number | undefined): WorkingLook | undefined => {
      run().follow(piece ?? null)
      run().setMotion('beats')
      // A step on from the last step of a run that is whole is the first step, shown from its beginning.
      run().seekBeat(runBeats().length - 1)
      watch(2)
      run().stepForward()
      advancePlayback(FRAME, true)
      advancePlayback(FRAME, true)
      expect(stagePicture()?.moving.some((item) => item.case === piece && item.edgeId === 'a')).toBe(true)
      expect(atWorkNow('desk')).toBe(true)
      return ring('desk')
    }
    expect(whileItGlidesIn(taken?.case)).toEqual({ own: true, strength: 1, beats: true })
    expect(whileItGlidesIn(inLine?.case)).toEqual({ own: false, strength: 1, beats: false })
  })
})

describe('where nothing is said', () => {
  it('in Basic, and while a picture is taken without the run', () => {
    const spec = waitInLine()
    inTime(spec, told(spec), 50)
    expect(ring('desk')).toEqual(WHOLE)
    hideRun(true)
    expect(ring('desk')).toBeUndefined()
    hideRun(false)
    expect(ring('desk')).toEqual(WHOLE)
    useUI.setState({ appMode: 'basic' })
    expect(ring('desk')).toBeUndefined()
  })
})

describe('a live event from outside at a shape (the door of the live feed)', () => {
  /** A drawing on the stage with no run, as an agent's events most often find it. */
  function withNoRun(): void {
    const spec = waitInLine()
    useDoc.getState().setDocument(factoryDoc(spec.shapes, spec.connectors, spec.inner))
    watch(0.5)
    expect(run().run).toBeNull()
  }
  const FAINT: WorkingLook = { own: false, strength: AFTER, beats: false }

  it('gives the shape the faint ring that neither beats nor moves a name, with no run on the stage, and the ring is gone 0.6 s of watching later', () => {
    withNoRun()
    expect(ring('desk')).toBeUndefined()
    liveStir({ node: 'desk' })
    expect(ring('desk')).toEqual(FAINT)
    watch(LEAST / 2)
    expect(ring('desk')?.strength).toBeCloseTo(AFTER / 2, 6)
    // Past the half second its pulse lasts the look is still not the quiet one: the ring is all it says.
    watch(0.55 - LEAST / 2)
    expect(stationLook('desk').pulse).toBe(0)
    expect(ring('desk')?.strength).toBeGreaterThan(0)
    watch(LEAST - 0.55 + FRAME)
    expect(ring('desk')).toBeUndefined()
  })

  it('is asked of the stage for no frame of its own: the stage draws for as long as the ring fades, and then rests', () => {
    withNoRun()
    watch(1)
    expect(playbackIsAnimating()).toBe(false)
    liveStir({ node: 'desk' })
    watch(LEAST - FRAME)
    expect(ring('desk')).toBeDefined()
    expect(playbackIsAnimating()).toBe(true)
    watch(0.8 - LEAST + 2 * FRAME)
    expect(playbackIsAnimating()).toBe(false)
  })

  it('rings the one shape it came to, and a connector’s event rings none', () => {
    withNoRun()
    liveStir({ node: 'desk' })
    liveStir({ edge: 'a' })
    expect(ring('desk')).toEqual(FAINT)
    expect(ring('out')).toBeUndefined()
  })

  it('shows with a run on the stage at rest too, and a shape at work keeps its whole ring', () => {
    const spec = waitInLine()
    inTime(spec, told(spec), 50)
    expect(ring('desk')).toEqual(WHOLE)
    expect(ring('out')).toBeUndefined()
    liveStir({ node: 'desk' })
    liveStir({ node: 'out' })
    expect(ring('desk')).toEqual(WHOLE)
    expect(ring('out')).toEqual(FAINT)
    watch(LEAST + FRAME)
    expect(ring('out')).toBeUndefined()
    expect(ring('desk')).toEqual(WHOLE)
  })

  it('is nothing in Basic, where a live event is a dot of the data flow', () => {
    withNoRun()
    useUI.setState({ appMode: 'basic' })
    liveStir({ node: 'desk' })
    expect(ring('desk')).toBeUndefined()
    useUI.setState({ appMode: 'factory' })
    expect(ring('desk')).toBeUndefined()
  })
})

describe('the one beat of the stage', () => {
  /** A load at a moment at which a shape works, and a wall clock the test moves. */
  function atTheDesk(): { wall: (seconds: number) => void } {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(10_000)
    const spec = waitInLine()
    inTime(spec, told(spec), 50)
    // The stage has drawn that moment: its picture came to rest at the wall clock's 0.
    expect(ring('desk')).toEqual(WHOLE)
    return { wall: (seconds) => clock.mockReturnValue(10_000 + seconds * 1000) }
  }

  it('goes by the watching done while the scenario plays, so a film has it frame for frame', () => {
    atTheDesk()
    run().play()
    watch(0.35)
    expect(workBeat()).toBe(beatAt(playbackInternals.played()))
    const before = workBeat()
    advancePlayback(FRAME, true)
    expect(workBeat()).not.toBe(before)
  })

  it('plays three beats by the wall clock once the picture has come to rest, under 1 all the while, then stands at 1', () => {
    const { wall } = atTheDesk()
    run().play()
    watch(0.35)
    wall(0)
    run().pause()
    // The pause makes a new picture: its beats begin there, at the top.
    expect(ring('desk')).toEqual(WHOLE)
    expect(workBeat()).toBeLessThan(1)
    expect(workBeat()).toBeGreaterThan(0.999)
    wall(BEAT / 2)
    expect(workBeat()).toBeCloseTo(0, 9)
    wall(BEAT * 2.5)
    expect(workBeat()).toBeCloseTo(0, 9)
    wall(BEAT * 2)
    expect(workBeat()).toBeLessThan(1)
    wall(REST_BEATS * BEAT)
    expect(workBeat()).toBe(1)
    wall(600)
    expect(workBeat()).toBe(1)
  })

  it('begins again when the picture at rest is another: after a seek, and when a piece of work is taken in hand', () => {
    const { wall } = atTheDesk()
    wall(100)
    expect(workBeat()).toBe(1)
    run().seek(60)
    expect(ring('desk')).toEqual(WHOLE)
    expect(workBeat()).toBeLessThan(1)
    wall(200)
    expect(workBeat()).toBe(1)
    run().follow(stagePicture()?.resting.find((item) => item.doing === 'working')?.case ?? null)
    expect(ring('desk')?.own).toBe(true)
    expect(workBeat()).toBeLessThan(1)
  })

  it('stands at 1 at once where less motion is asked for, at rest and while a telling plays', () => {
    const { wall } = atTheDesk()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    run().seek(60)
    expect(ring('desk')).toEqual(WHOLE)
    wall(0.3)
    expect(workBeat()).toBe(1)
  })

  it('stands at 1 in a single picture, also while the scenario plays, and beats again when the picture is taken', () => {
    atTheDesk()
    run().play()
    watch(0.35)
    expect(workBeat()).toBeLessThan(1)
    stillPicture(true)
    expect(workBeat()).toBe(1)
    stillPicture(false)
    expect(workBeat()).toBe(beatAt(playbackInternals.played()))
  })
})

describe('a single picture', () => {
  afterEach(() => stillPicture(false))

  it('is said by the exporter and read back as it is said: while the picture is taken, and no longer', () => {
    expect(pictureIsSingle()).toBe(false)
    workStill(true)
    expect(pictureIsSingle()).toBe(true)
    workStill(false)
    expect(pictureIsSingle()).toBe(false)
  })

  it('the word of the stage for a picture of the AI factory interface says it too', () => {
    stillPicture(true)
    expect(pictureIsSingle()).toBe(true)
    stillPicture(false)
    expect(pictureIsSingle()).toBe(false)
  })
})
