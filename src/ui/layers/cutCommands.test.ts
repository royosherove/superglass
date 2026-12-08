// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, press, resetApp, select, ui } from '../../commands/defs/testkit'
import { getCommand, installHotkeys, isEnabled, runCommand } from '../../commands/registry'
import { HOLD_MS } from '../../scene/stage/sheets/hold'
import { cutNow, followLayerPress, heldLayer, PIN_ATTRIBUTE, pinCut } from '../../scene/stage/sheets/layerCut'
import { useDoc } from '../../store/docStore'
import type { MenuActionItem } from '../kit'
import { LayerList } from './LayerList'
import { CUT_OFF_TITLE, CUT_TITLE, escapeInList } from './layerMath'
import { layerMenuItems } from './layerMenu'
import { activateEndLayer, activateForMenu } from './layerOps'
import { setTick, tickNone, useTicks } from './ticks'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
vi.mock('../../ui/agent/actions', () => ({
  toggleAgentChat: vi.fn(),
  stopAgent: vi.fn(),
  newAgentChat: vi.fn(),
  agentIsWorking: vi.fn(() => false),
}))

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

/** The kit's document: base, mid, top (bottom → top); shapes a, b, c on base and m on mid. */
beforeEach(() => {
  resetApp()
  ui().setLayerCut(null)
  ui().holdLayerCut(null)
})

const item = (layerId: string, id: string) =>
  layerMenuItems(layerId).find((entry): entry is MenuActionItem => (entry.type === undefined || entry.type === 'item') && entry.id === id)

describe('layer.cut: show this layer and those beneath', () => {
  it('is a Layers command with a chord of its own and the name the menus use', () => {
    const command = getCommand('layer.cut')
    expect(command?.title).toBe(CUT_TITLE)
    expect(command?.group).toBe('Layers')
    expect(command?.keys).toEqual(['Alt+B'])
  })

  it('pins the cut at the active layer, and takes it away when it is already there', () => {
    const before = JSON.stringify(doc())
    const past = useDoc.getState().past.length
    ui().setActiveLayer('mid')
    press('Alt+B')
    expect(ui().layerCutId).toBe('mid')
    expect(cutNow()).toMatchObject({ layerId: 'mid', held: false, above: ['top'], beneath: 1 })
    expect(getCommand('layer.cut')?.checked?.()).toBe(true)
    press('Alt+B')
    expect(ui().layerCutId).toBeNull()
    // a way of looking: the document is what it was, and there is nothing new to undo
    expect(JSON.stringify(doc())).toBe(before)
    expect(useDoc.getState().past.length).toBe(past)
  })

  it('moves a cut that is pinned at another layer to the active one', () => {
    ui().setActiveLayer('mid')
    runCommand('layer.cut')
    ui().setActiveLayer('base')
    expect(ui().layerCutId).toBe('mid')
    runCommand('layer.cut')
    expect(ui().layerCutId).toBe('base')
  })

  it('stops ] at the top of what is shown, and lets [ go down', () => {
    ui().setActiveLayer('mid')
    runCommand('layer.cut')
    expect(isEnabled(getCommand('layer.up')!)).toBe(false)
    press(']')
    expect(ui().activeLayerId).toBe('mid')
    press('[')
    expect(ui().activeLayerId).toBe('base')
    press(']')
    expect(ui().activeLayerId).toBe('mid')
    press(']')
    expect(ui().activeLayerId).toBe('mid')
    // with the cut gone the layer above is there to go to again
    runCommand('layer.cut')
    press(']')
    expect(ui().activeLayerId).toBe('top')
  })

  it('Home in the pane goes to the top of what is shown', () => {
    pinCut('mid')
    activateEndLayer('top')
    expect(ui().activeLayerId).toBe('mid')
    expect(ui().layerCutId).toBe('mid')
  })

  it('"Show all layers" takes the cut away, and is there to do it when no eye is closed', () => {
    expect(isEnabled(getCommand('layer.showAll')!)).toBe(false)
    pinCut('base')
    expect(isEnabled(getCommand('layer.showAll')!)).toBe(true)
    press('Shift+A')
    expect(ui().layerCutId).toBeNull()
    // with an eye closed as well: every layer means every layer
    useDoc.getState().updateLayer('top', { visible: false })
    pinCut('base')
    runCommand('layer.showAll')
    expect(ui().layerCutId).toBeNull()
    expect(doc().layers.every((l) => l.visible)).toBe(true)
  })

  it('a layer added above the layer the cut is at is on the stage: the cut goes up to it', () => {
    ui().setActiveLayer('mid')
    runCommand('layer.cut')
    runCommand('layer.addAbove')
    const added = ui().activeLayerId
    expect(added).not.toBe('mid')
    expect(ui().layerCutId).toBe(added)
    expect(cutNow()?.above).toEqual(['top'])
  })

  it('a pin stays until it is taken off: undo of the layer that was added gives the pin back', () => {
    const before = JSON.stringify(doc())
    ui().setActiveLayer('mid')
    runCommand('layer.cut')
    press('L')
    press('L')
    const second = ui().activeLayerId
    expect(ui().layerCutId).toBe(second)
    // one layer back: the pin is at the first layer that was added, which is still there
    press('Mod+Z')
    expect(doc().layers).toHaveLength(4)
    const first = ui().layerCutId
    expect(first).not.toBeNull()
    expect(first).not.toBe('mid')
    expect(first).not.toBe(second)
    expect(doc().layers.some((l) => l.id === first)).toBe(true)
    // and back again: where the person pinned it
    press('Mod+Z')
    expect(JSON.stringify(doc())).toBe(before)
    expect(ui().layerCutId).toBe('mid')
  })

  it('a pin the person moved themselves is not given back: its layer gone, the cut is over', () => {
    ui().setActiveLayer('mid')
    runCommand('layer.cut')
    press('L')
    const added = ui().activeLayerId
    // the person pins again at the same layer by hand (off and on): that is their pin now
    runCommand('layer.cut')
    runCommand('layer.cut')
    expect(ui().layerCutId).toBe(added)
    press('Mod+Z')
    expect(doc().layers).toHaveLength(3)
    expect(ui().layerCutId).toBeNull()
  })
})

describe('Esc and the cut', () => {
  it('takes the cut away when nothing else has a use for the key', () => {
    pinCut('mid')
    const event = press('Escape')
    expect(ui().layerCutId).toBeNull()
    expect(event.defaultPrevented).toBe(true)
  })

  it('clears a selection first, and only then takes the cut away', () => {
    pinCut('mid')
    select(['a'])
    press('Escape')
    expect(ui().selection.nodeIds).toEqual([])
    expect(ui().layerCutId).toBe('mid')
    press('Escape')
    expect(ui().layerCutId).toBeNull()
  })

  it('puts an armed tool down first', () => {
    pinCut('mid')
    ui().setTool('hand')
    press('Escape')
    expect(ui().tool).toBe('select')
    expect(ui().layerCutId).toBe('mid')
    press('Escape')
    expect(ui().layerCutId).toBeNull()
  })

  it('gives "show only" back first: the cut is the last thing Esc takes away', () => {
    pinCut('mid')
    ui().showOnly(['a', 'b'])
    press('Escape')
    expect(ui().shownNodeIds).toBeNull()
    expect(ui().layerCutId).toBe('mid')
    press('Escape')
    expect(ui().layerCutId).toBeNull()
  })

  it('leaves the key to a field, to a dialog, and to a chord with a modifier', () => {
    pinCut('mid')
    const field = document.createElement('input')
    document.body.append(field)
    press('Escape', field)
    expect(ui().layerCutId).toBe('mid')
    field.remove()
    ui().openDialog('shortcuts')
    press('Escape')
    expect(ui().layerCutId).toBe('mid')
    ui().openDialog(null)
    press('Shift+Escape')
    expect(ui().layerCutId).toBe('mid')
  })

  it('does nothing of its own with no cut: Esc is what it was', () => {
    select(['a'])
    press('Escape')
    expect(ui().selection.nodeIds).toEqual([])
    expect(ui().layerCutId).toBeNull()
  })
})

describe('Esc with the keyboard in the layers list', () => {
  let host: HTMLElement
  let root: Root
  let list: HTMLElement

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    tickNone()
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root.render(createElement(LayerList)))
    list = host.querySelector<HTMLElement>('[role="grid"]')!
    // The keyboard arrives in the list (Tab; or the kit gives it back when a row's menu is closed with Esc).
    act(() => list.focus())
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    tickNone()
  })

  it('takes a pinned cut away in ONE press, as the status bar says, and leaves the list with it', () => {
    pinCut('mid')
    expect(document.activeElement).toBe(list)
    const event = press('Escape', list)
    expect(ui().layerCutId).toBeNull()
    expect(document.activeElement).not.toBe(list)
    expect(event.defaultPrevented).toBe(true)
    // nothing more for the key to do
    press('Escape')
    expect(ui().layerCutId).toBeNull()
  })

  it('goes on to Escape\'s own order: a selection first, and the cut is still the last thing it takes away', () => {
    pinCut('mid')
    select(['a'])
    press('Escape', list)
    expect(document.activeElement).not.toBe(list)
    expect(ui().selection.nodeIds).toEqual([])
    expect(ui().layerCutId).toBe('mid')
    press('Escape')
    expect(ui().layerCutId).toBeNull()
  })

  it('unticks all first, as it did: the ticks go, the keyboard stays in the list and the cut stands', () => {
    pinCut('mid')
    setTick('base', true)
    setTick('top', true)
    press('Escape', list)
    expect(useTicks.getState().ids).toEqual([])
    expect(document.activeElement).toBe(list)
    expect(ui().layerCutId).toBe('mid')
    press('Escape', list)
    expect(ui().layerCutId).toBeNull()
    expect(document.activeElement).not.toBe(list)
  })

  it('with no cut only leaves the list, as it always did: the key is not heard by the stage', () => {
    select(['a'])
    ui().setTool('hand')
    const event = press('Escape', list)
    expect(document.activeElement).not.toBe(list)
    expect(event.defaultPrevented).toBe(true)
    expect(ui().tool).toBe('hand')
    expect(ui().selection.nodeIds).toEqual(['a'])
  })

  it('a cut that is only held is not the list\'s to end: the rule is of the pinned one', () => {
    expect(escapeInList(0, false)).toBe('leave')
    expect(escapeInList(0, true)).toBe('leave-and-go-on')
    expect(escapeInList(2, true)).toBe('untick')
    expect(escapeInList(1, false)).toBe('untick')
  })
})

describe('the row menu', () => {
  it('offers the cut under its one name, with the chord on the active row, and pins it there', () => {
    ui().setActiveLayer('mid')
    expect(item('mid', 'cut')?.label).toBe(CUT_TITLE)
    expect(item('mid', 'cut')?.shortcut).toBe('Alt+B')
    item('mid', 'cut')?.onSelect?.()
    expect(ui().layerCutId).toBe('mid')
    // pinned at this row, the same place takes it away
    expect(item('mid', 'cut')?.label).toBe(CUT_OFF_TITLE)
    item('mid', 'cut')?.onSelect?.()
    expect(ui().layerCutId).toBeNull()
  })

  it('pins the cut at a row that is not the active one, without the key, and that row is then the active one', () => {
    ui().setActiveLayer('base')
    expect(item('top', 'cut')?.shortcut).toBeUndefined()
    item('top', 'cut')?.onSelect?.()
    expect(ui().layerCutId).toBe('top')
    expect(ui().activeLayerId).toBe('top')
    item('mid', 'cut')?.onSelect?.()
    expect(ui().layerCutId).toBe('mid')
    expect(ui().activeLayerId).toBe('mid')
  })
})

describe('opening the menu of a row above a pinned cut', () => {
  it('chooses nothing: the row does not become the active one and the pin stays', () => {
    ui().setActiveLayer('mid')
    pinCut('mid')
    activateForMenu('top')
    expect(ui().activeLayerId).toBe('mid')
    expect(ui().layerCutId).toBe('mid')
    // its item pins the cut at that row without the key, as before
    expect(item('top', 'cut')?.label).toBe(CUT_TITLE)
    expect(item('top', 'cut')?.shortcut).toBeUndefined()
  })

  it('its item pins the cut at that row and makes the row the active one: the cut is at the active layer, as after every way of pinning', () => {
    const before = JSON.stringify(doc())
    const past = useDoc.getState().past.length
    ui().setActiveLayer('base')
    pinCut('base')
    activateForMenu('top')
    expect(ui().activeLayerId).toBe('base')
    item('top', 'cut')?.onSelect?.()
    // the pin is where it was asked for (not carried there by the active layer and then taken off by the command)
    expect(ui().layerCutId).toBe('top')
    expect(ui().activeLayerId).toBe('top')
    expect(cutNow()).toMatchObject({ layerId: 'top', held: false, above: [] })
    // so the Layers menu's row is checked, the row's own item reads the other way, and the command again takes it away
    expect(getCommand('layer.cut')?.checked?.()).toBe(true)
    expect(item('top', 'cut')?.label).toBe(CUT_OFF_TITLE)
    press('Alt+B')
    expect(ui().layerCutId).toBeNull()
    expect(ui().activeLayerId).toBe('top')
    // one layer up from a pinned cut, the same: the pin moves for good
    ui().setActiveLayer('base')
    pinCut('base')
    activateForMenu('mid')
    item('mid', 'cut')?.onSelect?.()
    expect(ui().layerCutId).toBe('mid')
    expect(ui().activeLayerId).toBe('mid')
    expect(cutNow()).toMatchObject({ layerId: 'mid', above: ['top'], beneath: 1 })
    // a pin the person set: undo has nothing of it to give back, and the document is what it was
    expect(JSON.stringify(doc())).toBe(before)
    expect(useDoc.getState().past.length).toBe(past)
  })

  it('makes the row the active one everywhere else, as it always did', () => {
    activateForMenu('top')
    expect(ui().activeLayerId).toBe('top')
    // a row at the cut or beneath it
    pinCut('top')
    activateForMenu('base')
    expect(ui().activeLayerId).toBe('base')
    expect(ui().layerCutId).toBe('top')
  })

  it('an item of that menu that works on the layer makes it active, and the cut goes up with it', () => {
    ui().setActiveLayer('base')
    pinCut('base')
    activateForMenu('mid')
    expect(ui().layerCutId).toBe('base')
    item('mid', 'rename')?.onSelect?.()
    expect(ui().activeLayerId).toBe('mid')
    expect(ui().layerCutId).toBe('mid')
  })
})

describe('a press on a layer that is held', () => {
  const pointer = (type: string, x: number, y: number) =>
    new window.MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true }) as unknown as PointerEvent
  const down = (x = 50, y = 50) => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y })
  const send = (type: string, x: number, y: number) => {
    const event = pointer(type, x, y)
    Object.defineProperty(event, 'pointerId', { value: 1 })
    window.dispatchEvent(event)
  }
  /** What is under the pointer when the button is let go: a pin, or nothing. */
  const under = (pin: boolean) => {
    const el = document.createElement('button')
    if (pin) el.setAttribute(PIN_ATTRIBUTE, 'mid')
    document.elementsFromPoint = () => [el]
  }

  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('is a click until 350 ms have passed: nothing is cut, and it was no hold', () => {
    const wasHeld = followLayerPress(down(), 'mid')
    vi.advanceTimersByTime(HOLD_MS - 10)
    expect(ui().layerCutHeldId).toBeNull()
    send('pointerup', 50, 50)
    expect(wasHeld()).toBe(false)
    vi.advanceTimersByTime(1000)
    expect(ui().layerCutHeldId).toBeNull()
    expect(ui().activeLayerId).toBe('base')
  })

  it('held, shows only the layer and those beneath for as long as the button is down, then everything again', () => {
    const before = JSON.stringify(doc())
    let told = 0
    const wasHeld = followLayerPress(down(), 'mid', () => told++)
    vi.advanceTimersByTime(HOLD_MS)
    expect(told).toBe(1)
    expect(heldLayer()).toBe('mid')
    expect(ui().layerCutHeldId).toBe('mid')
    expect(ui().activeLayerId).toBe('mid')
    expect(cutNow()).toMatchObject({ held: true, above: ['top'] })
    under(false)
    send('pointermove', 90, 70)
    send('pointerup', 90, 70)
    expect(wasHeld()).toBe(true)
    expect(ui().layerCutHeldId).toBeNull()
    expect(ui().layerCutId).toBeNull()
    expect(ui().activeLayerId).toBe('mid')
    expect(JSON.stringify(doc())).toBe(before)
  })

  it('let go on the pin, keeps the cut', () => {
    followLayerPress(down(), 'mid')
    vi.advanceTimersByTime(HOLD_MS)
    under(true)
    send('pointerup', 120, 50)
    expect(ui().layerCutHeldId).toBeNull()
    expect(ui().layerCutId).toBe('mid')
  })

  it('a press that moves 4 px first is a drag: it never becomes a hold', () => {
    const wasHeld = followLayerPress(down(50, 50), 'mid')
    send('pointermove', 50, 55)
    vi.advanceTimersByTime(1000)
    expect(ui().layerCutHeldId).toBeNull()
    send('pointerup', 50, 90)
    expect(wasHeld()).toBe(false)
  })

  it('Escape while it is held lets go, and is not heard by anything else', () => {
    pinCut('base')
    followLayerPress(down(), 'mid')
    vi.advanceTimersByTime(HOLD_MS)
    expect(cutNow()).toMatchObject({ layerId: 'mid', held: true, pinnedBelow: 'Base' })
    press('Escape')
    expect(ui().layerCutHeldId).toBeNull()
    // the pinned cut is back, and that press did not take it away
    expect(ui().layerCutId).toBe('base')
  })
})
