// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { allCommands, getCommand, isFunctionKey, keyWord, liveChord, registerCommands } from '../../commands/registry'
import { ADD_A_LAYER_ABOVE, HIDE, LAYER, LAYER_IN_HAND_SAYS, LAYER_LIST, LAYER_NOT_SHOWN, LAYER_SHOWN_ALONE, layerListKeys, LOCK, lockSays, SHOW, shapesOn, UNLOCK } from '../../factory/words/leanLines'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { ariaKeyShortcut } from '../kit'
import { onSameFloorAs } from '../layers/layerMath'
import { toggleSolo } from '../layers/layerOps'
import { eyeLabel } from '../layers/tagMenu'
import { BRING_BACK } from '../layersHidden/words'
import { LayerList } from './LayerList'

/*
 * The layer's button of the simple UI's (UI-v2's) foot line and the list of layers it opens, in a page without
 * layout. The stores and the registry are the app's own; the document is the tests' sample: "Base" in hand
 * with three shapes, "Mid" over it with one, "Top" over that with none.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ADD_ABOVE = 'layer.addAbove'
const RENAME = 'layer.rename'
let page: { host: HTMLDivElement; root: Root }
const button = () => page.host.querySelector<HTMLButtonElement>('[data-testid="lean-layer"]')!
const nameOnButton = () => button().querySelector('.lean-foot__layer-name')?.textContent
const list = () => document.querySelector<HTMLElement>('.lean-layers')
const names = () => [...(list()?.querySelectorAll<HTMLButtonElement>('.lean-layers__name') ?? [])]
const floors = () => [...(list()?.querySelectorAll('.lean-layers__row') ?? [])].map((row) => row.querySelector('.lean-layers__floor')?.textContent ?? null)
const said = () => [...(list()?.querySelectorAll('.lean-layers__says') ?? [])].map((words) => words.textContent)
/** A row's two small buttons, by the row's place in the list (the top layer is the first row): its eye in words, then its lock. */
const eye = (row: number) => list()!.querySelectorAll<HTMLButtonElement>('.lean-layers__eye')[row]
const lock = (row: number) => list()!.querySelectorAll<HTMLButtonElement>('.lean-layers__lock')[row]
const layer = (id: string) => useDoc.getState().doc.layers.find((one) => one.id === id)!
const eyesOpen = () => useDoc.getState().doc.layers.map((one) => one.visible)
const lastRows = () => [...(list()?.querySelectorAll<HTMLButtonElement>('.lean-layers__last button') ?? [])]
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const key = (name: string) => act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
const inHand = () => useUI.getState().activeLayerId
const draw = () => act(() => page.root.render(<LayerList />))

beforeEach(() => {
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null })
  page = placeInPage()
})

afterEach(() => {
  vi.restoreAllMocks()
  takeOutOfPage(page)
})

describe('the layer’s button of the foot line', () => {
  it('says “Layer:” and the house’s label of the layer in hand after a dot of its colour, and follows the layer in hand; at a rest it says the name whole and that new shapes are added to this layer; a long name stands in two parts, of which the line’s short forms take the second; a press opens the list under its name, a second closes it; and the button registers no command', () => {
    const commands = allCommands().length
    draw()
    const read = () => [button().querySelector('.lean-foot__layer-word')?.textContent, nameOnButton(), button().getAttribute('aria-label'), button().title]
    expect(read()).toEqual([LAYER, 'Base', `${LAYER} Base`, `${LAYER} Base. ${LAYER_IN_HAND_SAYS}`])
    expect(button().querySelector<HTMLElement>('.chrome-status__chip')?.style.background).toBeTruthy()
    act(() => useDoc.getState().updateLayer('base', { visible: false }))
    expect(nameOnButton()).toBe('Base (hidden)')
    act(() => useUI.getState().setActiveLayer('mid'))
    expect(nameOnButton()).toBe('Mid')
    act(() => useDoc.getState().updateLayer('mid', { name: 'Delivery', locked: true }))
    expect(read()).toEqual([LAYER, 'Delivery (locked)', `${LAYER} Delivery (locked)`, `${LAYER} Delivery (locked). ${LAYER_IN_HAND_SAYS}`])
    expect([button().querySelector('.lean-foot__layer-head[data-cut]')?.textContent, button().querySelector('.lean-foot__layer-rest')?.textContent]).toEqual(['Delive', 'ry'])
    expect([list(), button().getAttribute('aria-expanded')]).toEqual([null, 'false'])
    press(button())
    expect([list()?.getAttribute('aria-label'), button().getAttribute('aria-expanded')]).toEqual([LAYER_LIST, 'true'])
    press(button())
    expect(list()).toBeNull()
    expect(allCommands().length).toBe(commands)
  })
})

describe('the list of layers', () => {
  it('holds every layer, the top one first, each by its name and the count of its shapes in words, the one in hand ticked; a layer that an agent set aside or that stands above a pinned cut says “(not shown)”; a press on a name makes that layer the one in hand and closes the list, and the button reads its name', () => {
    const shapes = (id: string) => shapesOn(Object.values(useDoc.getState().doc.nodes).filter((node) => node.layerId === id).length)
    draw()
    press(button())
    expect(names().map((name) => name.textContent)).toEqual(['Top', 'Mid', 'Base'])
    expect(said()).toEqual([shapes('top'), shapes('mid'), shapes('base')])
    expect(names().map((name) => [name.getAttribute('aria-current'), name.querySelector('.lean-layers__tick svg') !== null])).toEqual([[null, false], [null, false], ['true', true]])
    act(() => useUI.setState({ asideLayerIds: ['top'] }))
    expect(said()[0]).toBe(`${shapes('top')} ${LAYER_NOT_SHOWN}`)
    act(() => useUI.setState({ asideLayerIds: [], layerCutId: 'base' }))
    expect(said()).toEqual([`${shapes('top')} ${LAYER_NOT_SHOWN}`, `${shapes('mid')} ${LAYER_NOT_SHOWN}`, shapes('base')])
    press(names()[1])
    expect([inHand(), list(), nameOnButton()]).toEqual(['mid', null, 'Mid'])
  })

  it('says no word of a floor where no layer stands beside another; where “Mid” is split, the row of the layer beside it says once that it is on the same floor as “Mid”, 0 other rows say so, and every row keeps its name and its count whole', () => {
    draw()
    press(button())
    expect(floors()).toEqual([null, null, null])
    const before = { names: names().map((name) => name.textContent), said: said() }
    let beside = ''
    act(() => void (beside = useDoc.getState().splitLayer('mid', [])!))
    const name = layer(beside).name
    expect(floors()).toEqual([null, onSameFloorAs('Mid'), null, null])
    expect(list()!.textContent!.split(onSameFloorAs('Mid')).length - 1).toBe(1)
    expect(names().map((one) => one.textContent)).toEqual([before.names[0], name, ...before.names.slice(1)])
    expect(said()).toEqual([before.said[0], shapesOn(0), ...before.said.slice(1)])
  })

  it('ends with “Add a layer above”, which runs the house’s command “Add layer above”: one layer more, above the one in hand and now in hand; the list closes and the button reads the new layer’s name; the row prints the command’s key and says its title at a rest', () => {
    draw()
    press(button())
    const add = lastRows()[0]
    expect([add.querySelector('.k-btn__label')?.textContent, add.getAttribute('data-command'), add.getAttribute('aria-keyshortcuts')]).toEqual([ADD_A_LAYER_ABOVE, ADD_ABOVE, ariaKeyShortcut(liveChord(ADD_ABOVE)!)])
    press(add)
    const { layers } = useDoc.getState().doc
    expect([layers.length, layers.findIndex((layer) => layer.id === inHand()), list()]).toEqual([4, 1, null])
    expect(nameOnButton()).toBe(layers[1].name)
  })

  it('ends with “Rename layer”, the house’s command under the registry’s own title: the row prints Shift+Enter and not the function key that runs the command too; its press runs the command and closes the list; and it is grey while the command cannot run', () => {
    const rename = getCommand(RENAME)!
    const ran: string[] = []
    expect([rename.keys?.some(isFunctionKey), liveChord(RENAME)]).toEqual([true, 'Shift+Enter'])
    registerCommands([{ ...rename, run: () => void ran.push(RENAME) }])
    draw()
    press(button())
    const row = () => lastRows()[1]
    expect([row().querySelector('.k-btn__label')?.textContent, row().getAttribute('data-command'), row().getAttribute('aria-keyshortcuts'), row().disabled]).toEqual([rename.title, RENAME, ariaKeyShortcut('Shift+Enter'), false])
    press(row())
    expect([ran, list()]).toEqual([[RENAME], null])
    act(() => registerCommands([{ ...rename, enabled: () => false }]))
    press(button())
    expect(row().disabled).toBe(true)
  })

  it('opens with the keyboard on the name of the layer in hand, so that Return there changes nothing; Up and Down step from name to name and stop at the first and the last, and from a row under the names Up goes back to the last name; while the list has the keyboard the status line says what its keys do; Esc closes the list and leaves the layer in hand as it was: the keyboard goes back to the button where it was on the button as the list opened, and to no control after a press of the pointer', () => {
    draw()
    press(button())
    const at = () => names().indexOf(document.activeElement as HTMLButtonElement)
    expect(at()).toBe(2)
    expect(document.activeElement?.closest('[data-status-hint]')?.getAttribute('data-status-hint')).toBe(layerListKeys(keyWord('Enter')))
    const walked: number[] = []
    for (const arrow of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown']) {
      key(arrow)
      walked.push(at())
    }
    expect(walked).toEqual([1, 0, 0, 1, 2, 2])
    // From a row under the names Up goes back to the last name, and Down stays: neither key reaches the stage.
    act(() => lastRows()[0].focus())
    const down = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    act(() => void lastRows()[0].dispatchEvent(down))
    expect([down.defaultPrevented, document.activeElement]).toEqual([true, lastRows()[0]])
    key('ArrowUp')
    expect(at()).toBe(2)
    key('Escape')
    expect([list(), inHand(), document.activeElement]).toEqual([null, 'base', document.body])
    act(() => button().focus())
    press(button())
    key('Escape')
    expect([list(), document.activeElement]).toEqual([null, button()])
  })

  it('reads [Bring back] on the row of a layer that is hidden here: a press brings that layer back alone and leaves its eye in the drawing as it is, and the list stays open; a closed eye is [Show] all the same', () => {
    draw()
    press(button())
    act(() => useUI.getState().setLayersAside(['mid', 'top']))
    expect([0, 1, 2].map((row) => eye(row).textContent)).toEqual([BRING_BACK, BRING_BACK, HIDE])
    expect(said()[0]).toMatch(new RegExp(`${LAYER_NOT_SHOWN.replace(/[()]/g, '\\$&')}$`))
    const before = useDoc.getState().doc
    press(eye(0))
    expect([useUI.getState().asideLayerIds, eye(0).textContent, eye(1).textContent, list() !== null]).toEqual([['mid'], HIDE, BRING_BACK, true])
    expect(useDoc.getState().doc).toBe(before)
    act(() => useDoc.getState().updateLayer('mid', { visible: false }))
    expect(eye(1).textContent).toBe(SHOW)
  })

  it('gives every row [Hide] and [Lock] in words; [Hide] on a row that is not the layer in hand hides that layer and no other: the row then reads “(hidden)” and [Show], the list stays open and the layer in hand is what it was; [Show] shows it again; at a rest each says the name tag’s own words', () => {
    draw()
    press(button())
    expect([0, 1, 2].map((row) => [eye(row).textContent, lock(row).textContent])).toEqual([[HIDE, LOCK], [HIDE, LOCK], [HIDE, LOCK]])
    const tip = eyeLabel(layer('top'), false)
    press(eye(0))
    expect([eyesOpen(), said()[0], eye(0).textContent, inHand(), list() !== null]).toEqual([[true, true, false], expect.stringMatching(/ \(hidden\)$/), SHOW, 'base', true])
    expect([tip, eyeLabel(layer('top'), false)]).toEqual(['Hide the layer Top', 'Show the layer Top'])
    press(eye(0))
    expect([eyesOpen(), eye(0).textContent]).toEqual([[true, true, true], HIDE])
  })

  it('hands the work on where [Hide] is pressed on the layer in hand, as the layer’s name tag does: the layer is hidden, the layer beneath is in hand, or the one above where none is beneath, the app says “Now on layer …”, and the button and the tick follow', () => {
    act(() => useUI.getState().setActiveLayer('mid'))
    draw()
    press(button())
    const told = () => useUI.getState().toasts.map((one) => one.message)
    press(eye(1))
    expect([eyesOpen(), inHand(), nameOnButton(), names().map((name) => name.getAttribute('aria-current'))]).toEqual([[true, false, true], 'base', 'Base', [null, null, 'true']])
    expect(told()).toContain('Now on layer “Base”.')
    // None is beneath the lowest layer: the work goes to the nearest layer above that is on the stage.
    press(eye(2))
    expect([eyesOpen(), inHand(), nameOnButton()]).toEqual([[false, false, true], 'top', 'Top'])
    expect(told()).toContain('Now on layer “Top”.')
  })

  it('says “(shown alone)” on the row of a layer that is shown alone; its first button then reads the layers pane’s own words, and its press brings the other layers back', () => {
    act(() => toggleSolo('mid'))
    expect(eyesOpen()).toEqual([false, true, false])
    draw()
    press(button())
    expect([said()[1], eye(1).textContent]).toEqual([expect.stringContaining(LAYER_SHOWN_ALONE), eyeLabel(layer('mid'), true)])
    expect(eye(1).textContent).not.toMatch(new RegExp(`^(${HIDE}|${SHOW})$`))
    press(eye(1))
    expect([eyesOpen(), said()[1], eye(1).textContent]).toEqual([[true, true, true], expect.not.stringContaining(LAYER_SHOWN_ALONE), HIDE])
  })

  it('locks and unlocks a layer by its row’s second button: the row reads “(locked)” and [Unlock]; what was selected on the layer is let go; at a rest the button says which layer it locks', () => {
    act(() => useUI.getState().select({ nodeIds: ['m'], edgeIds: [] }))
    draw()
    press(button())
    press(lock(1))
    expect([layer('mid').locked, said()[1], lock(1).textContent, useUI.getState().selection.nodeIds, list() !== null]).toEqual([true, expect.stringMatching(/ \(locked\)$/), UNLOCK, [], true])
    press(lock(1))
    expect([layer('mid').locked, lock(1).textContent]).toEqual([false, LOCK])
    expect([lockSays('Mid', false), lockSays('Mid', true)]).toEqual(['Lock the layer Mid', 'Unlock the layer Mid'])
  })
})
