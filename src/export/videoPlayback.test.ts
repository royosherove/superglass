import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { advancePlayback, beatRest, connectorLook, playhead, runBeats, stagePicture, stageScope, stationLook, useRun } from '../factory'
import type { CameraPose } from '../model/types'
import { loadSample } from '../samples'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { diagramIsMoving, standRunDown } from './capture'
import { captionSample, directPlayback, holdPlayback, planPlayback, playbackOnStage, returnToDiagram, stepArrivals, storyTravels, tellStory, whenStoryArrives } from './video'
import type { PlaybackPlan } from './video'
import { itByTheClock } from '../testing/time'

/**
 * What a clip does to the playback of the AI factory interface, and what it leaves behind (core, 4.2, 4.3 and
 * 5.2): the real store and the real clock, stepped the way the recorder steps the scene, on the example's story
 * with no load ("…and CI goes red once"): fourteen steps, the fifth told in the stop before it (a fold, 4.6), so
 * thirteen stops, each with its words.
 */

const STEP = 0.1
/** The told scenario the tests stand on, and how many stops it is told in. */
const TOLD = 's_told'
const STOPS = 13

/** Steps the playback's clock as the recorder does (exact, fixed steps) until it stops by itself. Returns what each frame saw. */
function record(most = 4000): Array<{ beat: number; time: number; caption: string | null }> {
  const frames: Array<{ beat: number; time: number; caption: string | null }> = []
  while (useRun.getState().playing && frames.length < most) {
    advancePlayback(STEP, true)
    const state = useRun.getState()
    frames.push({ beat: state.beat, time: playhead().time, caption: state.caption?.text ?? null })
  }
  return frames
}

/** How the playback stands, the part of a step that has glided in included. */
function standing() {
  const { playing, motion, speed, followCase, time, beat, caption, spotlight, lightBeats } = useRun.getState()
  return { playing, motion, speed, followCase, time, beat, caption, spotlight, lightBeats, head: playhead() }
}

function plan(motion?: Parameters<typeof planPlayback>[0]): PlaybackPlan {
  const made = planPlayback(motion, playbackOnStage())
  if (!made) throw new Error('There is nothing to record')
  return made
}

beforeEach(() => {
  const doc = loadSample('ticket-to-pull-request', CLASSIC_THEME)
  if (!doc) throw new Error('The example did not load')
  useUI.getState().setAppMode('factory')
  useUI.getState().setFactoryView('build')
  useDoc.getState().setDocument(doc)
  useUI.getState().setScenario(TOLD)
  const run = useRun.getState()
  run.setSpeed(1)
  run.setCaption(null)
  run.setSpotlight(null)
  run.follow(null)
  // What Build and Story play (2.3): the lead alone, which is worked out at once.
  run.wantPart('lead')
  run.rerun()
  run.restart()
  expect(useRun.getState().status).toBe('ready')
  expect(useRun.getState().motion).toBe('beats')
  expect(useRun.getState().part).toBe('lead')
})

describe('a clip of a told scenario', () => {
  it('goes through every step in order, each with its words, and stops by itself on the last', () => {
    const beats = runBeats()
    expect(beats.length).toBe(STOPS)
    const held = holdPlayback()
    const told = plan()
    expect(told).toMatchObject({ kind: 'steps', steps: STOPS, speed: 1, cut: false })
    const stop = directPlayback(told)
    expect(useRun.getState().playing).toBe(true)
    const frames = record()

    // Every step, once, first to last.
    const order = frames.map((frame) => frame.beat).filter((beat, index, all) => index === 0 || beat !== all[index - 1])
    expect(order).toEqual(beats.map((beat) => beat.index))
    // Each step is told with its own words for as long as it is on the stage.
    for (const frame of frames) expect(frame.caption).toBe(beats[frame.beat].say)
    // As long as the plan said: the playback's own length, to the frame.
    expect(Math.abs(frames.length * STEP - told.seconds)).toBeLessThanOrEqual(2 * STEP)
    expect(useRun.getState().playing).toBe(false)
    expect(frames[frames.length - 1].beat).toBe(STOPS - 1)

    stop()
    held.release()
  })

  it('leaves a playback that stood still exactly as it was found', () => {
    useRun.getState().seekBeat(5)
    const before = standing()
    const held = holdPlayback()
    const stop = directPlayback(plan({ speed: 4 }))
    record()
    expect(useRun.getState().speed).toBe(4)
    stop()
    held.release()
    expect(standing()).toEqual(before)
    // Twice is once: a clip gives the playback back before the capture ends and again when it is all over.
    held.release()
    expect(standing()).toEqual(before)
  })

  it('leaves a playback that was playing, half-way into a step, playing on from that very place', () => {
    const run = useRun.getState()
    run.seekBeat(5)
    run.setSpeed(2)
    run.play()
    for (let i = 0; i < 2; i++) advancePlayback(STEP, true)
    const before = standing()
    expect(before.playing).toBe(true)
    expect(before.head.cursor).toMatchObject({ at: 'beat' })

    const held = holdPlayback()
    // Held: nothing of it moves while the clip gets ready.
    expect(useRun.getState().playing).toBe(false)
    const stop = directPlayback(plan())
    record()
    stop()
    held.release()
    expect(standing()).toEqual(before)
    useRun.getState().pause()
  })

  it('puts the words that were on the stage back, and keeps its hands off words a view puts there itself', () => {
    const mine = { text: 'What the view had to say' }
    useRun.getState().setCaption(mine)
    const held = holdPlayback()
    const stop = directPlayback(plan({ speed: 16 }))
    const frames = record()
    expect(frames.every((frame) => frame.caption === runBeats()[frame.beat].say)).toBe(true)
    stop()
    held.release()
    expect(useRun.getState().caption).toBe(mine)

    // A view that tells each step in its own words is left to it.
    useRun.getState().setCaption(null)
    const tells = useRun.subscribe((state, previous) => {
      if (state.beat !== previous.beat) useRun.getState().setCaption({ text: `The view's words for step ${state.beat + 1}` })
    })
    const again = holdPlayback()
    const stopAgain = directPlayback(plan({ speed: 16 }))
    const told = record()
    tells()
    expect(told.filter((frame) => frame.beat > 0).every((frame) => frame.caption === `The view's words for step ${frame.beat + 1}`)).toBe(true)
    stopAgain()
    again.release()
  })

  it('leaves the words to the Story view, which dresses the stage for every step itself', () => {
    useUI.getState().setFactoryView('story')
    const held = holdPlayback()
    const stop = directPlayback(plan({ speed: 16 }))
    const frames = record()
    expect(frames.length).toBeGreaterThan(STOPS)
    expect(frames.every((frame) => frame.caption === null)).toBe(true)
    stop()
    held.release()
  })
})

describe('a clip of a run in time', () => {
  beforeEach(() => {
    useUI.getState().setFactoryView('simulate')
    expect(useRun.getState().motion).toBe('time')
  })

  it('plays the whole run from its start to its end, at the playback\'s own pace, and stops', () => {
    const ended = useRun.getState().run?.ended ?? 0
    expect(ended).toBeGreaterThan(45)
    useRun.getState().seek(ended / 3)
    const before = standing()
    const held = holdPlayback()
    const whole = plan()
    expect(whole).toMatchObject({ kind: 'time', seconds: 45, from: 0, fromPlayhead: false })
    const stop = directPlayback(whole)
    const frames = record()
    expect(frames[0].time).toBeLessThan(ended / 100)
    expect(frames.every((frame, index) => index === 0 || frame.time >= frames[index - 1].time)).toBe(true)
    expect(frames[frames.length - 1].time).toBeCloseTo(ended, 6)
    expect(Math.abs(frames.length * STEP - 45)).toBeLessThanOrEqual(2 * STEP)
    expect(useRun.getState().playing).toBe(false)
    stop()
    held.release()
    expect(standing()).toEqual(before)
  })

  it('starts where the playhead stood when asked to, and puts it back there', () => {
    const ended = useRun.getState().run?.ended ?? 0
    useRun.getState().seek(ended / 2)
    const before = standing()
    const held = holdPlayback()
    expect(held.time).toBeCloseTo(ended / 2, 6)
    const rest = plan({ from: 'playhead', speed: 2 })
    expect(rest).toMatchObject({ kind: 'time', fromPlayhead: true, speed: 2 })
    expect(rest.seconds).toBeCloseTo(45 / 4, 6)
    const stop = directPlayback(rest)
    const frames = record()
    expect(frames[0].time).toBeGreaterThan(ended / 2)
    expect(frames[frames.length - 1].time).toBeCloseTo(ended, 6)
    expect(Math.abs(frames.length * STEP - rest.seconds)).toBeLessThanOrEqual(2 * STEP)
    stop()
    held.release()
    expect(standing()).toEqual(before)
  })

  it('records a told scenario step by step from a view that plays in time, and gives the view its motion back', () => {
    const before = standing()
    const held = holdPlayback()
    const told = plan({ playback: 'steps', speed: 16 })
    expect(told.kind).toBe('steps')
    const stop = directPlayback(told)
    expect(useRun.getState().motion).toBe('beats')
    const frames = record()
    expect(frames[frames.length - 1].beat).toBe(STOPS - 1)
    stop()
    held.release()
    expect(standing()).toEqual(before)
  })
})

describe('a capture without the run', () => {
  it('gives a playing playback back playing after a clip without the run, whichever of the two lets go last', () => {
    const run = useRun.getState()
    run.seekBeat(4)
    run.play()
    advancePlayback(STEP, true)
    const before = standing()
    expect(before.playing).toBe(true)

    // The clip holds the playback, then the capture stands the run down: it finds the playback held.
    const held = holdPlayback()
    const restore = standRunDown()
    expect(useRun.getState().playing).toBe(false)
    // Given back before the capture ends, put back "as found" by the capture, and given back once more at the end.
    held.release()
    restore()
    expect(useRun.getState().playing).toBe(false)
    held.release()
    expect(standing()).toEqual(before)
    useRun.getState().pause()
  })

  it('takes the run off the stage for as long as it lasts, pauses the playback, and puts both back as they were', () => {
    const lit = { nodes: ['agent'], edges: [] }
    const run = useRun.getState()
    run.seekBeat(4)
    run.setSpotlight(lit)
    run.play()
    advancePlayback(STEP, true)
    const before = standing()
    expect(before.playing).toBe(true)
    expect(stagePicture()).not.toBeNull()
    // Something else is lit: the trigger of the story is stepped back.
    expect(stationLook('new_ticket').emphasis).toBeLessThan(1)

    const restore = standRunDown()
    // The stage answers as if there were no run: no picture, nothing stepped back, nothing glowing…
    expect(stagePicture()).toBeNull()
    expect(stationLook('new_ticket')).toMatchObject({ emphasis: 1, pulse: 0, badge: null, now: null })
    expect(connectorLook('new_ticket_to_agent')).toMatchObject({ emphasis: 1, glow: 0, now: null })
    // …while the store keeps the run, what a view lit and its words, and the playback only stands still.
    expect(useRun.getState()).toMatchObject({ playing: false, status: 'ready', spotlight: lit, beat: before.beat })
    expect(useRun.getState().run).not.toBeNull()
    // The moment of watching the capture lets go by moves nothing of a playback that is paused.
    for (let i = 0; i < 10; i++) advancePlayback(STEP, true)

    restore()
    expect(stagePicture()).not.toBeNull()
    expect(standing()).toEqual(before)
    expect(useRun.getState().spotlight).toBe(lit)
    useRun.getState().pause()
    useRun.getState().setSpotlight(null)
  })
})

/** A story that goes inside the CI pipeline: the first stop that is told inside it, and the first that is outside again. */
const INSIDE = 7
const OUT_AGAIN = 9

/**
 * The CI pipeline of the example gets a diagram of its own (Checkout, Build, Test), and a told scenario whose
 * eighth and ninth stops are told inside it: seven stops outside (eight steps, one of them a fold), two inside,
 * three outside again (core, I5).
 */
function storyThroughTheCiPipeline(): { ciId: string } {
  const store = () => useDoc.getState()
  const told = store().doc.factory?.scenarios.find((scenario) => scenario.id === TOLD)
  if (!told?.steps) throw new Error('The example has no told scenario')
  // "CI" is the eighth step: the pull request goes to the CI pipeline.
  const ciId = store().doc.edges[told.steps[7].hops[0].edge].target.nodeId
  const diagramId = store().createSubDiagram(ciId, 'Inside CI')
  if (!diagramId || !store().enterDiagram(ciId)) throw new Error('The CI pipeline did not get a diagram')
  const layerId = store().doc.layers[0].id
  const checkout = store().addNode({ layerId, x: -320, z: 0, label: 'Checkout' })
  const build = store().addNode({ layerId, x: 0, z: 0, label: 'Build' })
  const test = store().addNode({ layerId, x: 320, z: 0, label: 'Test' })
  const first = store().addEdge({ source: checkout, target: build })
  const second = store().addEdge({ source: build, target: test })
  if (!first || !second) throw new Error('The inner connectors were not made')
  store().exitDiagram()
  const steps = [
    ...told.steps.slice(0, 8),
    { id: 'in1', hops: [{ edge: first, diagram: diagramId }], say: 'Inside the pipeline, the code is built.', title: 'Build' },
    { id: 'in2', hops: [{ edge: second, diagram: diagramId }], say: 'Then the tests run.', title: 'Test' },
    ...told.steps.slice(11),
  ]
  const { id: _id, ...rest } = told
  useUI.getState().setScenario(store().addScenario({ ...rest, name: 'Into the CI pipeline', steps }))
  useRun.getState().rerun()
  useRun.getState().restart()
  expect(useRun.getState().status).toBe('ready')
  expect(runBeats().map((beat) => beat.scope)).toEqual(['', '', '', '', '', '', '', ciId, ciId, '', '', ''])
  return { ciId }
}

/**
 * A camera as the stage's rig is: a move that is animated arrives only as frames go by (0.6 s of them), and
 * the promise of `setPose` resolves when it has. `frame(seconds)` is one frame.
 */
function cameraMovedByFrames(): { api: CameraApi; frame: (seconds: number) => void; moves: () => number } {
  let pose: CameraPose = { position: [0, 800, 600], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
  let move: { to: CameraPose; left: number; done: () => void } | null = null
  let animated = 0
  const arrive = (): void => {
    if (!move) return
    const { to, done } = move
    move = null
    pose = to
    done()
  }
  const api: CameraApi = {
    setView: () => undefined,
    fit: () => undefined,
    zoomBy: () => undefined,
    zoomTo: () => undefined,
    panBy: () => undefined,
    orbitBy: () => undefined,
    getPose: () => pose,
    setPose: (to, opts) => {
      arrive()
      if (opts?.animate === false) {
        pose = to
        return Promise.resolve()
      }
      animated++
      return new Promise<void>((resolve) => {
        move = { to, left: 0.6, done: resolve }
      })
    },
    setInputEnabled: () => undefined,
    getZoomPercent: () => 100,
  }
  return {
    api,
    frame: (seconds) => {
      if (!move) return
      move.left -= seconds
      if (move.left <= 0) arrive()
    },
    moves: () => animated,
  }
}

describe('a clip of a story that goes inside a shape', () => {
  afterEach(() => {
    bridge.camera = null
  })

  it('waits for the stage on the way in and on the way out, shows every step in its own diagram, and leaves the stage where it was', async () => {
    const { ciId } = storyThroughTheCiPipeline()
    const camera = cameraMovedByFrames()
    bridge.camera = camera.api
    const posed = camera.api.getPose()
    useRun.getState().seekBeat(2)
    const before = standing()
    const held = holdPlayback()
    expect(held.scope).toBe('')
    const told = plan({ speed: 2 })
    expect(told).toMatchObject({ kind: 'steps', steps: 12, travels: true })
    const stop = directPlayback(told)

    const frames: Array<{ beat: number; scope: string }> = []
    let waits = 0
    let given = 0
    while (useRun.getState().playing && frames.length < 4000) {
      advancePlayback(STEP, true)
      if (storyTravels()) {
        waits++
        const at = playhead().cursor
        // A frame of the stage's own, as the capture gives it: the scene is stepped, the camera with it.
        const arrived = await whenStoryArrives((seconds) => {
          given += seconds
          camera.frame(seconds)
          advancePlayback(seconds, true)
        })
        expect(arrived).toBe(true)
        // Nothing of the story went by while the stage was on its way.
        expect(playhead().cursor).toEqual(at)
        expect(diagramIsMoving()).toBe(false)
      }
      frames.push({ beat: useRun.getState().beat, scope: stageScope() })
    }

    // Twice: into the pipeline, and out of it. The way out ends with the camera going back, which took frames.
    expect(waits).toBe(2)
    expect(camera.moves()).toBe(1)
    expect(given).toBeGreaterThanOrEqual(0.6)
    // Every step in order, and no frame of a step with another diagram on the stage than the one it is told in.
    const beats = runBeats()
    expect(frames.map((frame) => frame.beat).filter((beat, index, all) => index === 0 || beat !== all[index - 1])).toEqual(beats.map((beat) => beat.index))
    for (const frame of frames) expect(frame.scope).toBe(beats[frame.beat].scope)
    expect(frames.filter((frame) => frame.scope === ciId).length).toBeGreaterThan(4)
    // As long as planned: the way there and back costs the clip no frame.
    expect(Math.abs(frames.length * STEP - told.seconds)).toBeLessThanOrEqual(2 * STEP)
    expect(useRun.getState().playing).toBe(false)
    expect(frames[frames.length - 1]).toEqual({ beat: 11, scope: '' })

    stop()
    held.release()
    await returnToDiagram(held.scope, posed)
    expect(stageScope()).toBe('')
    expect(camera.api.getPose()).toEqual(posed)
    expect(standing()).toEqual(before)
  }, 20_000)

  it('asked for while the stage stands inside the shape: goes out for the first step, and comes back in when it is done', async () => {
    const { ciId } = storyThroughTheCiPipeline()
    const camera = cameraMovedByFrames()
    bridge.camera = camera.api
    const pump = (seconds: number): void => {
      camera.frame(seconds)
      advancePlayback(seconds, true)
    }
    // The stage goes inside for the first stop that is told there, as it does for a person who steps there.
    useRun.getState().seekBeat(INSIDE)
    expect(await whenStoryArrives(pump)).toBe(true)
    expect(stageScope()).toBe(ciId)
    const inside: CameraPose = { position: [40, 300, 200], target: [40, 0, 0], projection: 'perspective', zoom: 1 }
    await camera.api.setPose(inside, { animate: false })
    const before = standing()

    const held = holdPlayback()
    expect(held.scope).toBe(ciId)
    const told = plan({ speed: 4 })
    expect(told.travels).toBe(true)
    const stop = directPlayback(told)
    const frames: Array<{ beat: number; scope: string }> = []
    while (useRun.getState().playing && frames.length < 4000) {
      advancePlayback(STEP, true)
      if (storyTravels()) expect(await whenStoryArrives(pump)).toBe(true)
      frames.push({ beat: useRun.getState().beat, scope: stageScope() })
    }
    const beats = runBeats()
    expect(frames[0]).toEqual({ beat: 0, scope: '' })
    for (const frame of frames) expect(frame.scope).toBe(beats[frame.beat].scope)
    expect(frames[frames.length - 1]).toEqual({ beat: 11, scope: '' })

    // Given back: the playback stands on that stop again, the stage inside the shape, the camera where it was.
    stop()
    held.release()
    await returnToDiagram(held.scope, inside)
    expect(stageScope()).toBe(ciId)
    expect(camera.api.getPose()).toEqual(inside)
    expect(standing()).toEqual(before)
  }, 20_000)

  it('needs the frames it gives the stage: with none the way out of a shape never ends, and the wait says so', async () => {
    const { ciId } = storyThroughTheCiPipeline()
    const camera = cameraMovedByFrames()
    bridge.camera = camera.api
    // The way in ends by itself.
    useRun.getState().seekBeat(INSIDE)
    expect(await whenStoryArrives(null)).toBe(true)
    expect(stageScope()).toBe(ciId)
    // The way out ends with the camera going back to where it was, and a capture has stopped the frame loop:
    // this is what a clip ran into before it gave the stage frames of its own.
    useRun.getState().seekBeat(OUT_AGAIN)
    await expect(whenStoryArrives(null, undefined, 1500)).rejects.toThrow('The diagram is still opening or closing')
    expect(diagramIsMoving()).toBe(true)
    // Given frames, the same move arrives.
    expect(await whenStoryArrives((seconds) => camera.frame(seconds))).toBe(true)
    expect(stageScope()).toBe('')
    expect(diagramIsMoving()).toBe(false)
  }, 20_000)

  it('does not wait for a stage that cannot get there, and says so', async () => {
    const { ciId } = storyThroughTheCiPipeline()
    useRun.getState().seekBeat(INSIDE - 1)
    expect(storyTravels()).toBe(false)
    // The step in hand is told inside the pipeline while the stage, by the person's own hand, shows the main diagram.
    useRun.getState().seekBeat(INSIDE)
    expect(await whenStoryArrives(null)).toBe(true)
    expect(stageScope()).toBe(ciId)
    useDoc.getState().exitDiagram()
    expect(storyTravels()).toBe(true)
    expect(await whenStoryArrives(null)).toBe(false)
    // And a wait that is cancelled ends at once.
    const cancelled = new AbortController()
    cancelled.abort()
    await expect(whenStoryArrives(null, cancelled.signal)).rejects.toMatchObject({ name: 'AbortError' })
  }, 20_000)

  itByTheClock('gives up the wait for a stage that cannot get there in under four seconds', async () => {
    storyThroughTheCiPipeline()
    useRun.getState().seekBeat(INSIDE - 1)
    useRun.getState().seekBeat(INSIDE)
    await whenStoryArrives(null)
    useDoc.getState().exitDiagram()
    const began = performance.now()
    await whenStoryArrives(null)
    // By the clock: the wait for the stage gives up on a real timer of its own.
    expect(performance.now() - began).toBeLessThan(4000)
  }, 20_000)
})

describe('the colours of a GIF that tells the steps', () => {
  it('has a step\'s words on the stage while the colours are learnt, and takes them off again', () => {
    const told = plan()
    expect(useRun.getState().caption).toBeNull()
    const unsay = captionSample(told)
    const sample = useRun.getState().caption
    const longest = runBeats().reduce((longest, beat) => (beat.say.trim().length > longest.length ? beat.say.trim() : longest), '')
    expect(sample).toEqual({ text: longest })
    expect(longest.length).toBeGreaterThan(20)
    unsay()
    expect(useRun.getState().caption).toBeNull()
    // Twice is once.
    unsay()
    expect(useRun.getState().caption).toBeNull()
  })

  it('leaves words a view has on the stage as they are, and the Story view and a clip in time to themselves', () => {
    const mine = { text: 'What the view had to say' }
    useRun.getState().setCaption(mine)
    captionSample(plan())()
    expect(useRun.getState().caption).toBe(mine)
    useRun.getState().setCaption(null)

    const inTime = plan({ playback: 'time' })
    expect(inTime.kind).toBe('time')
    const none = captionSample(inTime)
    expect(useRun.getState().caption).toBeNull()
    none()

    useUI.getState().setFactoryView('story')
    const story = captionSample(plan({ playback: 'steps' }))
    expect(useRun.getState().caption).toBeNull()
    story()
  })
})

/* ------------------------------------------------------------------ a story (9.9) */

describe('a story as a clip', () => {
  /** The words the Story view has on the stage: a title before the first step, each step's own after it. */
  const TITLE = 'A ticket becomes a merged pull request, told step by step for whoever was not there.'
  let unsay: (() => void) | null = null

  /** A Story view as the playback sees it: its words on the stage at the title and at every step. */
  function tellItsWords(): void {
    const say = (): void => {
      const { beat } = useRun.getState()
      const step = runBeats()[beat]
      useRun.getState().setCaption(step ? { title: `Step ${beat + 1}`, text: step.say } : { title: 'The story', text: TITLE })
    }
    unsay = useRun.subscribe((state, before) => {
      if (state.beat !== before.beat) say()
    })
    say()
  }

  /** Records the story as the recorder does: `fps` frames a second, the telling asked before and after every frame. */
  function recordStory(told: PlaybackPlan, fps = 10, most = 20_000): Array<{ beat: number; caption: string | null; playing: boolean; held: boolean }> {
    const telling = tellStory(told, fps)
    const frames: Array<{ beat: number; caption: string | null; playing: boolean; held: boolean }> = []
    for (let index = 0; index < most; index++) {
      telling.frame(index)
      if (telling.began() && index > 0 && !useRun.getState().playing) break
      advancePlayback(1 / fps, true)
      if (telling.told()) break
      const state = useRun.getState()
      frames.push({ beat: state.beat, caption: state.caption?.title ?? null, playing: state.playing, held: state.cameraHeld })
    }
    return frames
  }

  afterEach(() => {
    unsay?.()
    unsay = null
    useRun.getState().setCaption(null)
  })

  it('holds the title for as long as it takes to read, then tells every stop in order and ends when the last rest has', () => {
    useRun.getState().setSpeed(4)
    useRun.getState().seekBeat(5)
    const before = standing()
    const held = holdPlayback()
    useRun.getState().restart()
    tellItsWords()
    const beats = runBeats()
    const told = planPlayback({ playback: 'story', speed: 16 }, { ...playbackOnStage(0)!, title: TITLE })
    if (!told?.story) throw new Error('There is no story to record')
    expect(told).toMatchObject({ kind: 'steps', speed: 1, cut: false, steps: beats.length, story: { first: 1, last: beats.length } })
    const titleSeconds = beatRest({ text: TITLE })
    expect(told.story.title).toBeCloseTo(titleSeconds, 9)

    const frames = recordStory(told)
    // The title first, for its reading time, nothing playing; the first stop leaves when it is up.
    const title = frames.findIndex((frame) => frame.beat >= 0)
    expect(title).toBe(Math.round(titleSeconds * 10))
    expect(frames.slice(0, title).every((frame) => frame.caption === 'The story' && !frame.playing)).toBe(true)
    // Then every stop, once, in order, each with its own words, at speed 1 whatever the stage had.
    const order = frames.map((frame) => frame.beat).filter((beat, index, all) => index === 0 || beat !== all[index - 1])
    expect(order).toEqual([-1, ...beats.map((beat) => beat.index)])
    for (const frame of frames.slice(title)) expect(frame.caption).toBe(`Step ${frame.beat + 1}`)
    expect(useRun.getState().speed).toBe(1)
    // The camera is held on the step for the whole clip.
    expect(frames.every((frame) => frame.held)).toBe(true)
    // As long as the plan said, to two frames: a story that is told takes what the dialog said it would.
    expect(Math.abs(frames.length / 10 - told.seconds)).toBeLessThanOrEqual(0.2)
    // It stopped by itself, at rest on its last stop.
    expect(useRun.getState()).toMatchObject({ playing: false, beat: beats.length - 1 })

    unsay?.()
    unsay = null
    useRun.getState().setCaption(null)
    held.release()
    expect(standing()).toEqual(before)
  })

  it('draws the frame a step begins in again, so that what the step brings onto the stage is in its first frame (6.6)', async () => {
    useRun.getState().restart()
    let drawn = 0
    const arrived = stepArrivals({ render: () => void drawn++ })
    // Nothing changed since the frame before: the frame is kept as it was drawn.
    expect(await arrived()).toBe(false)
    expect(drawn).toBe(0)
    // The story leaves for its first stop in this frame.
    useRun.getState().seekBeat(0)
    expect(await arrived()).toBe(true)
    expect(drawn).toBe(1)
    expect(await arrived()).toBe(false)
    // Within a stop nothing is drawn twice.
    advancePlayback(0.05, true)
    expect(await arrived()).toBe(false)
    // A step that brings parts in: the shown set changed in the frame.
    useUI.getState().showOnly(Object.keys(useDoc.getState().doc.nodes).slice(0, 4), 'story')
    expect(await arrived()).toBe(true)
    expect(drawn).toBe(2)
    useUI.getState().showOnly(null)
    expect(await arrived()).toBe(true)
    expect(await arrived()).toBe(false)
    expect(drawn).toBe(3)
  })

  it('a longer caption rests longer', () => {
    useRun.getState().restart()
    tellItsWords()
    const told = planPlayback({ playback: 'story' }, { ...playbackOnStage(0)!, title: TITLE })
    if (!told) throw new Error('There is no story to record')
    const frames = recordStory(told, 20)
    const beats = runBeats()
    const count = (beat: number) => frames.filter((frame) => frame.beat === beat).length
    const byLength = beats.map((beat, index) => ({ length: beat.say.trim().length, frames: count(index) })).sort((a, b) => a.length - b.length)
    expect(byLength[byLength.length - 1].length).toBeGreaterThan(byLength[0].length)
    expect(byLength[byLength.length - 1].frames).toBeGreaterThan(byLength[0].frames)
    for (const [index, beat] of beats.entries()) {
      // The glide, 0.9 s, and the reading time of its words: to a frame or two.
      expect(Math.abs(count(index) / 20 - (0.9 + beatRest({ text: beat.say })))).toBeLessThanOrEqual(0.15)
    }
  })

  it('a range of stops starts at rest on the stop before, with no title, and ends when the rest on its last stop has', () => {
    useRun.getState().restart()
    tellItsWords()
    const told = planPlayback({ playback: 'story', steps: [3, 7] }, { ...playbackOnStage(0)!, title: TITLE })
    if (!told?.story) throw new Error('There is no story to record')
    expect(told).toMatchObject({ steps: 5, cut: false, story: { first: 3, last: 7, title: 0 } })
    const telling = tellStory(told, 10)
    // Made ready at rest on stop 2, the one before; nothing plays until the first frame is asked for.
    expect(useRun.getState()).toMatchObject({ beat: 1, playing: false })
    expect(playhead().cursor).toMatchObject({ at: 'beat', progress: 1 })
    expect(telling.began()).toBe(false)

    const frames = recordStory(told)
    // No title: the first frame is stop 3 leaving the place of stop 2. Stops 3 to 7 and nothing after.
    expect(frames[0].beat).toBe(2)
    const order = frames.map((frame) => frame.beat).filter((beat, index, all) => index === 0 || beat !== all[index - 1])
    expect(order).toEqual([2, 3, 4, 5, 6])
    expect(frames.every((frame) => frame.caption !== 'The story')).toBe(true)
    expect(Math.abs(frames.length / 10 - told.seconds)).toBeLessThanOrEqual(0.2)
    // The story itself had gone on to stop 8: that frame is not in the clip.
    expect(useRun.getState().beat).toBe(7)
    useRun.getState().pause()
  })
})
