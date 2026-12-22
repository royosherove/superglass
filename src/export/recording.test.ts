// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import type { CameraPose } from '../model/types'
import { expectSame, HOME, onStage, personNow, personOnStage, said } from '../record/replayTestkit'
import { saveTake, useTake } from '../record/takeSession'
import { stateAt, TAKE_MOST_MS, TAKE_RATE } from '../record/take'
import type { Take } from '../record/take'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import type { FlowPacket } from '../sim/engine'
import { advanceFlow, flowEngine } from '../sim/simStore'
import { snapshot } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { CANNOT_WRITE_MP4, NOTHING_RECORDED, SAVES_ON_ITS_DRAWING, SAVING_STOPPED, STAGE_IS_HELD } from '../ui/record/recordWords'
import * as download from './download'
import { STORY_LIMITS } from './filmLimits'
import { filmTake, frameMs, planTakeFilm, saveTakeFilm, TAKE_FILM, takeRefused, takeTooLong } from './recording'

/** The stand-ins of the encoder and of the capture, and what they were asked. */
const made = vi.hoisted(() => ({
  writes: true,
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
  captures: [] as Array<Record<string, unknown>>,
  /** The drawing on the stage, as its text, at each frame that was kept. */
  kept: [] as string[],
  /** The packets of the data flow on the stage at each frame that was kept. */
  packets: [] as FlowPacket[][],
  renders: 0,
  captureEnds: 0,
  cancels: 0,
}))

vi.mock('./video', () => ({
  canRecord: async () => made.writes,
  breathe: async () => made.between?.(made.kept.length),
  createVideoSink: async (_canvas: unknown, plan: { width: number; height: number; fps: number; frames: number }, format: string) => {
    made.sinks.push({ width: plan.width, height: plan.height, fps: plan.fps, frames: plan.frames, format })
    return {
      samples: 0,
      learn: () => undefined,
      add: async (index: number) => {
        if (index === made.failsAt) throw new Error('The encoder gave up')
        made.kept.push(said(onStage()))
        made.packets.push(snapshot(flowEngine.packets))
      },
      finish: async () => (made.whileItFinishes?.(), new Blob(['film'], { type: 'video/mp4' })),
      cancel: async () => void (made.cancels += 1),
    }
  },
}))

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
  Object.assign(made, { writes: true, between: null, whileItBegins: null, whileItWaits: null, whileItFinishes: null, failsAt: -1, captureFails: false, sinks: [], captures: [], kept: [], packets: [], renders: 0, captureEnds: 0, cancels: 0 })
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
  useUI.setState({ diagramTransition: null, exporting: false })
  bridge.camera = null
  bridge.store = null
  vi.restoreAllMocks()
})

describe('the film of a take as a plan', () => {
  it('says the size and the count of its pictures, and the millisecond of the take that each shows: twice the same', () => {
    const plan = planTakeFilm(2500, CANVAS)
    expect(plan).toEqual({ width: 1280, height: 720, fps: 30, frames: 75 })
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

  it('holds a take to the bounds of a film: ten minutes are one, a millisecond more is refused, and so is a take of no length', () => {
    const most = STORY_LIMITS.seconds * 1000
    expect(takeRefused(most)).toBeNull()
    expect(takeRefused(most + 1)).toBe(takeTooLong)
    expect(takeTooLong).toBe('A take of more than 10 minutes cannot be saved as MP4.')
    expect([takeRefused(0), takeRefused(-1), takeRefused(Number.NaN)]).toEqual([NOTHING_RECORDED, NOTHING_RECORDED, NOTHING_RECORDED])
    // The longest take that the recorder makes is a film, at the rate it was taken at.
    expect(TAKE_MOST_MS).toBeLessThanOrEqual(most)
    expect(TAKE_FILM.fps).toBe(TAKE_RATE)
    expect(planTakeFilm(TAKE_MOST_MS, CANVAS).frames).toBeLessThanOrEqual(STORY_LIMITS.frames)
  })
})

/** Everything of a person that a film must leave as it was, and that nothing holds the drawing. */
const person = () => ({ ...personNow(), held: useDoc.getState().inGesture() })

describe('the data flow in the film of a take', () => {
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
    await filmTake(take)
    expectSame(before, person())
    const first = made.packets.splice(0)
    const picture = (ms: number): FlowPacket[] => first[Math.round((ms / 1000) * TAKE_FILM.fps)]
    expect(first.length).toBe(TAKE_FILM.fps)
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
    await filmTake(take)
    expect(made.packets).toEqual(first)
    expectSame(then, person())
  })
})

describe.each(['changed', 'just opened'] as const)('the film of a take on a drawing that the person has %s', (work) => {
  it('is drawn from the take, picture by picture, on a loan of the drawing: an MP4 at the plan’s size, and the person has everything back', async () => {
    const take = personOnStage(work)
    const before = person()
    const heard: number[] = []
    const film = await filmTake(take, { progress: (fraction) => void heard.push(fraction) })
    expect(film.type).toBe('video/mp4')
    const plan = planTakeFilm(take.length, CANVAS)
    expect(made.sinks).toEqual([{ ...plan, format: 'mp4' }])
    expect(made.captures).toEqual([{ width: plan.width, height: plan.height }])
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
    await filmTake(take)
    const first = made.kept.splice(0)
    await filmTake(take)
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
    const film = filmTake(take, { signal: cancel.signal })
    await expect(film).rejects.toMatchObject({ name: 'AbortError' })
    expect(made.kept.length).toBeLessThan(planTakeFilm(take.length, CANVAS).frames)
    expect([made.captureEnds, made.cancels]).toEqual([1, 1])
    expectSame(before, person())
  })

  it('gives the drawing back whole when the encoder gives up in the middle, and says what the encoder said', async () => {
    const take = personOnStage(work)
    const before = person()
    made.failsAt = 4
    await expect(filmTake(take)).rejects.toThrow('The encoder gave up')
    expect([made.kept.length, made.captureEnds, made.cancels]).toEqual([4, 1, 1])
    expectSame(before, person())
  })

  it('ends with the flag of a capture off where a key ends the loan while the capture begins: the capture, which found the flag set, ends after the loan', async () => {
    const take = personOnStage(work)
    const before = person()
    made.whileItBegins = key('Escape')
    await expect(filmTake(take)).rejects.toMatchObject({ name: 'AbortError' })
    expect([made.kept.length, made.captureEnds, made.cancels, useUI.getState().exporting]).toEqual([0, 1, 1, false])
    expectSame(before, person())
  })

  it('gives the drawing back whole when the capture cannot begin', async () => {
    const take = personOnStage(work)
    const before = person()
    made.captureFails = true
    await expect(filmTake(take)).rejects.toThrow('The graphics card is gone')
    expect([made.kept.length, made.cancels]).toEqual([0, 1])
    expectSame(before, person())
  })

  it('leaves another drawing that comes to the stage in the middle as it came, and makes no film', async () => {
    const take = personOnStage(work)
    const other = createDocument('Quay')
    made.between = (kept) => void (kept === 2 && useDoc.getState().setDocument(other))
    await expect(filmTake(take)).rejects.toMatchObject({ name: 'AbortError' })
    expect(onStage()).toBe(other)
    expect([useUI.getState().exporting, useDoc.getState().inGesture(), made.captureEnds, made.cancels]).toEqual([false, false, 1, 1])
  })

  it('makes no film where another drawing took the stage while Save waited: nothing of the take is laid on it, and the corner says where a take is saved and is at rest', async () => {
    const take = personOnStage(work)
    useTake.setState({ phase: 'taken', take, saved: 0 })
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
    await saveTake()
    deaf()
    expect(SAVES_ON_ITS_DRAWING).toBe('Saves on the drawing it was recorded on')
    expect(useUI.getState().toasts.map((toast) => [toast.message, toast.tone])).toEqual([[SAVES_ON_ITS_DRAWING, 'error']])
    expect([made.kept.length, made.captures.length, made.cancels, downloads.mock.calls.length, [...told], useTake.getState().phase]).toEqual([0, 0, 1, 0, [], 'taken'])
    expectSame(arrived!, person())
    useTake.setState({ phase: 'idle', take: null, saved: 0 })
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
      useTake.setState({ phase: 'taken', take, saved: 0 })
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
      const saving = saveTake()
      expect(useTake.getState().phase).toBe('saving')
      if (moment === 'in the turn of the press') does()
      await saving

      expect([first.defaultPrevented, page.mock.calls.length, changes.mock.calls.length]).toEqual([true, 0, 0])
      expect(useUI.getState().toasts.map((toast) => [toast.message, toast.tone])).toEqual([[SAVING_STOPPED, 'info']])
      expect([made.captures.length, made.kept.length, downloads.mock.calls.length, useTake.getState().phase]).toEqual([0, 0, 0, 'taken'])
      expectSame(before, person())
      const next = make()
      document.body.dispatchEvent(next)
      expect([next.defaultPrevented, page.mock.calls.length]).toEqual([false, 1])

      deaf()
      document.removeEventListener(first.type, page)
      useTake.setState({ phase: 'idle', take: null, saved: 0 })
    })
  })

  it('is handed to the browser once, under the name of the drawing; and not at all where Cancel came while the file was finished, after the last picture', async () => {
    const take = personOnStage(work)
    const before = person()
    const frames = planTakeFilm(take.length, CANVAS).frames
    const downloads = vi.spyOn(download, 'downloadBlob').mockImplementation(() => undefined)
    await saveTakeFilm(take, 'Depot', { signal: new AbortController().signal })
    expect(downloads.mock.calls.map(([film, name]) => [film.type, name])).toEqual([['video/mp4', 'Depot.mp4']])

    const cancel = new AbortController()
    made.whileItFinishes = () => cancel.abort()
    await expect(saveTakeFilm(take, 'Depot', { signal: cancel.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect([made.kept.length, downloads.mock.calls.length]).toEqual([2 * frames, 1])
    expectSame(before, person())
  })

  it('says in one sentence that this browser cannot write MP4, and touches nothing', async () => {
    const take = personOnStage(work)
    const before = person()
    const heard = vi.fn()
    useDoc.subscribe(heard)
    made.writes = false
    await expect(filmTake(take)).rejects.toThrow(CANNOT_WRITE_MP4)
    expect(CANNOT_WRITE_MP4).toBe('This browser cannot write MP4 video, so the take is not saved.')
    expect([made.sinks.length, made.captures.length, heard.mock.calls.length]).toEqual([0, 0, 0])
    expectSame(before, person())
  })

  it('does not begin while a drag holds the drawing or the take has no length, and touches nothing then', async () => {
    const take = personOnStage(work)
    useDoc.getState().begin()
    const before = person()
    await expect(filmTake(take)).rejects.toThrow(STAGE_IS_HELD)
    expect([made.captures.length, made.cancels]).toEqual([0, 1])
    expectSame(before, person())
    useDoc.getState().cancel()
    await expect(filmTake({ ...take, length: 0 })).rejects.toThrow(NOTHING_RECORDED)
    expect(made.sinks.length).toBe(1)
  })
})
