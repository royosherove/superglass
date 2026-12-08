// @vitest-environment jsdom
import type { RootStore } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Declared, RoomBox } from '../../stageRoom'
import { useUI } from '../../store/uiStore'
import { registerFactoryView } from '../../ui/factory/slots'
import { bridge } from '../bridge'
import { setTextBoxes, stageBars } from '../factory/stageText'
import { pageNow, pointerNow, readPage, watchFixed } from './fixedOnPage'
import { room } from './room'

/** The stage of a window of 1280 x 720 with the side panel open: its corner at 52,80 of the window. */
const STAGE = { x: 52, y: 80, width: 932, height: 414 }

let frames = 0
let reads = 0
/** Set while a pass runs: every reading of the page then throws. */
let inPass = false
let stop: (() => void) | null = null
let canvas: HTMLCanvasElement
let overlay: HTMLElement
const tick: FrameRequestCallback[] = []
const sizeHearers = new Map<Element, ResizeObserverCallback>()

function forbidden(what: string): void {
  if (inPass) throw new Error(`the pass read the page: ${what}`)
}

/** Puts an element where the page would lay it out, in the window's pixels. */
function at(element: Element, box: RoomBox): void {
  element.getBoundingClientRect = () => {
    forbidden('getBoundingClientRect')
    reads += 1
    return new DOMRect(box.x, box.y, box.width, box.height)
  }
}

function thing(className: string, box: RoomBox, into: Element = overlay): HTMLElement {
  const element = document.createElement('div')
  element.className = className
  at(element, box)
  into.append(element)
  return element
}

/** Runs the animation frames asked for so far, at this time of the page's clock. */
function frame(now = 0): void {
  for (const run of tick.splice(0)) run(now)
}

beforeEach(() => {
  frames = 0
  reads = 0
  inPass = false
  document.body.innerHTML = '<div class="app__stage"><canvas></canvas><div class="app__overlay" id="page"></div><div class="app__overlay" data-testid="stage-overlay"></div></div>'
  canvas = document.querySelector('canvas') as HTMLCanvasElement
  overlay = document.getElementById('page') as HTMLElement
  at(canvas, STAGE)
  at(overlay, STAGE)
  bridge.store = {
    getState: () => ({ gl: { domElement: canvas }, size: { width: STAGE.width, height: STAGE.height }, invalidate: () => (frames += 1) }),
  } as unknown as RootStore
  bridge.pointer = { clientX: 0, clientY: 0, overStage: false }
  useUI.setState({ appMode: 'factory', showUI: true, buildOnly: false, exporting: false, presenting: false, viewMode: '2d' })
  Element.prototype.getAnimations = () => {
    forbidden('getAnimations')
    return []
  }
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private readonly hear: ResizeObserverCallback
      constructor(hear: ResizeObserverCallback) {
        this.hear = hear
      }
      observe(element: Element): void {
        sizeHearers.set(element, this.hear)
      }
      unobserve(element: Element): void {
        sizeHearers.delete(element)
      }
    },
  )
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => tick.push(run))
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
})

afterEach(() => {
  stop?.()
  stop = null
  tick.length = 0
  sizeHearers.clear()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  bridge.store = null
  setTextBoxes('doors', [])
  stageBars(true)
  document.body.innerHTML = ''
})

describe('what stands fixed on the stage, read from the page outside the pass', () => {
  it('reads each thing of the one list by its selector, in pixels of the stage, with its row’s words', () => {
    thing('chrome-viewbar__bar', { x: 300, y: 440, width: 400, height: 40 })
    thing('factory-legend', { x: 64, y: 300, width: 240, height: 170 })
    stop = watchFixed()
    expect(pageNow()?.fixed).toEqual([
      { id: 'view-bar', box: { x: 248, y: 360, width: 400, height: 40 }, pressable: true, inSight: true, fit: 'out', names: 'keepOff' },
      { id: 'legend', box: { x: 12, y: 220, width: 240, height: 170 }, pressable: true, inSight: true, fit: 'out', names: 'keepOff' },
    ])
  })

  it('leaves out what has no size and what lies beside the stage', () => {
    thing('chrome-crumbs', { x: 64, y: 92, width: 0, height: 0 })
    thing('whatis-open', { x: 1000, y: 100, width: 260, height: 300 })
    stop = watchFixed()
    expect(pageNow()?.fixed).toEqual([])
  })

  it('says whether a thing is in sight: with some opacity, or while a fade runs on it', () => {
    const bar = thing('modes-stage-row', { x: 64, y: 440, width: 900, height: 44 })
    bar.style.opacity = '0'
    stop = watchFixed()
    expect(pageNow()?.fixed[0].inSight).toBe(false)
    bar.getAnimations = () => [{ playState: 'running' } as Animation]
    readPage()
    expect(pageNow()?.fixed[0].inSight).toBe(true)
  })

  it('reads where the page’s overlay stands under the stage’s corner (the phases’ band moves it down)', () => {
    at(overlay, { ...STAGE, y: STAGE.y + 44 })
    stop = watchFixed()
    expect(pageNow()?.overlay).toEqual({ x: 0, y: 44 })
  })

  it('takes a link’s plates from the scene’s book as the last drawing left them: no reading of the page', () => {
    stop = watchFixed()
    const before = reads
    setTextBoxes('doors', [{ x: 500, y: 20, width: 120, height: 24 }])
    expect(pageNow()?.fixed).toEqual([{ id: 'rim-plate', box: { x: 500, y: 20, width: 120, height: 24 }, pressable: true, inSight: true, fit: 'over', names: 'keepOff' }])
    expect(reads).toBe(before)
  })

  it('says the stage, the free part and what is open, from the reading and the app’s own state', () => {
    thing('chrome-viewbar__bar', { x: 64, y: 444, width: 900, height: 38 }).setAttribute('role', 'toolbar')
    useUI.setState({ viewMode: '3d' })
    // What `stageBars` read for a test before this one is forgotten: the free part is read of this page.
    stageBars(true)
    stop = watchFixed()
    const page = pageNow()
    expect(page?.stage).toEqual({ width: 932, height: 414 })
    expect(page?.free).toEqual({ x: 0, y: 0, width: 932, height: 364 })
  })

  it('says the panel under the drawing is open only while it is on the screen: the view has one, it is open, the interface keeps it', () => {
    stop = watchFixed()
    const view = useUI.getState().factoryView
    const open = (isOpen: boolean): void => useUI.setState({ dock: { ...useUI.getState().dock, [view]: { ...useUI.getState().dock[view], open: isOpen } } })
    open(true)
    // Open in the store, and the view has no such panel: nothing is on the screen to close.
    expect(pageNow()?.open.dock).toBe(false)
    const gone = registerFactoryView(view, { Dock: () => null })
    expect(pageNow()?.open.dock).toBe(true)
    open(false)
    expect(pageNow()?.open.dock).toBe(false)
    open(true)
    useUI.setState({ showUI: false })
    expect(pageNow()?.open.dock).toBe(false)
    useUI.setState({ showUI: true, appMode: 'basic' })
    expect(pageNow()?.open.dock).toBe(false)
    gone()
  })

  it('answers nothing before a first reading and after the reading has stopped', () => {
    expect(pageNow()).toBeNull()
    expect(pointerNow()).toBeNull()
    watchFixed()()
    expect(pageNow()).toBeNull()
  })

  it('says where the pointer is over the stage by the corner it read, and nothing where it is elsewhere', () => {
    stop = watchFixed()
    bridge.pointer = { clientX: 352, clientY: 200, overStage: true }
    expect(pointerNow()).toEqual({ x: 300, y: 120 })
    bridge.pointer = { clientX: 20, clientY: 200, overStage: false }
    expect(pointerNow()).toBeNull()
  })
})

describe('when the page is read', () => {
  it('asks a frame where a box is no longer what it was, and none for the same reading', () => {
    const legend = thing('factory-legend', { x: 64, y: 300, width: 240, height: 170 })
    stop = watchFixed()
    frames = 0
    readPage()
    expect(frames).toBe(0)
    at(legend, { x: 64, y: 280, width: 240, height: 190 })
    readPage()
    expect(frames).toBe(1)
  })

  it('reads four times a second underneath: what moves by a transform alone tells nobody', () => {
    const legend = thing('factory-legend', { x: 64, y: 300, width: 240, height: 170 })
    stop = watchFixed()
    at(legend, { x: 80, y: 300, width: 240, height: 170 })
    vi.advanceTimersByTime(249)
    expect(pageNow()?.fixed[0].box.x).toBe(12)
    vi.advanceTimersByTime(1)
    expect(pageNow()?.fixed[0].box.x).toBe(28)
  })

  /** The browser tells an element's new size, after its own layout. */
  function sizeTold(element: Element, width: number, height: number): void {
    sizeHearers.get(element)?.([{ target: element, borderBoxSize: [{ inlineSize: width, blockSize: height }] } as unknown as ResizeObserverEntry], {} as ResizeObserver)
  }

  it('reads AT ONCE when the browser tells a fixed thing’s new size: the pass of the next frame has it', () => {
    const legend = thing('factory-legend', { x: 64, y: 300, width: 240, height: 170 })
    stop = watchFixed()
    at(legend, { x: 64, y: 250, width: 240, height: 220 })
    sizeTold(legend, 240, 220)
    expect(tick).toHaveLength(0)
    expect(pageNow()?.fixed[0].box).toEqual({ x: 12, y: 170, width: 240, height: 220 })
  })

  it('reads at once when the stage’s cell is resized (the panel under the drawing opens): the foot’s bars moved, though no bar changed its size', () => {
    const bar = thing('chrome-viewbar__bar', { x: 300, y: 440, width: 400, height: 40 })
    stop = watchFixed()
    at(bar, { x: 300, y: 240, width: 400, height: 40 })
    sizeTold(document.querySelector('.app__stage') as Element, 932, 214)
    expect(pageNow()?.fixed[0].box.y).toBe(160)
  })

  it('reads in the next frame when a child of an overlay comes or is restyled, but not for what the room itself wrote', async () => {
    stop = watchFixed()
    frame()
    const placed = thing('seltool', { x: 300, y: 200, width: 400, height: 38 })
    placed.dataset.room = 'selection-bar'
    await Promise.resolve()
    frame()
    placed.style.transform = 'translate(10px, 10px)'
    await Promise.resolve()
    expect(tick).toHaveLength(0)
    thing('factory-card', { x: 64, y: 92, width: 300, height: 200 })
    await Promise.resolve()
    expect(tick).toHaveLength(1)
    frame()
    expect(pageNow()?.fixed.map((box) => box.id)).toEqual(['view-card'])
  })

  it('reads in EVERY frame while a transition runs on a fixed thing or on what holds one, and stops when it ends', () => {
    const bar = thing('factory-playback__bar', { x: 64, y: 494, width: 600, height: 40 })
    stop = watchFixed()
    expect(pageNow()?.fixed).toEqual([])
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    document.querySelector('.app__stage')?.dispatchEvent(new Event('transitionrun', { bubbles: true }))
    for (let step = 1; step <= 3; step++) {
      at(bar, { x: 64, y: 494 - step * 15, width: 600, height: 40 })
      frame(1000 + step * 16)
      expect(pageNow()?.fixed[0].box.y).toBe(414 - step * 15)
    }
    document.querySelector('.app__stage')?.dispatchEvent(new Event('transitionend', { bubbles: true }))
    frame(1064)
    frame(1080)
    expect(tick).toHaveLength(0)
  })

  it('takes a button that changes colour inside a bar for no move, and reads no longer than two seconds for one that never ends', () => {
    const bar = thing('factory-playback__bar', { x: 64, y: 440, width: 600, height: 40 })
    const button = document.createElement('button')
    bar.append(button)
    stop = watchFixed()
    button.dispatchEvent(new Event('transitionrun', { bubbles: true }))
    expect(tick).toHaveLength(0)
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    bar.dispatchEvent(new Event('animationstart', { bubbles: true }))
    frame(1500)
    expect(tick).toHaveLength(1)
    frame(3001)
    expect(tick).toHaveLength(0)
  })
})

describe('inside the pass nothing of the page is read', () => {
  const BAR: Declared = {
    id: 'selection-bar',
    kind: 'selection',
    sizes: [{ width: 400, height: 38 }],
    keeps: 'asIs',
    pinRoom: 0,
    anchor: { at: 'selection' },
    sides: ['above', 'below'],
    gap: 28,
    gives: ['flip', 'slide', 'shrink', 'hide'],
    pressable: true,
    fit: 'over',
    names: 'keepOff',
  }

  it('places a declared thing by the one function while every reading of the page throws', () => {
    thing('chrome-viewbar__bar', { x: 300, y: 440, width: 400, height: 40 })
    const shape = { x: 400, y: 200, width: 120, height: 60 }
    const leaveScene = room.sceneSays(() => ({
      selection: { ids: ['a'], box: shape, shape, name: null, marker: null, pin: null, own: [], ends: [] },
      drawing: { names: [], shapes: [], middles: [] },
    }))
    const placed = vi.fn()
    const leave = room.declare(BAR, placed)
    for (const read of ['offsetWidth', 'offsetHeight', 'offsetParent'] as const) vi.spyOn(HTMLElement.prototype, read, 'get').mockImplementation(() => forbidden(read) as never)
    vi.stubGlobal('getComputedStyle', () => forbidden('getComputedStyle'))
    vi.spyOn(document, 'querySelectorAll').mockImplementation(() => forbidden('querySelectorAll') as never)
    vi.spyOn(document, 'querySelector').mockImplementation(() => forbidden('querySelector') as never)
    inPass = true
    // Two drawings: the pass of the one in which the selection is made tells no place, the pass of the next tells.
    expect(() => {
      room.pass()
      room.pass()
    }).not.toThrow()
    inPass = false
    expect(placed).toHaveBeenCalledTimes(1)
    expect(placed.mock.calls[0][0]).toMatchObject({ hidden: false, side: 'above', size: 0 })
    expect(room.last()?.fixed.map((box) => box.id)).toEqual(['view-bar'])
    leave()
    leaveScene()
    expect(pageNow()).toBeNull()
  })

  it('and the case is no empty one: the reader itself throws there', () => {
    stop = watchFixed()
    inPass = true
    expect(() => readPage()).toThrow('the pass read the page')
    inPass = false
  })
})
