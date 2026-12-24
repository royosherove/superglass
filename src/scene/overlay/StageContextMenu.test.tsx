// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canvasCommands } from '../../commands/defs/canvas'
import { NEXT_SLIDE } from '../../commands/presentIds'
import { installHotkeys, registerCommands, unregisterCommands } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { closeColourPanels, useCanvasColour, useGridColour } from '../../ui/canvas/colourPanel'
import { barPlacedAnew } from '../../ui/chrome/barPlaced'
import { ContextMenu } from '../../ui/kit'
import { bridge } from '../bridge'
import { openMenuByKey } from './menuByKey'
import { StageContextMenu } from './StageContextMenu'
import { trackPresses } from './stageDom'
import { mountFakeStage } from './testing/fakeStage'

/**
 * The stage's menu asked for by a key: the command "Open the right-click menu" (it calls `openMenuByKey`) and the
 * browser's own `contextmenu` event for Shift+F10 and the Menu key are ONE opening. A real browser may send both
 * for one press, in either order; a scripted browser's event is the one this test sends (Chromium's has no
 * button at all: -1).
 */

let root: Root
let b = ''

const ui = () => useUI.getState()
const menus = () => [...document.querySelectorAll<HTMLElement>('[role="menu"]')]

/** The browser's own event for its menu key, sent to what has the keyboard, as a browser does. */
function menuKey(button = -1): MouseEvent {
  const event = new MouseEvent('contextmenu', { button, bubbles: true, cancelable: true, clientX: 1, clientY: 1 })
  act(() => void (document.activeElement ?? document.body).dispatchEvent(event))
  return event
}


beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // jsdom has no layout, so it leaves this out; an open menu calls it for its highlighted row.
  Element.prototype.scrollIntoView = () => {}
  useDoc.getState().newDocument('Test')
  // A 160 × 80 box around pixel (700, 300).
  b = useDoc.getState().addNode({ layerId: useDoc.getState().doc.layers[0].id, x: 300, z: 0 })
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, exporting: false, diagramTransition: null })
  mountFakeStage()
  document.body.innerHTML =
    '<div class="app__stage"><div class="app__canvas"></div><div id="overlay"></div></div><input id="field" /><button id="button"></button>'
  const overlay = document.getElementById('overlay')!
  root = createRoot(overlay.appendChild(document.createElement('div')))
  act(() => root.render(<StageContextMenu host={{ current: overlay }} />))
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
  bridge.store = null
  closeColourPanels()
  useUI.setState({ dialog: null })
})

describe('the stage’s menu, asked for by a key', () => {
  it('opens ONE menu when the key’s command comes first and the browser’s own event after it', () => {
    act(() => openMenuByKey())
    const [first] = menus()
    const event = menuKey()
    // The same menu, not a second one in its place: what was highlighted in it stays.
    expect(menus()).toEqual([first])
    expect(event.defaultPrevented).toBe(true)
  })

  it('opens ONE menu when the browser’s own event comes first and the key’s command after it', () => {
    const event = menuKey()
    const [first] = menus()
    act(() => openMenuByKey())
    expect(menus()).toEqual([first])
    expect(event.defaultPrevented).toBe(true)
  })

  it('is the canvas’s menu at the middle of the stage with nothing selected', () => {
    act(() => openMenuByKey())
    expect(menus()[0].getAttribute('aria-label')).toBe('Stage menu')
    expect([menus()[0].style.left, menus()[0].style.top]).toEqual(['400px', '300px'])
  })

  it('is the selected shape’s menu at its middle, and the selection is what it was', () => {
    ui().select({ nodeIds: [b] })
    act(() => openMenuByKey())
    expect(menus()[0].getAttribute('aria-label')).toBe('Shape menu')
    expect([menus()[0].style.left, menus()[0].style.top]).toEqual(['700px', '300px'])
    expect(ui().selection).toEqual({ nodeIds: [b], edgeIds: [] })
  })

  it('answers the browser’s own event the same way: for the selection, not for the corner the browser names', () => {
    ui().select({ nodeIds: [b] })
    menuKey()
    expect(menus()[0].getAttribute('aria-label')).toBe('Shape menu')
    expect(ui().selection).toEqual({ nodeIds: [b], edgeIds: [] })
  })

  it('takes an event without the right button for the key where the browser names a button (not Chromium)', () => {
    const event = menuKey(0)
    expect(menus()).toHaveLength(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it('leaves the key to the browser while the keyboard is in a field', () => {
    document.getElementById('field')!.focus()
    const event = menuKey()
    expect(menus()).toHaveLength(0)
    expect(event.defaultPrevented).toBe(false)
  })

  it('takes the browser’s own event with the keyboard on a button of a panel or a bar, where the command’s key works too', () => {
    document.getElementById('button')!.focus()
    const event = menuKey()
    expect(menus()).toHaveLength(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it('leaves the key to the browser while a dialog is open, where the command’s key does not work either', () => {
    useUI.setState({ dialog: 'examples' })
    const event = menuKey()
    expect(menus()).toHaveLength(0)
    expect(event.defaultPrevented).toBe(false)
  })

  it('closes the canvas’s colour panel as it opens: a key has no press beside the panel to close it', () => {
    useCanvasColour.setState({ at: { x: 10, y: 10 } })
    act(() => openMenuByKey())
    expect(menus()).toHaveLength(1)
    expect(useCanvasColour.getState().at).toBeNull()
  })

  it('closes the panel of the grid’s colour as it opens, as it closes the canvas’s', () => {
    useGridColour.setState({ at: { x: 10, y: 10 } })
    act(() => openMenuByKey())
    expect(menus()).toHaveLength(1)
    expect(useGridColour.getState().at).toBeNull()
  })

  it('does not take an event that a held pointer stands behind for the key (Ctrl-click on a Mac)', () => {
    const untrack = trackPresses()
    act(() => void document.body.dispatchEvent(new MouseEvent('pointerdown', { buttons: 1, bubbles: true })))
    const event = menuKey(0)
    untrack()
    expect(menus()).toHaveLength(0)
    expect(event.defaultPrevented).toBe(false)
  })

  it('does not take a right click elsewhere on the page for the key', () => {
    const event = menuKey(2)
    expect(menus()).toHaveLength(0)
    expect(event.defaultPrevented).toBe(false)
  })

  it('opens nothing over a capture', () => {
    useUI.setState({ exporting: true })
    act(() => openMenuByKey())
    expect(menus()).toHaveLength(0)
  })

  it('opens nothing once the stage has left the page', () => {
    act(() => root.unmount())
    root = createRoot(document.body.appendChild(document.createElement('div')))
    act(() => openMenuByKey())
    expect(menus()).toHaveLength(0)
  })
})

describe('the menu key where something else answers it', () => {
  /** How often the thing that has the keyboard opened a menu of its own. */
  let own = 0
  let uninstall: () => void

  /**
   * The keyboard on a thing with a menu of its own, a row of a list or a tool with more behind it: it answers
   * the browser's event itself, below the window, as a React handler does.
   */
  function keyboardOnAThingWithItsOwnMenu(): void {
    const thing = document.getElementById('button')!
    thing.addEventListener('contextmenu', (e) => {
      e.preventDefault()
      own += 1
    })
    thing.focus()
  }

  /** The keyboard in another menu that is open: one of the top bar's, say. */
  function keyboardInAnotherMenu(): Root {
    const other = createRoot(document.body.appendChild(document.createElement('div')))
    act(() =>
      other.render(<ContextMenu items={[{ id: 'row', label: 'A row' }]} position={{ x: 5, y: 5 }} onClose={() => {}} label="Another menu" />),
    )
    return other
  }

  /** A press of the command's own key, sent to what has the keyboard, with the app's keys listening. */
  function shiftF10(): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: 'F10', code: 'F10', shiftKey: true, bubbles: true, cancelable: true })
    act(() => void (document.activeElement ?? document.body).dispatchEvent(event))
    return event
  }

  const labels = () => menus().map((menu) => menu.getAttribute('aria-label'))

  beforeEach(() => {
    own = 0
    registerCommands(canvasCommands())
    uninstall = installHotkeys()
  })

  afterEach(() => {
    uninstall()
    unregisterCommands(canvasCommands().map((command) => command.id))
  })

  it('leaves the browser’s own event to a thing with a menu of its own', () => {
    keyboardOnAThingWithItsOwnMenu()
    menuKey()
    expect([own, labels()]).toEqual([1, []])
  })

  it('leaves the command’s key to it as well: it is asked once, in the browser’s words, and the key is spent', () => {
    keyboardOnAThingWithItsOwnMenu()
    const key = shiftF10()
    expect([own, labels()]).toEqual([1, []])
    expect(key.defaultPrevented).toBe(true)
  })

  it('opens the stage’s menu for the command’s key on a control with no menu of its own', () => {
    document.getElementById('button')!.focus()
    expect(shiftF10().defaultPrevented).toBe(true)
    expect(labels()).toEqual(['Stage menu'])
  })

  it('opens the stage’s menu for the command’s key with the keyboard on the page', () => {
    expect(shiftF10().defaultPrevented).toBe(true)
    expect(labels()).toEqual(['Stage menu'])
  })

  it('opens no second menu while the keyboard is in a menu that is open, for the browser’s event or the command’s key', () => {
    const other = keyboardInAnotherMenu()
    const event = menuKey()
    shiftF10()
    expect(labels()).toEqual(['Another menu'])
    // The open menu keeps the browser's own menu away, as it always did.
    expect(event.defaultPrevented).toBe(true)
    act(() => other.unmount())
  })

  it('still opens the stage’s menu from a row of the list of commands or of a menu, wherever the keyboard was', () => {
    keyboardOnAThingWithItsOwnMenu()
    act(() => openMenuByKey())
    expect([own, labels()]).toEqual([0, ['Stage menu']])
  })
})

describe('the stage’s menu while presenting', () => {
  const next = vi.fn()

  beforeEach(() => {
    next.mockClear()
    registerCommands([{ id: NEXT_SLIDE, title: 'Next slide', group: 'Factory', run: next }])
    useUI.setState({ presenting: true })
  })

  afterEach(() => {
    unregisterCommands([NEXT_SLIDE])
    useUI.setState({ presenting: false })
  })

  it('never opens: a click that asks for it on a shape is the next slide and selects nothing, and the menu’s key is silent', () => {
    // A Mac's Ctrl and click: the browser's own event while a button is held, with no right button behind it.
    const untrack = trackPresses()
    act(() => void document.body.dispatchEvent(new MouseEvent('pointerdown', { buttons: 1, bubbles: true })))
    const asked = new MouseEvent('contextmenu', { button: 0, bubbles: true, cancelable: true, clientX: 700, clientY: 300 })
    act(() => void document.querySelector('.app__canvas')!.dispatchEvent(asked))
    untrack()

    expect(next).toHaveBeenCalledTimes(1)
    expect(menus()).toHaveLength(0)
    expect(ui().selection.nodeIds).toEqual([])
    // The browser's own menu stays away as well.
    expect(asked.defaultPrevented).toBe(true)

    act(() => openMenuByKey())
    menuKey()
    expect(menus()).toHaveLength(0)
    expect(next).toHaveBeenCalledTimes(1)
  })
})

describe('a menu of shapes and the toolbar of the selection', () => {
  interface Standing {
    top: number
    waits?: boolean
    placed?: boolean
  }

  /** The toolbar of the selection on the page, 400 px wide across the pointer, with the marks its follower writes on it. */
  function toolbar({ top, waits = false, placed = true }: Standing): HTMLElement {
    const bar = document.body.appendChild(document.createElement('div'))
    bar.className = 'seltool'
    bar.dataset.placed = String(placed)
    bar.dataset.waits = String(waits)
    bar.getBoundingClientRect = () => ({ left: 300, top, width: 600, height: 38 }) as DOMRect
    return bar
  }
  const place = () => [menus()[0].style.left, menus()[0].style.top]

  beforeEach(() => {
    // jsdom lays nothing out: every menu here is 200 px wide and 100 px tall.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100)
  })
  afterEach(() => vi.restoreAllMocks())

  /** A right click of a pointer on a thing of the page, at a point of the toolbar. */
  function rightClickOn(target: Element): MouseEvent {
    const event = new MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true, clientX: 420, clientY: 255 })
    act(() => void target.dispatchEvent(event))
    return event
  }

  it('opens the selection’s own menu for a right click on the toolbar itself, beside the toolbar at the pointer: no press is lost on it', () => {
    ui().select({ nodeIds: [b] })
    const tool = toolbar({ top: 240 }).appendChild(document.createElement('button'))
    const event = rightClickOn(tool)
    expect(event.defaultPrevented).toBe(true)
    expect(menus().map((menu) => menu.getAttribute('aria-label'))).toEqual(['Shape menu'])
    expect(place()).toEqual(['420px', '284px'])
    expect(ui().selection.nodeIds).toEqual([b])
  })

  it('leaves a field of the toolbar the browser’s own menu for its text', () => {
    ui().select({ nodeIds: [b] })
    const field = toolbar({ top: 240 }).appendChild(document.createElement('input'))
    const event = rightClickOn(field)
    expect(event.defaultPrevented).toBe(false)
    expect(menus()).toHaveLength(0)
  })

  it('leaves a tool of the toolbar that has a menu of its own what it answered', () => {
    ui().select({ nodeIds: [b] })
    const tool = toolbar({ top: 240 }).appendChild(document.createElement('button'))
    tool.addEventListener('contextmenu', (event) => event.preventDefault())
    rightClickOn(tool)
    expect(menus()).toHaveLength(0)
  })

  it('opens upward from the pointer where the toolbar stands under it', () => {
    ui().select({ nodeIds: [b] })
    toolbar({ top: 340 })
    act(() => openMenuByKey())
    expect(place()).toEqual(['700px', '200px'])
  })

  it('opens downward, as ever, where the toolbar stands over the pointer', () => {
    ui().select({ nodeIds: [b] })
    toolbar({ top: 240 })
    act(() => openMenuByKey())
    expect(place()).toEqual(['700px', '300px'])
  })

  it('is drawn again, off the toolbar, in the pass that tells the toolbar its place for a shape just selected', () => {
    ui().select({ nodeIds: [b] })
    const bar = toolbar({ top: 340, waits: true })
    act(() => openMenuByKey())
    const [menu] = menus()
    expect(place()).toEqual(['700px', '300px'])
    bar.dataset.waits = 'false'
    act(() => barPlacedAnew())
    expect(menus()).toEqual([menu])
    expect(place()).toEqual(['700px', '200px'])
  })

  it('gives way to no toolbar that is hidden for want of room', () => {
    ui().select({ nodeIds: [b] })
    toolbar({ top: 340, placed: false })
    act(() => openMenuByKey())
    expect(place()).toEqual(['700px', '300px'])
  })

  it('leaves the canvas’s own menu where it always opened, whatever stands under the pointer', () => {
    toolbar({ top: 340 })
    act(() => openMenuByKey())
    expect(menus()[0].getAttribute('aria-label')).toBe('Stage menu')
    expect(place()).toEqual(['400px', '300px'])
  })
})
