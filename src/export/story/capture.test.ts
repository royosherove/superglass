import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { advancePlayback, playhead, runBeats, useRun } from '../../factory'
import type { Storyboard, StoryFrame } from '../../factory/story'
import type { CameraPose, ID } from '../../model/types'
import { loadSample } from '../../samples'
import { bridge } from '../../scene/bridge'
import type { CameraApi } from '../../scene/bridge'
import { legendCorner } from '../../scene/factory/stageText'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { startViewLifecycle } from '../../ui/factory/lifecycle'
import { registerFactoryView } from '../../ui/factory/slots'
import { withCaptureLock } from '../capture'
import { captureImage } from '../image'
import { captureStory, resultsCaption, stageFor, stageInTurn } from './capture'

/**
 * What a capture of a story, or of a scenario's results, does to the stage and what it leaves behind
 * (docs/design/ai-factory-spec.md, 13: "the scene is the picture", "nothing is disturbed"): the real stores, the
 * real playback and the real lifecycle of the views, with stand-in views (a Story that puts a caption and a name
 * tag on the stage at every step, as the real one does) and a stand-in for the picture itself.
 */

vi.mock('../image', () => ({ captureImage: vi.fn() }))

/** The told scenario of the example: fourteen steps, one piece of work, no load. */
const TOLD = 's_told'
/** One with a load: what the scenario lists is more than its lead. */
const WITH_LOAD = 's_ticket'

/* ------------------------------------------------------------------ stand-ins */

interface Seen {
  view: AnyView
  part: string
  beat: number
  caption: string | null
  plates: string[]
  exporting: boolean
  playing: boolean
  motion: string
  /** The corner the legend's plate stands in as the picture is taken. */
  legend: string
  options: unknown
}

/** What the stage showed each time a picture was taken. */
let pictures: Seen[] = []
/** Called while a picture is being taken: a test aborts from here. */
let duringPicture: ((index: number) => void) | null = null

function standInForThePicture(): void {
  vi.mocked(captureImage).mockImplementation((options) => {
    const run = useRun.getState()
    const ui = useUI.getState()
    const index = pictures.length
    pictures.push({
      view: ui.factoryView,
      part: run.part,
      beat: run.beat,
      caption: run.caption?.text ?? null,
      plates: run.callouts.map((callout) => callout.text),
      exporting: ui.exporting,
      playing: run.playing,
      motion: run.motion,
      legend: legendCorner(),
      options,
    })
    duringPicture?.(index)
    return Promise.resolve({ blob: new Blob([]), dataUrl: `data:image/jpeg;base64,picture${index}`, width: options?.width ?? 0, height: options?.height ?? 0 })
  })
}

/** How often the stand-in Story was entered and left. */
let story = { entered: 0, left: 0 }
let unregister: Array<() => void> = []
let stopLifecycle: (() => void) | null = null
let frames: ReturnType<typeof setInterval> | null = null

/** A Story view as the stage sees it: a caption and a name tag for the step in hand, set again at every step, taken off when it closes. */
function standInStory(tagAt: ID) {
  let stop: (() => void) | null = null
  const dress = (): void => {
    const { beat, run } = useRun.getState()
    if (!run) return
    const step = runBeats()[beat]
    useRun.getState().setCaption(beat < 0 || !step ? { title: 'The title', text: 'Thirteen steps. Press the key to begin.' } : { title: `Step ${beat + 1}`, text: step.say })
    useRun.getState().setCallouts('story', beat < 0 ? [] : [{ id: 'tag', at: { node: tagAt }, text: `name tag at step ${beat + 1}` }])
  }
  return {
    part: 'lead' as const,
    needsRun: true,
    enter: () => {
      story.entered++
      stop = useRun.subscribe((state, before) => {
        if (state.beat !== before.beat || state.run !== before.run || state.motion !== before.motion) dress()
      })
      dress()
    },
    leave: () => {
      story.left++
      stop?.()
      stop = null
      useRun.getState().setCaption(null)
      useRun.getState().setCallouts('story', [])
    },
  }
}

/** Where the stand-in camera stands once it has framed everything. */
const FRAMED: CameraPose = { position: [100, 200, 300], target: [50, 0, 50], zoom: 1, projection: 'perspective' }

/** What the stage was like each time the camera was asked to frame something. */
interface Fit {
  what: unknown
  options: unknown
  view: AnyView
  exporting: boolean
  beat: number
}

/** A camera that is where it was put, and frames everything from one place. */
function standInCamera(): { api: CameraApi; placed: () => number; fits: Fit[] } {
  let pose: CameraPose = { position: [10, 20, 30], target: [0, 0, 0], zoom: 1, projection: 'perspective' }
  let placed = 0
  const fits: Fit[] = []
  const api = {
    getPose: () => pose,
    setPose: (to: CameraPose) => {
      pose = to
      placed++
      return Promise.resolve()
    },
    fit: (what: unknown, options: unknown) => {
      fits.push({ what, options, view: useUI.getState().factoryView, exporting: useUI.getState().exporting, beat: useRun.getState().beat })
      pose = FRAMED
    },
    setInputEnabled: () => undefined,
  } as unknown as CameraApi
  return { api, placed: () => placed, fits }
}

/** Everything a capture must leave as it found it. */
function standing() {
  const ui = useUI.getState()
  const run = useRun.getState()
  return {
    view: ui.factoryView,
    sidePanel: ui.sidePanel,
    exporting: ui.exporting,
    shown: ui.shownNodeIds,
    shownBy: ui.shownBy,
    selection: ui.selection,
    scenario: ui.scenarioId,
    diagram: useDoc.getState().doc.openDiagramId ?? null,
    part: run.part,
    status: run.status,
    playing: run.playing,
    motion: run.motion,
    beat: run.beat,
    time: run.time,
    speed: run.speed,
    followCase: run.followCase,
    cameraHeld: run.cameraHeld,
    whatIf: run.whatIf,
    comparing: run.comparing,
    caption: run.caption,
    plates: run.callouts.map((callout) => callout.text),
    head: playhead(),
    pose: bridge.camera?.getPose() ?? null,
  }
}

/** A board of the story on the stage, as the Story view's pure half makes it: the title, every step, the end. */
function board(): Storyboard {
  const beats = runBeats()
  const frame = (kind: StoryFrame['kind'], beat: number, number: number | null, say: string): StoryFrame => ({ kind, beat, number, title: '', say, notes: '', moves: '', tone: 'plain', facts: '' })
  return {
    scenarioId: TOLD,
    name: 'The story',
    about: '',
    lead: '',
    frames: [frame('title', -1, null, 'The title'), ...beats.map((beat, index) => frame('step', index, index + 1, beat.say)), frame('end', beats.length - 1, null, 'How it went')],
    endLine: '',
    seconds: 0,
  }
}

/** The writes of the view the browser remembers. */
let remembered: string[] = []
/** The stand-in camera of the test in hand. */
let camera: ReturnType<typeof standInCamera>

/** Waits for the run on the stage to be worked out: the other part of a scenario is worked out a moment after it is asked for. */
async function whole(): Promise<void> {
  for (let tries = 0; tries < 500 && useRun.getState().status !== 'ready'; tries++) await new Promise((resolve) => setTimeout(resolve, 10))
  expect(useRun.getState().status).toBe('ready')
}

beforeEach(async () => {
  pictures = []
  duringPicture = null
  story = { entered: 0, left: 0 }
  remembered = []
  standInForThePicture()
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: (key: string, value: string) => {
      if (key === 'superglass.factoryView') remembered.push(value)
    },
    removeItem: () => undefined,
  })
  const doc = loadSample('ticket-to-pull-request', CLASSIC_THEME)
  if (!doc) throw new Error('The example did not load')
  useUI.getState().setAppMode('factory')
  useUI.setState({ factoryView: 'build', sidePanel: 'design', exporting: false })
  useDoc.getState().setDocument(doc)
  useUI.getState().setScenario(TOLD)
  useUI.getState().showOnly(null)
  useUI.getState().clearSelection()
  camera = standInCamera()
  bridge.camera = camera.api
  const tagAt = Object.keys(doc.nodes)[0]
  unregister = [
    registerFactoryView('build', { part: 'lead' }),
    registerFactoryView('story', standInStory(tagAt)),
    registerFactoryView('simulate', { part: 'load', needsRun: true }),
    registerFactoryView('observe', { part: 'keep', needsRun: true }),
  ]
  stopLifecycle = startViewLifecycle()
  // The lifecycle looks at the open view once every module has loaded.
  await Promise.resolve()
  await Promise.resolve()
  const run = useRun.getState()
  run.setSpeed(1)
  run.follow(null)
  run.setPart('lead')
  run.rerun()
  // A slow computer works the run out in more than its first slice: the rows begin when it is whole.
  await whole()
  run.setMotion('beats')
  run.restart()
  expect(useRun.getState().status).toBe('ready')
  expect(runBeats().length).toBeGreaterThan(5)
  // The stage draws frames by itself, as it does in the app: what is lit eases in, and the stage comes to rest.
  frames = setInterval(() => advancePlayback(0.1, true), 5)
  remembered = []
})

afterEach(async () => {
  if (frames !== null) clearInterval(frames)
  frames = null
  if (useRun.getState().playing) useRun.getState().pause()
  stopLifecycle?.()
  stopLifecycle = null
  for (const stop of unregister.splice(0)) stop()
  await Promise.resolve()
  bridge.camera = null
  useUI.setState({ exporting: false })
  useUI.getState().showOnly(null)
  vi.unstubAllGlobals()
})

/* ------------------------------------------------------------------ the story on the stage */

describe('stageFor, a story', () => {
  it('opens the Story view at the title, on the lead, from Build, without the browser remembering it', async () => {
    useRun.getState().seekBeat(5)
    const back = await stageFor('story')
    const ui = useUI.getState()
    const run = useRun.getState()
    expect(ui.factoryView).toBe('story')
    expect(story).toEqual({ entered: 1, left: 0 })
    expect(run).toMatchObject({ part: 'lead', status: 'ready', motion: 'beats', beat: -1, playing: false })
    // The view itself tells the story: its title is on the stage.
    expect(run.caption).toMatchObject({ title: 'The title' })
    // Held from here on: parts are simply there, the legend is in the picture, a directed camera stands down.
    expect(ui.exporting).toBe(true)
    // The legend stays at the bottom left for a clip (6.5): only the slides' pictures move it.
    expect(legendCorner()).toBe('bottomLeft')
    expect(remembered).toEqual([])
    await back()
    expect(remembered).toEqual([])
  })

  it('puts everything back as it was found: the view, the part, the step, what was shown, the selection, the camera', async () => {
    const ids = Object.keys(useDoc.getState().doc.nodes)
    useRun.getState().seekBeat(5)
    useUI.getState().showOnly(ids.slice(0, 4))
    useUI.getState().select({ nodeIds: [ids[1]], edgeIds: [] })
    const before = standing()
    expect(before).toMatchObject({ view: 'build', part: 'lead', beat: 5, shownBy: 'person', caption: null, plates: [] })

    const back = await stageFor('story')
    // The story moves the stage while it is told: on to its ninth step, with other shapes shown.
    useRun.getState().seekBeat(8)
    useUI.getState().showOnly(ids.slice(2, 9), 'story')
    await bridge.camera?.setPose({ position: [1, 2, 3], target: [4, 5, 6], zoom: 2, projection: 'perspective' })
    expect(useRun.getState().callouts.map((callout) => callout.text)).toEqual(['name tag at step 9'])
    await back()

    expect(standing()).toEqual(before)
    // Nothing of the story is left on the stage, and the view was entered and left once.
    expect(story).toEqual({ entered: 1, left: 1 })
    expect(remembered).toEqual([])
    // Twice is once.
    await back()
    expect(standing()).toEqual(before)
  })

  it('from Simulate, with the load playing in time: the lead is told, and the load plays on from where it was', async () => {
    useUI.getState().setScenario(WITH_LOAD)
    useUI.setState({ factoryView: 'simulate' })
    await whole()
    expect(useRun.getState()).toMatchObject({ part: 'load', motion: 'time', status: 'ready' })
    useRun.getState().seek(useRun.getState().run!.ended / 3)
    useRun.getState().play()
    const before = standing()
    expect(before.playing).toBe(true)

    const back = await stageFor('story')
    expect(useUI.getState().factoryView).toBe('story')
    expect(useRun.getState()).toMatchObject({ part: 'lead', motion: 'beats', beat: -1, playing: false })
    await back()

    const after = standing()
    // It plays on: the playhead may have moved on by the frames drawn since.
    expect(after.playing).toBe(true)
    useRun.getState().pause()
    expect({ ...after, time: 0, beat: 0, head: null, playing: null }).toEqual({ ...before, time: 0, beat: 0, head: null, playing: null })
    expect(after.time).toBeGreaterThanOrEqual(before.time)
  })

  it('from Observe, reading the load: the part a person chose is put back, not the one the view would open on', async () => {
    useUI.getState().setScenario(WITH_LOAD)
    useUI.setState({ factoryView: 'observe' })
    useRun.getState().setPart('load')
    await whole()
    useRun.getState().seek(120)
    const before = standing()
    expect(before).toMatchObject({ view: 'observe', part: 'load', motion: 'time' })
    const back = await stageFor('story')
    expect(useRun.getState().part).toBe('lead')
    await back()
    expect(standing()).toEqual(before)
  })

  it('told from Simulate, the lead keeps the step it was left on: each part has a playhead of its own (2.3)', async () => {
    useUI.getState().setScenario(WITH_LOAD)
    // The person reads the story to a stop in its middle, goes to Simulate, and comes back: the lead is where it was left.
    useUI.setState({ factoryView: 'story' })
    await whole()
    useRun.getState().seekBeat(5)
    useUI.setState({ factoryView: 'simulate' })
    await whole()
    useUI.setState({ factoryView: 'story' })
    await whole()
    const left = useRun.getState().beat
    expect(left).toBeGreaterThanOrEqual(5)
    expect(left).toBeLessThan(8)

    // Again, and this time the story is captured while Simulate is open.
    useUI.setState({ factoryView: 'simulate' })
    await whole()
    expect(useRun.getState()).toMatchObject({ part: 'load', motion: 'time' })
    useRun.getState().seek(90)
    const before = standing()
    const back = await stageFor('story')
    expect(useRun.getState()).toMatchObject({ part: 'lead', beat: -1 })
    // The story is told on to its ninth stop, as a clip or the slides do.
    useRun.getState().seekBeat(8)
    await back()
    expect(standing()).toEqual(before)

    // Back in Story: the stop the person left it on, not the one the capture ended on.
    useUI.setState({ factoryView: 'story' })
    await whole()
    expect(useRun.getState()).toMatchObject({ part: 'lead', motion: 'beats', beat: left })
  })

  it('in the Story view itself: nothing is opened or closed, and a set of parts the story holds is the story\'s again afterwards', async () => {
    const ids = Object.keys(useDoc.getState().doc.nodes)
    useUI.setState({ factoryView: 'story' })
    expect(story).toEqual({ entered: 1, left: 0 })
    useRun.getState().seekBeat(3)
    useUI.getState().showOnly(ids.slice(0, 5), 'story')
    const before = standing()
    expect(before).toMatchObject({ view: 'story', beat: 3, shownBy: 'story' })
    expect(before.caption).toMatchObject({ title: 'Step 4' })

    const back = await stageFor('story')
    expect(useRun.getState().beat).toBe(-1)
    useUI.getState().showOnly(null)
    await back()
    expect(standing()).toEqual(before)
    expect(story).toEqual({ entered: 1, left: 0 })
  })

  it('keeps a camera that was held on a piece of work held on it', async () => {
    useRun.getState().follow(0)
    useRun.getState().seekBeat(2)
    const before = standing()
    expect(before).toMatchObject({ followCase: 0, cameraHeld: true })
    const back = await stageFor('story')
    useRun.getState().follow(null)
    await back()
    expect(standing()).toEqual(before)
  })

  it('aborted before it began, or while it waits, leaves the stage as it was', async () => {
    useRun.getState().seekBeat(4)
    const before = standing()
    const gone = new AbortController()
    gone.abort()
    await expect(stageFor('story', gone.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(standing()).toEqual(before)
    expect(story).toEqual({ entered: 0, left: 0 })

    // Aborted as the view opens: everything is put back before it says so.
    const later = new AbortController()
    const stop = useUI.subscribe((state) => {
      if (state.factoryView === 'story') later.abort()
    })
    await expect(stageFor('story', later.signal)).rejects.toMatchObject({ name: 'AbortError' })
    stop()
    expect(standing()).toEqual(before)
    expect(story).toEqual({ entered: 1, left: 1 })
  })

  it('frames the whole diagram for the picture, wherever the camera stood, and puts the camera back where it stood', async () => {
    // The camera was taken close to one shape (Observe frames a visit that is picked; Story's own camera closes in on a step).
    const close: CameraPose = { position: [3, 4, 5], target: [1, 0, 1], zoom: 1, projection: 'perspective' }
    await bridge.camera?.setPose(close)
    useUI.setState({ factoryView: 'observe' })
    useRun.getState().seekBeat(8)
    const before = standing()
    expect(camera.fits).toEqual([])

    const back = await stageFor('story')
    // Once, everything, at once, at the title, and while the capture has the stage: then nothing floats over it
    // for the framing to keep clear of, so the diagram stands in the middle of the picture.
    expect(camera.fits).toEqual([{ what: 'all', options: { animate: false }, view: 'story', exporting: true, beat: -1 }])
    expect(bridge.camera?.getPose()).toEqual(FRAMED)
    // The story is told from there: no step frames the camera again.
    useRun.getState().seekBeat(3)
    useRun.getState().seekBeat(9)
    expect(camera.fits).toHaveLength(1)
    await back()
    expect(standing()).toEqual(before)
    expect(bridge.camera?.getPose()).toEqual(close)
    expect(camera.fits).toHaveLength(1)
  })

  it('frames the results for nothing: they are seen from where the camera stands', async () => {
    useUI.getState().setScenario(WITH_LOAD)
    await whole()
    const back = await stageFor('results')
    expect(camera.fits).toEqual([])
    await back()
    expect(camera.fits).toEqual([])
  })

  it('waits for a picture that is still being taken, and leaves `exporting` as that picture leaves it', async () => {
    // The dialog's preview, say: it holds the capture lock, and `exporting`, until it is done.
    let taken = false
    const picture = withCaptureLock(async () => {
      useUI.getState().setExporting(true)
      await new Promise((resolve) => setTimeout(resolve, 60))
      useUI.getState().setExporting(false)
      taken = true
    })
    // The picture begins in its turn, a moment after it was asked for.
    await Promise.resolve()
    await Promise.resolve()
    expect(useUI.getState().exporting).toBe(true)
    const staging = stageFor('story')
    // Not begun while the picture has the stage.
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(taken).toBe(false)
    expect(useUI.getState().factoryView).toBe('build')
    const back = await staging
    expect(taken).toBe(true)
    expect(useUI.getState()).toMatchObject({ factoryView: 'story', exporting: true })
    await back()
    await picture
    // Found after the picture was done: not the picture's `exporting`, which would be held for good.
    expect(useUI.getState()).toMatchObject({ factoryView: 'build', exporting: false })
  })

  it('a capture that has its turn already sets its stage without waiting for it (a clip, inside the capture lock)', async () => {
    useRun.getState().seekBeat(4)
    const before = standing()
    await withCaptureLock(async () => {
      const back = await stageInTurn('story')
      expect(useUI.getState()).toMatchObject({ factoryView: 'story', exporting: true })
      expect(useRun.getState().beat).toBe(-1)
      await back()
    })
    expect(standing()).toEqual(before)
  })

  it('fits the story to the stage as Story lays it out, and gives `exporting` back only once the stage has the size it was found with, frames were drawn and the camera is back', async () => {
    // A scene that draws a frame when it is asked for one, and a stage that is lower in Observe (its dock) than in
    // Story: the page lays a view out a frame after it opens.
    const log: string[] = []
    let frames = 0
    let size = { width: 900, height: 400 }
    let due: { height: number; at: number } | null = null
    const root = {
      clock: { elapsedTime: 0 },
      get size() {
        return size
      },
      invalidate: () => undefined,
    }
    const draw = (): void => {
      frames++
      root.clock.elapsedTime += 0.016
      if (due && frames >= due.at) {
        size = { width: 900, height: due.height }
        log.push(`size ${due.height}`)
        due = null
      }
    }
    vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) =>
      setTimeout(() => {
        draw()
        callback(0)
      }, 2),
    )
    useUI.setState({ factoryView: 'observe' })
    useRun.getState().seekBeat(6)
    const close: CameraPose = { position: [3, 4, 5], target: [1, 0, 1], zoom: 1, projection: 'perspective' }
    await bridge.camera?.setPose(close)
    const placedBefore = camera.placed()
    const stop = useUI.subscribe((state, before) => {
      if (state.factoryView !== before.factoryView) due = { height: state.factoryView === 'story' ? 600 : 400, at: frames + 2 }
      if (state.exporting !== before.exporting) log.push(`exporting ${state.exporting} at ${size.height}, the camera ${bridge.camera?.getPose() === close ? 'back' : 'away'}`)
    })
    const stopBeat = useRun.subscribe((state, before) => {
      if (state.beat !== before.beat && state.beat === 6) log.push('the step put back')
    })
    bridge.store = { getState: () => root } as unknown as typeof bridge.store
    try {
      const before = standing()
      const back = await stageFor('story')
      // Framed for Story's stage, not for the lower one the capture came from.
      expect(log).toEqual(['exporting true at 400, the camera back', 'size 600'])
      expect(camera.fits).toHaveLength(1)
      expect(size.height).toBe(600)
      useRun.getState().seekBeat(9)
      const drawn = frames
      let putBackAt = -1
      const watch = useRun.subscribe((state, was) => {
        if (state.beat !== was.beat && state.beat === 6) putBackAt = frames
      })
      await back()
      watch()
      // The step, then the stage's size, then the camera, and `exporting` last of all.
      expect(log.slice(2)).toEqual(['the step put back', 'size 400', 'exporting false at 400, the camera back'])
      // Frames were drawn between the step being put back and the capture letting go: the playback has seen it.
      expect(putBackAt).toBeGreaterThanOrEqual(drawn)
      expect(frames - putBackAt).toBeGreaterThanOrEqual(2)
      expect(camera.placed()).toBe(placedBefore + 1)
      expect(standing()).toEqual(before)
    } finally {
      bridge.store = null
      stop()
      stopBeat()
    }
  })

  it('is not for the Basic interface', async () => {
    useUI.getState().setAppMode('basic')
    await expect(stageFor('story')).rejects.toThrow(/AI factory interface/)
    expect(useUI.getState().exporting).toBe(false)
    useUI.getState().setAppMode('factory')
  })
})

/* ------------------------------------------------------------------ one picture for each frame */

describe('captureStory', () => {
  it('seeks every frame of the board in order and takes one picture of each, 2560 × 1440 JPEG, the caption off', async () => {
    useRun.getState().seekBeat(5)
    const before = standing()
    const told = board()
    const steps = runBeats().length
    const said: string[] = []
    const made = await captureStory(told, {}, (_fraction, message) => {
      if (message) said.push(message)
    })

    // The title, then the end of every step, in order; the end frame shows the last step again and is not taken twice.
    expect(pictures.map((picture) => picture.beat)).toEqual([-1, ...Array.from({ length: steps }, (_, index) => index)])
    for (const picture of pictures) {
      // The legend stands at the top right of a slide's picture, clear of the band of words.
      expect(picture).toMatchObject({ view: 'story', part: 'lead', caption: null, exporting: true, playing: false, motion: 'beats', legend: 'topRight' })
      expect(picture.options).toEqual({ format: 'jpeg', width: 2560, height: 1440, quality: 0.9 })
    }
    // And at the bottom left again when the pictures are taken (6.5).
    expect(legendCorner()).toBe('bottomLeft')
    // The name tag is in the picture of every step, and the words are not.
    expect(pictures.slice(1).map((picture) => picture.plates)).toEqual(Array.from({ length: steps }, (_, index) => [`name tag at step ${index + 1}`]))

    // One picture for each frame, in the board's order, each saying which frame it is of.
    expect(made.map((picture) => picture.frame)).toEqual(told.frames.map((_, index) => index))
    expect(made.every((picture) => picture.width === 2560 && picture.height === 1440)).toBe(true)
    expect(made[made.length - 1].dataUrl).toBe(made[made.length - 2].dataUrl)
    expect(new Set(made.slice(0, -1).map((picture) => picture.dataUrl)).size).toBe(steps + 1)

    expect(said).toContain(`Step 4 of ${steps}`)
    expect(said.filter((words) => words.startsWith('Step '))).toEqual(Array.from({ length: steps }, (_, index) => `Step ${index + 1} of ${steps}`))

    // And all is back as found: the view, the part, the step, with nothing of the story on the stage.
    expect(standing()).toEqual(before)
    expect(story).toEqual({ entered: 1, left: 1 })
    expect(remembered).toEqual([])
  }, 60_000)

  it('says the number of a stop of as many as the story has, also for a board of a range of its stops', async () => {
    const whole = board()
    const steps = runBeats().length
    expect(steps).toBeGreaterThan(6)
    // Stops 5 and 6 alone, as the dialog asks for a range: the title, the two stops, the end.
    const range = { ...whole, frames: [whole.frames[0], whole.frames[5], whole.frames[6], { ...whole.frames[whole.frames.length - 1], beat: 5 }] }
    expect(range.frames.map((frame) => frame.number)).toEqual([null, 5, 6, null])
    const said: string[] = []
    const made = await captureStory(range, { width: 640, height: 360 }, (_fraction, message) => {
      if (message) said.push(message)
    })
    expect(said).toEqual(['Getting ready', 'The title', `Step 5 of ${steps}`, `Step 6 of ${steps}`, 'The end', 'Done'])
    expect(made).toHaveLength(4)
    expect(pictures.map((picture) => picture.beat)).toEqual([-1, 4, 5])
  }, 60_000)

  it('takes the caption off for the picture only: the view has its words back between two pictures', async () => {
    useUI.setState({ factoryView: 'story' })
    useRun.getState().seekBeat(2)
    const before = standing()
    const captions: Array<string | null> = []
    const stop = useRun.subscribe((state, was) => {
      if (state.caption !== was.caption) captions.push(state.caption?.title ?? null)
    })
    await captureStory({ ...board(), frames: board().frames.slice(0, 3) })
    stop()
    // The title: on (the view), off (the picture), on again; step 1 the same; step 2 the same.
    const changes = captions.filter((title, index) => index === 0 || title !== captions[index - 1])
    expect(changes.slice(0, 9)).toEqual(['The title', null, 'The title', 'Step 1', null, 'Step 1', 'Step 2', null, 'Step 2'])
    // The step the person was on has its words again.
    expect(standing()).toEqual(before)
    expect(before.caption).toMatchObject({ title: 'Step 3' })
  }, 60_000)

  it('takes pictures of the size asked for, a side that was not said following the slide\'s shape', async () => {
    const few = { ...board(), frames: board().frames.slice(0, 2) }
    await captureStory(few, { width: 1280 })
    expect(pictures[0].options).toMatchObject({ width: 1280, height: 720 })
    await captureStory(few, { height: 360 })
    expect(pictures[2].options).toMatchObject({ width: 640, height: 360 })
    await captureStory(few, { width: 800, height: 800 })
    expect(pictures[4].options).toMatchObject({ width: 800, height: 800 })
  }, 60_000)

  it('aborted between two pictures: stops there, and puts everything back', async () => {
    useRun.getState().seekBeat(6)
    useUI.getState().showOnly(Object.keys(useDoc.getState().doc.nodes).slice(0, 3))
    const before = standing()
    const gone = new AbortController()
    duringPicture = (index) => {
      if (index === 2) gone.abort()
    }
    await expect(captureStory(board(), { signal: gone.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect(pictures.length).toBe(3)
    expect(standing()).toEqual(before)
    expect(story).toEqual({ entered: 1, left: 1 })
    expect(legendCorner()).toBe('bottomLeft')
  }, 60_000)

  it('a picture that cannot be taken ends it, with everything back', async () => {
    useRun.getState().seekBeat(1)
    const before = standing()
    duringPicture = (index) => {
      if (index === 1) throw new Error('The graphics were interrupted.')
    }
    await expect(captureStory(board())).rejects.toThrow('The graphics were interrupted.')
    expect(standing()).toEqual(before)
    expect(legendCorner()).toBe('bottomLeft')
  }, 60_000)
})

/* ------------------------------------------------------------------ the results on the stage */

describe('stageFor, the results', () => {
  it('opens Simulate on the load, in time, from Build, and puts everything back', async () => {
    useUI.getState().setScenario(WITH_LOAD)
    await whole()
    useRun.getState().seekBeat(3)
    const before = standing()
    expect(before).toMatchObject({ view: 'build', part: 'lead', motion: 'beats', beat: 3, status: 'ready' })

    const back = await stageFor('results')
    expect(useUI.getState().factoryView).toBe('simulate')
    expect(useRun.getState()).toMatchObject({ part: 'load', motion: 'time', status: 'ready', playing: false })
    // Not held: the capture itself says when it begins, which is when the view puts its headline on the stage.
    expect(useUI.getState().exporting).toBe(false)
    await back()
    expect(standing()).toEqual(before)
    expect(remembered).toEqual([])
  })

  it('from a view in which the load was never played, shows the run at its end, and leaves the load at its start', async () => {
    useUI.getState().setScenario(WITH_LOAD)
    await whole()
    useRun.getState().seekBeat(2)
    const before = standing()
    expect(before).toMatchObject({ view: 'build', part: 'lead', beat: 2 })

    const back = await stageFor('results')
    const run = useRun.getState()
    expect(run).toMatchObject({ part: 'load', motion: 'time', playing: false })
    expect(run.run!.ended).toBeGreaterThan(0)
    // What the headline says is what the stage shows: the whole run.
    expect(run.time).toBeCloseTo(run.run!.ended, 6)
    await back()
    expect(standing()).toEqual(before)

    // Whoever opens Simulate afterwards finds the load where it was: at its start, not where the picture was taken.
    useUI.setState({ factoryView: 'simulate' })
    await whole()
    expect(useRun.getState()).toMatchObject({ part: 'load', motion: 'time' })
    expect(useRun.getState().time).toBe(0)
  })

  it('from another view, a load that was played and left in its middle is shown where it was left', async () => {
    useUI.getState().setScenario(WITH_LOAD)
    useUI.setState({ factoryView: 'simulate' })
    await whole()
    const at = useRun.getState().run!.ended / 3
    useRun.getState().seek(at)
    useUI.setState({ factoryView: 'build' })
    await whole()
    expect(useRun.getState().part).toBe('lead')
    const before = standing()

    const back = await stageFor('results')
    expect(useRun.getState()).toMatchObject({ part: 'load', motion: 'time' })
    expect(useRun.getState().time).toBeCloseTo(at, 6)
    await back()
    expect(standing()).toEqual(before)
  })

  it('in Simulate itself the playhead is left where it is, and a run that was playing plays on afterwards', async () => {
    useUI.getState().setScenario(WITH_LOAD)
    useUI.setState({ factoryView: 'simulate' })
    await whole()
    const at = useRun.getState().run!.ended / 4
    useRun.getState().seek(at)
    const before = standing()
    const back = await stageFor('results')
    expect(useRun.getState()).toMatchObject({ part: 'load', motion: 'time', playing: false })
    expect(useRun.getState().time).toBeCloseTo(at, 6)
    await back()
    expect(standing()).toEqual(before)
  })

  it('with no load the lead stays', async () => {
    await whole()
    const before = standing()
    const back = await stageFor('results')
    expect(useUI.getState().factoryView).toBe('simulate')
    expect(useRun.getState().part).toBe('lead')
    await back()
    expect(standing()).toEqual(before)
  })

  it('puts the headline on the stage for a capture when the view has no words of its own there, ending "Simulated."', async () => {
    useUI.getState().setScenario(WITH_LOAD)
    await whole()
    const back = await stageFor('results')
    expect(useRun.getState().caption).toBeNull()
    // A capture begins.
    useUI.getState().setExporting(true)
    const words = useRun.getState().caption?.text ?? ''
    expect(words).toBe(resultsCaption())
    expect(words.startsWith('A ticket becomes a merged pull request: ')).toBe(true)
    expect(words.endsWith('. Simulated.')).toBe(true)
    // And ends.
    useUI.getState().setExporting(false)
    expect(useRun.getState().caption).toBeNull()
    await back()
    expect(useRun.getState().caption).toBeNull()
  })

  it('says the what-if on the stage after "with", as the Simulate view itself says it (10.9)', async () => {
    useUI.getState().setScenario(WITH_LOAD)
    const second = useDoc.getState().doc.factory?.scenarios.find((one) => one.id === WITH_LOAD)?.whatIfs?.find((one) => one.name === 'A second reviewer')
    if (!second) throw new Error('The example has no such what-if')
    useRun.getState().setWhatIf(second.id)
    await whole()
    const back = await stageFor('results')
    await whole()
    const words = resultsCaption() ?? ''
    expect(words.startsWith('A ticket becomes a merged pull request, with a second reviewer: ')).toBe(true)
    expect(words.endsWith(' Simulated.')).toBe(true)
    // One sentence: the words after the colon begin small, and nothing is said twice.
    expect(words.split(': ')[1].charAt(0)).toBe(words.split(': ')[1].charAt(0).toLowerCase())
    expect(words.match(/Simulated\./g)?.length).toBe(1)
    await back()
    expect(useRun.getState().whatIf).toBe(second.id)
    useRun.getState().setWhatIf(null)
  })

  it('leaves a view\'s own words alone', async () => {
    useUI.getState().setScenario(WITH_LOAD)
    await whole()
    const back = await stageFor('results')
    const own = { text: 'What the view itself says of the run. Simulated.' }
    useRun.getState().setCaption(own)
    useUI.getState().setExporting(true)
    expect(useRun.getState().caption).toBe(own)
    useUI.getState().setExporting(false)
    expect(useRun.getState().caption).toBe(own)
    useRun.getState().setCaption(null)
    await back()
  })
})
