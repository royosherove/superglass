// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRecordingEntry } from '../../export/dialog/recordingEntry'
import { useExportSettings } from '../../export/dialog/settings'
import * as recording from '../../export/recording'
import type { Phase } from '../../model/types'
import { POINTER_MARK, RING_MS } from '../../record/pointerMark'
import type { Take } from '../../record/take'
import { saveTake, useTake } from '../../record/takeSession'
import { REST, stillTake, yard } from '../../record/takeWrittenTestkit'
import { bridge } from '../../scene/bridge'
import * as plate from '../../scene/factory/plate'
import { diveWay, layersLaid } from '../../scene/layerDive'
import { namesBegun } from '../../scene/names'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { ModesOnStage } from '../modes/mount'
import { drawLookMarks } from './LookMarks'
import type { LookPen } from './LookMarks'

const SHIFTS: Phase[] = [
  { id: 'dawn', name: 'Dawn shift' },
  { id: 'dusk', name: 'Dusk shift' },
]
const drawing = { ...yard(), phases: SHIFTS }

/**
 * A take of four seconds on the yard. The pointer comes over the canvas at 400, is pressed at 1,000 and let go
 * at 1,100, moves on at 2,000 and leaves the canvas at 3,000; the second phase holds the stage from 1,500.
 */
const take: Take = {
  ...stillTake(drawing),
  length: 4000,
  look: { flat: true, projection: 'perspective', rest: REST.press },
  looks: [{ ms: 1500, is: { flat: true, projection: 'perspective', rest: { ...REST.phase, phaseAt: 'dusk', phaseHolds: { phase: 'dusk', shapes: ['crane'], gone: [] } } } }],
  pointer: [
    { ms: 400, is: { x: 0.25, y: 0.5, down: false } },
    { ms: 1000, is: { x: 0.25, y: 0.5, down: true } },
    { ms: 1100, is: { x: 0.25, y: 0.5, down: false } },
    { ms: 2000, is: { x: 0.75, y: 0.125, down: false } },
    { ms: 3000, is: null },
  ],
}
/** A take as one of before the pointer and the labels were noted: it holds neither. */
const older: Take = { ...stillTake(drawing), length: 4000 }

const BOX = { width: 800, height: 400 }
const BOTH = { pointer: true, labels: true }

/** A pen that writes down what it is asked, each call by its name and its numbers; a letter is half as wide as its font is high. */
function stubPen(): { pen: LookPen; asked: string[] } {
  const asked: string[] = []
  const kept: Record<string, unknown> = { font: '10px sans-serif' }
  const pen = new Proxy(kept, {
    get: (_, name: string) => {
      if (name in kept) return kept[name]
      if (name === 'measureText') return (words: string) => ({ width: (words.length * Number(/([\d.]+)px/.exec(String(kept.font))?.[1] ?? 10)) / 2 })
      return (...numbers: unknown[]) => void asked.push([name, ...numbers.filter((one) => typeof one === 'number').map((one) => Math.round(one as number))].join(' '))
    },
    set: (_, name: string, value) => ((kept[name] = value), true),
  }) as unknown as LookPen
  return { pen, asked }
}
const drawnAt = (of: Take, ms: number, ticks = BOTH, scale = 1): string[] => {
  const { pen, asked } = stubPen()
  drawLookMarks(pen, of, ms, BOX, scale, ticks)
  return asked
}
/** Where the tip of the arrow was put: the first point of its outline. */
const tip = (asked: string[]): string | undefined => asked.find((call) => call.startsWith('moveTo'))
const ringed = (asked: string[]): boolean => asked.some((call) => call.startsWith('arc'))
const labelled = (asked: string[]): boolean => asked.some((call) => call.startsWith('roundRect'))

describe('the marks of a take that is looked at, as they are drawn', () => {
  it('ask nothing of the pen with both ticks off', () => {
    for (const ms of [0, 1000, 2500]) expect(drawnAt(take, ms, { pointer: false, labels: false })).toEqual([])
  })

  it('ask nothing of the pen for a take that holds no pointer and no label, with both ticks on', () => {
    for (const ms of [0, 1000, 2500, 4000]) expect(drawnAt(older, ms)).toEqual([])
  })

  it('clear the box first and put the tip of the arrow at the shares of the box where the pointer was at that moment; no arrow before the pointer came or after it left', () => {
    expect([drawnAt(take, 200), drawnAt(take, 3500).filter((call) => !call.startsWith('clearRect'))].map((asked) => tip(asked))).toEqual([undefined, undefined])
    expect([drawnAt(take, 500)[0], tip(drawnAt(take, 500)), tip(drawnAt(take, 2400)), tip(drawnAt(take, 2400, BOTH, 2))]).toEqual(['clearRect 0 0 800 400', 'moveTo 200 200', 'moveTo 600 50', 'moveTo 600 50'])
  })

  it('draw a ring within its time of a press and none before or after', () => {
    expect([900, 1000, 1000 + RING_MS - 1, 1000 + RING_MS, 2500].map((ms) => ringed(drawnAt(take, ms)))).toEqual([false, true, true, false, false])
    expect(POINTER_MARK.ringTo).toBeGreaterThan(POINTER_MARK.ringFrom)
  })

  it('draw the label of the phase that holds the stage, before the arrow; each alone by its tick', () => {
    const both = drawnAt(take, 2400)
    const panel = both.findIndex((call) => call.startsWith('roundRect'))
    expect([labelled(drawnAt(take, 1400)), labelled(both), panel > 0 && panel < both.indexOf(tip(both)!)]).toEqual([false, true, true])
    const [arrowAlone, labelAlone] = [drawnAt(take, 2400, { pointer: true, labels: false }), drawnAt(take, 2400, { pointer: false, labels: true })]
    expect([labelled(arrowAlone), tip(arrowAlone), labelled(labelAlone), tip(labelAlone)]).toEqual([false, 'moveTo 600 50', true, undefined])
  })
})

describe('the canvas of the marks in the page', () => {
  let page: ReturnType<typeof placeInPage>
  let clock = 0
  let frames: FrameRequestCallback[] = []
  let asked: string[] = []
  const marks = () => document.querySelector<HTMLCanvasElement>('canvas.record-look-marks')
  const corner = () => document.querySelector<HTMLElement>('.record-corner')
  const press = (says: string) =>
    act(() => void [...corner()!.querySelectorAll('button')].find((button) => button.textContent?.startsWith(says))!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  /** Every frame that waits is run, with the clock at `ms`. */
  const framesAt = (ms: number) =>
    act(() => {
      clock = ms
      for (const frame of frames.splice(0)) frame(0)
    })
  /** The take is in hand on its drawing, with the corner in the page and the ticks of the Export window as given. */
  async function inHand(of: Take, ticks: { pointer: boolean | null; labels: boolean | null }): Promise<void> {
    useDoc.getState().setDocument(of.drawing)
    act(() => useUI.setState({ record: true }))
    for (let turn = 0; turn < 50 && !corner(); turn += 1) await act(async () => void (await vi.dynamicImportSettled()))
    act(() => useTake.setState({ phase: 'taken', stands: false, take: of, kept: null, listed: false }))
    act(() => useRecordingEntry.setState(ticks))
  }

  beforeEach(() => {
    clock = 0
    frames = []
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
    vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
    vi.spyOn(plate, 'loadPlateFonts').mockResolvedValue(undefined as never)
    const stub = stubPen()
    asked = stub.asked
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(stub.pen as unknown as CanvasRenderingContext2D)
    const stage = document.createElement('canvas')
    stage.getBoundingClientRect = () => ({ left: 60, top: 90, width: 800, height: 400, right: 860, bottom: 490, x: 60, y: 90, toJSON: () => '' })
    bridge.store = { getState: () => ({ gl: { domElement: stage }, invalidate: () => undefined }) } as unknown as typeof bridge.store
    useUI.setState({ appMode: 'basic', record: false, presenting: false, exporting: false, showUI: true, viewMode: '2d' })
    page = placeInPage()
    act(() => page.root.render(<ModesOnStage />))
  })

  afterEach(() => {
    act(() => useRecordingEntry.setState({ hover: null, pointer: null, labels: null }))
    act(() => useExportSettings.setState({ recording: recording.TAKE_FILM_FIRST }))
    takeOutOfPage(page)
    bridge.store = null
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('has the names of the shapes begin with the look, and again where it runs from the press again', async () => {
    await inHand(take, { pointer: true, labels: null })
    clock = 10_000
    const before = namesBegun()
    press('Play')
    framesAt(10_016)
    framesAt(10_500)
    expect(namesBegun() - before).toBe(1)
    press('Pause')
    const track = corner()!.querySelector('[role="slider"]')!
    act(() => void track.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true })))
    framesAt(10_600)
    framesAt(10_616)
    expect(namesBegun() - before).toBe(2)
  })

  it('lies over the box of the stage’s canvas while the take is looked at, hidden from a screen reader; it draws the moment that the look runs to and the one it is pulled to, and is gone when the look ends', async () => {
    await inHand(take, { pointer: true, labels: null })
    expect(marks()).toBeNull()
    clock = 10_000
    press('Play')
    const { left, top, width, height } = marks()!.style
    expect([left, top, width, height, marks()!.width, marks()!.height, marks()!.getAttribute('aria-hidden')]).toEqual(['60px', '90px', '800px', '400px', 800, 400, 'true'])
    framesAt(10_500)
    expect(tip(asked)).toBe('moveTo 200 200')
    press('Pause')
    asked.length = 0
    framesAt(10_900)
    expect(asked).toEqual([])
    const track = corner()!.querySelector('[role="slider"]')!
    act(() => void track.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true })))
    for (const _second of [3000, 2000]) act(() => void track.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, cancelable: true })))
    framesAt(11_000)
    expect([asked[0], tip(asked), useTake.getState().phase]).toEqual(['clearRect 0 0 800 400', 'moveTo 600 50', 'playing'])
    press('Stop')
    expect([marks(), useTake.getState().phase]).toEqual([null, 'taken'])
  })

  it('says to the stage when the view was out at a neighbour, at the moment run to and the one pulled to, with every tick off, and nothing after the look', async () => {
    const card = (ms: number, neighbour: string | null) => ({ ms, is: { kind: 'shape' as const, id: 'crane', stands: 'corner' as const, neighbour } })
    const stood = (x: number) => ({ position: [x, 900, 10] as [number, number, number], target: [x, 0, 0] as [number, number, number], projection: 'perspective' as const, zoom: 1 })
    const went: Take = { ...older, pose: stood(0), card: [card(500, null), card(1000, 'shed'), card(2000, null)], poses: [{ ms: 1400, is: stood(40) }, { ms: 2400, is: stood(0) }] }
    await inHand(went, { pointer: null, labels: null })
    act(() => useRecordingEntry.setState({ hover: false }))
    clock = 10_000
    press('Play')
    framesAt(10_500)
    expect(diveWay()?.out).toBe(false)
    framesAt(11_500)
    expect(diveWay()?.out).toBe(true)
    framesAt(12_600)
    expect(diveWay()?.out).toBe(false)
    press('Stop')
    expect(diveWay()).toBeNull()
  })

  it('lays how strong each layer was at the moment run to, with every tick off, and nothing after the look', async () => {
    const faint = { layer: drawing.layers[0].id, fade: 0.25, fadeTo: 0.25, shown: 1, shownTo: 1 }
    await inHand({ ...older, strengths: [{ ms: 0, is: [] }, { ms: 1000, is: [faint] }, { ms: 2000, is: [] }] }, { pointer: null, labels: null })
    act(() => useRecordingEntry.setState({ hover: false }))
    clock = 10_000
    press('Play')
    framesAt(10_500)
    expect(layersLaid()).toEqual([])
    framesAt(11_500)
    expect(layersLaid()).toEqual([faint])
    framesAt(12_100)
    expect(layersLaid()).toEqual([])
    press('Stop')
    expect(layersLaid()).toBeNull()
  })

  it('draws the arrow for a tick Pointer that was turned on in a window which closed without a saving', async () => {
    await inHand(take, { pointer: null, labels: null })
    act(() => useRecordingEntry.getState().setPointer(true))
    act(() => useRecordingEntry.getState().rest())
    clock = 10_000
    press('Play')
    framesAt(10_500)
    expect([marks() !== null, tip(asked)]).toEqual([true, 'moveTo 200 200'])
    press('Stop')
  })

  it('is not in the page with both ticks off, for a take that holds neither with both ticks on, or while a film is made', async () => {
    vi.spyOn(recording, 'saveTakeFilm').mockImplementation((_take, _name, hears) => new Promise((_done, refuse) => hears?.signal?.addEventListener('abort', () => refuse(new DOMException('ended', 'AbortError')))))
    await inHand(take, { pointer: null, labels: null })
    press('Play')
    framesAt(700)
    expect([marks(), asked]).toEqual([null, []])
    press('Stop')

    act(() => useRecordingEntry.setState({ pointer: true, labels: true }))
    let saved: Promise<unknown> = Promise.resolve()
    act(() => void (saved = saveTake(recording.TAKE_FILM_FIRST)))
    expect([useTake.getState().phase, marks()]).toEqual(['saving', null])
    press('Cancel')
    await act(async () => void (await saved))

    act(() => useTake.setState({ phase: 'idle', take: null }))
    await inHand(older, { pointer: true, labels: true })
    press('Play')
    framesAt(900)
    expect([useTake.getState().phase, marks(), asked]).toEqual(['playing', null, []])
  })

  /** The take with a pointer that rests on the crane from the first moment, whose card stands from 600 to 2,000. */
  const pointedAt: Take = {
    ...take,
    hover: [{ ms: 0, is: { nodeId: 'crane', edgeId: null, loopId: null } }],
    card: [{ ms: 600, is: { kind: 'shape', id: 'crane', stands: 'corner', neighbour: null } }, { ms: 2000, is: null }],
  }
  const hovered = () => {
    const { filmShowsHover, filmHover, filmCard } = useUI.getState()
    return { shows: filmShowsHover, shape: filmHover?.nodeId ?? null, card: filmCard?.seen ?? null }
  }
  const NONE = { shows: false, shape: null, card: null }

  it('needs no canvas for what the pointer did: the highlight and the card come with no tick turned, stand while the look stands, follow a pull and are gone with the look', async () => {
    await inHand(pointedAt, { pointer: null, labels: null })
    clock = 10_000
    press('Play')
    expect([marks(), hovered()]).toEqual([null, { shows: true, shape: 'crane', card: null }])
    framesAt(10_700)
    expect(hovered().card).toBe(true)
    press('Pause')
    const card = useUI.getState().filmCard
    framesAt(12_900)
    expect(useUI.getState().filmCard).toBe(card)
    const track = corner()!.querySelector('[role="slider"]')!
    act(() => void track.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true })))
    framesAt(13_000)
    expect(hovered()).toEqual({ shows: true, shape: 'crane', card: null })
    press('Stop')
    expect(hovered()).toEqual(NONE)
  })

  it('takes the hover back when a key ends the look and when the take leaves the hand', async () => {
    await inHand(pointedAt, { pointer: null, labels: null })
    for (const leave of [() => act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))), () => press('Discard')]) {
      clock = 10_000
      press('Play')
      framesAt(10_700)
      expect(hovered().card).toBe(true)
      leave()
      expect(hovered()).toEqual(NONE)
    }
  })

  it('shows nothing of the hover with the tick Hover off', async () => {
    await inHand(pointedAt, { pointer: null, labels: null })
    act(() => useRecordingEntry.setState({ hover: false }))
    clock = 10_000
    press('Play')
    framesAt(10_700)
    expect([useTake.getState().phase, hovered()]).toEqual(['playing', NONE])
    press('Stop')
  })
})
