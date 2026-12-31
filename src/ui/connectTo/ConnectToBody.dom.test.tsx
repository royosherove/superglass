// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { connectorsFrom, doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { installHotkeys, runCommand } from '../../commands/registry'
import { nothingCalled } from '../../find/words'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { layDoors } from '../chrome/leanStands'
import type { TypedAhead } from '../kit'
import { asked } from './asks'
import { HANDS_ON } from './choices'
import ConnectToBody from './ConnectToBody'
import { outOfReach } from './outOfReach'
import { ADD_INSTEAD, ADD_INSTEAD_HINT, ALREADY, broughtIntoView, BY_NAME_DIALOG, ENTER_ADDS_A_SHAPE, ENTER_GOES, NOT_TO_CHOOSE } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The dialog of "Connect this shape to…" and of "Select a shape by its name…" in a DOM without layout, on the
 * commands' small document: a, b and c in a row on the base layer (Client, Route, Store), joined a to b and b to
 * c, and m (Cache) on the layer above.
 */

let uninstall = () => {}
let host: HTMLDivElement
let root: Root
/** The page's clock, in ms: a list counts as seen once it has been on the screen for a moment. */
let clock = 0

/** The dialog as the app mounts it: only while it is open. `typedAhead`: what was typed while it was on its way. */
function Mounted({ typedAhead }: { typedAhead?: TypedAhead }) {
  const ask = useUI((s) => (s.dialog === 'connectTo' || s.dialog === 'shapeByName' ? s.dialog : null))
  return ask ? <ConnectToBody key={ask} ask={ask} typedAhead={typedAhead} /> : null
}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // No layout here: a row that is "kept in view" has nowhere to scroll, and no place on the page has a row.
  Element.prototype.scrollIntoView = () => {}
  document.elementFromPoint = () => null
  clock = 0
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  resetApp()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Mounted />))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)
const search = () => $<HTMLInputElement>('[data-connect-to-search]')!
const title = () => $('[role="dialog"] h2, [role="dialog"] [id$="-title"]')?.textContent
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-connect-to] [role="option"]')]
const names = () => rows().map((row) => row.querySelector('.pick__name')?.textContent)
const highlighted = () => document.getElementById(search().getAttribute('aria-activedescendant') ?? '')?.getAttribute('data-pick') ?? null
const connectors = () => Object.keys(doc().edges).length

/** Selects the shape and runs the command, as the list of commands does: the dialog has only just come. */
function openJustNow(shape: string): void {
  select([shape])
  act(() => void runCommand('insert.connectTo'))
}

/** The same, a second later: the person has seen the list. */
function open(shape: string): void {
  openJustNow(shape)
  clock += 1000
}

/** Runs "Select a shape by its name…" with these shapes selected; the person has seen the list. */
function openByName(selected: string[] = []): void {
  select(selected)
  act(() => void runCommand('select.byName'))
  clock += 1000
}

/** Twelve shapes more on the top layer, N01 to N12 in a row: a list longer than a page. */
function twelveMore(): void {
  for (let n = 1; n <= 12; n++) {
    const name = `N${String(n).padStart(2, '0')}`
    act(() => void useDoc.getState().addNode({ id: name, layerId: 'top', x: n * 200, z: 0, label: name }))
  }
}

function type(text: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(search(), text)
    search().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** Presses a key in the search field; answers whether the dialog took it (the kit's dialog then leaves it alone). */
function key(k: string, init: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })
  act(() => void search().dispatchEvent(event))
  return event.defaultPrevented
}

const rowOf = (shape: string) => rows().find((row) => row.getAttribute('data-pick') === shape)!
/** The shapes whose rows are drawn highlighted. */
const tinted = () => rows().flatMap((row) => (row.hasAttribute('data-active') ? [row.getAttribute('data-pick')] : []))

/** The pointer comes to rest on a shape's row: a nudge of the mouse while the hands are on the keys. */
function pointerOver(shape: string): void {
  act(() => void rowOf(shape).dispatchEvent(new MouseEvent('pointermove', { bubbles: true })))
}

const listBox = () => $('.connect-to__list')!
/** What the dialog says under its search field. */
const says = () => $('.connect-to__says')?.textContent

/** Gives the list a height at which it shows this many rows at a time: there is no layout here to give it one. */
function showsRows(count: number): void {
  Object.defineProperty(listBox(), 'clientHeight', { value: count * 41, configurable: true })
  for (const row of rows()) Object.defineProperty(row, 'offsetHeight', { value: 41, configurable: true })
}

/** The list reports that it stands at `top` now, with this shape's row at the place where the pointer rests (null: no row). */
function scrolled(top: number, under: string | null): void {
  document.elementFromPoint = () => (under ? rowOf(under) : null)
  listBox().scrollTop = top
  act(() => void listBox().dispatchEvent(new Event('scroll')))
}

describe('the dialog of "Connect this shape to…"', () => {
  it('names the shape in hand, has the keyboard in its search field and lists the other shapes with the first highlighted', () => {
    open('c')
    expect(title()).toBe('Connect Store to…')
    expect(document.activeElement).toBe(search())
    // As the diagram is read: the top layer first.
    expect(names()).toEqual(['Cache', 'Client', 'Route'])
    expect(highlighted()).toBe('m')
  })

  it('says its keys on the screen', () => {
    open('c')
    const said = [...document.querySelectorAll('.connect-to__keys > span')].map((part) => part.lastChild?.textContent)
    expect(said).toEqual(['Choose', 'Connect', 'Close'])
  })

  it('narrows as a name is typed; Enter draws the connector, closes, and leaves the shape in hand selected', () => {
    open('c')
    type('cli')
    expect(names()).toEqual(['Client'])
    expect(highlighted()).toBe('a')
    key('Enter')
    expect(ui().dialog).toBeNull()
    expect(connectorsFrom('c', 'a')).toHaveLength(1)
    expect(ui().selection.nodeIds).toEqual(['c'])
    expect(toasts().at(-1)).toMatch(/^Store now leads to Client\. \S+ takes it back\.$/)
  })

  describe('with Page Down and Page Up', () => {
    it('takes the highlight a page on and back, so that Enter connects a row that is in sight', () => {
      twelveMore()
      open('c')
      showsRows(8)
      expect(highlighted()).toBe('N01')
      // A page is the eight rows the list shows, less one.
      expect(key('PageDown')).toBe(true)
      expect(highlighted()).toBe('N08')
      expect(tinted()).toEqual(['N08'])
      key('PageUp')
      expect(highlighted()).toBe('N01')
      key('PageDown')
      key('Enter')
      expect(connectorsFrom('c', 'N08')).toHaveLength(1)
    })

    it('stops at the ends of the list, where the arrows go round', () => {
      twelveMore()
      open('c')
      showsRows(8)
      key('PageUp')
      expect(highlighted()).toBe('N01')
      key('PageDown')
      key('PageDown')
      key('PageDown')
      expect(highlighted()).toBe('b')
    })

    it('counts a page from what the list shows: five rows in sight turn four', () => {
      twelveMore()
      open('c')
      showsRows(5)
      key('PageDown')
      expect(highlighted()).toBe('N05')
    })

    it('turns one row where the list has no height to count a page from', () => {
      twelveMore()
      open('c')
      key('PageDown')
      expect(highlighted()).toBe('N02')
    })

    it('passes by the shapes already connected, as the arrows do', () => {
      open('a')
      key('PageDown')
      expect(highlighted()).toBe('c')
    })
  })

  describe('with the very name of a shape that is already connected', () => {
    /** Client in hand, which already leads to Route, and a second shape whose name holds that word. */
    function routeAndItsTwin(): void {
      act(() => void useDoc.getState().addNode({ id: 'r2', layerId: 'top', x: 0, z: 0, label: 'Route two' }))
      open('a')
      type('route')
    }

    it('highlights nothing and says why, though another shape holds the word', () => {
      routeAndItsTwin()
      expect(names()).toEqual(['Route two', 'Route'])
      expect(highlighted()).toBeNull()
      expect(tinted()).toEqual([])
      expect(says()).toBe('Client already leads to Route, so Enter connects nothing. The arrows choose another shape.')
    })

    it('promises no arrows where no other shape holds the word: it says to type another name', () => {
      open('a')
      type('route')
      expect(names()).toEqual(['Route'])
      expect(says()).toBe('Client already leads to Route, so Enter connects nothing. Type another name.')
      key('ArrowDown')
      expect(highlighted()).toBeNull()
    })

    it('connects nothing on Enter, and stays', () => {
      routeAndItsTwin()
      const before = connectors()
      key('Enter')
      expect(connectors()).toBe(before)
      expect(ui().dialog).toBe('connectTo')
    })

    it('lets the arrows choose the other shape after all', () => {
      routeAndItsTwin()
      key('ArrowDown')
      expect(highlighted()).toBe('r2')
      key('Enter')
      expect(connectorsFrom('a', 'r2')).toHaveLength(1)
    })

    it('says nothing while the name is only begun', () => {
      routeAndItsTwin()
      type('rout')
      expect(highlighted()).toBe('r2')
      expect(says()).toBe('')
    })
  })

  describe('with a shape the keyboard cannot reach', () => {
    /** Store in hand; Cache stands on the layer Mid, which is locked. */
    function cacheLocked(): void {
      act(() => useDoc.getState().updateLayer('mid', { locked: true }))
      open('c')
    }

    it('lists it greyed, last, with why on its row: a shape that exists is never said not to', () => {
      cacheLocked()
      expect(names()).toEqual(['Client', 'Route', 'Cache'])
      expect(rowOf('m').getAttribute('aria-disabled')).toBe('true')
      expect(rowOf('m').querySelector('.pick__hint')?.textContent).toBe('On a locked layer')
      type('cache')
      expect($('.connect-to__none')).toBeNull()
    })

    it('connects nothing on Enter for its very name, and says what is in the way and what brings it within reach', () => {
      cacheLocked()
      const before = connectors()
      type('cache')
      expect(highlighted()).toBeNull()
      expect(says()).toBe('Cache is on the locked layer “Mid”, so Enter connects nothing. Unlock the layer to reach it.')
      key('Enter')
      expect(connectors()).toBe(before)
      expect(ui().dialog).toBe('connectTo')
    })
  })

  describe('with an Enter that names nothing, before the list could be seen', () => {
    it('connects nothing: it is the press that asked for the dialog, made twice', () => {
      openJustNow('c')
      const before = connectors()
      expect(key('Enter')).toBe(true)
      clock += 299
      key('Enter')
      expect(connectors()).toBe(before)
      expect(ui().dialog).toBe('connectTo')
    })

    it('connects the highlighted row once the list has been on the screen for a moment', () => {
      openJustNow('c')
      clock += 300
      key('Enter')
      expect(connectorsFrom('c', 'm')).toHaveLength(1)
    })

    it('connects at once after a typed name: the name says what is meant', () => {
      openJustNow('c')
      type('cli')
      key('Enter')
      expect(connectorsFrom('c', 'a')).toHaveLength(1)
    })

    it('moves the highlight with an arrow at once: nothing is chosen by that', () => {
      openJustNow('c')
      key('ArrowDown')
      expect(highlighted()).toBe('a')
      key('Enter')
      expect(connectorsFrom('c', 'a')).toHaveLength(0)
    })
  })

  describe('on the stage', () => {
    it('marks the shape of the highlighted row as the pointer would, and follows the highlight', () => {
      open('c')
      expect(ui().hoveredNodeId).toBe('m')
      key('ArrowDown')
      expect(ui().hoveredNodeId).toBe('a')
      pointerOver('b')
      expect(ui().hoveredNodeId).toBe('b')
      type('cli')
      expect(ui().hoveredNodeId).toBe('a')
    })

    it('marks nothing where no row is highlighted, and nothing once the dialog has closed', () => {
      open('a')
      type('route')
      expect(ui().hoveredNodeId).toBeNull()
      type('')
      expect(ui().hoveredNodeId).toBe('m')
      key('Escape')
      expect(ui().hoveredNodeId).toBeNull()
    })
  })

  it('walks the list with the arrows, round its ends', () => {
    open('c')
    key('ArrowDown')
    expect(highlighted()).toBe('a')
    key('ArrowUp')
    key('ArrowUp')
    expect(highlighted()).toBe('b')
    key('Enter')
    expect(connectorsFrom('c', 'b')).toHaveLength(1)
  })

  describe('with Home and End', () => {
    it('takes the highlight to the last and the first shape that can be chosen, as the list of commands does', () => {
      twelveMore()
      open('a')
      expect(key('End')).toBe(true)
      // Route, already connected, stands last and greyed: End stops at the last row above it.
      expect(names().at(-1)).toBe('Route')
      expect(highlighted()).toBe('c')
      key('Home')
      expect(highlighted()).toBe('N01')
    })

    it('leaves them to the search field with Shift, where they select what was typed', () => {
      open('c')
      expect(key('End', { shiftKey: true })).toBe(false)
      expect(highlighted()).toBe('m')
    })
  })

  describe('with the pointer over the list', () => {
    it('Enter connects to the row the pointer highlighted: the one row that is drawn highlighted', () => {
      open('c')
      pointerOver('b')
      expect(tinted()).toEqual(['b'])
      expect(highlighted()).toBe('b')
      key('Enter')
      expect(connectorsFrom('c', 'b')).toHaveLength(1)
      expect(connectorsFrom('c', 'm')).toHaveLength(0)
      expect(ui().dialog).toBeNull()
    })

    it('the arrows walk on from the row the pointer highlighted', () => {
      open('c')
      pointerOver('a')
      key('ArrowDown')
      expect(tinted()).toEqual(['b'])
      expect(highlighted()).toBe('b')
    })

    it('carries the keyboard’s mark on the highlighted row only while the keys moved it there', () => {
      open('c')
      const marked = () => document.querySelector('[data-connect-to] [role="listbox"]')!.hasAttribute('data-keyboard')
      expect(marked()).toBe(true)
      pointerOver('a')
      expect(marked()).toBe(false)
      key('ArrowDown')
      expect(marked()).toBe(true)
    })

    it('a greyed row under the pointer takes no highlight: Enter still connects to the row that has it', () => {
      open('a')
      pointerOver('b')
      expect(tinted()).toEqual(['m'])
      expect(highlighted()).toBe('m')
      key('Enter')
      expect(connectorsFrom('a', 'm')).toHaveLength(1)
    })

    it('typing puts the highlight back on the best match', () => {
      open('c')
      pointerOver('b')
      type('c')
      expect(names()).toEqual(['Cache', 'Client'])
      expect(tinted()).toEqual(['m'])
      expect(highlighted()).toBe('m')
    })
  })

  describe('when the list is scrolled under a pointer that rests on it', () => {
    it('the highlight goes with the pointer: Enter connects the row that has come under it', () => {
      open('c')
      pointerOver('a')
      scrolled(120, 'b')
      expect(tinted()).toEqual(['b'])
      expect(highlighted()).toBe('b')
      key('Enter')
      expect(connectorsFrom('c', 'b')).toHaveLength(1)
      expect(connectorsFrom('c', 'a')).toHaveLength(0)
    })

    it('knows where the pointer rests from the wheel itself, though the pointer never moved over the list', () => {
      open('c')
      act(() => void listBox().dispatchEvent(new WheelEvent('wheel', { bubbles: true, clientX: 40, clientY: 60 })))
      scrolled(120, 'a')
      expect(tinted()).toEqual(['a'])
      expect(highlighted()).toBe('a')
    })

    it('leaves the highlight where it is while a greyed row, or no row, is under the pointer', () => {
      open('a')
      pointerOver('c')
      scrolled(120, 'b')
      expect(highlighted()).toBe('c')
      scrolled(240, null)
      expect(highlighted()).toBe('c')
    })

    it('leaves the highlight where it is once the pointer has left the list', () => {
      open('c')
      pointerOver('a')
      act(() => void rowOf('a').dispatchEvent(new MouseEvent('pointerout', { bubbles: true })))
      scrolled(120, 'b')
      expect(highlighted()).toBe('a')
    })

    it('leaves the highlight with the keys when the list moved to keep their row in view; the next scroll is the person’s', () => {
      open('c')
      pointerOver('m')
      // The browser's part of keeping a row in view: the list moves.
      Element.prototype.scrollIntoView = () => void (listBox().scrollTop = 80)
      key('ArrowDown')
      scrolled(80, 'm')
      expect(highlighted()).toBe('a')
      scrolled(200, 'b')
      expect(highlighted()).toBe('b')
    })
  })

  describe('when the drawing changes under the open dialog', () => {
    it('keeps the highlight on the shape the person chose, though a shape arrives that is read before it', () => {
      open('c')
      key('ArrowDown')
      expect(highlighted()).toBe('a')
      act(() => void useDoc.getState().addNode({ id: 'n', layerId: 'top', x: 0, z: 0, label: 'Arrived' }))
      expect(names()).toEqual(['Arrived', 'Cache', 'Client', 'Route'])
      expect(tinted()).toEqual(['a'])
      expect(highlighted()).toBe('a')
      key('Enter')
      expect(connectorsFrom('c', 'a')).toHaveLength(1)
    })

    it('puts the highlight on the best match when another hand connects the chosen shape', () => {
      open('c')
      key('ArrowDown')
      act(() => void useDoc.getState().addEdge({ source: 'c', target: 'a' }))
      expect(tinted()).toEqual(['m'])
      expect(highlighted()).toBe('m')
    })

    it('puts the highlight on the best match when the chosen shape is taken away', () => {
      open('c')
      key('ArrowDown')
      act(() => useDoc.getState().removeNodes(['a']))
      expect(tinted()).toEqual(['m'])
      expect(highlighted()).toBe('m')
    })
  })

  it('takes a held Enter for no answer: it is the press that asked for the dialog, still down', () => {
    open('c')
    const before = connectors()
    key('Enter', { repeat: true })
    expect(connectors()).toBe(before)
    expect(ui().dialog).toBe('connectTo')
  })

  describe('with an Enter typed while it was on its way', () => {
    /** The dialog arrives for Store with this typed meanwhile, as React mounts it while developing. */
    function arrives(typedAhead: TypedAhead): void {
      act(() => root.render(<StrictMode><Mounted typedAhead={typedAhead} /></StrictMode>))
      open('c')
    }

    it('connects to the best match for what was typed, once, and is gone', () => {
      arrives({ text: 'cli', enter: true })
      expect(ui().dialog).toBeNull()
      expect(connectorsFrom('c', 'a')).toHaveLength(1)
      expect(toasts().filter((said) => said.startsWith('Store now leads to Client.'))).toHaveLength(1)
    })

    it('stays, saying that no shape has the name, where the words find none', () => {
      const before = connectors()
      arrives({ text: 'zebra', enter: true })
      expect($('.connect-to__none')?.textContent).toBe('No shape is called “zebra”.')
      expect(connectors()).toBe(before)
    })
  })

  it('closes on Esc with nothing changed, whatever was typed', () => {
    open('c')
    const before = connectors()
    type('cli')
    key('Escape')
    expect(ui().dialog).toBeNull()
    expect(connectors()).toBe(before)
    expect(ui().selection.nodeIds).toEqual(['c'])
  })

  it('greys a shape that a connector already leads to, says so on its row, and never chooses it', () => {
    open('a')
    const route = rowOf('b')
    expect(route.querySelector('.pick__hint')?.textContent).toBe(ALREADY)
    expect(route.closest('[data-section]')?.getAttribute('data-section')).toBe(NOT_TO_CHOOSE)
    // The row says that it cannot be chosen, to the style sheet and to a screen reader; the others do not.
    expect(route.getAttribute('aria-disabled')).toBe('true')
    expect(rowOf('m').hasAttribute('aria-disabled')).toBe(false)
    // The heading the style sheet hides is this group's alone: the rows that can be chosen are in none.
    expect(rowOf('m').closest('[data-section]')).toBeNull()
    // The arrows walk the two that can be chosen and pass it by.
    key('ArrowDown')
    key('ArrowDown')
    expect(highlighted()).toBe('m')
    const before = connectors()
    type('route')
    expect(names()).toEqual(['Route'])
    key('Enter')
    act(() => rows()[0].click())
    expect(connectors()).toBe(before)
    expect(ui().dialog).toBe('connectTo')
  })

  it('chooses the row that is clicked', () => {
    open('c')
    act(() => rows().find((row) => row.getAttribute('data-pick') === 'a')!.click())
    expect(connectorsFrom('c', 'a')).toHaveLength(1)
    expect(ui().dialog).toBeNull()
  })

  it('says so when no shape has the name, and Enter then does nothing', () => {
    open('c')
    type('zebra')
    expect($('.connect-to__none')?.textContent).toBe('No shape is called “zebra”.')
    key('Enter')
    expect(ui().dialog).toBe('connectTo')
  })

  it('closes by itself when the shape in hand is taken away', () => {
    open('c')
    act(() => useDoc.getState().removeNodes(['c']))
    expect(ui().dialog).toBeNull()
  })
})

describe('the dialog of "Select a shape by its name…"', () => {
  it('says what it asks, has the keyboard in its search field and lists every shape, the ones in hand too', () => {
    openByName(['c'])
    expect(title()).toBe(BY_NAME_DIALOG)
    expect(document.activeElement).toBe(search())
    expect(names()).toEqual(['Cache', 'Client', 'Route', 'Store'])
    expect(rows().filter((row) => row.hasAttribute('aria-disabled'))).toEqual([])
    const said = [...document.querySelectorAll('.connect-to__keys > span')].map((part) => part.lastChild?.textContent)
    expect(said).toEqual(['Choose', ENTER_GOES, 'Close'])
  })

  it('takes the shape whose name is typed in hand on Enter, closes, and draws nothing', () => {
    openByName()
    const before = connectors()
    type('sto')
    expect(highlighted()).toBe('c')
    key('Enter')
    expect(ui().dialog).toBeNull()
    expect(ui().selection).toEqual({ nodeIds: ['c'], edgeIds: [] })
    expect(connectors()).toBe(before)
  })

  it('takes a shape of another layer with its layer', () => {
    openByName(['a'])
    type('cache')
    key('Enter')
    expect(ui().selection.nodeIds).toEqual(['m'])
    expect(ui().activeLayerId).toBe(doc().nodes.m.layerId)
  })

  it('leaves the selection as it was on Esc', () => {
    openByName(['a', 'b'])
    type('sto')
    key('Escape')
    expect(ui().dialog).toBeNull()
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
  })

  it('stays open when a shape that was selected is taken away: it asks about no shape in hand', () => {
    openByName(['c'])
    act(() => useDoc.getState().removeNodes(['c']))
    expect(ui().dialog).toBe('shapeByName')
    expect(names()).toEqual(['Cache', 'Client', 'Route'])
  })

  describe('with a shape on a layer the zoom has faded: on the stage, out of hand', () => {
    /** Cache stands on the layer Mid, which the zoom has faded; "Cache key" on the base layer holds its name. */
    function cacheFaded(): void {
      act(() => void useDoc.getState().addNode({ id: 'key', layerId: 'base', x: 0, z: 240, label: 'Cache key' }))
      act(() => useUI.setState({ ghostLayerIds: ['mid'] }))
      openByName(['a'])
    }

    it('lists it in its place, saying why on its row: the very name leads', () => {
      cacheFaded()
      type('cache')
      expect(names()).toEqual(['Cache', 'Cache key'])
      expect(rowOf('m').hasAttribute('aria-disabled')).toBe(false)
      expect(rowOf('m').querySelector('.pick__hint')?.textContent).toMatch(/ · On a layer the zoom has faded$/)
      expect(highlighted()).toBe('m')
    })

    it('goes there on Enter: nothing is selected, the shape wears the ring until the next key, and the app says why once', () => {
      cacheFaded()
      type('cache')
      key('Enter')
      expect(ui().dialog).toBeNull()
      // The shape that was selected when the dialog opened is let go: the frame may leave it out of the window.
      expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
      expect(ui().hoveredNodeId).toBe('m')
      expect(toasts().at(-1)).toBe(broughtIntoView(outOfReach('faded', 'Cache', 'Mid')))
      act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })))
      expect(ui().hoveredNodeId).toBeNull()
    })
  })

  describe('with a shape on a hidden layer: not on the stage', () => {
    /** Cache stands on the layer Mid, which is hidden; "Cache key" on the base layer holds its name. */
    function cacheHidden(): void {
      act(() => void useDoc.getState().addNode({ id: 'key', layerId: 'base', x: 0, z: 240, label: 'Cache key' }))
      act(() => useDoc.getState().updateLayer('mid', { visible: false }))
      openByName(['a'])
    }

    it('lists it last, greyed, with why on its row, and takes the shape that holds the word only while the name is begun', () => {
      cacheHidden()
      type('cac')
      expect(names()).toEqual(['Cache key', 'Cache'])
      expect(rowOf('m').getAttribute('aria-disabled')).toBe('true')
      expect(rowOf('m').querySelector('.pick__hint')?.textContent).toMatch(/ · On a hidden layer$/)
      expect(highlighted()).toBe('key')
    })

    it('goes nowhere for its very name, and says why and what brings it within reach', () => {
      cacheHidden()
      type('cache')
      expect(highlighted()).toBeNull()
      expect(says()).toBe('Cache is on the hidden layer “Mid”, so Enter goes nowhere. Show the layer to reach it. The arrows choose another shape.')
      key('Enter')
      expect(ui().dialog).toBe('shapeByName')
      expect(ui().selection.nodeIds).toEqual(['a'])
    })
  })

  it('finds a shape by the kind of shape it is, marks the typed part of a name, and says so where nothing is found', () => {
    openByName()
    type('cylinder')
    expect(names()).toEqual(['Store'])
    type('sto')
    expect(rowOf('c').querySelector('.pick__name mark')?.textContent).toBe('Sto')
    type('zebra')
    expect($('.connect-to__none')?.textContent).toBe(nothingCalled('zebra'))
  })

  it('goes to the shape ALONE while the selection is being added to: the hold ends, as at a click', () => {
    select(['a'])
    act(() => void runCommand('select.add'))
    act(() => void runCommand('select.byName'))
    clock += 1000
    type('sto')
    key('Enter')
    expect(ui().selection.nodeIds).toEqual(['c'])
  })

  it('then lets "Connect this shape to…" draw the way back: the two commands by names alone', () => {
    openByName()
    type('sto')
    key('Enter')
    act(() => void runCommand('insert.connectTo'))
    clock += 1000
    expect(title()).toBe('Connect Store to…')
    type('cli')
    key('Enter')
    expect(connectorsFrom('c', 'a')).toHaveLength(1)
    expect(ui().selection.nodeIds).toEqual(['c'])
  })
})

describe('the last row of "Go to", where the list that adds a shape has its door', () => {
  /** What the door of the list of shapes was handed, each time it was opened. */
  let handed: (string | undefined)[] = []
  /** Whether the dialog was still in the page as the door opened. */
  let dialogStood: boolean[] = []

  beforeEach(() => {
    handed = []
    dialogStood = []
    act(() =>
      layDoors({
        shapes: (text) => {
          handed.push(text)
          dialogStood.push($('[data-connect-to]') !== null)
        },
      }),
    )
  })

  afterEach(() => act(() => layDoors({ shapes: undefined })))

  const foot = () => [...document.querySelectorAll('.connect-to__keys > span')].map((part) => part.lastChild?.textContent)
  const shapes = () => Object.keys(doc().nodes).length

  it('is "Add a shape instead…", under every shape, and is not lit while a shape matches: Enter goes', () => {
    openByName()
    expect(names()).toEqual(['Cache', 'Client', 'Route', 'Store', ADD_INSTEAD])
    expect(rowOf(HANDS_ON).querySelector('.pick__hint')?.textContent).toBe(ADD_INSTEAD_HINT)
    expect(highlighted()).toBe('m')
    expect(foot()).toEqual(['Choose', ENTER_GOES, 'Close'])
    type('sto')
    expect(names()).toEqual(['Store', ADD_INSTEAD])
    expect(highlighted()).toBe('c')
    key('Enter')
    expect([ui().selection.nodeIds, handed]).toEqual([['c'], []])
  })

  it('is read as a row of the list, which the search field names while it is lit', () => {
    openByName()
    type('zebra')
    const row = rowOf(HANDS_ON)
    expect(row.getAttribute('role')).toBe('option')
    expect(row.closest('[role="listbox"]')).not.toBeNull()
    expect(row.getAttribute('aria-selected')).toBe('true')
    expect(search().getAttribute('aria-activedescendant')).toBe(row.id)
  })

  it('is lit where nothing on the drawing matches: the dialog still says so, and the foot says Add', () => {
    openByName()
    type('zebra')
    expect($('.connect-to__none')?.textContent).toBe(nothingCalled('zebra'))
    expect(names()).toEqual([ADD_INSTEAD])
    expect(highlighted()).toBe(HANDS_ON)
    expect(foot()).toEqual(['Choose', ENTER_ADDS_A_SHAPE, 'Close'])
    expect(ui().hoveredNodeId).toBeNull()
  })

  it('adds nothing at Enter: the dialog goes, then the list of shapes opens with what was typed, letter for letter', () => {
    openByName(['a'])
    const before = shapes()
    type(' Zebra  crossing ')
    key('Enter')
    expect(ui().dialog).toBeNull()
    expect(handed).toEqual([' Zebra  crossing '])
    expect(dialogStood).toEqual([false])
    expect(shapes()).toBe(before)
    expect(ui().selection.nodeIds).toEqual(['a'])
    expect(toasts()).toEqual([])
  })

  it('hands a name with signs on as text alone: nothing of it becomes a part of the page', () => {
    // "<img src=x onerror=alert(1)>" with a quote and an ampersand, written by its numbers.
    const signs = String.fromCodePoint(60, 105, 109, 103, 32, 115, 114, 99, 61, 120, 32, 111, 110, 101, 114, 114, 111, 114, 61, 97, 108, 101, 114, 116, 40, 49, 41, 62, 34, 38)
    openByName()
    type(signs)
    expect($('[data-connect-to] img')).toBeNull()
    expect($('.connect-to__none')?.textContent).toBe(nothingCalled(signs))
    key('Enter')
    expect(handed).toEqual([signs])
  })

  it('is reached by the arrows after the last shape that can be chosen, and by End; no shape is marked for it', () => {
    openByName()
    key('ArrowUp')
    expect(highlighted()).toBe(HANDS_ON)
    expect(tinted()).toEqual([HANDS_ON])
    expect(ui().hoveredNodeId).toBeNull()
    expect(foot()).toEqual(['Choose', ENTER_ADDS_A_SHAPE, 'Close'])
    key('ArrowDown')
    expect(highlighted()).toBe('m')
    expect(foot()).toEqual(['Choose', ENTER_GOES, 'Close'])
    key('End')
    expect(highlighted()).toBe(HANDS_ON)
    key('Home')
    expect(highlighted()).toBe('m')
    key('End')
    key('Enter')
    expect([ui().dialog, handed]).toEqual([null, ['']])
  })

  it('hands on at a click too', () => {
    openByName()
    type('zeb')
    act(() => rowOf(HANDS_ON).click())
    expect([ui().dialog, handed]).toEqual([null, ['zeb']])
  })

  it('stands under a greyed shape and is not lit for that shape’s name: Enter goes nowhere, the arrows reach the row', () => {
    act(() => useDoc.getState().updateLayer('mid', { visible: false }))
    openByName(['a'])
    type('cache')
    expect(names()).toEqual(['Cache', ADD_INSTEAD])
    expect(highlighted()).toBeNull()
    expect(says()).toBe('Cache is on the hidden layer “Mid”, so Enter goes nowhere. Show the layer to reach it.')
    key('Enter')
    expect([ui().dialog, handed]).toEqual(['shapeByName', []])
    key('ArrowDown')
    expect(highlighted()).toBe(HANDS_ON)
    key('Enter')
    expect([ui().dialog, handed]).toEqual([null, ['cache']])
  })

  it('waits for an Enter that has seen it: one typed while the dialog was on its way hands nothing on', () => {
    act(() => root.render(<StrictMode><Mounted typedAhead={{ text: 'zebra', enter: true }} /></StrictMode>))
    openByName()
    expect([ui().dialog, handed]).toEqual(['shapeByName', []])
    expect(highlighted()).toBe(HANDS_ON)
    key('Enter')
    expect([ui().dialog, handed]).toEqual([null, ['zebra']])
  })

  it('comes and goes with the door while the dialog is open', () => {
    openByName()
    act(() => layDoors({ shapes: undefined }))
    expect(names()).toEqual(['Cache', 'Client', 'Route', 'Store'])
    type('zebra')
    expect(rows()).toEqual([])
    act(() => layDoors({ shapes: () => {} }))
    expect(names()).toEqual([ADD_INSTEAD])
  })

  it('is never in "Connect this shape to…" nor in "Add a loop from … to…", door or no door', () => {
    open('c')
    expect(names()).not.toContain(ADD_INSTEAD)
    type('zebra')
    expect(rows()).toEqual([])
    const from = doc().nodes.c
    expect([asked('connectTo', doc(), from, true)?.handsOn, asked('loopTo', doc(), from, true)?.handsOn]).toEqual([undefined, undefined])
    expect(asked('shapeByName', doc(), undefined, true)?.handsOn).toMatchObject({ name: ADD_INSTEAD, enter: ENTER_ADDS_A_SHAPE })
    expect(asked('shapeByName', doc(), undefined, false)?.handsOn).toBeUndefined()
  })
})

describe('the dialog "Go to" where the list that adds a shape has no door', () => {
  it('has no such row: nothing found is said and Enter does nothing, as before', () => {
    openByName()
    expect(names()).toEqual(['Cache', 'Client', 'Route', 'Store'])
    type('zebra')
    expect(rows()).toEqual([])
    expect($('.connect-to__none')?.textContent).toBe(nothingCalled('zebra'))
    key('Enter')
    expect(ui().dialog).toBe('shapeByName')
  })
})
