// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { thereIn } from '../../../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../../../model/phasesFixture'
import { bridge } from '../../../scene/bridge'
import { freeOf } from '../../../scene/stage/freeNow'
import { fitPercentOfDrawing } from '../../../scene/stage/Rig'
import { room } from '../../../scene/stageRoom/room'
import { roomFit, TOOLS_BAND } from '../../../stageRoom/fit'
import type { Declared } from '../../../stageRoom'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { placeWindow, putWindowAway, showWindow } from '../../phases/windowKept'
import { BarInRoom } from './BarInRoom'

/** Whether nobody has placed the camera since everything was last framed, as the rig answers it. */
const rig = vi.hoisted(() => ({ automatic: true }))
vi.mock('../../../scene/stage/Rig', () => ({ fitPercentOfDrawing: vi.fn(() => null), framingIsAutomatic: () => rig.automatic }))
vi.mock('../../../scene/stage/freeNow', () => ({ freeNow: () => null, freeOf: vi.fn(() => null) }))

/* The phases' bar as the view says it to the stage's room. */

let host: HTMLDivElement
let root: Root
let declared: Declared[] = []
let takenBack = 0
/** What the room tells the thing declared last at a pass: its place, and a card has none. */
let roomTells: Parameters<typeof room.declare>[1] = () => {}
/** Whoever watches an element's size on the page, with what it does when the page gives the element another. */
let sizeWatched: Array<{ element: Element; sizedAnew: () => void }> = []

/** The page lays the stage out: 932 x 414 at 52,80. */
function layStage(): void {
  host.querySelector<HTMLElement>('.app__stage')!.getBoundingClientRect = () => ({ left: 52, top: 80, width: 932, height: 414, right: 984, bottom: 494, x: 52, y: 80, toJSON: () => ({}) })
}

/** A stage at 52,80 with a bar of the page, 640 x `tall` at 198,92: one row of 30 px, its second row `quiet` px tall (48 with a phase in hand), a gap of 4 px. */
function drawBar(tall: number, quiet = 48): void {
  host.innerHTML = `<div class="app__stage"><div class="ph-bar" style="row-gap: 4px"><div class="ph-row" style="height: 30px"></div><div class="ph-row ph-row--quiet" style="height: ${quiet}px"></div></div><div id="card"></div></div>`
  const bar = host.querySelector<HTMLElement>('.ph-bar')!
  layStage()
  bar.getBoundingClientRect = () => ({ left: 198, top: 92, width: 640, height: tall, right: 838, bottom: 92 + tall, x: 198, y: 92, toJSON: () => ({}) })
  root = createRoot(host.querySelector('#card')!)
}

const px = (value: string): number => parseFloat(value) || 0

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('ResizeObserver', class {
    private readonly sizedAnew: () => void
    constructor(sizedAnew: () => void) { this.sizedAnew = sizedAnew }
    observe(element: Element) { sizeWatched.push({ element, sizedAnew: this.sizedAnew }) }
    unobserve() {}
    disconnect() {}
  })
  // The page lays nothing out here: an element is as large as its own style says.
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get(this: HTMLElement) { return px(this.style.width) } })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get(this: HTMLElement) { return px(this.style.height) } })
})

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  declared = []
  takenBack = 0
  sizeWatched = []
  vi.spyOn(room, 'declare').mockImplementation((thing, placed) => {
    declared.push(thing)
    roomTells = placed
    return () => {
      takenBack += 1
    }
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  showWindow()
})

describe('the phases’ bar, said to the stage’s room', () => {
  it('is one declaration: a fit keeps out of the window as it stands, with no pin’s room under it, and the window gives way in nothing', async () => {
    drawBar(92)
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    expect(declared).toEqual([
      {
        id: 'phases-bar',
        kind: 'card',
        sizes: [{ width: 640, height: 92 }, { width: 640, height: 92 }],
        keeps: 'largest',
        pinRoom: 0,
        anchor: { at: 'edge', edge: 'above', along: 'center' },
        sides: ['below'],
        gap: 12,
        gives: [],
        pressable: true,
        fit: 'out',
        names: 'keepOff',
      },
    ])
  })

  it('keeps the tallest the bar has been: a row that says one line for a moment where it said two moves nothing of the fit', async () => {
    drawBar(92)
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    const stage = host.querySelector<HTMLElement>('.app__stage')!
    const bar = host.querySelector<HTMLElement>('.ph-bar')!
    bar.getBoundingClientRect = () => ({ left: 198, top: 92, width: 640, height: 74, right: 838, bottom: 166, x: 198, y: 92, toJSON: () => ({}) })
    // The bar's own telling of its height: the stage's style changes.
    await act(async () => stage.style.setProperty('--ph-h', '74px'))
    expect(declared.at(-1)!.sizes).toEqual([{ width: 640, height: 92 }, { width: 640, height: 74 }])
  })

  it('put away, the window is the SAME thing with no height, no gap above and no pin’s room; in sight again, the window as it stands', async () => {
    drawBar(92)
    putWindowAway()
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    expect(declared).toHaveLength(1)
    expect(declared[0]).toMatchObject({ id: 'phases-bar', kind: 'card', sizes: [{ width: 0, height: 0 }, { width: 0, height: 0 }], keeps: 'largest', pinRoom: 0, gap: 0, fit: 'out', gives: [] })
    await act(async () => showWindow())
    expect(declared.at(-1)).toMatchObject({ id: 'phases-bar', sizes: [{ width: 640, height: 92 }, { width: 640, height: 92 }], pinRoom: 0, gap: 12, fit: 'out' })
  })

  it('moved by a person, the window is the SAME thing with no height although it is on the page; back at its first place, the window as it stands', async () => {
    drawBar(92)
    const bar = host.querySelector<HTMLElement>('.ph-bar')!
    bar.setAttribute('data-moved', '')
    placeWindow({ x: 268, y: 290 })
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    expect(declared).toHaveLength(1)
    expect(declared[0]).toMatchObject({ id: 'phases-bar', kind: 'card', sizes: [{ width: 0, height: 0 }, { width: 0, height: 0 }], keeps: 'largest', pinRoom: 0, gap: 0, fit: 'out', gives: [] })
    // Back at its first place the window tells the stage its height again: that word is what the view measures by.
    await act(async () => {
      bar.removeAttribute('data-moved')
      placeWindow(null)
      host.querySelector<HTMLElement>('.app__stage')!.style.setProperty('--ph-h', '92px')
    })
    expect(declared.at(-1)).toMatchObject({ id: 'phases-bar', sizes: [{ width: 640, height: 92 }, { width: 640, height: 92 }], pinRoom: 0, gap: 12, fit: 'out' })
  })

  it('put away, it is said although no window is on the page: the view frames the drawing itself in every state of the window', async () => {
    host.innerHTML = '<div class="app__stage"><div id="card"></div></div>'
    root = createRoot(host.querySelector('#card')!)
    putWindowAway()
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    expect(declared.map((thing) => [thing.id, thing.fit, thing.sizes[0].height])).toEqual([['phases-bar', 'out', 0]])
  })

  it('a thing of no height is taken by the room’s sum: the fit is the free part less the tools’ band, and nothing of the top', async () => {
    drawBar(92)
    putWindowAway()
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    const stage = { width: 932, height: 414 }
    // The chip is a bar at the top to the free part: 40 px of the stage's top are not free.
    const free = { x: 0, y: 40, width: 932, height: 324 }
    expect(roomFit(stage, free, declared, null)).toEqual({ x: 0, y: 40, width: 932, height: 324 - TOOLS_BAND })
    expect(roomFit(stage, free, [], null)).toEqual(free)
  })

  it('stands on an element that draws nothing, takes no press and is no bar of the stage', async () => {
    drawBar(92)
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    const said = host.querySelector<HTMLElement>('[data-testid="phases-bar-said"]')!
    expect(said.getAttribute('aria-hidden')).toBe('true')
    expect(said.hasAttribute('data-stage-bar')).toBe(false)
    expect(said.childElementCount).toBe(0)
  })

  it('asks the phase’s own fit once the room has the word in its sum, and not before: a fit asked sooner would frame the layers’ sheets', async () => {
    const fit = vi.fn()
    const camera = bridge.camera
    bridge.camera = { fit } as unknown as typeof bridge.camera
    try {
      drawBar(92)
      await act(async () => root.render(<BarInRoom fitsEachPhase />))
      expect(fit).not.toHaveBeenCalled()
      await act(async () => roomTells(null, { x: 0, y: 0 }))
      expect(fit.mock.calls).toEqual([['all']])
    } finally {
      bridge.camera = camera
    }
  })

  it('asks no fit where another view holds the window: the room has the same word, and another phase on the stage is asked the least move, never a fit', async () => {
    const fit = vi.fn()
    const camera = bridge.camera
    bridge.camera = { fit } as unknown as typeof bridge.camera
    try {
      drawBar(92)
      await act(async () => root.render(<BarInRoom fitsEachPhase={false} />))
      await act(async () => roomTells(null, { x: 0, y: 0 }))
      expect(host.querySelector('[data-testid="phases-bar-said"]')).not.toBeNull()
      act(() => useUI.setState({ phaseAt: 'p_pilot', phaseHolds: { phase: 'p_pilot', shapes: [], gone: [] } }))
      expect(fit.mock.calls.filter(([, how]) => how?.least !== true)).toEqual([])
    } finally {
      bridge.camera = camera
      act(() => useUI.setState({ phaseAt: null, phaseHolds: null }))
    }
  })

  it('says nothing where no bar is drawn, and takes its word back when the view goes', async () => {
    host.innerHTML = '<div class="app__stage"><div id="card"></div></div>'
    root = createRoot(host.querySelector('#card')!)
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    expect(declared).toEqual([])

    act(() => root.unmount())
    drawBar(92)
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    await act(async () => root.render(null))
    expect(takenBack).toBe(1)
  })
})

describe('another phase on the stage where the window stands outside the view “Phases”, on a stage of 932 x 414 at 52,80 with the window’s foot at 184', () => {
  const { today, pilot, scale } = FIXTURE_PHASES
  const fit = vi.fn()
  const camera = bridge.camera
  /** The part of the stage under the window: 12 px under its foot, down to the stage’s foot. */
  const UNDER_WINDOW = { least: true, into: { x: 0, y: 116, width: 932, height: 298 } }
  const shapesOf = (phase: string) => thereIn(useDoc.getState().doc, phase, null).shapes

  /** The phase in hand moves as the store’s listener leaves it (src/ui/phases/hold.ts): the phase holds the stage with its shapes, or none does. */
  const show = (phase: string | null, presenting = false) =>
    act(async () => {
      const shapes = phase === null || presenting ? null : shapesOf(phase)
      useUI.setState({ phaseAt: phase, presenting, phaseHolds: shapes && { phase: phase!, shapes, gone: [] }, shownNodeIds: shapes, shownBy: shapes && 'phase' })
    })

  /** The seat as another view mounts it, on a stage that is drawn; `heard`: the room has the window’s word in its sum. */
  async function seat({ fitsEachPhase = false, heard = true } = {}): Promise<void> {
    drawBar(92)
    vi.spyOn(bridge, 'root', 'get').mockReturnValue({ gl: { domElement: host.querySelector('.app__stage') } } as unknown as typeof bridge.root)
    await act(async () => root.render(<BarInRoom fitsEachPhase={fitsEachPhase} />))
    if (heard) await act(async () => roomTells(null, { x: 0, y: 0 }))
    fit.mockClear()
  }

  beforeEach(async () => {
    rig.automatic = true
    bridge.camera = { fit } as unknown as typeof bridge.camera
    useDoc.setState({ doc: phasesFixture() })
    useUI.setState({ appMode: 'basic' })
    await show(today)
  })

  afterEach(async () => {
    await show(null)
    bridge.camera = camera
    vi.mocked(fitPercentOfDrawing).mockReturnValue(null)
  })

  it('asks the least move once, into the part under the window, for the shapes that the phase holds; a press that changes nothing asks nothing', async () => {
    await seat()
    await show(pilot)
    await show(pilot)
    expect(fit.mock.calls).toEqual([[shapesOf(pilot), UNDER_WINDOW]])
    await show(scale)
    expect(fit.mock.calls).toEqual([[shapesOf(pilot), UNDER_WINDOW], [shapesOf(scale), UNDER_WINDOW]])
    expect(shapesOf(scale)).not.toEqual(shapesOf(pilot))
  })

  it('all phases at once asks it for every shape that the stage then shows', async () => {
    await seat()
    await show(null)
    expect(fit.mock.calls).toEqual([[Object.keys(useDoc.getState().doc.nodes), UNDER_WINDOW]])
  })

  it('asks nothing of a view that a person placed, and follows again once the drawing is framed anew', async () => {
    await seat()
    rig.automatic = false
    await show(pilot)
    await show(scale)
    expect(fit).not.toHaveBeenCalled()
    rig.automatic = true
    await show(today)
    expect(fit.mock.calls).toEqual([[shapesOf(today), UNDER_WINDOW]])
  })

  it('asks nothing where the window has given its room up', async () => {
    vi.mocked(fitPercentOfDrawing).mockReturnValue(12)
    await seat()
    expect(host.querySelector('[data-testid="phases-bar-said"]')!.getAttribute('data-view-room')).toBe('none')
    await show(scale)
    expect(fit).not.toHaveBeenCalled()
  })

  it('asks nothing before the room has the window’s word, nor as it gets the word with a phase already in hand; then at the next phase', async () => {
    await seat({ heard: false })
    await show(pilot)
    expect(fit).not.toHaveBeenCalled()
    await act(async () => roomTells(null, { x: 0, y: 0 }))
    expect(fit).not.toHaveBeenCalled()
    await show(scale)
    expect(fit.mock.calls).toEqual([[shapesOf(scale), UNDER_WINDOW]])
  })

  it('asks nothing as presenting takes the phase off the stage and gives it back', async () => {
    await show(scale)
    await seat()
    await show(scale, true)
    await show(scale)
    expect(fit).not.toHaveBeenCalled()
  })

  it('in the view “Phases” each phase is asked its own fit and no least move', async () => {
    await seat({ fitsEachPhase: true })
    await show(pilot)
    expect(fit.mock.calls).toEqual([['all']])
  })
})

describe('the floor of the view’s room, on a stage of 932 x 414 with nothing along its edges', () => {
  const WITH_ROOM = { x: 0, y: 104, width: 932, height: 414 - TOOLS_BAND - 104 }
  const IN_SIGHT = { id: 'phases-bar', fit: 'out', sizes: [{ width: 640, height: 92 }, { width: 640, height: 92 }], gap: 12 }
  const stands = (percent: number | null) => vi.mocked(fitPercentOfDrawing).mockReturnValue(percent)

  afterEach(() => {
    stands(null)
    vi.mocked(fitPercentOfDrawing).mockClear()
    vi.mocked(freeOf).mockClear()
    vi.useRealTimers()
  })

  it('asks the stage how large the drawing itself would stand in the room’s own sum for the window at its tallest: under the window’s foot, over the tools’ band', async () => {
    drawBar(92)
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    expect(fitPercentOfDrawing).toHaveBeenLastCalledWith(WITH_ROOM)
  })

  it('is judged for the stage as the page has it, whatever size the camera still draws: the panel under the drawing has made the page’s stage 414 px high and the camera has yet to be given it', async () => {
    vi.spyOn(bridge, 'root', 'get').mockReturnValue({ size: { width: 932, height: 614 } } as unknown as typeof bridge.root)
    drawBar(92)
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    expect(fitPercentOfDrawing).toHaveBeenLastCalledWith(WITH_ROOM)
    expect(freeOf, 'the bars’ boxes are read from the page as it stands now').toHaveBeenLastCalledWith({ width: 932, height: 414 }, true)
  })

  it('is judged again when the page gives the stage another size, with no wait: the room is given up in the same breath, and the bars’ boxes are read from the page anew', async () => {
    stands(31)
    drawBar(92)
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    expect(declared.at(-1)).not.toHaveProperty('room')
    stands(12)
    vi.mocked(freeOf).mockClear()
    const stage = host.querySelector('.app__stage')
    await act(async () => sizeWatched.filter(({ element }) => element === stage).forEach(({ sizedAnew }) => sizedAnew()))
    expect(declared.at(-1)).toMatchObject({ ...IN_SIGHT, room: 'none' })
    expect(freeOf).toHaveBeenLastCalledWith({ width: 932, height: 414 }, true)
  })

  it('each side of the floor: at 20 per cent the room is kept, under it the window gives its room up and is still said at its own sizes, a fit keeping out of it', async () => {
    stands(20)
    drawBar(92)
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    expect(declared.at(-1)).toMatchObject(IN_SIGHT)
    expect(declared.at(-1)).not.toHaveProperty('room')
    act(() => root.unmount())
    stands(19.9)
    root = createRoot(host.querySelector('#card')!)
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    expect(declared.at(-1)).toMatchObject({ ...IN_SIGHT, room: 'none' })
    expect(host.querySelector('[data-testid="phases-bar-said"]')!.getAttribute('data-view-room'), 'the page says which way the view is').toBe('none')
  })

  it('is the same answer in every state: a phase in hand asks of the same part, and the window put away is judged as it was last in sight', async () => {
    stands(11)
    drawBar(92)
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    await act(async () => useUI.setState({ shownNodeIds: ['n_ticket'], shownBy: 'phase' }))
    await act(async () => putWindowAway())
    expect(declared.at(-1)).toMatchObject({ fit: 'out', room: 'none', sizes: [{ width: 0, height: 0 }, { width: 0, height: 0 }], gap: 0 })
    expect(new Set(vi.mocked(fitPercentOfDrawing).mock.calls.map(([part]) => JSON.stringify(part)))).toEqual(new Set([JSON.stringify(WITH_ROOM)]))
    useUI.setState({ shownNodeIds: null, shownBy: null })
  })

  it('a window nobody has seen yet (put away since the page opened) is judged by the tools’ band alone', async () => {
    stands(40)
    host.innerHTML = '<div class="app__stage"><div id="card"></div></div>'
    layStage()
    root = createRoot(host.querySelector('#card')!)
    putWindowAway()
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    expect(fitPercentOfDrawing).toHaveBeenLastCalledWith({ x: 0, y: 0, width: 932, height: 414 - TOOLS_BAND })
    expect(declared.at(-1)).not.toHaveProperty('room')
  })

  it('is judged again as the drawing grows, with no word to the view: 400 ms later the room is given up, and kept again when the drawing is small again', async () => {
    vi.useFakeTimers()
    stands(31)
    drawBar(92)
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    expect(declared.at(-1)).not.toHaveProperty('room')
    stands(12)
    await act(async () => vi.advanceTimersByTime(400))
    expect(declared.at(-1)).toMatchObject({ ...IN_SIGHT, room: 'none' })
    expect(freeOf, 'the bars’ boxes as they were last read: the page said nothing').toHaveBeenLastCalledWith({ width: 932, height: 414 }, false)
    stands(31)
    await act(async () => vi.advanceTimersByTime(400))
    expect(declared.at(-1)).not.toHaveProperty('room')
  })

  it('keeps the room where there is nothing to judge by: no stage, or no shape in sight', async () => {
    stands(null)
    drawBar(92)
    await act(async () => root.render(<BarInRoom fitsEachPhase />))
    expect(declared.at(-1)).not.toHaveProperty('room')
  })
})
