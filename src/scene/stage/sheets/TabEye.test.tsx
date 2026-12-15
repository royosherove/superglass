// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { driveByMovie } from '../../../factory/movie/driving'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { EYE_ATTRIBUTE, openTagMenu, TAG_MENU_LABEL } from '../../../ui/layers/tagMenu'
import { setMenuByKey } from '../../overlay/menuByKey'
import { EYE_HOST_ATTRIBUTE } from './eyeHost'
import { LINGER_MS, TabEye } from './TabEye'

/**
 * The eye at the end of a layer's name tab (a layer can be hidden from the stage itself, and its name tab
 * stays there to show it again): when it is there, what it says, what a click does, where it
 * stands in the page and what it answers when it is asked for a menu. The real button on a page with a stage;
 * where it stands over the canvas is the scene's (`Html`), which is given here only the part of the page it is
 * told to stand in.
 */

/** The canvas the eyes are drawn for, as the scene hands it to what it draws. */
const scene = vi.hoisted(() => ({ canvas: document.createElement('canvas') }))

vi.mock('@react-three/fiber', () => ({
  useThree: (pick: (three: { gl: { domElement: HTMLCanvasElement } }) => unknown) => pick({ gl: { domElement: scene.canvas } }),
}))

vi.mock('@react-three/drei', async () => {
  const { createPortal } = await import('react-dom')
  return {
    Html: ({ children, portal }: { children: ReactNode; portal?: { current: HTMLElement } }) => (portal ? createPortal(children, portal.current) : children),
  }
})

let root: Root
let lower = ''
let upper = ''

const eye = () => document.querySelector<HTMLButtonElement>(`[${EYE_ATTRIBUTE}]`)
const visible = (id: string) => useDoc.getState().doc.layers.find((l) => l.id === id)!.visible
const show = (pointed = false, layerId = upper) => act(() => root.render(<TabEye layerId={layerId} at={[0, 0, 0]} pointed={pointed} />))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  useDoc.getState().newDocument('Eyes')
  lower = useDoc.getState().doc.layers[0].id
  upper = useDoc.getState().addLayer({ relativeTo: lower, where: 'above' })
  useDoc.getState().updateLayer(upper, { name: 'Agents' })
  useUI.setState({ viewMode: '3d', exporting: false, presenting: false, soloRestore: null, layerCutId: null, layerCutHeldId: null })
  useUI.getState().setLayersAside([])
  useUI.getState().setActiveLayer(lower)
  // A stage as the app lays it: the canvas, then the overlay of the bars and cards that float over it.
  document.body.innerHTML = '<main class="app__stage"><div class="app__canvas"></div><div class="app__overlay"><button id="bar">Top view</button></div></main>'
  document.querySelector('.app__canvas')!.appendChild(scene.canvas)
  root = createRoot(document.body.appendChild(document.createElement('div')))
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('when a tab carries its eye', () => {
  it('not on the tab of a layer that shows, is not in hand and is not pointed at', () => {
    show()
    expect(eye()).toBeNull()
  })

  it('while the pointer is on the tab, and for a moment after it has left, so that the pointer can reach the eye', () => {
    show(true)
    expect(eye()).not.toBeNull()
    show(false)
    act(() => void vi.advanceTimersByTime(LINGER_MS - 1))
    expect(eye()).not.toBeNull()
    act(() => void vi.advanceTimersByTime(1))
    expect(eye()).toBeNull()
  })

  it('for as long as the pointer is on the eye itself', () => {
    show(true)
    act(() => void eye()!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    show(false)
    act(() => void vi.advanceTimersByTime(LINGER_MS * 3))
    expect(eye()).not.toBeNull()
    act(() => void eye()!.dispatchEvent(new MouseEvent('pointerout', { bubbles: true })))
    expect(eye()).toBeNull()
  })

  it('not held there by a pointer that was on it when the stage was presented: it heard of no leaving', () => {
    show(true)
    act(() => void eye()!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    act(() => useUI.setState({ presenting: true }))
    show(false)
    act(() => useUI.setState({ presenting: false }))
    act(() => void vi.advanceTimersByTime(LINGER_MS))
    expect(eye()).toBeNull()
  })

  it('on the tab of the layer in hand', () => {
    show(false, lower)
    expect(eye()?.getAttribute('aria-label')).toMatch(/^Hide the layer /)
  })

  it('always on the tab of a hidden layer: it is the way back, and it says so', () => {
    useDoc.getState().updateLayer(upper, { visible: false })
    show()
    expect(eye()?.getAttribute('aria-label')).toBe('Show the layer Agents')
  })

  it('not in the flat view, not in a picture or a clip, not while presenting', () => {
    useDoc.getState().updateLayer(upper, { visible: false })
    for (const state of [{ viewMode: '2d' as const }, { exporting: true }, { presenting: true }]) {
      useUI.setState({ viewMode: '3d', exporting: false, presenting: false, ...state })
      show()
      expect(eye(), JSON.stringify(state)).toBeNull()
    }
  })

  it('not while a movie plays with the interface hidden: the page is the film; with the interface in sight it stays', () => {
    useDoc.getState().updateLayer(upper, { visible: false })
    driveByMovie(true)
    try {
      show()
      expect(eye()).not.toBeNull()
      act(() => useUI.setState({ showUI: false }))
      expect(eye()).toBeNull()
    } finally {
      driveByMovie(false)
      useUI.setState({ showUI: true })
    }
  })

  it('not on a layer the cut has taken off the stage, hidden or not: it has no tab', () => {
    useDoc.getState().updateLayer(upper, { visible: false })
    useUI.setState({ layerCutId: lower })
    show()
    expect(eye()).toBeNull()
  })

  it('not on a layer that is hidden in this window, in hand or with a closed eye: it has no tab', () => {
    useUI.getState().setActiveLayer(upper)
    useUI.getState().setLayersAside([upper])
    show()
    expect(eye()).toBeNull()
    useDoc.getState().updateLayer(upper, { visible: false })
    show()
    expect(eye()).toBeNull()
    act(() => useUI.getState().setLayersAside([]))
    expect(eye()).not.toBeNull()
  })
})

describe('what a click on the eye does', () => {
  it('hides the layer, in one undo step', () => {
    show(true)
    const steps = useDoc.getState().past.length
    act(() => eye()!.click())
    expect(visible(upper)).toBe(false)
    expect(useDoc.getState().past.length).toBe(steps + 1)
  })

  it('shows a hidden layer again, in one undo step', () => {
    useDoc.getState().updateLayer(upper, { visible: false })
    show()
    const steps = useDoc.getState().past.length
    act(() => eye()!.click())
    expect(visible(upper)).toBe(true)
    expect(useDoc.getState().past.length).toBe(steps + 1)
  })

  it('is the same button through a hide, with the way back in its name: the keyboard stays on it', () => {
    show(true)
    const button = eye()!
    act(() => button.click())
    expect(eye()).toBe(button)
    expect(button.getAttribute('aria-label')).toBe('Show the layer Agents')
  })

  it('on the layer in hand: the work goes to the shown layer beneath it, and a message names that layer', () => {
    useDoc.getState().updateLayer(lower, { name: 'Data' })
    useUI.setState({ toasts: [] })
    useUI.getState().setActiveLayer(upper)
    show()
    act(() => eye()!.click())
    expect(visible(upper)).toBe(false)
    expect(useUI.getState().activeLayerId).toBe(lower)
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['Now on layer “Data”.'])
  })

  it('showing the layer again takes no work back: the layer beneath stays in hand', () => {
    useUI.getState().setActiveLayer(upper)
    show()
    act(() => eye()!.click())
    act(() => eye()!.click())
    expect(visible(upper)).toBe(true)
    expect(useUI.getState().activeLayerId).toBe(lower)
  })

  it('on a layer that is not in hand: the layer in hand stays what it is', () => {
    show(true)
    act(() => eye()!.click())
    expect(visible(upper)).toBe(false)
    expect(useUI.getState().activeLayerId).toBe(lower)
  })

  it('lets go of what was selected on the layer that went', () => {
    const shape = useDoc.getState().addNode({ layerId: upper, x: 0, z: 0 })
    useUI.getState().select({ nodeIds: [shape] })
    show(true)
    act(() => eye()!.click())
    expect(useUI.getState().selection.nodeIds).toEqual([])
  })
})

describe('where the eye stands in the page', () => {
  it('after the stage’s bars and cards, in an overlay of its own at the end of the stage: Tab comes to them first', () => {
    show(true)
    const bar = document.getElementById('bar')!
    expect(bar.compareDocumentPosition(eye()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(eye()!.closest(`[${EYE_HOST_ATTRIBUTE}]`)).toBe(document.querySelector('.app__stage')!.lastElementChild)
  })

  it('with the eyes of the other tabs, in the one overlay', () => {
    show(true)
    const second = createRoot(document.body.appendChild(document.createElement('div')))
    act(() => second.render(<TabEye layerId={lower} at={[0, 0, 0]} pointed />))
    expect(document.querySelectorAll(`[${EYE_HOST_ATTRIBUTE}]`)).toHaveLength(1)
    expect(document.querySelectorAll(`[${EYE_HOST_ATTRIBUTE}] [${EYE_ATTRIBUTE}]`)).toHaveLength(2)
    act(() => second.unmount())
  })

  it('as one of the stage’s overlays: among "the bars on the stage" that F6 goes to', () => {
    show(true)
    expect(eye()!.closest('.app__overlay')).toBe(document.querySelector(`[${EYE_HOST_ATTRIBUTE}]`))
  })
})

describe('asked for a menu, the eye answers for its own layer', () => {
  /** The stage's menu as it would open: what the eye's asking makes of it. */
  let opened: ReturnType<typeof openTagMenu> = null
  /** The browser's and the app's question to what has the keyboard, and a press of the other button: a `contextmenu` event at a place. */
  const ask = (x: number, y: number) => {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y })
    act(() => void eye()!.dispatchEvent(event))
    return event
  }

  beforeEach(() => {
    opened = null
    setMenuByKey(() => {
      opened = openTagMenu({ x: 0, y: 0 })
    })
  })

  afterEach(() => setMenuByKey(null))

  it('opens the menu of its layer where it was asked', () => {
    show(true)
    ask(70, 90)
    expect(opened).toMatchObject({ label: TAG_MENU_LABEL, at: { x: 70, y: 90 } })
    expect(useUI.getState().activeLayerId).toBe(upper)
  })

  it('keeps the question: the browser’s own menu does not follow, nor the stage’s', () => {
    show(true)
    expect(ask(70, 90).defaultPrevented).toBe(true)
  })
})
