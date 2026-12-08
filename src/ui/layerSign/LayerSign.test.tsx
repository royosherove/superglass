// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { plateAndInk } from '../../scene/stage/sheets/palette'
import { followActiveLayer } from '../../scene/stage/sheets/pulse'
import { goTo } from '../../scene/stage/sheets/pulseTesting'
import { stageView } from '../../scene/stage/viewState'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { barPlacedAnew } from '../chrome/barPlaced'
import { layerSignBox } from './box'
import { LayerSign } from './LayerSign'
import { layerSignStays } from './words'

/** The free part of the stage is the page's layout, and this DOM has none: it is what a test says it is. */
const free = vi.hoisted(() => ({ part: null as { x: number; y: number; width: number; height: number } | null }))
vi.mock('../../scene/stage/freeNow', () => ({ freeNow: () => free.part }))
/** So are the bars of the stage, in pixels of the stage. */
const bars = vi.hoisted(() => ({ list: [] as { x: number; y: number; width: number; height: number }[] }))
vi.mock('../../scene/factory/stageText', async (original) => ({
  ...(await original<typeof import('../../scene/factory/stageText')>()),
  stageBars: () => bars.list,
}))
/** A camera that looks straight down on the window's corner: a point of a layer is on the screen where it is on the layer. */
vi.mock('../../scene/bridge', async (original) => ({
  ...(await original<typeof import('../../scene/bridge')>()),
  worldToScreen: (point: { x: number; z: number }) => ({ x: point.x, y: point.z, behind: false }),
}))

/*
 * The layer in hand, said on the flat stage: in a DOM without layout and with the clock in hand. The stage's
 * own follower of the active layer runs beside it, as in the app (the canvas starts it): the sign hears of the
 * one moment from it. How it looks, and that the stage is the same with it and without it, is seen in the
 * running app.
 */

/** A layer that takes new shapes, as far as the sign reads it. */
const open = (name: string) => ({ name, visible: true, locked: false })
/** How long the words of a layer with a short name stay: the 3.2 s of a short message. */
const STAYS_MS = layerSignStays(open('Layer 2'))

let host: HTMLDivElement
let root: Root
let stopFollowing: () => void
let lower: string
let upper: string

const sign = () => host.querySelector<HTMLElement>('.layer-sign')
const shown = () => sign()?.hasAttribute('data-shown') ?? false
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  useDoc.getState().newDocument('two layers')
  lower = useDoc.getState().doc.layers[0].id
  upper = useDoc.getState().addLayer({ relativeTo: lower, where: 'above' })
  useUI.getState().setActiveLayer(lower)
  useUI.getState().setTool('select')
  useUI.setState({ appMode: 'factory', viewMode: '2d', exporting: false, presenting: false })
  stageView.flat = 1
  stopFollowing = followActiveLayer(() => {})
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<LayerSign />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stopFollowing()
  vi.useRealTimers()
  free.part = null
  bars.list = []
  for (const message of document.querySelectorAll('.chrome-toast')) message.remove()
  stageView.flat = 1
  useUI.getState().setTool('select')
  useUI.setState({ appMode: 'factory', viewMode: '2d', exporting: false, presenting: false })
})

describe('the layer in hand, said on the flat stage', () => {
  it('says nothing until the layer in hand changes', () => {
    expect(shown()).toBe(false)
  })

  it('names the layer that became the one in hand and says what will happen there', async () => {
    await goTo(upper)
    expect(shown()).toBe(true)
    expect(sign()?.textContent).toBe('Layer 2: new shapes go here')
    await goTo(lower)
    expect(sign()?.textContent).toBe('Layer 1: new shapes go here')
  })

  it('stands the layer\'s name on a plate of the layer\'s colour, in the ink that reads on it', async () => {
    act(() => useDoc.getState().updateLayer(upper, { color: '#22c55e' }))
    await goTo(upper)
    const { plate, ink } = plateAndInk('#22c55e')
    expect(sign()?.style.getPropertyValue('--layer-sign-plate')).toBe(plate)
    expect(sign()?.style.getPropertyValue('--layer-sign-ink')).toBe(ink)
    expect(host.querySelector('.layer-sign__name')?.textContent).toBe('Layer 2')
  })

  it('stays as long as a message of its length and then goes', async () => {
    await goTo(upper)
    wait(STAYS_MS - 1)
    expect(shown()).toBe(true)
    wait(1)
    expect(shown()).toBe(false)
  })

  it('stays longer for a layer whose name is long, as a longer message does', async () => {
    expect(STAYS_MS).toBe(3200)
    const long = 'The layer where every reviewer of the second line of support reads what the agents wrote'
    expect(layerSignStays(open(long))).toBe(200 + 50 * (long.length + ': new shapes go here'.length))
    act(() => useDoc.getState().updateLayer(upper, { name: long }))
    await goTo(upper)
    wait(STAYS_MS + 1000)
    expect(shown()).toBe(true)
    wait(layerSignStays(open(long)) - STAYS_MS - 1000)
    expect(shown()).toBe(false)
  })

  it('swaps its words and starts its stay again at a new change while it stands', async () => {
    await goTo(upper)
    wait(STAYS_MS - 200)
    await goTo(lower)
    expect(sign()?.textContent).toBe('Layer 1: new shapes go here')
    wait(STAYS_MS - 1)
    expect(shown()).toBe(true)
    wait(1)
    expect(shown()).toBe(false)
  })

  it('comes for a layer that only followed the selection too: the words show for every way the layer changes', async () => {
    const id = useDoc.getState().addNode({ layerId: upper })
    await act(async () => {
      useUI.getState().select({ nodeIds: [id] })
      useUI.getState().setActiveLayer(upper)
    })
    expect(shown()).toBe(true)
    expect(sign()?.textContent).toBe('Layer 2: new shapes go here')
  })

  it('gives a layer with no name a stand-in', async () => {
    act(() => useDoc.getState().updateLayer(upper, { name: '  ' }))
    await goTo(upper)
    expect(sign()?.textContent).toBe('Unnamed layer: new shapes go here')
  })

  it('says of a locked layer that it takes no new shapes, and how to carry on', async () => {
    act(() => useDoc.getState().updateLayer(upper, { locked: true }))
    await goTo(upper)
    expect(sign()?.textContent).toBe('Layer 2: locked, unlock it to add shapes')
  })

  it('says of a hidden layer that it takes none, locked or not: it is shown first', async () => {
    act(() => useDoc.getState().updateLayer(upper, { visible: false, locked: true }))
    await goTo(upper)
    expect(sign()?.textContent).toBe('Layer 2: hidden, show it to add shapes')
  })

  it('takes no keyboard and no pointer, is hidden from a screen reader, and is no bar of the stage', async () => {
    await goTo(upper)
    const element = sign()!
    expect(element.getAttribute('aria-hidden')).toBe('true')
    expect(element.hasAttribute('role')).toBe(false)
    expect(element.hasAttribute('data-stage-bar')).toBe(false)
    expect(element.querySelectorAll('button, a, input, [tabindex]')).toHaveLength(0)
  })

  it('is the flat view\'s alone: in 3D the sheet of the layer speaks', async () => {
    stageView.flat = 0
    act(() => useUI.setState({ viewMode: '3d' }))
    await goTo(upper)
    expect(shown()).toBe(false)
    // and it goes when the view leaves the flat one while it stands
    stageView.flat = 1
    act(() => useUI.setState({ viewMode: '2d' }))
    await goTo(lower)
    expect(shown()).toBe(true)
    act(() => useUI.setState({ viewMode: '3d' }))
    expect(shown()).toBe(false)
  })

  it('says nothing of a layer that became the one in hand while the view was turning, also once the view is flat', async () => {
    // 3D was asked for and the stage is still drawn flat: the sheets will speak
    act(() => useUI.setState({ viewMode: '3d' }))
    await goTo(upper)
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(shown()).toBe(false)
    // the flat view was asked for and the stage has not turned yet
    stageView.flat = 0
    await goTo(lower)
    stageView.flat = 1
    wait(100)
    expect(shown()).toBe(false)
  })

  it('follows the free part of the stage for as long as it stands: the middle of what the bars and cards leave', async () => {
    const left = () => sign()?.style.getPropertyValue('--layer-sign-left')
    const top = () => sign()?.style.getPropertyValue('--layer-sign-top')
    free.part = { x: 0, y: 0, width: 932, height: 564 }
    await goTo(upper)
    expect([left(), top()]).toEqual(['466px', '0px'])
    // a card comes along the left edge and a bar along the top while the sign stands
    free.part = { x: 352, y: 40, width: 580, height: 524 }
    wait(20)
    expect([left(), top()]).toEqual(['642px', '40px'])
    // nothing floats along an edge any more (the interface is hidden): the middle of the whole stage
    free.part = null
    wait(20)
    expect([left(), top()]).toEqual(['50%', '0px'])
    // once it has gone it is left where it stood
    wait(STAYS_MS)
    expect(shown()).toBe(false)
    free.part = { x: 0, y: 0, width: 400, height: 564 }
    wait(100)
    expect(left()).toBe('50%')
  })

})

describe('the layer in hand while a shape is armed', () => {
  const arm = () => act(() => useUI.getState().startPlacing({ kind: 'roundedBox' }))

  it('stands for as long as the shape is armed, and goes when it lands or is put down', () => {
    arm()
    expect(shown()).toBe(true)
    expect(sign()?.textContent).toBe('Layer 1: new shapes go here')
    wait(STAYS_MS * 4)
    expect(shown()).toBe(true)
    act(() => useUI.getState().setTool('select'))
    expect(shown()).toBe(false)
  })

  it('says that the shape will not land on a locked layer, and that it will once the layer is unlocked', () => {
    act(() => useDoc.getState().updateLayer(lower, { locked: true }))
    arm()
    expect(sign()?.textContent).toBe('Layer 1: locked, unlock it to add shapes')
    act(() => useDoc.getState().updateLayer(lower, { locked: false }))
    expect(sign()?.textContent).toBe('Layer 1: new shapes go here')
  })

  it('names the layer the shape will land on when the layer changes under it', async () => {
    arm()
    await goTo(upper)
    expect(sign()?.textContent).toBe('Layer 2: new shapes go here')
    wait(STAYS_MS * 2)
    expect(shown()).toBe(true)
  })

  it('says nothing on a drawing of one layer, and nothing in 3D', () => {
    act(() => useUI.setState({ viewMode: '3d' }))
    arm()
    expect(shown()).toBe(false)
    act(() => {
      useUI.setState({ viewMode: '2d' })
      useDoc.getState().newDocument('one layer')
    })
    act(() => useUI.getState().setActiveLayer(useDoc.getState().doc.layers[0].id))
    arm()
    expect(shown()).toBe(false)
  })
})

describe('what the sign gives way to on the page', () => {
  const top = () => sign()?.style.getPropertyValue('--layer-sign-top')
  /** The stage of a window of 1280 x 720 with the interface shown, and the whole of that window. */
  const STAGE = { left: 52, top: 80, width: 932, height: 614 }
  const WINDOW = { left: 0, top: 0, width: 1280, height: 720 }

  /**
   * This DOM has no layout: the sign gets the box the page would give it, 388 x 49 px and 12 px under the value
   * it is handed, in an overlay that has the stage's box.
   */
  function layOut(overlay: typeof STAGE) {
    const element = sign()
    if (!element) throw new Error('no sign on the page')
    const parent = document.createElement('div')
    parent.getBoundingClientRect = () => overlay as DOMRect
    Object.defineProperty(element, 'offsetParent', { configurable: true, value: parent })
    element.getBoundingClientRect = () => {
      const given = Number.parseFloat(element.style.getPropertyValue('--layer-sign-top')) || 0
      return { left: 0, top: overlay.top + given + 12, width: 388, height: 49 } as DOMRect
    }
  }

  /** A message of the app as the chrome draws it (src/ui/Toasts.tsx), where the page would lay it out. */
  function message(box: { left: number; top: number; width: number; height: number }): HTMLElement {
    const element = document.createElement('button')
    element.className = 'chrome-toast'
    element.getBoundingClientRect = () => box as DOMRect
    document.body.append(element)
    return element
  }

  it('stands under a message of the app that stands on its place, and at home again when the message has left the page', async () => {
    // the interface hidden: the stage is the window, and "The interface is hidden. ..." stands at its top middle
    layOut(WINDOW)
    const hidden = message({ left: 455, top: 16, width: 370, height: 32 })
    await goTo(upper)
    expect(top()).toBe('48px')
    // a message that is fading out is still on the page
    hidden.setAttribute('data-leaving', '')
    wait(20)
    expect(top()).toBe('48px')
    hidden.remove()
    wait(20)
    expect(top()).toBe('0px')
  })

  it('stands under the toolbar of the selection, which is a bar of the stage, and under the selected shape', async () => {
    layOut(STAGE)
    free.part = { x: 0, y: 0, width: STAGE.width, height: STAGE.height }
    // the look at the built app: the toolbar at 8,20 of the stage, 911 x 38, above the clicked shape
    bars.list = [{ x: 8, y: 20, width: 911, height: 38 }]
    await goTo(upper)
    expect(top()).toBe('58px')
    // the clicked shape stands where the sign would step to: 60 x 60 px, from 160 to 220 px of the window
    const clicked = useDoc.getState().addNode({ layerId: upper, kind: 'roundedBox', label: '', x: 520, z: 190, size: { width: 60, depth: 60 } })
    act(() => useUI.getState().select({ nodeIds: [clicked], edgeIds: [] }))
    wait(20)
    expect(top()).toBe('140px')
    // nothing selected and no toolbar any more: its home
    act(() => useUI.getState().clearSelection())
    bars.list = []
    wait(20)
    expect(top()).toBe('0px')
  })

  it('steps under the toolbar of the selection in the pass that places it anew, with no frame of its own between: no drawing has the sign on the tools', async () => {
    layOut(STAGE)
    free.part = { x: 0, y: 0, width: STAGE.width, height: STAGE.height }
    await goTo(upper)
    expect(top()).toBe('0px')
    // The room's pass stands the toolbar on the sign's home and says so (src/ui/chrome/barPlaced.ts).
    bars.list = [{ x: 8, y: 20, width: 911, height: 38 }]
    barPlacedAnew()
    expect(top()).toBe('58px')
  })

  it('hears the toolbar no longer once it has gone: its place is left as it was', async () => {
    layOut(STAGE)
    free.part = { x: 0, y: 0, width: STAGE.width, height: STAGE.height }
    await goTo(upper)
    wait(STAYS_MS)
    expect(shown()).toBe(false)
    bars.list = [{ x: 8, y: 20, width: 911, height: 38 }]
    barPlacedAnew()
    expect(top()).toBe('0px')
  })
})

describe('where the sign stands, for what keeps off its words', () => {
  it('is the box of the sign while it is up, and none before it comes and after it has gone', async () => {
    // This DOM has no layout: the sign's element is given the box the page would give it.
    const box = { left: 428, top: 92, width: 425, height: 49 }
    expect(layerSignBox()).toBeNull()

    await goTo(upper)
    const element = sign()
    if (element) element.getBoundingClientRect = () => box as DOMRect
    expect(layerSignBox()).toEqual(box)

    wait(STAYS_MS)
    expect(layerSignBox()).toBeNull()
  })
})

describe('where the layer in hand is not said', () => {
  it('in Basic: nothing is on the page', async () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    await goTo(upper)
    expect(sign()).toBeNull()
  })

  it('while the stage is presented and while a picture or a clip is made: nothing is on the page', async () => {
    await goTo(upper)
    expect(shown()).toBe(true)
    act(() => useUI.setState({ presenting: true }))
    expect(sign()).toBeNull()
    act(() => useUI.setState({ presenting: false, exporting: true }))
    expect(sign()).toBeNull()
  })
})
