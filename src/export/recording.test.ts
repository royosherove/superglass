// @vitest-environment jsdom
import { PerspectiveCamera } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FIND_A_COMMAND } from '../commands/defs/help'
import { registerCommands, unregisterCommands } from '../commands/registry'
import { seeded } from '../definition/testing'
import { hoverNow } from '../hoverFlow/clock'
import { phaseAt } from '../hoverFlow/pace'
import { createDocument } from '../model/defaults'
import type { CameraPose, Phase, Selection } from '../model/types'
import { drawMark, markAt } from '../record/pointerMark'
import { expectSame, HOME, onStage, personNow, personOnStage, said, SEEN } from '../record/replayTestkit'
import { saveTake, useTake } from '../record/takeSession'
import { stateAt, TAKE_MOST_MS, TAKE_RATE } from '../record/take'
import type { Take } from '../record/take'
import { stillTake } from '../record/takeWrittenTestkit'
import { hoverAt, NOTHING_HOVERED, TAKE_HOVER_MOST } from '../record/takeHover'
import { layerAt } from '../record/takeLayer'
import { NOTHING_SELECTED, selectedAt } from '../record/takeSelected'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { diveWay, layersLaid } from '../scene/layerDive'
import { standCorner } from '../scene/handles/crowding'
import { filmHasModels, filmModelLaid, giveUpFilmModels, onFilmModel, sayFilmModelKeeps, sayFilmModelMade } from '../scene/miniature/filmModelLaid'
import { namesBegun } from '../scene/names'
import { cubeDrawn } from '../scene/stage/cubeShown'
import type { FlowPacket } from '../sim/engine'
import { advanceFlow, flowEngine, snapshotFlow } from '../sim/simStore'
import { snapshot } from '../sim/testkit'
import { loopDrawnPicked } from '../store/canvasToolsHidden'
import type { Hover } from '../store/canvasToolsHidden'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { HOVER_DELAY } from '../ui/kit/Tooltip'
import { pageFlow } from '../ui/neighbours/flowPlace'
import { MODES, RECORD_TAKE, RECORDINGS_COMMAND } from '../ui/modes/words'
import { NOTHING_RECORDED, SAVES_ON_ITS_DRAWING, SAVING_STOPPED, STAGE_IS_HELD } from '../ui/record/recordWords'
import * as download from './download'
import { cardAt, someCard } from './filmCard'
import { drawLabel, labelAt } from './filmLabel'
import { STORY_LIMITS, storyLimit } from './filmLimits'
import { cameWith, commandSaid, filmTake, filmWasEnded, frameMs, learnMs, learnsAt, NO_COPY_FOR_LABEL, NO_COPY_FOR_POINTER, planTakeFilm, saveTakeFilm, stageInFilm, TAKE_FILM, TAKE_FILM_FIRST, TAKE_KINDS, takeRefused, takeTooLong } from './recording'
import type { Shown, TakeFilmChoice } from './recording'
import type { CardPhotos } from './cardPhoto'
import type { MapBeat } from './mapDots'
import { BOXES_READ_AT_MOST, filmMeasured, headOfFilm, keptHeadAsText, keptHeadOfText, notOfSlideKind } from './testing/filmMeasured'
import writtenFilmHead from './testing/writtenFilmHead.kept.txt?raw'

/** The stand-ins of the encoder and of the capture, and what they were asked: one object, which each row finds as `fresh` makes it. */
const { made, fresh } = vi.hoisted(() => {
  const fresh = () => ({
    /** The kinds that this browser does not write. */
    cannot: [] as string[],
    /** How many moments of the film the sink of a GIF learns its colours from. */
    gifLearns: 8,
    /** The drawing on the stage, as its text, at each moment that a sink learnt its colours from. */
    learnt: [] as string[],
    /** What happens on the page between two frames: told the count of the frames that were kept. */
    between: null as null | ((kept: number) => void),
    /** What happens on the page while the capture begins, after it has set its flag. */
    whileItBegins: null as null | (() => void),
    /** What happens on the page while the film waits for the stage, before its first picture. */
    whileItWaits: null as null | (() => void),
    /** What happens on the page while the file is finished, after the last picture. */
    whileItFinishes: null as null | (() => void),
    /** The frame at which the encoder gives up; none where it is below nought. */
    failsAt: -1,
    captureFails: false,
    sinks: [] as Array<{ width: number; height: number; fps: number; frames: number; format: string }>,
    /** The canvas that each sink was told to read. */
    sources: [] as unknown[],
    captures: [] as Array<Record<string, unknown>>,
    /** The drawing on the stage, as its text, at each frame that was kept. */
    kept: [] as string[],
    /** The packets of the data flow on the stage at each frame that was kept. */
    packets: [] as FlowPacket[][],
    renders: 0,
    /** The seconds that the stage was told to let pass at each drawing. */
    passed: [] as number[],
    /** Whether the store said, at each picture that the stage drew, that the film shows the tools of the canvas, and that it shows the hover. */
    toolsShown: [] as boolean[],
    hoverShown: [] as boolean[],
    /** What the store held as the selection of the film at each moment that a sink learnt from, and at each frame that was kept. */
    learntSelected: [] as Array<Selection | null>,
    keptSelected: [] as Array<Selection | null>,
    /** What the store held as the hover of the film at each moment that a sink learnt from, and at each frame that was kept. */
    learntHover: [] as Array<Hover | null>,
    keptHover: [] as Array<Hover | null>,
    /** What the page showed the way of at each frame that was kept, since when, and the clock of the dots. */
    keptDots: [] as Array<{ shape: string | null; since: number | null; clock: number }>,
    learntLayer: [] as Array<string | null>,
    keptLayer: [] as Array<string | null>,
    /** Whether the view cube was drawn, and the loop that the canvas drew as picked, at each frame that was kept. */
    keptCube: [] as boolean[],
    keptLoop: [] as Array<string | null>,
    captureEnds: 0,
    cancels: 0,
    /** The drawing on the stage, as its text, and the count of the sinks that were made, each time the letters of the plates were asked for. */
    letters: [] as Array<{ stage: string; sinks: number }>,
    /** What the table of pictures answers when it is asked whether a picture of the stage is still on its way. */
    onTheirWay: (): boolean => false,
    /** The photographer of the cards that a film gets; null for a browser that makes none. */
    photographer: null as null | CardPhotos,
  })
  return { made: fresh(), fresh }
})

vi.mock('./cardPhoto', () => ({ cardPhotos: async () => made.photographer }))

vi.mock('../scene/nodes/imageTextures', async (house) => ({
  ...(await house<typeof import('../scene/nodes/imageTextures')>()),
  picturesOnTheirWay: () => made.onTheirWay(),
}))

vi.mock('../scene/factory/plate', async (house) => ({
  ...(await house<typeof import('../scene/factory/plate')>()),
  loadPlateFonts: async () => void made.letters.push({ stage: said(onStage()), sinks: made.sinks.length }),
}))

vi.mock('./video', () => {
  /** A sink as the house makes them: it is told its plan, wants `samples` moments to learn from, and keeps what the stage holds at each picture. */
  const sink = (plan: { width: number; height: number; fps: number; frames: number }, format: string, samples: number) => {
    made.sinks.push({ width: plan.width, height: plan.height, fps: plan.fps, frames: plan.frames, format })
    return {
      samples,
      learn: () => {
        made.learnt.push(said(onStage()))
        made.learntSelected.push(useUI.getState().filmSelection)
        made.learntHover.push(useUI.getState().filmHover)
        made.learntLayer.push(useUI.getState().filmLayerId)
      },
      add: async (index: number) => {
        if (index === made.failsAt) throw new Error('The encoder gave up')
        made.kept.push(said(onStage()))
        made.keptSelected.push(useUI.getState().filmSelection)
        made.keptHover.push(useUI.getState().filmHover)
        made.keptDots.push({ shape: pageFlow.flowingNow()?.of.shape ?? null, since: pageFlow.flowingNow()?.since ?? null, clock: hoverNow() })
        made.keptLayer.push(useUI.getState().filmLayerId)
        made.keptCube.push(cubeDrawn(useUI.getState()))
        made.keptLoop.push(loopDrawnPicked(useUI.getState()))
        made.packets.push(snapshot(flowEngine.packets))
      },
      finish: async () => (made.whileItFinishes?.(), new Blob(['film'], { type: format === 'gif' ? 'image/gif' : `video/${format}` })),
      cancel: async () => void (made.cancels += 1),
    }
  }
  return {
    canRecord: async (format: string) => !made.cannot.includes(format),
    cannotRecordMessage: (format: string) => `No ${format} is written here`,
    breathe: async () => made.between?.(made.kept.length),
    createVideoSink: async (canvas: unknown, plan: Parameters<typeof sink>[0], format: string) => (made.sources.push(canvas), sink(plan, format, 0)),
    createGifSink: async (canvas: unknown, plan: Parameters<typeof sink>[0] & { orbit: number }) => (made.sources.push(canvas), sink(plan, 'gif', plan.orbit === 0 ? 1 : made.gifLearns)),
  }
})

vi.mock('./capture', () => ({
  withCaptureLock: (job: () => Promise<unknown>) => job(),
  whenDiagramIsSteady: async () => made.whileItWaits?.(),
  textBeingLaidOut: () => false,
  // As the capture of the house: it sets the flag of a capture, and at its end sets it as it found it.
  beginCapture: async (request: { width: number; height: number }) => {
    if (made.captureFails) throw new Error('The graphics card is gone')
    made.captures.push({ ...request })
    const found = useUI.getState().exporting
    useUI.getState().setExporting(true)
    made.whileItBegins?.()
    let ended = false
    return {
      ...request,
      // As the stage of the house: a picture moves its one clock of the flow on by the time that it is asked for.
      render: (seconds = 0) => {
        made.renders += 1
        made.passed.push(seconds)
        made.toolsShown.push(useUI.getState().filmShowsTools)
        made.hoverShown.push(useUI.getState().filmShowsHover)
        advanceFlow(seconds, true)
      },
      end: () => {
        if (ended) return
        ended = true
        made.captureEnds += 1
        useUI.getState().setExporting(found)
      },
    }
  },
}))

const CANVAS = { width: 1280, height: 720 }

beforeEach(() => {
  Object.assign(made, fresh())
  let pose = HOME
  bridge.camera = {
    getPose: () => pose,
    setPose: (to: CameraPose) => ((pose = to), Promise.resolve()),
    setInputEnabled: () => undefined,
  } as unknown as CameraApi
  bridge.store = { getState: () => ({ gl: { domElement: document.createElement('canvas') }, size: CANVAS, viewport: { dpr: 1 }, scene: {}, invalidate: () => undefined }) } as never
  useUI.setState({ appMode: 'basic', record: true, presenting: false, exporting: false, diagramTransition: null, viewMode: '2d', projection: 'perspective' })
})

afterEach(() => {
  if (useDoc.getState().inGesture()) useDoc.getState().cancel()
  useUI.setState({ diagramTransition: null, exporting: false, filmShowsTools: false, filmShowsHover: false, filmSelection: null, filmHover: null, filmLayerId: null, filmCard: null, hoveredNodeId: null, hoveredEdgeId: null, pickedHomeLoopId: null })
  bridge.camera = null
  bridge.store = null
  vi.restoreAllMocks()
})

describe('the film of a take in which the view went out to a neighbour', () => {
  const stood = (x: number): CameraPose => ({ ...HOME, position: [x, 900, 10], target: [x, 0, 0] })
  const card = (ms: number, neighbour: string | null) => ({ ms, is: { kind: 'shape' as const, id: 'crane', stands: 'corner' as const, neighbour } })
  /** The hand is on a neighbour from 100 to 700: the view is out from 500 and home at 900. */
  const went: Take = { ...stillTake(), pose: stood(0), length: 1000, card: [card(50, null), card(100, 'shed'), card(700, null)], poses: [{ ms: 500, is: stood(40) }, { ms: 800, is: stood(9) }, { ms: 900, is: stood(0) }] }

  it.each(['mp4', 'gif'] as const)('says so to the stage for each picture of the %s in which it was out, with no tick on, and for none after the film', async (kind) => {
    useDoc.getState().setDocument(went.drawing)
    const out: Array<boolean | undefined> = []
    made.between = () => void out.push(diveWay()?.out)
    await filmTake({ ...went, drawing: useDoc.getState().doc }, { kind })
    const plan = planTakeFilm(went.length, CANVAS, { kind, size: 'recorded' })
    const pictures = Array.from({ length: plan.frames }, (_, index) => frameMs(plan, index))
    expect(out.slice(-plan.frames)).toEqual(pictures.map((ms) => ms >= 500 && ms < 900))
    expect(diveWay()).toBeNull()
  })

  it('says nothing for a take that names no neighbour', async () => {
    useDoc.getState().setDocument(went.drawing)
    const ways: unknown[] = []
    made.between = () => void ways.push(diveWay())
    await filmTake({ ...went, card: [card(50, null)], drawing: useDoc.getState().doc })
    expect(new Set(ways)).toEqual(new Set([null]))
  })
})

describe('the film of a take that notes how strong each layer was', () => {
  const still = stillTake()
  const faint = { layer: still.drawing.layers[0].id, fade: 0.25, fadeTo: 0.25, shown: 1, shownTo: 1 }

  it.each(['mp4', 'gif'] as const)('lays it for each picture of the %s, with no tick on, and for none after the film', async (kind) => {
    useDoc.getState().setDocument(still.drawing)
    const strong: Array<number | undefined> = []
    made.between = () => void strong.push(layersLaid()?.map(({ fade }) => fade)[0])
    await filmTake({ ...still, length: 1000, drawing: useDoc.getState().doc, strengths: [{ ms: 0, is: [] }, { ms: 500, is: [faint] }] }, { kind })
    const plan = planTakeFilm(1000, CANVAS, { kind, size: 'recorded' })
    expect(strong.slice(-plan.frames)).toEqual(Array.from({ length: plan.frames }, (_, index) => (frameMs(plan, index) < 500 ? undefined : 0.25)))
    expect(layersLaid()).toBeNull()
  })
})

describe('what came with a picture of a film', () => {
  const take = stillTake()
  const SHOWN: Shown = {
    state: take.drawing,
    look: take.look,
    selected: { nodeIds: ['crane'], edgeIds: [] },
    hover: { nodeId: 'crane', edgeId: null, loopId: null },
    card: { item: { node: 'crane' }, came: 40, stands: 'corner', pointer: { x: 0.5, y: 0.5 }, neighbour: null, viewMayBeOut: false, arrow: null, theme: 'light', seen: false },
    layer: 'loft',
  }

  it('is something with the first picture, and nothing with one that shows the same six things', () => {
    expect([cameWith(SHOWN, null), cameWith({ ...SHOWN }, SHOWN)]).toEqual([true, false])
  })

  it.each<[string, Partial<Shown>]>([
    ['the drawing', { state: { ...SHOWN.state } }],
    ['the way of looking', { look: { ...SHOWN.look } }],
    ['what is selected', { selected: { nodeIds: ['crane'], edgeIds: [] } }],
    ['what is under the pointer', { hover: null }],
    ['the card', { card: null }],
    ['the layer in hand', { layer: 'cellar' }],
  ])('is something where %s alone is another one', (_what, other) => {
    expect(cameWith({ ...SHOWN, ...other }, SHOWN)).toBe(true)
  })
})

describe('the film of a take as a plan', () => {
  it('says the size and the count of its pictures, and the millisecond of the take that each shows: twice the same', () => {
    const plan = planTakeFilm(2500, CANVAS)
    expect(plan).toEqual({ width: 1280, height: 720, kind: 'mp4', fps: 30, frames: 75 })
    expect(planTakeFilm(2500, CANVAS)).toEqual(plan)
    const shown = Array.from({ length: plan.frames }, (_, index) => frameMs(plan, index))
    expect(shown.slice(0, 4).map((ms) => Math.round(ms * 100) / 100)).toEqual([0, 33.33, 66.67, 100])
    expect(shown[shown.length - 1]).toBeLessThan(2500)
    expect(Array.from({ length: plan.frames }, (_, index) => frameMs(plan, index))).toEqual(shown)
    // The film is as long as the take, to a picture.
    expect(Math.abs(plan.frames / plan.fps - 2.5)).toBeLessThan(1 / plan.fps)
    expect(planTakeFilm(10, CANVAS).frames).toBe(1)
  })

  it.each([
    [{ width: 1280, height: 720 }, { width: 1280, height: 720 }],
    [{ width: 2560, height: 1440 }, { width: 1920, height: 1080 }],
    [{ width: 1921, height: 1081 }, { width: 1920, height: 1080 }],
    [{ width: 3000, height: 1000 }, { width: 1920, height: 640 }],
    [{ width: 1000, height: 3000 }, { width: 640, height: 1920 }],
    [{ width: 1283, height: 721 }, { width: 1282, height: 720 }],
    [{ width: 9, height: 5 }, { width: 16, height: 16 }],
  ])('has the shape of the canvas %o, never larger, its longest side %o at the most and both sides even', (canvas, film) => {
    const { width, height } = planTakeFilm(1000, canvas)
    expect({ width, height }).toEqual(film)
    expect([width % 2, height % 2, Math.max(width, height) <= TAKE_FILM.side]).toEqual([0, 0, true])
  })

  it.each<[TakeFilmChoice, object]>([
    [{ kind: 'mp4', size: 'recorded' }, { width: 1282, height: 720, kind: 'mp4', fps: 30, frames: 75 }],
    [{ kind: 'webm', size: 'recorded' }, { width: 1282, height: 720, kind: 'webm', fps: 30, frames: 75 }],
    [{ kind: 'gif', size: 'recorded' }, { width: 1282, height: 720, kind: 'gif', fps: 15, frames: 38 }],
    [{ kind: 'mp4', size: 'fullHd' }, { width: 1920, height: 1080, kind: 'mp4', fps: 30, frames: 75 }],
    [{ kind: 'webm', size: 'fullHd' }, { width: 1920, height: 1080, kind: 'webm', fps: 30, frames: 75 }],
    [{ kind: 'gif', size: 'fullHd' }, { width: 1920, height: 1080, kind: 'gif', fps: 15, frames: 38 }],
  ])('of the choice %o is %o: as recorded in the shape of the canvas, in Full HD whatever the canvas; a GIF has 15 pictures a second and the other kinds 30', (choice, film) => {
    expect(planTakeFilm(2500, { width: 1283, height: 721 }, choice)).toEqual(film)
    expect(planTakeFilm(2500, { width: 1283, height: 721 }, choice)).toEqual(film)
  })

  it('is an MP4 as recorded where nothing is chosen, and lists MP4 first, then GIF, then WebM', () => {
    expect([TAKE_FILM_FIRST, [...TAKE_KINDS]]).toEqual([{ kind: 'mp4', size: 'recorded' }, ['mp4', 'gif', 'webm']])
    expect(planTakeFilm(2500, CANVAS)).toEqual(planTakeFilm(2500, CANVAS, TAKE_FILM_FIRST))
  })

  it('shows the sink of a GIF moments in rising order from the press, the last one the end of the take', () => {
    expect(Array.from({ length: 8 }, (_, index) => learnMs(7000, index, 8))).toEqual([0, 1000, 2000, 3000, 4000, 5000, 6000, 7000])
    expect([learnMs(7000, 0, 1), learnMs(7000, 1, 2)]).toEqual([0, 7000])
  })

  it('lets the sink learn at the moment a card comes in the place of the moment nearest to it, in rising order, and keeps the first and the end', () => {
    expect(learnsAt(7000, 8, null)).toEqual([0, 1000, 2000, 3000, 4000, 5000, 6000, 7000])
    expect(learnsAt(7000, 8, 2600)).toEqual([0, 1000, 2000, 2600, 4000, 5000, 6000, 7000])
    expect(learnsAt(7000, 8, 100)).toEqual([0, 100, 2000, 3000, 4000, 5000, 6000, 7000])
    expect(learnsAt(7000, 8, 6900)).toEqual([0, 1000, 2000, 3000, 4000, 5000, 6900, 7000])
    expect([learnsAt(7000, 0, 2600), learnsAt(7000, 1, 2600), learnsAt(7000, 2, 2600)]).toEqual([[], [0], [0, 7000]])
  })

  it('refuses a GIF of more than one minute in a sentence that names MP4, and never cuts it: the same take is an MP4 and a WebM', () => {
    const minute = STORY_LIMITS.gifSeconds * 1000
    expect([takeRefused(minute, 'gif'), takeRefused(minute + 1, 'gif')]).toEqual([null, 'A take of more than one minute cannot be saved as GIF. Save it as MP4.'])
    expect([takeRefused(minute + 1, 'mp4'), takeRefused(minute + 1, 'webm')]).toEqual([null, null])
    expect(takeRefused(STORY_LIMITS.seconds * 1000 + 1, 'webm')).toBe('A take of more than 10 minutes cannot be saved as WebM.')
    expect(takeRefused(0, 'gif')).toBe(NOTHING_RECORDED)
  })

  it('holds a take to the bounds of a film: ten minutes are one, a millisecond more is refused, and so is a take of no length', () => {
    const most = STORY_LIMITS.seconds * 1000
    expect(takeRefused(most)).toBeNull()
    expect(takeRefused(most + 1)).toBe(takeTooLong('mp4'))
    expect(takeTooLong('mp4')).toBe('A take of more than 10 minutes cannot be saved as MP4.')
    expect([takeRefused(0), takeRefused(-1), takeRefused(Number.NaN)]).toEqual([NOTHING_RECORDED, NOTHING_RECORDED, NOTHING_RECORDED])
    // The longest take that the recorder makes is a film, at the rate it was taken at.
    expect(TAKE_MOST_MS).toBeLessThanOrEqual(most)
    expect(TAKE_FILM.fps).toBe(TAKE_RATE)
    expect(planTakeFilm(TAKE_MOST_MS, CANVAS).frames).toBeLessThanOrEqual(STORY_LIMITS.frames)
  })

  /** The length of the take that a script of 1,800 pictures ends with: each a thirtieth of a second and a millionth of a millisecond. */
  const SCRIPTED_MINUTE = 60_000.0018

  it('holds a take by its whole milliseconds: the part of a length under one does not count, at one minute as a GIF and at ten as an MP4 or a WebM', () => {
    const minute = STORY_LIMITS.gifSeconds * 1000
    const most = STORY_LIMITS.seconds * 1000
    expect([SCRIPTED_MINUTE, minute + 0.5, minute + 0.999].map((length) => takeRefused(length, 'gif'))).toEqual([null, null, null])
    expect(takeRefused(minute + 1, 'gif')).toBe(takeTooLong('gif'))
    for (const kind of ['mp4', 'webm'] as const) {
      expect([most + 0.018, most + 0.5].map((length) => takeRefused(length, kind))).toEqual([null, null])
      expect(takeRefused(most + 1, kind)).toBe(takeTooLong(kind))
    }
    expect(planTakeFilm(SCRIPTED_MINUTE, CANVAS, { kind: 'gif', size: 'recorded' }).frames).toBe(900)
    expect(takeRefused(0.5)).toBeNull()
  })

  it.each(TAKE_KINDS)('answers 2,000 lengths as before the whole milliseconds counted, but for those under one millisecond past the bound, which plan no more pictures than the bound: %s', (kind) => {
    const bound = storyLimit(kind) * 1000
    /** The rule as it stood. */
    const stood = (length: number): string | null => (!(length > 0) ? NOTHING_RECORDED : length > bound ? takeTooLong(kind) : null)
    const pictures = (length: number): number => planTakeFilm(length, CANVAS, { kind, size: 'recorded' }).frames
    const random = seeded(2966)
    const elevenMinutes = 11 * 60_000
    // Four of five anywhere, whole and with a fraction in turn; one of five within two milliseconds of the bound.
    const lengths = Array.from({ length: 2000 }, (_, index) => {
      if (index % 5 === 4) return bound - 2 + random() * 4
      return index % 2 === 0 ? Math.floor(random() * elevenMinutes) : random() * elevenMinutes
    })
    const anew = lengths.filter((length) => takeRefused(length, kind) !== stood(length))
    expect(anew.length).toBeGreaterThan(40)
    expect(anew.filter((length) => !(takeRefused(length, kind) === null && length > bound && length < bound + 1 && pictures(length) <= pictures(bound)))).toEqual([])
    expect(pictures(bound)).toBe(kind === 'gif' ? 900 : 18_000)
  })
})

/** Everything of a person that a film must leave as it was, and that nothing holds the drawing. */
const person = () => ({ ...personNow(), held: useDoc.getState().inGesture() })

describe.each(TAKE_KINDS)('the data flow in the film of a take, as %s', (kind) => {
  const fps = planTakeFilm(1000, CANVAS, { kind, size: 'recorded' }).fps
  /** A second in which nothing of the drawing changes: the flow plays from the press, is paused, is sent a burst that travels alone, and plays on. */
  const flowing = (): Take => ({
    ...personOnStage('changed'),
    states: [],
    looks: [],
    poses: [],
    length: 1000,
    flow: {
      run: null,
      playing: true,
      controls: [
        { ms: 300, is: { kind: 'pause' } },
        { ms: 500, is: { kind: 'burst', from: ['crane'], alone: true } },
        { ms: 700, is: { kind: 'play' } },
      ],
    },
  })

  it('is stepped by the time of each picture: the packets stand while the take says paused and move while it plays, two films of one take hold the same packets, and the flow of the person is theirs after each', async () => {
    const take = flowing()
    const before = person()
    await filmTake(take, { kind })
    expectSame(before, person())
    const first = made.packets.splice(0)
    const picture = (ms: number): FlowPacket[] => first[Math.round((ms / 1000) * fps)]
    expect(first.length).toBe(fps)
    expect(picture(200).length).toBeGreaterThan(0)
    expect(picture(266)).not.toEqual(picture(200))
    // Paused from 300: the traffic stands. From 500 the burst travels beside it, alone.
    expect(picture(466)).toEqual(picture(333))
    expect(picture(600).length).toBe(picture(466).length + 1)
    expect(picture(600).filter((packet) => picture(466).some((stood) => stood.id === packet.id))).toEqual(picture(466))
    expect(picture(933)).not.toEqual(picture(800))

    // The person's flow is another by the second film: the film is the same.
    advanceFlow(0.05, true)
    advanceFlow(0.05, true)
    const then = person()
    await filmTake(take, { kind })
    expect(made.packets).toEqual(first)
    expectSame(then, person())
  })

  it.runIf(kind === 'gif')('holds the same packets whether the sink learnt its colours from eight moments of the take or from none: the first picture starts the flow from the press', async () => {
    const take = flowing()
    await filmTake(take, { kind })
    const learning = made.packets.splice(0)
    expect(made.learnt.length).toBe(8)
    made.gifLearns = 0
    made.learnt = []
    await filmTake(take, { kind })
    expect([made.learnt.length, made.packets.length]).toEqual([0, learning.length])
    expect(made.packets).toEqual(learning)
  })

  it.runIf(kind === 'gif')('holds the packets that were on their way at the press, where nothing was asked of the flow after it and the take loses their connector later: the moments that the sink learns from take no packet off the first pictures', async () => {
    const still = flowing()
    // The flow of the person plays with packets on the connector: that run is the take's at the press.
    const take: Take = { ...still, states: [{ ms: 500, is: { ...still.drawing, edges: {} } }], flow: { run: snapshotFlow(), playing: true, controls: [] } }
    made.gifLearns = 0
    await filmTake(take, { kind })
    const plain = made.packets.splice(0)
    expect(plain[0].length).toBeGreaterThan(0)
    made.gifLearns = 8
    await filmTake(take, { kind })
    expect(made.learnt.length).toBe(8)
    expect(made.packets).toEqual(plain)
  })
})

describe('the readable names in a film', () => {
  it('begin with each picture that colours are learnt from and with the first that is kept, and with no other', async () => {
    const take = personOnStage('changed')
    for (const [kind, learnt] of [['mp4', 0], ['gif', made.gifLearns]] as const) {
      const before = namesBegun()
      await filmTake(take, { kind })
      expect(namesBegun() - before, kind).toBe(learnt + 1)
    }
  })
})

describe.each(
  TAKE_KINDS.flatMap((kind) => (['recorded', 'fullHd'] as const).flatMap((size) => (['changed', 'just opened'] as const).map((work) => ({ kind, size, work })))),
)('the film of a take as $kind, $size, on a drawing that the person has $work', ({ kind, size, work }) => {
  const choice: TakeFilmChoice = { kind, size }
  const planOf = (take: Take) => planTakeFilm(take.length, CANVAS, choice)

  it('is drawn from the take, picture by picture, on a loan of the drawing: a file of its kind at the plan’s size, and the person has everything back', async () => {
    const take = personOnStage(work)
    const before = person()
    const heard: number[] = []
    const film = await filmTake(take, { ...choice, progress: (fraction) => void heard.push(fraction) })
    expect(film.type).toBe(kind === 'gif' ? 'image/gif' : `video/${kind}`)
    const plan = planOf(take)
    expect([plan.width, plan.height]).toEqual(size === 'fullHd' ? [1920, 1080] : [CANVAS.width, CANVAS.height])
    expect(made.sinks).toEqual([{ width: plan.width, height: plan.height, fps: plan.fps, frames: plan.frames, format: kind }])
    expect(made.captures).toEqual([{ width: plan.width, height: plan.height }])
    // The sink of a GIF learnt its colours from moments all along the take before its first picture, the other kinds from none.
    const moments = kind === 'gif' ? made.gifLearns : 0
    expect(made.learnt).toEqual(Array.from({ length: moments }, (_, index) => said(stateAt(take, learnMs(take.length, index, moments)).state)))
    // Each picture is of the state that the take says for its millisecond, and of no other.
    expect(made.kept).toEqual(Array.from({ length: plan.frames }, (_, index) => said(stateAt(take, frameMs(plan, index)).state)))
    expect(new Set(made.kept).size).toBe(3)
    expect(made.renders).toBeGreaterThanOrEqual(plan.frames)
    expect(heard).toEqual([...heard].sort((a, b) => a - b))
    expect(heard[heard.length - 1]).toBe(1)
    expect([made.captureEnds, made.cancels]).toEqual([1, 0])
    expectSame(before, person())
  })

  it('is the same film when the same take is saved again', async () => {
    const take = personOnStage(work)
    await filmTake(take, choice)
    const first = made.kept.splice(0)
    await filmTake(take, choice)
    expect(made.kept).toEqual(first)
  })

  const key = (name: string) => () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
  it.each<[string, (cancel: AbortController) => void]>([
    ['Cancel', (cancel) => cancel.abort()],
    ['Escape', key('Escape')],
    ['a key', key('q')],
    ['a press on a button of the page, with no click after it', () => void document.body.appendChild(document.createElement('button')).dispatchEvent(new Event('pointerdown', { bubbles: true }))],
    ['a move between diagrams that begins', () => useUI.setState({ diagramTransition: {} as never })],
    ['a step that somebody else lays on the drawing', () => useDoc.getState().commit()],
  ])('gives the drawing back as the very object, with Undo, the mark, the view and the selection, after %s in its middle: no film', async (_way, does) => {
    const take = personOnStage(work)
    const before = person()
    const cancel = new AbortController()
    made.between = (kept) => void (kept === 3 && does(cancel))
    const film = filmTake(take, { ...choice, signal: cancel.signal })
    await expect(film).rejects.toMatchObject({ name: 'AbortError' })
    expect(made.kept.length).toBeLessThan(planOf(take).frames)
    expect([made.captureEnds, made.cancels]).toEqual([1, 1])
    expectSame(before, person())
  })

  it('gives the drawing back whole when the encoder gives up in the middle, and says what the encoder said', async () => {
    const take = personOnStage(work)
    const before = person()
    made.failsAt = 4
    await expect(filmTake(take, choice)).rejects.toThrow('The encoder gave up')
    expect([made.kept.length, made.captureEnds, made.cancels]).toEqual([4, 1, 1])
    expectSame(before, person())
  })

  it('ends with the flag of a capture off where a key ends the loan while the capture begins: the capture, which found the flag set, ends after the loan', async () => {
    const take = personOnStage(work)
    const before = person()
    made.whileItBegins = key('Escape')
    await expect(filmTake(take, choice)).rejects.toMatchObject({ name: 'AbortError' })
    expect([made.kept.length, made.captureEnds, made.cancels, useUI.getState().exporting]).toEqual([0, 1, 1, false])
    expectSame(before, person())
  })

  it('gives the drawing back whole when the capture cannot begin', async () => {
    const take = personOnStage(work)
    const before = person()
    made.captureFails = true
    await expect(filmTake(take, choice)).rejects.toThrow('The graphics card is gone')
    expect([made.kept.length, made.cancels]).toEqual([0, 1])
    expectSame(before, person())
  })

  it('leaves another drawing that comes to the stage in the middle as it came, and makes no film', async () => {
    const take = personOnStage(work)
    const other = createDocument('Quay')
    made.between = (kept) => void (kept === 2 && useDoc.getState().setDocument(other))
    await expect(filmTake(take, choice)).rejects.toMatchObject({ name: 'AbortError' })
    expect(onStage()).toBe(other)
    expect([useUI.getState().exporting, useDoc.getState().inGesture(), made.captureEnds, made.cancels]).toEqual([false, false, 1, 1])
  })

  it('makes no film where another drawing took the stage while the saving waited: nothing of the take is laid on it, the saving answers where a take is saved, and the corner is at rest', async () => {
    const take = personOnStage(work)
    useTake.setState({ phase: 'taken', take })
    useUI.setState({ toasts: [] })
    const downloads = vi.spyOn(download, 'downloadBlob').mockImplementation(() => undefined)
    /** The drawings that a listener of the store is told of once the other one stands. */
    const told = new Set<string>()
    let arrived: ReturnType<typeof person> | null = null
    let deaf = (): void => undefined
    made.whileItWaits = () => {
      useDoc.getState().setDocument(createDocument('Quay'))
      if (work === 'changed') useDoc.getState().renameDocument('Quay at night')
      arrived = person()
      deaf = useDoc.subscribe((state) => void told.add(state.doc.id))
    }
    expect(await saveTake(choice)).toEqual({ failed: SAVES_ON_ITS_DRAWING })
    deaf()
    expect(SAVES_ON_ITS_DRAWING).toBe('Saves on the drawing it was recorded on')
    expect(useUI.getState().toasts).toEqual([])
    expect([made.kept.length, made.captures.length, made.cancels, downloads.mock.calls.length, [...told], useTake.getState().phase]).toEqual([0, 0, 1, 0, [], 'taken'])
    expectSame(arrived!, person())
    useTake.setState({ phase: 'idle', take: null })
  })

  /** What a person may do in the moment after the press on Save, before the first picture of the film. */
  const chord = (name: string, held: KeyboardEventInit = {}) => (): Event => new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...held })
  const AFTER_THE_PRESS: Array<[string, () => Event]> = [
    ['Escape', chord('Escape')],
    ['Delete', chord('Delete')],
    ['the chord of Undo', chord('z', { ctrlKey: true })],
    ['a paste', () => new Event('paste', { bubbles: true, cancelable: true })],
    ['a cut', () => new Event('cut', { bubbles: true, cancelable: true })],
    ['a press', () => new Event('pointerdown', { bubbles: true, cancelable: true })],
  ]
  describe.each(['in the turn of the press', 'while the film waits for the stage'] as const)('a saving, %s', (moment) => {
    it.each(AFTER_THE_PRESS)('is stopped by %s, which reaches nobody else: no picture, no download, the drawing and Undo untouched, the corner at rest; the next one is the person’s', async (_, make) => {
      const take = personOnStage(work)
      useTake.setState({ phase: 'taken', take })
      useUI.setState({ toasts: [] })
      const downloads = vi.spyOn(download, 'downloadBlob').mockImplementation(() => undefined)
      const before = person()
      const changes = vi.fn()
      const deaf = useDoc.subscribe(changes)
      /** The page: whoever hears a key, a paste, a cut or a press after the saving. */
      const page = vi.fn()
      const first = make()
      document.addEventListener(first.type, page)
      const does = (): void => void document.body.dispatchEvent(first)

      if (moment === 'while the film waits for the stage') made.whileItWaits = does
      const saving = saveTake(choice)
      expect(useTake.getState().phase).toBe('saving')
      if (moment === 'in the turn of the press') does()
      expect(await saving).toBe('stopped')

      expect([first.defaultPrevented, page.mock.calls.length, changes.mock.calls.length]).toEqual([true, 0, 0])
      expect(useUI.getState().toasts.map((toast) => [toast.message, toast.tone])).toEqual([[SAVING_STOPPED, 'info']])
      expect([made.captures.length, made.kept.length, downloads.mock.calls.length, useTake.getState().phase]).toEqual([0, 0, 0, 'taken'])
      expectSame(before, person())
      const next = make()
      document.body.dispatchEvent(next)
      expect([next.defaultPrevented, page.mock.calls.length]).toEqual([false, 1])

      deaf()
      document.removeEventListener(first.type, page)
      useTake.setState({ phase: 'idle', take: null })
    })
  })

  it('is handed to the browser once, under the name of the drawing with the ending of its kind; and not at all where Cancel came while the file was finished, after the last picture', async () => {
    const take = personOnStage(work)
    const before = person()
    const frames = planOf(take).frames
    const downloads = vi.spyOn(download, 'downloadBlob').mockImplementation(() => undefined)
    await saveTakeFilm(take, 'Depot', { ...choice, signal: new AbortController().signal })
    expect(downloads.mock.calls.map(([film, name]) => [film.type, name])).toEqual([[kind === 'gif' ? 'image/gif' : `video/${kind}`, `Depot.${kind}`]])

    const cancel = new AbortController()
    made.whileItFinishes = () => cancel.abort()
    await expect(saveTakeFilm(take, 'Depot', { ...choice, signal: cancel.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect([made.kept.length, downloads.mock.calls.length]).toEqual([2 * frames, 1])
    expectSame(before, person())
  })

  it('says in the sentence of the Export window that this browser cannot write the kind, and touches nothing', async () => {
    const take = personOnStage(work)
    const before = person()
    const heard = vi.fn()
    useDoc.subscribe(heard)
    made.cannot = [kind]
    await expect(filmTake(take, choice)).rejects.toThrow(`No ${kind} is written here`)
    expect([made.sinks.length, made.captures.length, heard.mock.calls.length]).toEqual([0, 0, 0])
    expectSame(before, person())
  })

  it('does not begin while a drag holds the drawing or the take has no length, and touches nothing then', async () => {
    const take = personOnStage(work)
    useDoc.getState().begin()
    const before = person()
    await expect(filmTake(take, choice)).rejects.toThrow(STAGE_IS_HELD)
    expect([made.captures.length, made.cancels]).toEqual([0, 1])
    expectSame(before, person())
    useDoc.getState().cancel()
    await expect(filmTake({ ...take, length: 0 }, choice)).rejects.toThrow(NOTHING_RECORDED)
    expect(made.sinks.length).toBe(1)
  })

  it('rejects with the status 400 and its sentence where the take is too long for the kind or has no length, and touches nothing; a rejection for another reason bears no status', async () => {
    const take = personOnStage(work)
    const before = person()
    await expect(filmTake({ ...take, length: storyLimit(kind) * 1000 + 1 }, choice)).rejects.toMatchObject({ message: takeTooLong(kind), status: 400 })
    await expect(filmTake({ ...take, length: 0 }, choice)).rejects.toMatchObject({ message: NOTHING_RECORDED, status: 400 })
    expect([made.sinks.length, made.captures.length]).toEqual([0, 0])
    expectSame(before, person())
    made.cannot = [kind]
    const cannotWrite: unknown = await filmTake(take, choice).catch((error: unknown) => error)
    made.cannot = []
    useDoc.getState().begin()
    const held: unknown = await filmTake(take, choice).catch((error: unknown) => error)
    useDoc.getState().cancel()
    expect([cannotWrite, held].map((error) => [error instanceof Error, Object.hasOwn(error as Error, 'status')])).toEqual([[true, false], [true, false]])
    expect((held as Error).message).toBe(STAGE_IS_HELD)
  })
})

describe.each(TAKE_KINDS)('the tools of the canvas in the film of a take, as %s', (kind) => {
  const asked: TakeFilmChoice = { kind, size: 'recorded', canvasTools: true }
  const toolsNow = (): boolean => useUI.getState().filmShowsTools
  const key = (): void => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true, cancelable: true }))

  it('are shown at every picture that the stage draws for a film that asked, from the first one that a sink sees, and at none after it', async () => {
    const take = personOnStage('changed')
    const before = person()
    await filmTake(take, asked)
    const plan = planTakeFilm(take.length, CANVAS, asked)
    expect(made.toolsShown.length).toBeGreaterThanOrEqual(plan.frames + (kind === 'gif' ? made.gifLearns : 0))
    expect(new Set(made.toolsShown)).toEqual(new Set([true]))
    expect([toolsNow(), useUI.getState().exporting]).toEqual([false, false])
    expectSame(before, person())
  })

  it.each([
    ['says nothing of them', {}],
    ['says no', { canvasTools: false }],
  ])('are shown at no picture of a film that %s', async (_, choice) => {
    await filmTake(personOnStage('changed'), { kind, ...choice })
    expect(new Set(made.toolsShown)).toEqual(new Set([false]))
    expect(toolsNow()).toBe(false)
  })

  /** What ends a film before its last picture: what it is, what does it, and after how many kept frames (0: before the first). */
  const endings: Array<[string, (cancel: AbortController) => void, number]> = [
    ['Cancel', (cancel) => cancel.abort(), 3],
    ['a key', key, 3],
    ['a press', () => void document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })), 3],
    ['another drawing that comes', () => useDoc.getState().setDocument(createDocument('Pier')), 3],
    ['a key while the capture begins', () => void (made.whileItBegins = key), 0],
    ['an encoder that gives up', () => void (made.failsAt = 2), 0],
    ['a capture that cannot begin', () => void (made.captureFails = true), 0],
  ]

  it.each(endings)('are shown no longer after %s ends a film that asked: the next film, which did not ask, shows none', async (_, does, after) => {
    const take = personOnStage('changed')
    const cancel = new AbortController()
    if (after === 0) does(cancel)
    else made.between = (kept) => void (kept === after && does(cancel))
    await expect(filmTake(take, { ...asked, signal: cancel.signal })).rejects.toBeDefined()
    expect([toolsNow(), useUI.getState().exporting]).toEqual([false, false])
    Object.assign(made, { between: null, whileItBegins: null, failsAt: -1, captureFails: false, toolsShown: [] })
    await filmTake(personOnStage('changed'), { kind })
    expect(new Set(made.toolsShown)).toEqual(new Set([false]))
  })

  it('change no picture of a take: the same states and packets with them and without, of a drawing that shows its grid and of one that never did', async () => {
    for (const showGrid of [true, false]) {
      const take = personOnStage('changed')
      const drawing = { ...take.drawing, settings: { ...take.drawing.settings, showGrid } }
      const bare: Take = { ...take, drawing, states: take.states.map((state) => ({ ...state, is: { ...state.is, settings: drawing.settings } })) }
      await filmTake(bare, { kind })
      const [kept, packets] = [made.kept.splice(0), made.packets.splice(0)]
      await filmTake(bare, asked)
      expect([made.kept.splice(0), made.packets.splice(0)]).toEqual([kept, packets])
    }
  })

  it('are shown in the film of a take of before the pointer, the head and the flow were noted, which is saved as before without them', async () => {
    const { drawing, pose, look, states, poses, looks, length, full } = personOnStage('changed')
    const old: Take = { drawing, pose, look, states, poses, looks, length, full }
    await filmTake(old, { kind })
    const kept = made.kept.splice(0)
    made.toolsShown = []
    await filmTake(old, asked)
    expect(made.kept).toEqual(kept)
    expect(new Set(made.toolsShown)).toEqual(new Set([true]))
  })

  /** The take of the rows with what was selected in it: the crane from 40, the dock with it from 160, let go at 250. */
  const selecting = (take: Take): Take => ({
    ...take,
    selection: [
      { ms: 40, is: { nodeIds: ['crane'], edgeIds: [] } },
      { ms: 160, is: { nodeIds: ['crane', 'dock'], edgeIds: ['c1'] } },
      { ms: 250, is: NOTHING_SELECTED },
    ],
  })
  /** Counts how often a field of the store is laid as another object. */
  const writesOf = (...fields: Array<'selection' | 'filmSelection' | 'filmHover' | 'hoveredNodeId' | 'hoveredEdgeId' | 'pickedHomeLoopId'>): { count: () => number } => {
    let count = 0
    const stop = useUI.subscribe((now, before) => void (count += fields.filter((field) => now[field] !== before[field]).length))
    return { count: () => (stop(), count) }
  }

  it('lays for each picture what the take held selected at its millisecond, at the moments that a GIF learns from too, and nothing after the last', async () => {
    const take = selecting(personOnStage('changed'))
    await filmTake(take, asked)
    const plan = planTakeFilm(take.length, CANVAS, asked)
    const samples = kind === 'gif' ? made.gifLearns : 0
    const held = Array.from({ length: plan.frames }, (_, index) => selectedAt(take, frameMs(plan, index)))
    const learnt = Array.from({ length: samples }, (_, moment) => selectedAt(take, learnMs(take.length, moment, samples)))
    // Nothing, the crane, the crane with the dock, and nothing again.
    expect(new Set(held).size).toBe(3)
    expect(held[held.length - 1]).toBe(NOTHING_SELECTED)
    // The very objects of the take.
    expect(made.keptSelected.map((laid, index) => laid === held[index])).toEqual(held.map(() => true))
    expect(made.learntSelected.map((laid, moment) => laid === learnt[moment])).toEqual(learnt.map(() => true))
    expect(useUI.getState().filmSelection).toBeNull()
  })

  it.each(endings)('lays no selection after %s ends a film that asked', async (_, does, after) => {
    const cancel = new AbortController()
    const take = selecting(personOnStage('changed'))
    if (after === 0) does(cancel)
    else made.between = (kept) => void (kept === after && does(cancel))
    await expect(filmTake(take, { ...asked, signal: cancel.signal })).rejects.toBeDefined()
    expect(useUI.getState().filmSelection).toBeNull()
  })

  it('writes the selection of the film 0 times where the tools of the canvas are not asked for, and for a take that holds no selection', async () => {
    const writes = writesOf('filmSelection')
    await filmTake(selecting(personOnStage('changed')), { kind })
    await filmTake(personOnStage('changed'), asked)
    expect(writes.count()).toBe(0)
    expect(new Set([...made.keptSelected, ...made.learntSelected])).toEqual(new Set([null]))
  })

  it.each<[string, TakeFilmChoice]>([
    ['with the tools of the canvas', asked],
    ['without them', { kind, size: 'recorded' }],
  ])('writes the selection of the person 0 times %s: the same object before, at every picture and after', async (_, choice) => {
    const take = selecting(personOnStage('changed'))
    // A shape that every state of the take holds: nothing has cause to let go of it.
    useUI.setState({ selection: { nodeIds: ['crane'], edgeIds: [] } })
    const mine = useUI.getState().selection
    const writes = writesOf('selection')
    const during = new Set<Selection>()
    made.between = () => void during.add(useUI.getState().selection)
    await filmTake(take, choice)
    expect(writes.count()).toBe(0)
    expect([...during]).toHaveLength(1)
    expect(during.has(mine)).toBe(true)
    expect(useUI.getState().selection).toBe(mine)
  })

  it('leaves the selection of the person the same object where a state of the take does not hold the shape that they selected', async () => {
    const take = selecting(personOnStage('changed'))
    const mine = useUI.getState().selection
    expect(mine.nodeIds).toEqual(['gate'])
    await filmTake(take, asked)
    expect(useUI.getState().selection).toBe(mine)
  })

  /** The take of the rows with its hover: the crane under the pointer from 30, the connector from 120, nothing from 200, and from 260 a picked loop that no drawing of the take holds. */
  const pointing = (take: Take): Take => ({
    ...take,
    hover: [
      { ms: 30, is: { nodeId: 'crane', edgeId: null, loopId: null } },
      { ms: 120, is: { nodeId: null, edgeId: 'c1', loopId: null } },
      { ms: 200, is: NOTHING_HOVERED },
      { ms: 260, is: { nodeId: null, edgeId: null, loopId: 'never-drawn' } },
    ],
  })

  it('lays for each picture what the take held under the pointer and picked at its millisecond, at the moments that a GIF learns from too, and nothing after the last', async () => {
    const take = pointing(personOnStage('changed'))
    await filmTake(take, asked)
    const plan = planTakeFilm(take.length, CANVAS, asked)
    const samples = kind === 'gif' ? made.gifLearns : 0
    const held = Array.from({ length: plan.frames }, (_, index) => hoverAt(take, frameMs(plan, index)))
    const learnt = Array.from({ length: samples }, (_, moment) => hoverAt(take, learnMs(take.length, moment, samples)))
    // Nothing, the crane, the connector, nothing again and the loop: four objects, of which nothing is one.
    expect(new Set(held).size).toBe(4)
    // The very objects of the take.
    expect(made.keptHover.map((laid, index) => laid === held[index])).toEqual(held.map(() => true))
    expect(made.learntHover.map((laid, moment) => laid === learnt[moment])).toEqual(learnt.map(() => true))
    expect(useUI.getState().filmHover).toBeNull()
  })

  it.each<[string, Partial<TakeFilmChoice>, boolean, boolean]>([
    ['the hover alone', { hover: true }, false, true],
    ['the tools alone', { canvasTools: true }, true, false],
    ['both', { hover: true, canvasTools: true }, true, true],
  ])('lays the same whole entries where a film asks for %s, says at every picture which of the two it shows, and nothing after the last', async (_, asks, tools, hover) => {
    const take = pointing(personOnStage('changed'))
    await filmTake(take, { kind, ...asks })
    const plan = planTakeFilm(take.length, CANVAS, asked)
    const held = Array.from({ length: plan.frames }, (_, index) => hoverAt(take, frameMs(plan, index)))
    expect(made.keptHover.map((laid, index) => laid === held[index])).toEqual(held.map(() => true))
    expect([[...new Set(made.toolsShown)], [...new Set(made.hoverShown)]]).toEqual([[tools], [hover]])
    expect([useUI.getState().filmHover, useUI.getState().filmShowsTools, useUI.getState().filmShowsHover]).toEqual([null, false, false])
  })

  it.each(endings)('shows no hover after %s ends a film that showed one', async (_, does, after) => {
    const cancel = new AbortController()
    const take = pointing(personOnStage('changed'))
    if (after === 0) does(cancel)
    else made.between = (kept) => void (kept === after && does(cancel))
    await expect(filmTake(take, { kind, hover: true, signal: cancel.signal })).rejects.toBeDefined()
    expect([useUI.getState().filmHover, useUI.getState().filmShowsHover]).toEqual([null, false])
  })

  /** The take of the rows with a loop lit from 60 to 210 and nothing else pointed at; `withShape`: the same take with the crane under the pointer in the place of the lit loop. */
  const resting = (take: Take, withShape = false): Take => ({
    ...take,
    hover: [
      { ms: 60, is: withShape ? { nodeId: 'crane', edgeId: null, loopId: null } : { ...NOTHING_HOVERED, litLoopId: 'reweigh' } },
      { ms: 210, is: NOTHING_HOVERED },
    ],
  })

  it('lays for each picture the very entry that a take with a lit loop holds at its millisecond, and nothing after the last', async () => {
    const take = resting(personOnStage('changed'))
    await filmTake(take, asked)
    const plan = planTakeFilm(take.length, CANVAS, asked)
    const held = Array.from({ length: plan.frames }, (_, index) => hoverAt(take, frameMs(plan, index)))
    expect(held.filter((entry) => entry.litLoopId === 'reweigh').length).toBeGreaterThan(0)
    expect(new Set(held).size).toBe(2)
    expect(made.keptHover.map((laid, index) => laid === held[index])).toEqual(held.map(() => true))
    expect(useUI.getState().filmHover).toBeNull()
  })

  it('draws the stage for a take with a lit loop exactly as often as for the same take with a shape under the pointer in its place', async () => {
    const bare = personOnStage('changed')
    await filmTake(bare, asked)
    const plain = made.renders
    await filmTake(resting(bare), asked)
    const lit = made.renders - plain
    await filmTake(resting(bare, true), asked)
    const pointed = made.renders - plain - lit
    // The light that came and the light that went each cost one drawing, as a shape that came under the pointer and left; a GIF learns its colours at one of them too.
    // The first picture is drawn once more for its names, and so is each that a GIF learns from.
    expect([plain, lit, pointed]).toEqual(kind === 'gif' ? [28, 31, 31] : [14, 16, 16])
  })

  it('makes of a take with a lit loop, where the tools of the canvas are not asked for, the film of the take without its hover, drawing for drawing, with 0 writes of the hover of the film', async () => {
    const writes = writesOf('filmHover')
    const bare = personOnStage('changed')
    await filmTake(bare, { kind })
    const [plain, plainKept] = [made.renders, made.kept.splice(0)]
    await filmTake(resting(bare), { kind })
    expect([made.renders - plain, made.kept.splice(0)]).toEqual([plain, plainKept])
    expect(writes.count()).toBe(0)
  })

  it.each(endings)('lays no hover after %s ends a film that asked', async (_, does, after) => {
    const cancel = new AbortController()
    const take = pointing(personOnStage('changed'))
    if (after === 0) does(cancel)
    else made.between = (kept) => void (kept === after && does(cancel))
    await expect(filmTake(take, { ...asked, signal: cancel.signal })).rejects.toBeDefined()
    expect(useUI.getState().filmHover).toBeNull()
  })

  /** The take of the rows with the layer in hand: the yard from the press, the roof from 110, the yard again from 240. */
  const layered = (take: Take): Take => ({
    ...take,
    layer: [
      { ms: 0, is: 'yard' },
      { ms: 110, is: 'roof' },
      { ms: 240, is: 'yard' },
    ],
  })

  it('lays for each picture the layer that was in hand at its millisecond, at the moments that a GIF learns from too, and nothing after the last', async () => {
    const take = layered(personOnStage('changed'))
    const mine = useUI.getState().activeLayerId
    await filmTake(take, asked)
    const plan = planTakeFilm(take.length, CANVAS, asked)
    const samples = kind === 'gif' ? made.gifLearns : 0
    const held = Array.from({ length: plan.frames }, (_, index) => (frameMs(plan, index) >= 110 && frameMs(plan, index) < 240 ? 'roof' : 'yard'))
    expect(new Set(held).size).toBe(2)
    expect(made.keptLayer).toEqual(held)
    expect(made.learntLayer).toEqual(Array.from({ length: samples }, (_, moment) => layerAt(take, learnMs(take.length, moment, samples))))
    expect([useUI.getState().filmLayerId, useUI.getState().activeLayerId]).toEqual([null, mine])
  })

  it('draws the stage once more for a layer that came in hand, as for a hover that came', async () => {
    const bare = personOnStage('changed')
    await filmTake(bare, asked)
    const plain = made.renders
    await filmTake(layered(bare), asked)
    expect(made.renders - plain).toBeGreaterThan(plain)
    expect(made.renders - 2 * plain).toBeLessThanOrEqual(kind === 'gif' ? 5 : 2)
  })

  it('lays no layer where the tools of the canvas are not asked for, nor for a take that holds no such track: each is the film of the take without it, draw for draw', async () => {
    let writes = 0
    const stop = useUI.subscribe((now, before) => void (writes += now.filmLayerId === before.filmLayerId ? 0 : 1))
    const bare = personOnStage('changed')
    await filmTake(bare, { kind })
    const [plain, plainKept] = [made.renders, made.kept.splice(0)]
    await filmTake(layered(bare), { kind })
    expect([made.renders - plain, made.kept.splice(0)]).toEqual([plain, plainKept])
    await filmTake(bare, asked)
    expect([made.renders - 2 * plain, made.kept.splice(0)]).toEqual([plain, plainKept])
    stop()
    expect([writes, new Set([...made.keptLayer, ...made.learntLayer])]).toEqual([0, new Set([null])])
  })

  it.each(endings)('lays no layer after %s ends a film that asked', async (_, does, after) => {
    const cancel = new AbortController()
    const take = layered(personOnStage('changed'))
    if (after === 0) does(cancel)
    else made.between = (kept) => void (kept === after && does(cancel))
    await expect(filmTake(take, { ...asked, signal: cancel.signal })).rejects.toBeDefined()
    expect(useUI.getState().filmLayerId).toBeNull()
  })

  const IN_3D = { flat: false, projection: 'perspective' } as const
  const FLAT = { flat: true, projection: 'perspective' } as const

  it('draws the view cube in the pictures of the 3D view of a take that begins flat, turns to the 3D view and back, and in none where the tools of the canvas are not asked for', async () => {
    const take: Take = { ...personOnStage('changed'), look: FLAT, looks: [{ ms: 100, is: IN_3D }, { ms: 200, is: FLAT }] }
    await filmTake(take, asked)
    const plan = planTakeFilm(take.length, CANVAS, asked)
    const in3d = Array.from({ length: plan.frames }, (_, index) => !stateAt(take, frameMs(plan, index)).look.flat)
    expect(new Set(in3d).size).toBe(2)
    expect(made.keptCube).toEqual(in3d)
    made.keptCube.length = 0
    await filmTake(take, { kind })
    expect(new Set(made.keptCube)).toEqual(new Set([false]))
  })

  it('makes the film of a take in the 3D view whose camera at the press is none and that holds no track of a hover, with the view cube in every picture and no picked loop', async () => {
    const take: Take = { ...personOnStage('changed'), pose: null, look: IN_3D, looks: [] }
    await expect(filmTake(take, asked)).resolves.toBeInstanceOf(Blob)
    expect([new Set(made.keptCube), new Set(made.keptLoop)]).toEqual([new Set([true]), new Set([null])])
  })

  it('makes the film of a take at the bound of its track in which every entry picks another loop that no drawing holds: one loop is laid as picked a picture', async () => {
    const bare = personOnStage('changed')
    const hover = Array.from({ length: TAKE_HOVER_MOST }, (_, at) => ({ ms: Math.floor((at * bare.length) / TAKE_HOVER_MOST), is: { nodeId: null, edgeId: null, loopId: `round-${at}` } }))
    await expect(filmTake({ ...bare, hover }, asked)).resolves.toBeInstanceOf(Blob)
    expect(made.keptLoop.filter((loop) => !loop?.startsWith('round-'))).toEqual([])
    expect(new Set(made.keptLoop).size).toBe(made.keptLoop.length)
  })

  it('writes the hover of the film 0 times where the tools of the canvas are not asked for, and for a take that holds no such track: each is the film of the take without it, draw for draw', async () => {
    const writes = writesOf('filmHover')
    const bare = personOnStage('changed')
    await filmTake(bare, { kind })
    const [plain, plainKept] = [made.renders, made.kept.splice(0)]
    await filmTake(pointing(bare), { kind })
    expect([made.renders - plain, made.kept.splice(0)]).toEqual([plain, plainKept])
    await filmTake(bare, asked)
    expect([made.renders - 2 * plain, made.kept.splice(0)]).toEqual([plain, plainKept])
    expect(writes.count()).toBe(0)
    expect(new Set([...made.keptHover, ...made.learntHover])).toEqual(new Set([null]))
  })

  it('draws the stage at the most once more a picture for a take whose hover changes at every picture', async () => {
    const bare = personOnStage('changed')
    await filmTake(bare, asked)
    const plain = made.renders
    const busy: Take = { ...bare, hover: Array.from({ length: bare.length }, (_, ms) => ({ ms, is: { nodeId: ms % 2 === 0 ? 'crane' : 'dock', edgeId: null, loopId: null } })) }
    await filmTake(busy, asked)
    const pictures = planTakeFilm(bare.length, CANVAS, asked).frames + (kind === 'gif' ? made.gifLearns : 0)
    const more = made.renders - 2 * plain
    expect(more).toBeGreaterThan(0)
    expect(more).toBeLessThanOrEqual(pictures)
  })

  /** A camera that looks at the middle of the stage from this side: from the south-east, as the 3D view opens, and from the north-west it gives another corner beside a shape. */
  const from = (x: number, z: number): CameraPose => ({ position: [x, 500, z], target: [0, 0, 0], projection: 'perspective', zoom: 1 })
  const SOUTH_EAST = from(600, 600)
  const NORTH_WEST = from(-600, -600)
  /** The stage gets a camera that stands and looks as the pose that was laid last, and the person stands in the south-east: a film begins there and gives the stage back there. */
  const stageWithCamera = (): void => {
    const camera = new PerspectiveCamera()
    const stage = bridge.store!.getState()
    bridge.store = { getState: () => ({ ...stage, camera }) } as never
    const player = bridge.camera!
    bridge.camera = {
      ...player,
      setPose: (to: CameraPose) => {
        camera.position.set(...to.position)
        camera.lookAt(...to.target)
        return player.setPose(to)
      },
    } as unknown as CameraApi
    void bridge.camera.setPose(SOUTH_EAST)
  }
  /** The corner beside a shape that the camera of the stage gives where it stands as this pose. */
  const cornerFrom = (pose: CameraPose): string => (void bridge.camera!.setPose(pose), standCorner())
  /** How many pictures of the film of this take, in the order in which they are drawn, stand under another pose than the picture before; the first is held against the pose at the press. */
  const posesCome = (take: Take): number => {
    const plan = planTakeFilm(take.length, CANVAS, asked)
    const samples = kind === 'gif' ? made.gifLearns : 0
    const times = [...Array.from({ length: samples }, (_, moment) => learnMs(take.length, moment, samples)), ...Array.from({ length: plan.frames }, (_, index) => frameMs(plan, index))]
    return times.filter((ms, at) => stateAt(take, ms).pose !== (at === 0 ? take.pose : stateAt(take, times[at - 1]).pose)).length
  }
  /** A take with one shape selected from the press to the end, under a camera that stands in the south-east, and the same take whose camera goes to the north-west at its middle. */
  const oneSelected = (bare: Take, look: Take['look']): { stands: Take; turns: Take } => {
    const stands: Take = { ...bare, look, looks: [], pose: SOUTH_EAST, poses: [], selection: [{ ms: 0, is: { nodeIds: ['crane'], edgeIds: [] } }] }
    return { stands, turns: { ...stands, poses: [{ ms: Math.floor(bare.length / 2), is: NORTH_WEST }] } }
  }

  it('draws the stage once more in each picture of the 3D view at which the camera comes to another corner beside the selected shape, and in no other', async () => {
    stageWithCamera()
    expect(cornerFrom(NORTH_WEST)).not.toBe(cornerFrom(SOUTH_EAST))
    const { stands, turns } = oneSelected(personOnStage('changed'), IN_3D)
    await filmTake(stands, asked)
    const still = made.renders
    await filmTake(turns, asked)
    expect(posesCome(turns)).toBeGreaterThan(0)
    expect(made.renders - 2 * still).toBe(posesCome(turns))
    // The drawings that came with the corner let no time of the data flow pass.
    const flowed = (drawings: number[]): number[] => drawings.filter((seconds) => seconds > 0)
    expect(flowed(made.passed.slice(still))).toEqual(flowed(made.passed.slice(0, still)))
  })

  it('draws the stage as often as for a camera that stands where the camera comes to another corner in a film without the tools, in a take of the flat view and in a take that holds no selection', async () => {
    stageWithCamera()
    const drawn = async (take: Take, choice: TakeFilmChoice): Promise<number> => {
      const before = made.renders
      await filmTake(take, choice)
      return made.renders - before
    }
    const bare = personOnStage('changed')
    const in3d = oneSelected(bare, IN_3D)
    const flat = oneSelected(bare, FLAT)
    /** The same camera and the same way of looking on the take of the rows as it is: it holds no track of a selection. */
    const unselected = ({ look, looks, pose, poses }: Take): Take => ({ ...bare, look, looks, pose, poses })
    const plain: TakeFilmChoice = { kind, size: 'recorded' }
    expect(await drawn(in3d.turns, plain)).toBe(await drawn(in3d.stands, plain))
    expect(await drawn(flat.turns, asked)).toBe(await drawn(flat.stands, asked))
    expect(await drawn(unselected(in3d.turns), asked)).toBe(await drawn(unselected(in3d.stands), asked))
  })

  it.each<[string, (cancel: AbortController) => void, boolean]>([
    ['runs to its end', () => undefined, true],
    ['is stopped', (cancel) => void (made.between = (kept) => void (kept === 3 && cancel.abort())), false],
    ['fails', () => void (made.failsAt = 2), false],
  ])('writes what the person points at and the loop that they picked 0 times where the film %s: the same before, at every picture and after', async (_, does, ends) => {
    const take = pointing(personOnStage('changed'))
    // A shape that every state of the take holds: nothing has cause to let go of it.
    useUI.setState({ hoveredNodeId: 'crane', hoveredEdgeId: null, pickedHomeLoopId: null })
    const writes = writesOf('hoveredNodeId', 'hoveredEdgeId', 'pickedHomeLoopId')
    const cancel = new AbortController()
    does(cancel)
    const film = filmTake(take, { ...asked, signal: cancel.signal })
    await (ends ? film : expect(film).rejects.toBeDefined())
    expect(writes.count()).toBe(0)
    const { hoveredNodeId, hoveredEdgeId, pickedHomeLoopId, filmHover } = useUI.getState()
    expect({ hoveredNodeId, hoveredEdgeId, pickedHomeLoopId, filmHover }).toEqual({ hoveredNodeId: 'crane', hoveredEdgeId: null, pickedHomeLoopId: null, filmHover: null })
  })
})

describe('the pointer in the film of a take', () => {
  /** The canvas of the stage, and what was asked of the canvas that the film copies its pictures to. */
  const stage = document.createElement('canvas')
  let asked: string[] = []
  /** The canvases that were asked for a pen. */
  let penOf: HTMLCanvasElement[] = []
  /** A hand comes onto the canvas at a tenth of a second, presses at 150 milliseconds and leaves at a quarter of a second. */
  const HAND = [
    { ms: 100, is: { x: 0.5, y: 0.25, down: false } },
    { ms: 150, is: { x: 0.5, y: 0.25, down: true } },
    { ms: 250, is: null },
  ]
  const handOnStage = (): Take => ({ ...personOnStage('changed'), pointer: HAND })
  /** The words of what was asked that begin so. */
  const askedOf = (word: string): string[] => asked.filter((line) => line.startsWith(word))

  beforeEach(() => {
    asked = []
    penOf = []
    const root = bridge.root
    bridge.store = { getState: () => ({ ...root, gl: { domElement: stage } }) } as never
    const say =
      (word: string) =>
      (...told: unknown[]) =>
        void asked.push(`${word} ${told.map((one) => (one === stage ? 'the stage' : typeof one === 'number' ? Math.round(one * 100) / 100 : '?')).join(' ')}`)
    const pen = { drawImage: say('picture'), beginPath: say('begin'), moveTo: say('tip'), lineTo: () => undefined, closePath: () => undefined, arc: say('ring'), fill: () => undefined, stroke: () => undefined }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      penOf.push(this)
      return pen as never
    })
  })

  it.each<[string, { width: number; height: number }, { width: number; height: number }, { scale: number; left: number; top: number }]>([
    ['as recorded, one pixel for one', { width: 1280, height: 720 }, { width: 1280, height: 720 }, { scale: 1, left: 0, top: 0 }],
    ['in Full HD, half as large again', { width: 1920, height: 1080 }, { width: 1280, height: 720 }, { scale: 1.5, left: 0, top: 0 }],
    ['of a square stage in Full HD, in the middle with room at both sides', { width: 1920, height: 1080 }, { width: 1000, height: 1000 }, { scale: 1.08, left: 420, top: 0 }],
    ['of a wide stage in Full HD, in the middle with room above and below', { width: 1920, height: 1080 }, { width: 2400, height: 600 }, { scale: 0.8, left: 0, top: 300 }],
    ['of a stage wider than a film may be, smaller', { width: 1920, height: 480 }, { width: 2560, height: 640 }, { scale: 0.75, left: 0, top: 0 }],
  ])('a film holds the stage %s', (_, film, shown, held) => {
    expect(stageInFilm(film, shown)).toEqual(held)
  })

  it.each([
    ['mp4', 'recorded', 0, ['tip 640 180'], ['ring 640 180 6.78 0 6.28', 'ring 640 180 8.33 0 6.28', 'ring 640 180 9.89 0 6.28']],
    ['webm', 'fullHd', 0, ['tip 960 270'], ['ring 960 270 10.17 0 6.28', 'ring 960 270 12.5 0 6.28', 'ring 960 270 14.83 0 6.28']],
    // A GIF has half the pictures, and the moments that it learnt its colours from come first.
    ['gif', 'recorded', 8, ['tip 640 180'], ['ring 640 180 7 0 6.28', 'ring 640 180 9 0 6.28', 'ring 640 180 8.33 0 6.28']],
  ] as const)('with Pointer, a film as %s, %s, reads copies of its pictures, with the arrow where the pointer was and a ring from the press', async (kind, size, learns, tips, rings) => {
    const take = handOnStage()
    const before = person()
    await filmTake(take, { kind, size, pointer: true })
    const plan = planTakeFilm(take.length, CANVAS, { kind, size })
    const copy = made.sources[0] as HTMLCanvasElement
    expect([made.sources.length, copy === stage, copy.width, copy.height]).toEqual([1, false, plan.width, plan.height])
    // Every picture of the film, and every moment that a GIF learnt its colours from, was copied whole from the stage.
    expect(askedOf('picture')).toEqual(Array.from({ length: plan.frames + learns }, () => `picture the stage 0 0 ${plan.width} ${plan.height}`))
    // The arrow stands in the pictures from a tenth of a second to a quarter, always at the same place; the ring grows from the press, a dark line and a white one each time.
    const shown = Array.from({ length: plan.frames }, (_, index) => frameMs(plan, index)).filter((ms) => ms >= 100 && ms < 250).length
    expect([...new Set(askedOf('tip'))]).toEqual(tips)
    expect(askedOf('tip').length).toBeGreaterThanOrEqual(shown)
    expect([...new Set(askedOf('ring'))]).toEqual(rings)
    // The stage's own canvas was never asked for a pen: nothing is drawn on it.
    expect(penOf).toEqual([copy])
    expectSame(before, person())
  })

  it.each([
    ['Pointer is not asked for', (): Take => handOnStage(), {}],
    ['Pointer is off', (): Take => handOnStage(), { pointer: false }],
    ['the take holds no pointer, as a take of before it was noted or one that no hand touched', (): Take => personOnStage('changed'), { pointer: true }],
  ])('reads the stage itself and makes no copy where %s', async (_, taken, hears) => {
    await filmTake(taken(), hears)
    expect([made.sources.length, made.sources[0] === stage, asked]).toEqual([1, true, []])
  })

  it('says so, and touches nothing, where the browser gives no canvas to copy to', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null)
    const take = handOnStage()
    const before = person()
    await expect(filmTake(take, { pointer: true })).rejects.toThrow(NO_COPY_FOR_POINTER)
    expect([made.sinks.length, made.captures.length]).toEqual([0, 0])
    expectSame(before, person())
  })
})

describe('the label in the film of a take', () => {
  /** The canvas of the stage, what was asked of the pen of the canvas that the film copies its pictures to, and the canvases that were asked for a pen. */
  const stage = document.createElement('canvas')
  let asked: string[] = []
  let penOf: HTMLCanvasElement[] = []
  let pen: CanvasRenderingContext2D
  const PHASES: Phase[] = [
    { id: 'winter', name: 'Winter' },
    { id: 'spring', name: 'Spring thaw' },
  ]
  /** A hand comes onto the canvas at a tenth of a second, presses at an eighth and leaves at a quarter of a second. */
  const HAND = [
    { ms: 100, is: { x: 0.5, y: 0.25, down: false } },
    { ms: 125, is: { x: 0.5, y: 0.25, down: true } },
    { ms: 250, is: null },
  ]
  /** The take of the rows with a hand on the canvas: it holds a pointer and no label, since its drawing has no phases. */
  const unnamed = (): Take => ({ ...personOnStage('changed'), pointer: HAND })
  /** The same take with two phases in its drawing: the second, which holds the stage from 120 ms to the end, has a name and a place. */
  const named = (): Take => {
    const take = unnamed()
    const phased = <Drawing extends object>(drawing: Drawing): Drawing => ({ ...drawing, phases: PHASES })
    return { ...take, drawing: phased(take.drawing), states: take.states.map(({ ms, is }) => ({ ms, is: phased(is) })) }
  }
  type Plan = ReturnType<typeof planTakeFilm>
  const moments = (plan: Plan): number[] => Array.from({ length: plan.frames }, (_, index) => frameMs(plan, index))
  /** What the pen is asked while `draw` runs, which is not kept among what the film asked. */
  const calls = (draw: () => void): string[] => {
    const film = asked
    asked = []
    draw()
    const said = asked
    asked = film
    return said
  }
  const copied = (plan: Plan): string => `picture the stage 0 0 ${plan.width} ${plan.height}`
  const labelled = (take: Take, ms: number, plan: Plan): string[] => calls(() => drawLabel(pen, labelAt(take, ms), plan))
  /** The mark of a film as recorded: a pixel of the film is a pixel of the screen. */
  const marked = (take: Take, ms: number): string[] =>
    calls(() => {
      const mark = markAt(take, ms)
      if (mark) drawMark(pen, mark.ring, mark.x * CANVAS.width, mark.y * CANVAS.height, 1)
    })
  /** The first word of each call, without the calls that begin, fill and close a path. */
  const order = (lines: readonly string[]): string[] => lines.map((line) => line.split(' ')[0]).filter((word) => ['picture', 'panel', 'words', 'ring', 'tip'].includes(word))

  beforeEach(() => {
    asked = []
    penOf = []
    const root = bridge.root
    bridge.store = { getState: () => ({ ...root, gl: { domElement: stage } }) } as never
    const say =
      (word: string) =>
      (...told: unknown[]) =>
        void asked.push([word, ...told.map((one) => (one === stage ? 'the stage' : typeof one === 'number' ? Math.round(one * 100) / 100 : one))].join(' '))
    pen = {
      font: '',
      drawImage: say('picture'),
      beginPath: say('begin'),
      roundRect: say('panel'),
      fillText: say('words'),
      measureText: (text: string) => ({ width: text.length * 8 }),
      moveTo: say('tip'),
      lineTo: say('line'),
      closePath: say('close'),
      arc: say('ring'),
      fill: say('fill'),
      stroke: say('stroke'),
    } as unknown as CanvasRenderingContext2D
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      penOf.push(this)
      return pen as never
    })
  })

  it.each<[string, () => Take, Partial<TakeFilmChoice>]>([
    ['nothing is asked of a take that holds a label and a pointer', named, {}],
    ['the label is off for a take that holds one', named, { labels: false }],
    ['the label is asked of a take that holds none', unnamed, { labels: true }],
  ])('reads the canvas of the stage itself, makes no copy and asks for no letters where %s', async (_, taken, hears) => {
    await filmTake(taken(), hears)
    expect([made.sources.length, made.sources[0] === stage, asked, made.letters]).toEqual([1, true, [], []])
  })

  it('draws with Pointer alone what it draws of a take that holds no label, call for call, and asks for no letters', async () => {
    await filmTake(named(), { pointer: true })
    const ofNamed = asked
    asked = []
    await filmTake(unnamed(), { pointer: true })
    expect(order(asked)).toContain('tip')
    expect([ofNamed, made.letters]).toEqual([asked, []])
  })

  it('reads copies where the label is asked and held, without Pointer too: each the picture of the stage and over it the label of its millisecond, no arrow; the letters are asked for once, before anything of the film is made', async () => {
    const take = named()
    const person = said(onStage())
    await filmTake(take, { labels: true })
    const plan = planTakeFilm(take.length, CANVAS)
    const copy = made.sources[0] as HTMLCanvasElement
    expect([made.sources.length, copy === stage, copy.width, copy.height, penOf]).toEqual([1, false, plan.width, plan.height, [copy]])
    expect(asked).toEqual(moments(plan).flatMap((ms) => [copied(plan), ...labelled(take, ms, plan)]))
    // The name stands in the pictures from 120 ms on, under its place among the phases.
    const held = moments(plan).filter((ms) => ms >= 120).length
    expect([held, asked.filter((line) => line.startsWith('words Phase 2 of 2 ')).length, asked.filter((line) => line.startsWith('words Spring thaw ')).length]).toEqual([5, 5, 5])
    expect(made.letters).toEqual([{ stage: person, sinks: 0 }])
    expect(said(onStage())).toBe(person)
  })

  it('draws the label before the arrow where both are asked and held', async () => {
    const take = named()
    await filmTake(take, { labels: true, pointer: true })
    const plan = planTakeFilm(take.length, CANVAS)
    expect(asked).toEqual(moments(plan).flatMap((ms) => [copied(plan), ...labelled(take, ms, plan), ...marked(take, ms)]))
    // The fifth picture, at 133 ms: the panel, its two lines, the ring of the press as a dark line and a white one, the arrow.
    const starts = asked.flatMap((line, at) => (line === copied(plan) ? [at] : []))
    expect(order(asked.slice(starts[4], starts[5]))).toEqual(['picture', 'panel', 'panel', 'words', 'words', 'ring', 'ring', 'tip'])
  })

  it('shows a GIF the panel at the last of the moments that it learns its colours from, where the take says a label at none of them, and keeps it out of the pictures where no phase held', async () => {
    const look = (rest: (typeof SEEN)['press']) => ({ flat: true, projection: 'perspective' as const, rest })
    // The phase holds the stage from 130 ms to 170 ms: between the fourth and the fifth of eight moments.
    const take: Take = { ...named(), looks: [{ ms: 130, is: look(SEEN.phase) }, { ms: 170, is: look(SEEN.press) }] }
    expect(Array.from({ length: 8 }, (_, moment) => labelAt(take, learnMs(take.length, moment, 8)))).toEqual(Array.from({ length: 8 }, () => null))
    await filmTake(take, { kind: 'gif', labels: true })
    const plan = planTakeFilm(take.length, CANVAS, { kind: 'gif', size: 'recorded' })
    const panel = labelled(take, 150, plan)
    const learnt = Array.from({ length: 8 }, (_, moment) => [copied(plan), ...(moment === 7 ? panel : [])])
    expect([panel.length > 0, made.learnt.length]).toEqual([true, 8])
    expect(asked).toEqual([...learnt.flat(), ...moments(plan).flatMap((ms) => [copied(plan), ...labelled(take, ms, plan)])])
    expect(moments(plan).map((ms) => labelled(take, ms, plan).length > 0)).toEqual([false, false, true, false, false])
  })

  it.each<[string, Partial<TakeFilmChoice>, string]>([
    ['the label alone', { labels: true }, NO_COPY_FOR_LABEL],
    ['the label and Pointer', { labels: true, pointer: true }, NO_COPY_FOR_POINTER],
  ])('says so, and touches nothing, where the browser gives no canvas to copy to and %s is asked', async (_, hears, sentence) => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null)
    const take = named()
    const before = person()
    expect(sentence).toMatch(/^This browser cannot /)
    await expect(filmTake(take, hears)).rejects.toThrow(sentence)
    expect([made.sinks.length, made.captures.length]).toEqual([0, 0])
    expectSame(before, person())
  })

  describe('and the card of what the pointer rested on', () => {
    /** The pointer comes onto the first shape of the drawing at a tenth of a second and is still on it at the end of a take of one second, in which the camera stands still. */
    const rested = (of: () => Take = unnamed): Take => {
      const take = of()
      const [nodeId] = Object.keys(take.drawing.nodes)
      return { ...take, length: 1000, poses: [], pointer: [HAND[0]], hover: [{ ms: 100, is: { nodeId, edgeId: null, loopId: null } }] }
    }
    /** That take with the note that its card came and went at these milliseconds. */
    const notedFrom = (ms: number, gone: number, take: Take): Take => ({ ...take, card: [{ ms, is: { kind: 'shape', id: take.hover![0].is.nodeId!, stands: 'corner', neighbour: null } }, { ms: gone, is: null }] })
    /** That take with the pointer gone from the shape at `ms`. */
    const leavingAt = (ms: number, take: Take): Take => ({ ...take, hover: [...take.hover!, { ms, is: NOTHING_HOVERED }] })
    const CAME = 100 + HOVER_DELAY
    const words = (lines: readonly string[], name: string): number => lines.filter((line) => line.startsWith(`words ${name} `)).length

    it.each<[string, () => Take, Partial<TakeFilmChoice>]>([
      ['the hover is not asked for', () => rested(), {}],
      ['the tools of the canvas alone are asked for', () => rested(), { canvasTools: true }],
      ['it is asked of a take in which the pointer left before a card came', () => leavingAt(CAME, rested()), { hover: true }],
      ['it is asked of a take that holds no pointer', () => ({ ...rested(), pointer: undefined }), { hover: true }],
    ])('reads the canvas of the stage itself, makes no copy and asks for no letters where %s', async (_, taken, hears) => {
      await filmTake(taken(), hears)
      expect([made.sources.length, made.sources[0] === stage, asked, made.letters]).toEqual([1, true, [], []])
    })

    it('stands in the pictures from the millisecond that it came, on a copy, with no arrow where Pointer is not asked for', async () => {
      const take = rested()
      const name = cardAt(take, 999)!.name
      await filmTake(take, { hover: true })
      const plan = planTakeFilm(take.length, CANVAS)
      const starts = asked.flatMap((line, at) => (line === copied(plan) ? [at] : []))
      expect(starts.map((start, at) => words(asked.slice(start, starts[at + 1]), name))).toEqual(moments(plan).map((ms) => (ms >= CAME ? 1 : 0)))
      expect([made.sources[0] === stage, made.letters.length, order(asked).includes('tip')]).toEqual([false, 1, false])
    })

    /** That take with the pointer on the crane, which a connector joins to another shape. */
    const onCrane = (): Take => ({ ...rested(), hover: [{ ms: 100, is: { nodeId: 'crane', edgeId: null, loopId: null } }] })

    it.each(TAKE_KINDS)('brings the dots of its shape with it: from the same millisecond in two films of one take, by the clock of the take, as %s', async (kind) => {
      const take = onCrane()
      await filmTake(take, { kind, hover: true })
      const first = made.keptDots.splice(0)
      await filmTake(take, { kind, hover: true })
      expect(made.keptDots).toEqual(first)
      const ms = moments(planTakeFilm(take.length, CANVAS, { kind, size: 'recorded' }))
      expect(first).toEqual(ms.map((clock) => ({ shape: clock >= CAME ? 'crane' : null, since: clock >= CAME ? CAME : null, clock })))
    })

    it.each<[string, () => void]>([
      ['was made', () => undefined],
      ['was stopped in its middle', () => void (made.between = (kept) => void (kept === 25 && window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true, cancelable: true }))))],
      ['failed in its middle', () => void (made.failsAt = 25)],
    ])('leaves no dots, the clock of the page and no word of a hover after a film that %s', async (_, happens) => {
      const take = onCrane()
      happens()
      await filmTake(take, { hover: true }).catch(() => undefined)
      expect(made.keptDots.at(-1)?.shape).toBe('crane')
      vi.spyOn(performance, 'now').mockReturnValue(123_456)
      expect([pageFlow.flowingNow(), hoverNow(), useUI.getState().filmShowsHover, useUI.getState().filmHover, useUI.getState().exporting]).toEqual([null, 123_456, false, null, false])
    })

    it.each<[string, Partial<TakeFilmChoice>]>([
      ['nothing is asked for', {}],
      ['the tools of the canvas alone are asked for', { canvasTools: true }],
    ])('brings no dots where %s', async (_, hears) => {
      await filmTake(onCrane(), hears)
      expect(new Set(made.keptDots.map(({ shape }) => shape))).toEqual(new Set([null]))
    })

    it('is drawn after the label and before the arrow', async () => {
      const take = rested(named)
      await filmTake(take, { hover: true, labels: true, pointer: true })
      const plan = planTakeFilm(take.length, CANVAS)
      const last = asked.slice(asked.lastIndexOf(copied(plan)))
      expect(order(last)).toEqual(['picture', 'panel', 'panel', 'words', 'words', 'panel', 'words', 'tip'])
      expect(last.findIndex((line) => line.startsWith('words Spring thaw '))).toBeLessThan(last.findIndex((line) => line.startsWith(`words ${cardAt(take, 999)!.name} `)))
    })

    it('is shown to a GIF at the last of the moments that it learns its colours from, where it stands at none of them', async () => {
      // Of eight moments of a second the fifth is at 571 ms and the sixth at 714: the card comes at 580 and goes at 700.
      const take = notedFrom(580, 700, rested())
      expect(Array.from({ length: 8 }, (_, moment) => cardAt(take, learnMs(take.length, moment, 8)))).toEqual(Array.from({ length: 8 }, () => null))
      await filmTake(take, { kind: 'gif', hover: true })
      const plan = planTakeFilm(take.length, CANVAS, { kind: 'gif', size: 'recorded' })
      const starts = asked.flatMap((line, at) => (line === copied(plan) ? [at] : []))
      const shown = starts.map((start, at) => words(asked.slice(start, starts[at + 1]), someCard(take)!.name))
      expect(shown.slice(0, 8)).toEqual([0, 0, 0, 0, 0, 0, 0, 1])
      expect(shown.slice(8)).toEqual(moments(plan).map((ms) => (ms >= 580 && ms < 700 ? 1 : 0)))
    })

    describe('and the small 3D model over the shape', () => {
      /** The model comes at 300, is in hand from 700 and goes at 900. */
      const withModel = (): Take => ({ ...rested(), model: [{ ms: 300, is: { shape: 'any', inHand: false } }, { ms: 700, is: { shape: 'any', inHand: true } }, { ms: 900, is: null }] })
      /** The coming of the model that was laid as each picture was copied, and whether the stage had made it by then. */
      let copies: Array<[came: number | null, made: boolean]> = []
      let standsMade = false
      let stop = (): void => {}
      /** A stage that takes a while to make the model that is laid, or says that it gives up. */
      const stage = (says: (came: number) => void): void => {
        stop = onFilmModel(() => {
          const laid = filmModelLaid()
          if (laid) setTimeout(() => ((standsMade = true), says(laid.came)), 40)
        })
      }
      beforeEach(() => {
        copies = []
        standsMade = false
        const draws = pen.drawImage.bind(pen) as (...told: unknown[]) => void
        pen.drawImage = (...told: unknown[]) => {
          copies.push([filmModelLaid()?.came ?? null, standsMade])
          draws(...told)
        }
      })
      afterEach(() => stop())

      it.each<[string, (came: number) => void]>([
        ['the model is made', sayFilmModelMade],
        ['it is given up', giveUpFilmModels],
      ])('waits before the first picture that shows it until %s, and has all its pictures', async (_, says) => {
        stage(says)
        const take = withModel()
        await filmTake(take, { hover: true })
        const plan = planTakeFilm(take.length, CANVAS)
        expect(copies).toEqual(moments(plan).map((ms) => [ms >= 300 && ms < 1020 ? 300 : null, ms >= 300]))
      })

      it('shows no small card while the model is in hand, and one that lies off the model before', async () => {
        const take = withModel()
        stage((came) => {
          sayFilmModelMade(came)
          sayFilmModelKeeps([{ x: 0, y: 0, width: CANVAS.width, height: 40 }])
        })
        await filmTake(take, { hover: true })
        const plan = planTakeFilm(take.length, CANVAS)
        const starts = asked.flatMap((line, at) => (line === copied(plan) ? [at] : []))
        const cards = starts.map((start, at) => words(asked.slice(start, starts[at + 1]), someCard(take)!.name))
        expect(cards).toEqual(moments(plan).map((ms) => (ms >= CAME && (ms < 700 || ms >= 900) ? 1 : 0)))
        const tops = asked.filter((line) => line.startsWith('panel ')).map((line) => Number(line.split(' ')[2]))
        expect(Math.min(...tops)).toBeGreaterThanOrEqual((40 * plan.height) / CANVAS.height)
      })

      it('is on no stage after a film that was stopped while it stood, and in none that shows no hover', async () => {
        const shown: Array<number | null> = []
        made.between = (kept) => {
          shown.push(filmModelLaid()?.came ?? null)
          if (kept === 15) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true, cancelable: true }))
        }
        await expect(filmTake(withModel(), { hover: true })).rejects.toThrow()
        expect([shown.at(-1), filmModelLaid(), filmHasModels()]).toEqual([300, null, false])
        shown.length = 0
        made.between = () => void shown.push(filmModelLaid()?.came ?? null)
        await filmTake(withModel(), { canvasTools: true })
        expect(new Set(shown)).toEqual(new Set([null]))
      })
    })

    describe('as a photograph of the card of the app', () => {
      /** The card that was laid on the page at each look of the photographer: its coming, or null where none stood. */
      let looks: Array<number | null> = []
      /** The beat of the dots of the small map in each picture. */
      let beats: Array<MapBeat | null> = []
      const photographer = (makes: () => boolean): CardPhotos => ({
        look: async (laid) => {
          expect(useUI.getState().filmCard).toBe(laid)
          looks.push(laid?.came ?? null)
        },
        draw: (_, __, beat) => {
          beats.push(beat)
          const drawn = looks.at(-1) != null && makes()
          if (drawn) asked.push('photo')
          return drawn
        },
      })
      const photosIn = (plan: Plan): number[] => {
        const starts = asked.flatMap((line, at) => (line === copied(plan) ? [at] : []))
        return starts.map((start, at) => asked.slice(start, starts[at + 1]).filter((line) => line === 'photo').length)
      }
      beforeEach(() => {
        looks = []
        beats = []
        made.photographer = photographer(() => true)
      })

      it('is in the pictures from the millisecond that it came until it went, looked at once, and no small card is', async () => {
        const take = notedFrom(CAME, 800, rested())
        await filmTake(take, { hover: true })
        const plan = planTakeFilm(take.length, CANVAS)
        expect(photosIn(plan)).toEqual(moments(plan).map((ms) => (ms >= CAME && ms < 800 ? 1 : 0)))
        expect(looks.filter((came) => came !== null)).toEqual([CAME])
        expect([looks.at(-1), words(asked, cardAt(take, 700)!.name), useUI.getState().filmCard]).toEqual([null, 0, null])
      })

      it('stays a second longer than the pointer in a take that notes no card, or to its end', async () => {
        const take = leavingAt(700, rested())
        await filmTake(take, { hover: true })
        const plan = planTakeFilm(take.length, CANVAS)
        expect(photosIn(plan)).toEqual(moments(plan).map((ms) => (ms >= CAME ? 1 : 0)))
      })

      it('is drawn at the beat of the dots on the stage in each picture, the same in two films of one take', async () => {
        const take = onCrane()
        await filmTake(take, { hover: true })
        const first = beats.splice(0)
        await filmTake(take, { hover: true })
        expect(beats).toEqual(first)
        expect(first).toEqual(moments(planTakeFilm(take.length, CANVAS)).map((ms) => (ms >= CAME ? { phase: phaseAt(ms, CAME), back: false } : null)))
      })

      it('is drawn after the label and before the arrow', async () => {
        const take = rested(named)
        await filmTake(take, { hover: true, labels: true, pointer: true })
        const last = asked.slice(asked.lastIndexOf(copied(planTakeFilm(take.length, CANVAS))))
        const at = (word: string): number => last.findIndex((line) => line.startsWith(word))
        expect(at('words Spring thaw ')).toBeLessThan(at('photo'))
        expect(order(last.slice(at('photo') + 1))).toEqual(['tip'])
      })

      it('that is refused gives the small card in its place and a whole film', async () => {
        made.photographer = photographer(() => false)
        const take = rested()
        await filmTake(take, { hover: true })
        const plan = planTakeFilm(take.length, CANVAS)
        expect([made.kept.length, words(asked, cardAt(take, 999)!.name)]).toEqual([plan.frames, moments(plan).filter((ms) => ms >= CAME).length])
      })

      it.each<[string, () => void]>([
        ['was stopped in its middle', () => void (made.between = (kept) => void (kept === 25 && window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true, cancelable: true }))))],
        ['failed in its middle', () => void (made.failsAt = 25)],
      ])('leaves no card laid after a film that %s', async (_, happens) => {
        happens()
        await expect(filmTake(rested(), { hover: true })).rejects.toThrow()
        expect([looks.at(-1), useUI.getState().filmCard, useUI.getState().exporting]).toEqual([CAME, null, false])
      })

      it('lays no card where the hover is not asked for', async () => {
        await filmTake(rested(), { canvasTools: true, pointer: true })
        expect(looks).toEqual([])
      })

      it('is at one of the moments that a GIF learns its colours from', async () => {
        const take = notedFrom(580, 700, rested())
        await filmTake(take, { kind: 'gif', hover: true })
        expect(photosIn(planTakeFilm(take.length, CANVAS, { kind: 'gif', size: 'recorded' })).slice(0, 8)).toEqual([0, 0, 0, 0, 1, 0, 0, 0])
      })
    })
  })

  describe('of a command that was chosen', () => {
    const run = (): void => {}
    /** A stand-in table of commands: one that a person chose, one that is hidden, and under their own ids Record's three, the one that cancels and the one that opens the list of commands. */
    const TABLE = [
      { id: 'yard.sweep', title: 'Sweep the yard', group: 'Arrange' as const, run },
      { id: 'yard.inner', title: 'Sweep needs a yard', group: 'Arrange' as const, hidden: true, run },
      { id: MODES.record.command, title: 'Record', group: 'View' as const, run },
      { id: RECORD_TAKE.command, title: 'Start or stop recording', group: 'View' as const, run },
      { id: RECORDINGS_COMMAND.command, title: 'Recordings', group: 'View' as const, run },
      { id: 'tool.cancel', title: 'Cancel, or clear the selection', group: 'Tools' as const, run },
      { id: FIND_A_COMMAND, title: 'Find a command', group: 'Help' as const, run },
    ]
    const SWEPT = { title: 'Sweep the yard', group: 'Arrange' }
    const chosen = (ms: number, id: string) => ({ ms, is: { id, byKey: false } })

    beforeEach(() => registerCommands(TABLE))
    afterEach(() => unregisterCommands(TABLE.map((command) => command.id)))

    it('says the title and the group of a command as the table of commands has them', () => {
      expect(commandSaid('yard.sweep')).toEqual(SWEPT)
    })

    it('says nothing of an id that the table does not know, of a hidden command and of the three commands of Record', () => {
      expect(['yard.gone', 'yard.inner', MODES.record.command, RECORD_TAKE.command, RECORDINGS_COMMAND.command].map(commandSaid)).toEqual([null, null, null, null, null])
    })

    it('says nothing of the command that cancels or clears the selection', () => {
      expect(commandSaid('tool.cancel')).toBeNull()
    })

    it('says nothing of the command that opens the list of commands, and says the row that is chosen there after it', () => {
      expect([commandSaid(FIND_A_COMMAND), commandSaid('yard.sweep')]).toEqual([null, SWEPT])
      const take: Take = { ...named(), commands: [chosen(40, FIND_A_COMMAND), chosen(60, 'yard.sweep')] }
      expect([labelAt(take, 40, commandSaid), labelAt(take, 60, commandSaid)]).toEqual([null, { over: 'Arrange', words: 'Sweep the yard' }])
    })

    it('writes the title of a command from the picture of its millisecond on, in place of the name of the phase while the title stands', async () => {
      const take: Take = { ...named(), commands: [chosen(60, 'yard.sweep')] }
      await filmTake(take, { labels: true })
      const plan = planTakeFilm(take.length, CANVAS)
      const titled = moments(plan).filter((ms) => ms >= 60).length
      const lines = (words: string): number => asked.filter((line) => line.startsWith(`words ${words} `)).length
      expect(titled).toBeGreaterThan(0)
      expect([lines('Arrange'), lines('Sweep the yard'), lines('Spring thaw')]).toEqual([titled, titled, 0])
    })

    it('makes the copy for a take that holds a command and no phase, and none for a take whose commands say nothing', async () => {
      await filmTake({ ...unnamed(), commands: [chosen(60, 'yard.sweep')] }, { labels: true })
      expect([made.sources.length, made.sources[0] === stage, asked.some((line) => line.startsWith('words Sweep the yard '))]).toEqual([1, false, true])
      made.sources.length = 0
      asked = []
      await filmTake({ ...unnamed(), commands: [chosen(60, 'tool.cancel'), chosen(80, 'yard.inner')] }, { labels: true })
      expect([made.sources.length, made.sources[0] === stage, asked]).toEqual([1, true, []])
    })
  })
})

describe.each(TAKE_KINDS)('the pictures of the shapes in the film of a take, as %s', (kind) => {
  const asked = { kind, size: 'recorded' } as const
  const pictures = (take: Take): number => planTakeFilm(take.length, CANVAS, asked).frames
  /** Whether a timer is one of the looks for a picture on its way: the end of a film sets one of its own, for a key that is still held down. */
  const ofALook = ([, ms]: Parameters<typeof setTimeout>): boolean => ms === 30

  it('learns from no moment and keeps no picture while a picture of the stage is on its way: it looks again every 30 ms', async () => {
    const take = personOnStage('changed')
    /** How many moments the film had learnt from and kept at each look that found a picture on its way. */
    const found: number[] = []
    made.onTheirWay = () => found.length < 3 && found.push(made.learnt.length + made.kept.length) > 0
    const waits = vi.spyOn(globalThis, 'setTimeout')
    await filmTake(take, asked)
    expect(found).toEqual([0, 0, 0])
    expect(waits.mock.calls.filter(ofALook)).toHaveLength(3)
    expect(made.kept).toHaveLength(pictures(take))
  })

  it('draws the stage once at each look, in which the stage answers a shape, and lets the page take a turn after it, in which the shape is handed its picture', async () => {
    const take = personOnStage('changed')
    await filmTake(take, asked)
    const [turns, draws] = [vi.fn(), made.renders]
    made.between = turns
    await filmTake(take, asked)
    const usual = turns.mock.calls.length
    turns.mockClear()
    let looks = 0
    made.onTheirWay = () => (looks += 1) === 1
    await filmTake(take, asked)
    expect(turns.mock.calls.length - usual).toBe(1)
    expect(made.renders).toBe(3 * draws + 1)
  })

  it('lets a moment of the time of the stage pass at each look, in which a picture that waits for its turn is given it: less than the flow shows', async () => {
    const take = personOnStage('changed')
    /** Which drawing of the stage follows each look that found a picture on its way. */
    const looked: number[] = []
    made.onTheirWay = () => looked.length < 3 && looked.push(made.passed.length) > 0
    await filmTake(take, asked)
    const atLooks = looked.map((drawing) => made.passed[drawing])
    expect(atLooks).toHaveLength(3)
    expect(atLooks.every((seconds) => seconds > 0 && seconds <= 1e-6)).toBe(true)
  })

  it('sets no timer to look again and draws the stage as often as before where no picture is on its way', async () => {
    const take = personOnStage('changed')
    const waits = vi.spyOn(globalThis, 'setTimeout')
    let looks = 0
    made.onTheirWay = () => ((looks += 1), false)
    await filmTake(take, asked)
    expect(waits.mock.calls.filter(ofALook)).toEqual([])
    expect(looks).toBeGreaterThan(0)
    expect(looks).toBeLessThanOrEqual(pictures(take) + (kind === 'gif' ? made.gifLearns : 0))
  })

  it('is made to its last picture where a picture does not come: after 100 looks, three seconds, it looks for no picture again and says nothing', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    try {
      const take = personOnStage('changed')
      const toasts = useUI.getState().toasts
      let looks = 0
      made.onTheirWay = () => ((looks += 1), true)
      let ended: { film: Blob } | { failed: unknown } | null = null
      void filmTake(take, asked).then(
        (film) => (ended = { film }),
        (failed: unknown) => (ended = { failed }),
      )
      let passed = 0
      for (; ended === null && passed < 60_000; passed += 30) await vi.advanceTimersByTimeAsync(30)
      expect(ended).toEqual({ film: expect.any(Blob) })
      expect([looks, passed >= 3000, passed < 3600]).toEqual([101, true, true])
      expect(made.kept).toHaveLength(pictures(take))
      expect(useUI.getState().toasts).toBe(toasts)
    } finally {
      vi.useRealTimers()
    }
  })

  it('ends as a film that was stopped where it is stopped while it waits for a picture', async () => {
    const take = personOnStage('changed')
    const before = person()
    const cancel = new AbortController()
    made.onTheirWay = () => (cancel.abort(), true)
    await expect(filmTake(take, { ...asked, signal: cancel.signal })).rejects.toSatisfy(filmWasEnded)
    expect(made.kept).toEqual([])
    expectSame(before, person())
  })
})

describe('an MP4 measured by its bytes', () => {
  /** A whole number as so many bytes, the high byte first. */
  const wide = (value: number, count: number): number[] => Array.from({ length: count }, (_, index) => Math.floor(value / 2 ** (8 * (count - 1 - index))) % 256)
  const letters = (name: string): number[] => [...name].map((letter) => letter.charCodeAt(0))
  const zeros = (count: number): number[] => Array.from({ length: count }, () => 0)
  /** A box: its size, its name and what it holds. */
  const box = (name: string, ...holds: number[][]): number[] => [...wide(8 + holds.flat().length, 4), ...letters(name), ...holds.flat()]

  /** A made-up film by its numbers: `saidInBox` is the profile that the box of the entry says, `shownWidth` the width in the head of the track. */
  const LAID = { entry: 'avc1', config: 'avcC', profile: 100, saidInBox: 100, level: 32, set: 0, chroma: 1, lumaBits: 8, chromaBits: 8, width: 964, height: 542, shownWidth: 964, timeScale: 24, runs: [[37, 1]] }
  type Laid = typeof LAID

  /** The parameter set of a made-up film: its numbers bit by bit, a closing 1, and a 3 after every two zeros that a small byte follows. */
  function parameterSet(laid: Laid): number[] {
    const bits: number[] = []
    const u = (count: number, value: number) => void bits.push(...Array.from({ length: count }, (_, index) => Math.floor(value / 2 ** (count - 1 - index)) % 2))
    const ue = (value: number) => {
      const before = Math.floor(Math.log2(value + 1))
      u(before, 0)
      u(before + 1, value + 1)
    }
    u(8, laid.profile)
    u(8, 0)
    u(8, laid.level)
    ue(laid.set)
    if (laid.profile >= 100) [laid.chroma, laid.lumaBits - 8, laid.chromaBits - 8].forEach(ue)
    u(1, 1)
    u((8 - (bits.length % 8)) % 8, 0)
    const guarded: number[] = []
    for (let at = 0; at < bits.length; at += 8) {
      const byte = bits.slice(at, at + 8).reduce((sum, bit) => sum * 2 + bit, 0)
      if (byte <= 3 && guarded.at(-1) === 0 && guarded.at(-2) === 0) guarded.push(3)
      guarded.push(byte)
    }
    return [103, ...guarded]
  }

  /** The head of a made-up film: one track of pictures with its entry, its times and its sides. */
  function head(laid: Laid): number[] {
    const set = parameterSet(laid)
    const config = box(laid.config, [1, laid.saidInBox, 0, laid.level, 255, 225], wide(set.length, 2), set, [1], wide(4, 2), [104, 235, 143, 32])
    const entry = box(laid.entry, zeros(6), wide(1, 2), zeros(16), wide(laid.width, 2), wide(laid.height, 2), wide(72 * 65536, 4), wide(72 * 65536, 4), zeros(4), wide(1, 2), zeros(32), wide(24, 2), wide(65535, 2), config)
    const times = box('stts', zeros(4), wide(laid.runs.length, 4), ...laid.runs.map(([pictures, step]) => [...wide(pictures, 4), ...wide(step, 4)]))
    const media = box('mdia', box('mdhd', zeros(12), wide(laid.timeScale, 4), zeros(8)), box('hdlr', zeros(8), letters('vide'), zeros(13)), box('minf', box('stbl', box('stsd', zeros(4), wide(1, 4), entry), times)))
    return box('moov', box('mvhd', zeros(100)), box('trak', box('tkhd', zeros(76), wide(laid.shownWidth * 65536, 4), wide(laid.height * 65536, 4)), media))
  }

  const FIRST = box('ftyp', letters('isom'), zeros(4), letters('isom'), letters('avc1'))
  const PICTURES = box('mdat', zeros(40))
  const film = (turned: Partial<Laid> = {}) => Uint8Array.from([...FIRST, ...head({ ...LAID, ...turned }), ...PICTURES])

  it('says of a film laid by hand exactly what was laid, and that it is of the kind', () => {
    const measured = filmMeasured(film())
    expect(measured).toEqual({
      top: ['ftyp', 'moov', 'mdat'],
      said: [],
      moov: true,
      moovBeforeMdat: true,
      tracks: 1,
      soundTracks: 0,
      entry: 'avc1',
      inAvcC: { profile: 100, level: 32 },
      inParameterSet: { profile: 100, level: 32, chroma: 1, lumaBits: 8, chromaBits: 8 },
      entrySides: { width: 964, height: 542 },
      trackSides: { width: 964, height: 542 },
      timeScale: 24,
      stepRuns: [{ pictures: 37, step: 1 }],
      pictures: 37,
      rate: { pictures: 24, seconds: 1 },
    })
    expect(notOfSlideKind(measured)).toEqual([])
  })

  it.each([66, 77])('takes the profile %i as 4:2:0 at eight bits, as the standard says of it, and as of the kind', (profile) => {
    const measured = filmMeasured(film({ profile, saidInBox: profile }))
    expect(measured.inParameterSet).toEqual({ profile, level: 32, chroma: 1, lumaBits: 8, chromaBits: 8 })
    expect(notOfSlideKind(measured)).toEqual([])
  })

  it.each<[string, Partial<Laid>, string]>([
    ['the profile 110', { profile: 110, saidInBox: 110 }, 'profile'],
    ['one profile in the box of the entry and another in the parameter set', { saidInBox: 77 }, 'profile'],
    ['chroma_format_idc 2', { chroma: 2 }, 'chroma'],
    ['ten bits', { lumaBits: 10 }, 'bits'],
    ['a width of 1281', { width: 1281, shownWidth: 1281 }, 'sides'],
    ['another width in the head of the track than in the entry', { shownWidth: 960 }, 'sides'],
    ['an entry avc3', { entry: 'avc3' }, 'entry'],
    ['an entry hvc1', { entry: 'hvc1', config: 'hvcC' }, 'entry'],
    ['a time scale of 30000 with steps of 1001', { timeScale: 30000, runs: [[37, 1001]] }, 'rate'],
    ['two lengths of step', { runs: [[30, 1], [7, 2]] }, 'steps'],
    ['120 pictures a second', { timeScale: 120 }, 'rate'],
  ])('names %s as the one fault', (_, turned, fault) => {
    expect(notOfSlideKind(filmMeasured(film(turned)))).toEqual([fault])
  })

  it('names a film with no head by that fault alone', () => {
    const measured = filmMeasured(Uint8Array.from([...FIRST, ...PICTURES]))
    expect([measured.top, measured.moov, notOfSlideKind(measured)]).toEqual([['ftyp', 'mdat'], false, ['moov']])
  })

  it('reads a parameter set with a guarded byte in it as the set without', () => {
    const turned = { level: 0, set: 63 }
    expect(`${parameterSet({ ...LAID, ...turned })},`).toContain(',0,0,3,')
    const measured = filmMeasured(film(turned))
    expect(measured.inParameterSet).toEqual({ profile: 100, level: 0, chroma: 1, lumaBits: 8, chromaBits: 8 })
    expect(notOfSlideKind(measured)).toEqual([])
  })

  it('says that the head stands behind the pictures, and counts it as no fault', () => {
    const measured = filmMeasured(Uint8Array.from([...FIRST, ...PICTURES, ...head(LAID)]))
    expect([measured.top, measured.moovBeforeMdat, notOfSlideKind(measured)]).toEqual([['ftyp', 'mdat', 'moov'], false, []])
  })

  it('names a box whose size runs past the end as cut, and measures what stands before it', () => {
    const whole = film()
    const measured = filmMeasured(whole.subarray(0, whole.length - 30))
    expect([measured.top, measured.said, measured.moovBeforeMdat, notOfSlideKind(measured)]).toEqual([['ftyp', 'moov', 'mdat, cut'], [`mdat at ${FIRST.length + head(LAID).length} is cut: its size runs past the end`], true, []])
  })

  it('reads a box of size 0 as running to the end, and goes on after a box that says its size in eight bytes', () => {
    const open = [...zeros(4), ...letters('mdat'), ...zeros(40)]
    const long = [...wide(1, 4), ...letters('mdat'), ...wide(56, 8), ...zeros(40)]
    expect(filmMeasured(Uint8Array.from([...FIRST, ...head(LAID), ...open]))).toMatchObject({ top: ['ftyp', 'moov', 'mdat'], said: [], moovBeforeMdat: true })
    const measured = filmMeasured(Uint8Array.from([...FIRST, ...long, ...head(LAID)]))
    expect([measured.top, measured.said, notOfSlideKind(measured)]).toEqual([['ftyp', 'mdat', 'moov'], [], []])
  })

  it('ends the walk at a box that says a size under its own head, and says so', () => {
    const measured = filmMeasured(Uint8Array.from([...FIRST, ...wide(5, 4), ...letters('free'), ...head(LAID)]))
    expect([measured.top, measured.said, notOfSlideKind(measured)]).toEqual([['ftyp'], [`free at ${FIRST.length} says a size of 5, under its own head`], ['moov']])
  })

  it('reads 10,000 boxes up to its bound and says that the rest is not read', () => {
    const many = Array.from({ length: 10_000 }, () => box('free')).flat()
    const measured = filmMeasured(Uint8Array.from([...many, ...head(LAID)]))
    expect([measured.top.length, measured.said, measured.moov]).toEqual([BOXES_READ_AT_MOST, [`more than ${BOXES_READ_AT_MOST} boxes: the rest is not read`], false])
  })

  it('keeps the head of a film as text, 32 bytes a line under a first line, and reads the text back as the same head', () => {
    const kept = headOfFilm(film())
    expect(Array.from(kept)).toEqual([...FIRST, ...head(LAID), ...PICTURES.slice(0, 8)])
    const text = keptHeadAsText({ browser: 'a browser 7', width: LAID.width, height: LAID.height, pictures: 37, head: kept })
    const lines = text.split('\n')
    expect([lines[0], lines.slice(1, -2).every((line) => /^[0-9a-f]{64}$/.test(line)), lines.at(-1)]).toEqual(['a browser 7, 964 x 542, 37 pictures', true, ''])
    expect(keptHeadOfText(text)).toEqual({ browser: 'a browser 7', width: 964, height: 542, pictures: 37, head: kept })
    expect(filmMeasured(kept)).toMatchObject({ top: ['ftyp', 'moov', 'mdat, cut'], moovBeforeMdat: true, pictures: 37 })
  })

  it('holds the kept head of a film that the app wrote in a browser to the kind, each measure by its number', () => {
    const kept = keptHeadOfText(writtenFilmHead)
    const measured = filmMeasured(kept.head)
    expect(notOfSlideKind(measured)).toEqual([])
    expect(measured).toMatchObject({
      top: ['ftyp', 'moov', 'mdat, cut'],
      moovBeforeMdat: true,
      tracks: 1,
      soundTracks: 0,
      entry: 'avc1',
      inParameterSet: { chroma: 1, lumaBits: 8, chromaBits: 8 },
      rate: { pictures: TAKE_FILM.fps, seconds: 1 },
      // The sides and the count are held against what the text says of itself: a text written anew turns no row.
      entrySides: { width: kept.width, height: kept.height },
      pictures: kept.pictures,
    })
    expect([kept.browser.length > 0, kept.pictures > 0]).toEqual([true, true])
  })
})
