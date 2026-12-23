import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { takeRunOff, useRun } from '../factory/runStore'
import { useLoopsAlone, whyNoLoopTravels } from '../sim/loopsPlay'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { ARRIVE_MS, noteDocumentChange, resetLiveChanges } from '../scene/liveChanges'
import { advanceFlow, clipFilmsWave, clipSendsWave, endClipOfWave, endPlayingAlone, flowEngine, playAlone, useSim, WAVE_BOUND_SECONDS, waveUnderWay } from '../sim/simStore'
import { docOf, snapshot as packetsOf } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { directFlow, endsShort, filmsAlone, takesWave, waveAgain } from './video'

/** What a clip does to the data flow, and what it leaves behind (finding flow-9). */

const STEP = 1 / 30

/** Client to Route to Database: a source that sends four packets a second down two connectors. */
function flowDoc() {
  return docOf(
    [
      { id: 'a', x: 0, label: 'Client', sim: { rate: 4 } },
      { id: 'b', x: 400, label: 'Route', sim: { delay: 0.1 } },
      { id: 'c', x: 800, label: 'Database' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
    ],
  )
}

/** Steps the scene's clock the way the recorder does: exact, fixed steps. */
function run(seconds: number): void {
  for (let i = 0; i < Math.round(seconds / STEP); i++) advanceFlow(STEP, true)
}

function state() {
  return { stats: { ...flowEngine.stats }, packets: packetsOf(flowEngine.packets) }
}

/** A clip of `seconds` with the data flow shown (or frozen): returns the run as the last frame saw it. */
function record(seconds: number, flow = true) {
  const restore: Array<() => void> = []
  directFlow(flow, restore)
  const playing = useSim.getState().playing
  run(seconds)
  const end = { ...state(), playing }
  for (const step of restore.reverse()) step()
  return end
}

beforeEach(() => {
  // The data flow belongs to the Basic interface: a clip there records it.
  useUI.getState().setAppMode('basic')
  useDoc.getState().setDocument(flowDoc())
  useSim.getState().stop()
})

describe('directFlow', () => {
  it('puts a paused run back at the instant it was paused at, packets and counts', () => {
    useSim.getState().play()
    run(2)
    useSim.getState().pause()
    const paused = state()
    expect(paused.stats.time).toBeCloseTo(2, 5)
    expect(paused.packets.length).toBeGreaterThan(0)

    const clip = record(3)
    // The clip did show the run moving on…
    expect(clip.playing).toBe(true)
    expect(clip.stats.time).toBeCloseTo(5, 5)
    expect(clip.stats.emitted).toBeGreaterThan(paused.stats.emitted)
    // …and the stage is as it was paused: the same packets in the same places, the same counts, the same readout.
    expect(useSim.getState().playing).toBe(false)
    expect(state()).toEqual(paused)
    expect(useSim.getState().stats.time).toBe(paused.stats.time)
    expect(useSim.getState().stats.delivered).toBe(paused.stats.delivered)
    expect(useSim.getState().stats.inFlight).toBe(paused.stats.inFlight)
  })

  it('records the same clip twice from the same pause', () => {
    useSim.getState().play()
    run(2)
    useSim.getState().pause()
    const paused = state()
    const first = record(3)
    const second = record(3)
    expect(second).toEqual(first)
    expect(state()).toEqual(paused)
    // And the run carries on from the pause, not from the end of a clip, when the user plays it again.
    useSim.getState().play()
    run(STEP)
    expect(flowEngine.stats.time).toBeCloseTo(paused.stats.time + STEP, 5)
  })

  it('starts a stopped run for the clip and clears it again afterwards', () => {
    const clip = record(2)
    expect(clip.playing).toBe(true)
    // It opens with packets already on their way.
    expect(clip.stats.time).toBeGreaterThan(2)
    expect(useSim.getState().playing).toBe(false)
    expect(flowEngine.stats.time).toBe(0)
    expect(flowEngine.stats.inFlight).toBe(0)
    expect(record(2)).toEqual(clip)
  })

  it('holds a playing run still for a clip without data flow, and lets it play on afterwards', () => {
    useSim.getState().play()
    run(1)
    const before = state()
    const clip = record(2, false)
    expect(clip.playing).toBe(false)
    expect({ stats: clip.stats, packets: clip.packets }).toEqual(before)
    expect(useSim.getState().playing).toBe(true)
  })

  it('leaves a paused run alone in a clip without data flow', () => {
    useSim.getState().play()
    run(1)
    useSim.getState().pause()
    const before = state()
    record(2, false)
    expect(state()).toEqual(before)
    expect(useSim.getState().playing).toBe(false)
  })

  it('leaves the data flow alone in the AI factory interface, where it stands down', () => {
    useUI.getState().setAppMode('factory')
    try {
      const restore: Array<() => void> = []
      directFlow(false, restore)
      expect(useSim.getState().playing).toBe(false)
      expect(flowEngine.stats.time).toBe(0)
      expect(restore).toEqual([])

      // And a run Basic left paused is not played on, stepped or put back: it is not this interface's.
      useUI.getState().setAppMode('basic')
      useSim.getState().play()
      run(1)
      useSim.getState().pause()
      const paused = state()
      useUI.getState().setAppMode('factory')
      directFlow(false, restore)
      expect(restore).toEqual([])
      expect(useSim.getState().playing).toBe(false)
      expect(state()).toEqual(paused)
    } finally {
      useUI.getState().setAppMode('basic')
    }
  })
})

describe('a clip in AI factory of a drawing where Play makes no run', () => {
  const alone = () => useLoopsAlone.getState()

  beforeEach(() => {
    takeRunOff()
    endPlayingAlone()
    // Each connector is a resource in use, which hands no work on: no piece of work would take a step.
    const doc = flowDoc()
    for (const edge of Object.values(doc.edges)) edge.factory = { role: 'uses' }
    useDoc.getState().setDocument(doc)
    // A run that Basic left paused, with packets on the connectors: not this interface's.
    useSim.getState().play()
    run(1)
    useSim.getState().pause()
    useUI.getState().setAppMode('factory')
    return () => {
      endPlayingAlone()
      takeRunOff()
      useUI.getState().setAppMode('basic')
    }
  })

  it('films what plays alone: asked where no run is on the stage, a clip that shows the run moving and is no story', () => {
    expect(filmsAlone({ format: 'mp4' })).toBe(true)
    expect([filmsAlone({ format: 'mp4', run: false }), filmsAlone({ format: 'mp4', motion: { playback: 'still' } }), filmsAlone({ format: 'mp4', motion: { playback: 'story' } })]).toEqual([false, false, false])
    useRun.getState().stepForward()
    expect(filmsAlone({ format: 'mp4' })).toBe(false)
    takeRunOff()
    useUI.getState().setAppMode('basic')
    expect(filmsAlone({ format: 'mp4' })).toBe(false)
  })

  /** The frames of a clip that films a wave, as the recorder steps them: the wave is asked for again before each. */
  function film(seconds: number, eachFrame: () => void = () => {}): void {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      waveAgain()
      advanceFlow(STEP, true)
      eachFrame()
    }
  }

  /** The flow of a clip as the recorder directs it: what plays alone, and the wave taken where one is under way. */
  function direct(restore: Array<() => void>): void {
    directFlow(true, restore)
    takesWave(true, restore)
  }

  /** A clip that films what plays alone: what `seen` reads of each frame, and the way back taken at its end. */
  function clip<T>(seconds: number, seen: () => T): T[] {
    const restore: Array<() => void> = []
    const frames: T[] = []
    direct(restore)
    film(seconds, () => frames.push(seen()))
    for (const step of restore.reverse()) step()
    return frames
  }

  it('a clip begun while the one connector that carries still draws itself in sends nothing and makes no run: no frame shows a dot, also once the connector stands in the middle of the clip; a clip begun after that shows the dot leave', () => {
    const CAME = 60_000
    const now = vi.spyOn(performance, 'now').mockReturnValue(CAME)
    onTestFinished(() => {
      now.mockRestore()
      resetLiveChanges()
    })
    useDoc.getState().setDocument(docOf([{ id: 'kiln', concept: 'threat-process' }, { id: 'shelf', x: 240, concept: 'threat-data-store' }]))
    const before = useDoc.getState().doc
    useDoc.getState().addEdge({ source: 'kiln', target: 'shelf' })
    noteDocumentChange(before, useDoc.getState().doc, { now: CAME, animate: true })
    now.mockReturnValue(CAME + ARRIVE_MS / 2)
    // The clip asks for no run: it films what plays alone, and nothing plays alone until the connector stands.
    expect(filmsAlone({ format: 'mp4' })).toBe(true)
    const dotsOf = (frames: number[]) => frames.reduce((most, dots) => Math.max(most, dots), 0)
    const begunMeanwhile = clip(1, () => {
      now.mockReturnValue(CAME + ARRIVE_MS + 1)
      return flowEngine.packets.length
    })
    expect([dotsOf(begunMeanwhile), alone(), useRun.getState().run]).toEqual([0, { playing: false, flows: false }, null])
    expect(dotsOf(clip(1, () => flowEngine.packets.length))).toBe(1)
  })

  it('plays the flows alone for the clip as a wave from its start: none of it is played ahead, the first frame shows its dots leave, no run is made, and afterwards the dots are gone and the run that Basic keeps is as it was', () => {
    const kept = state()
    const restore: Array<() => void> = []
    direct(restore)
    expect([alone(), useSim.getState().playing, waveUnderWay(), flowEngine.stats.time, useRun.getState().run]).toEqual([{ playing: true, flows: true }, true, true, 0, null])
    film(STEP)
    const first = packetsOf(flowEngine.packets)
    expect(first.map((packet) => packet.edgeId)).toEqual(['ab'])
    film(0.5)
    expect(packetsOf(flowEngine.packets)).not.toEqual(first)
    for (const step of restore.reverse()) step()
    expect([alone(), useSim.getState().playing, waveUnderWay(), state()]).toEqual([{ playing: false, flows: false }, false, false, kept])
  })

  it('sends the wave again from its start each time it has ended, for as long as the clip lasts: the same dots at the same places, and the clip leaves nothing playing', () => {
    const kept = state()
    /** The frames at which a wave began, and the dots of every frame. */
    const began: number[] = []
    let frame = 0
    const frames = clip(8, () => {
      if (flowEngine.stats.time <= STEP + 1e-9) began.push(frame)
      frame++
      return packetsOf(flowEngine.packets)
    })
    expect(frames.length).toBe(240)
    expect(began[0]).toBe(0)
    expect(began.length).toBeGreaterThan(2)
    const [, second, third] = began
    const lap = third - second
    expect(lap).toBe(second)
    expect(frames.slice(second, third)).toEqual(frames.slice(0, lap))
    // Dots travel in most frames of the clip: only the last arrival's rest stands between two waves.
    expect(frames.filter((dots) => dots.length > 0).length).toBeGreaterThan(frames.length / 2)
    expect([alone(), useSim.getState().playing, state()]).toEqual([{ playing: false, flows: false }, false, kept])
  })

  it('records the same clip twice of the same drawing', () => {
    const seen = () => state()
    expect(clip(4, seen)).toEqual(clip(4, seen))
  })

  it('starts a wave over that is on its way when the clip begins, so the clip opens where the wave does; after the clip the wave plays to its own end', () => {
    const kept = state()
    const fresh = clip(STEP, () => packetsOf(flowEngine.packets))
    playAlone()
    run(0.5)
    expect(packetsOf(flowEngine.packets)).not.toEqual(fresh[0])
    const restore: Array<() => void> = []
    direct(restore)
    film(STEP)
    // Nothing but the wave's being the clip's is put back: what played before the clip plays on.
    expect([restore.length, packetsOf(flowEngine.packets)]).toEqual([1, fresh[0]])
    film(1)
    for (const step of restore.reverse()) step()
    expect([alone(), waveUnderWay()]).toEqual([{ playing: true, flows: true }, true])
    run(WAVE_BOUND_SECONDS)
    expect([alone(), useSim.getState().playing, waveUnderWay(), state()]).toEqual([{ playing: false, flows: false }, false, false, kept])
  })

  it('lets a wave that is on its way play on through a clip that does not film it', () => {
    playAlone()
    run(0.5)
    const before = state()
    const restore: Array<() => void> = []
    directFlow(false, restore)
    expect([restore, alone(), useSim.getState().playing, state()]).toEqual([[], { playing: true, flows: true }, true, before])
  })

  it('sends a wave that the bound cut again as one that ended by itself', () => {
    // A chain too long to be played to its end within the bound: 400 connectors of 400 units each.
    const shapes = Array.from({ length: 401 }, (_, i) => ({ id: `s${i}`, x: i * 400, sim: { delay: 0.1 } }))
    const chain = docOf(shapes, shapes.slice(1).map((shape, i) => ({ id: `e${i}`, source: `s${i}`, target: shape.id })))
    for (const edge of Object.values(chain.edges)) edge.factory = { role: 'uses' }
    useDoc.getState().setDocument(chain)
    const restore: Array<() => void> = []
    direct(restore)
    film(WAVE_BOUND_SECONDS - 1)
    const far = flowEngine.packets[0]?.edgeId
    expect([far === 'e0', flowEngine.packets.length]).toEqual([false, 1])
    film(1 + 4 * STEP)
    expect([waveUnderWay(), flowEngine.packets.map((packet) => packet.edgeId)]).toEqual([true, ['e0']])
    for (const step of restore.reverse()) step()
    expect([alone(), flowEngine.packets.length]).toEqual([{ playing: false, flows: false }, 0])
  })

  it('takes the wave for as long as the clip lasts, which a pause asked by a script is answered by, and takes none where it films no wave', () => {
    const restore: Array<() => void> = []
    directFlow(true, restore)
    const before = restore.length
    expect([takesWave(false, restore), restore.length, clipSendsWave()]).toEqual([false, before, false])
    expect([takesWave(true, restore), restore.length, clipSendsWave()]).toEqual([true, before + 1, true])
    for (const step of restore.reverse()) step()
    expect([clipSendsWave(), takesWave(true, restore), restore.length]).toEqual([false, false, before + 1])
  })

  it('sends the wave again only while Basic is away: once the interface is Basic in mid clip no dot is sent there, through the clip and after it, and the run that Basic keeps is as it was', () => {
    const kept = state()
    const restore: Array<() => void> = []
    direct(restore)
    film(0.5)
    useUI.getState().setAppMode('basic')
    const inBasic = () => [alone(), useSim.getState().playing, waveUnderWay(), state()]
    const atRest = [{ playing: false, flows: false }, false, false, kept]
    expect(inBasic()).toEqual(atRest)
    film(4)
    expect(inBasic()).toEqual(atRest)
    for (const step of restore.reverse()) step()
    expect(inBasic()).toEqual(atRest)
  })

  it('sends the wave again once the interface is back from Basic in the same clip, and the clip leaves nothing playing', () => {
    const kept = state()
    const restore: Array<() => void> = []
    direct(restore)
    film(0.5)
    useUI.getState().setAppMode('basic')
    film(0.5)
    useUI.getState().setAppMode('factory')
    film(STEP)
    expect([alone(), waveUnderWay(), flowEngine.stats.time]).toEqual([{ playing: true, flows: true }, true, STEP])
    for (const step of restore.reverse()) step()
    expect([alone(), useSim.getState().playing, waveUnderWay(), state()]).toEqual([{ playing: false, flows: false }, false, false, kept])
  })

  it('starts nothing again while a run has the stage: a loop that travels beside the wave stays ended once the run and it are paused in mid clip, through the clip and after it', () => {
    useDoc.getState().addHomeLoop({ home: 'a', end: 'c' })
    expect(whyNoLoopTravels()).toBeNull()
    const restore: Array<() => void> = []
    direct(restore)
    film(0.5)
    useRun.getState().ensure()
    // The dots leave as the run comes, and the loop travels on until it is paused.
    expect([useRun.getState().run === null, alone(), clipSendsWave()]).toEqual([false, { playing: true, flows: false }, false])
    endPlayingAlone()
    film(1)
    expect([alone(), waveUnderWay()]).toEqual([{ playing: false, flows: false }, false])
    for (const step of restore.reverse()) step()
    expect(alone()).toEqual({ playing: false, flows: false })
  })

  it('sends no wave where no shape sends any more: with the last connector that carries data gone in mid clip a pause is not refused and stays a pause beside a loop, and the wave is sent again once the connector is back', () => {
    useDoc.getState().addHomeLoop({ home: 'a', end: 'c' })
    const restore: Array<() => void> = []
    direct(restore)
    film(0.5)
    expect(clipSendsWave()).toBe(true)
    useDoc.getState().removeEdges(['ab', 'bc'])
    // The loop travels on as the dots leave: that is what a pause finds to end.
    expect([clipSendsWave(), alone()]).toEqual([false, { playing: true, flows: false }])
    endPlayingAlone()
    film(1)
    expect([alone(), waveUnderWay()]).toEqual([{ playing: false, flows: false }, false])
    useDoc.getState().undo()
    film(STEP)
    expect([clipSendsWave(), alone(), waveUnderWay()]).toEqual([true, { playing: true, flows: true }, true])
    for (const step of restore.reverse()) step()
    expect([clipSendsWave(), alone()]).toEqual([false, { playing: false, flows: false }])
  })

  it('ends short once a person has ended what it films: no wave is sent again, a pause of a script is no longer refused, and the next clip takes its wave anew', () => {
    const kept = state()
    const restore: Array<() => void> = []
    direct(restore)
    film(0.5)
    expect([clipFilmsWave(), endsShort(true, 15), endClipOfWave()]).toEqual([true, false, true])
    endPlayingAlone()
    // The clip keeps one frame at the least, and a clip that films no wave is not ended by this.
    expect([clipFilmsWave(), clipSendsWave(), endsShort(true, 15), endsShort(true, 0), endsShort(false, 15)]).toEqual([false, false, true, false, false])
    film(1)
    expect([alone(), waveUnderWay(), endClipOfWave()]).toEqual([{ playing: false, flows: false }, false, false])
    for (const step of restore.reverse()) step()
    expect(state()).toEqual(kept)
    const next: Array<() => void> = []
    direct(next)
    expect([clipFilmsWave(), clipSendsWave(), endsShort(true, 15)]).toEqual([true, true, false])
    for (const step of next.reverse()) step()
    expect([clipFilmsWave(), endClipOfWave()]).toEqual([false, false])
  })
})

describe('a clip in AI factory of a drawing where a band of a Sankey plays and Play makes no run', () => {
  beforeEach(() => {
    takeRunOff()
    endPlayingAlone()
    const doc = loadSample('household-budget') as ArchDocument
    for (const edge of Object.values(doc.edges)) edge.factory = { role: 'uses' }
    useDoc.getState().setDocument(doc)
    useSim.getState().stop()
    useUI.getState().setAppMode('factory')
    return () => {
      endPlayingAlone()
      useUI.getState().setAppMode('basic')
    }
  })

  it('plays the dots ahead as a clip of Basic does, on and on through the clip with none sent again, and afterwards nothing plays', () => {
    const restore: Array<() => void> = []
    directFlow(true, restore)
    expect([useLoopsAlone.getState().flows, waveUnderWay(), flowEngine.stats.time > 2, flowEngine.packets.length > 3]).toEqual([true, false, true, true])
    const time = flowEngine.stats.time
    run(3)
    expect(flowEngine.stats.time).toBeCloseTo(time + 3, 5)
    for (const step of restore.reverse()) step()
    expect([useLoopsAlone.getState(), useSim.getState().playing, flowEngine.packets.length]).toEqual([{ playing: false, flows: false }, false, 0])
  })

  it('lets dots that play on and on already play on, through the clip and after it, whether the clip films them or not', () => {
    playAlone()
    run(1)
    for (const films of [true, false]) {
      const before = state()
      const restore: Array<() => void> = []
      directFlow(films, restore)
      expect([restore, useLoopsAlone.getState(), useSim.getState().playing, state()], String(films)).toEqual([[], { playing: true, flows: true }, true, before])
    }
  })
})

