// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { forgetCommandMeta, splitDefs } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { CLEAR_ALL_TITLE } from '../../runDebug/words'
import { useDoc } from '../../store/docStore'
import { breakpointsNow, useRunDebug } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { breakpointCommands } from '../../ui/breakpoints/commands'
import { BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT } from '../../ui/breakpoints/ids'
import type { MenuItem } from '../../ui/kit'
import { buildContextMenu } from './contextMenu'
import { everyWord, rowNamed } from './menuTestkit'

/**
 * A breakpoint in the stage's right-click menus (a right click on an item sets a
 * breakpoint, clears it, or clears all breakpoints): the real commands of src/ui/breakpoints, and no other, on
 * a drawing of two shapes and a connector.
 */

const doc = () => useDoc.getState().doc
const ui = () => useUI.getState()
const AT = { x: 400, y: 300 }
const IDS = [BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT]

let a = ''
let b = ''
let edge = ''

/** The menu of a right click on shapes or on the canvas: what is right-clicked is selected first, as the stage does. */
function shapeMenu(...ids: string[]): MenuItem[] {
  ui().select({ nodeIds: ids })
  return buildContextMenu({ type: 'node', id: ids[0] }, AT)
}
function canvasMenu(): MenuItem[] {
  ui().clearSelection()
  return buildContextMenu({ type: 'empty' }, AT)
}

beforeEach(() => {
  useDoc.getState().newDocument('Test')
  const layer = doc().layers[0].id
  a = useDoc.getState().addNode({ layerId: layer, x: 0, z: 0 })
  b = useDoc.getState().addNode({ layerId: layer, x: 300, z: 0 })
  edge = useDoc.getState().addEdge({ source: a, target: b })!
  useUI.setState({ appMode: 'factory', factoryView: 'story', selection: { nodeIds: [], edgeIds: [] }, presenting: false })
  useRunDebug.setState({ kept: [], stopped: null, byStop: null })
  registerCommands(splitDefs(breakpointCommands()))
})

afterEach(() => {
  unregisterCommands(IDS)
  forgetCommandMeta(IDS)
})

describe('a right click on a shape', () => {
  it('has “Set a breakpoint” with Alt+P on it, the key a Mac reaches without fn (F9 sets one too), and no “Clear all” while none stands', () => {
    const menu = shapeMenu(a)
    expect(rowNamed(menu, 'Set a breakpoint')).toMatchObject({ id: BREAKPOINT, shortcut: 'Alt+P', disabled: false })
    expect(everyWord(menu)).not.toContain(CLEAR_ALL_TITLE)
  })

  it('sets the breakpoint when the row is chosen; the row then says “Clear the breakpoint”, with “Clear all breakpoints” under it', () => {
    rowNamed(shapeMenu(a), 'Set a breakpoint')?.onSelect?.()
    expect([...breakpointsNow(doc())]).toEqual([a])
    const menu = shapeMenu(a)
    const names = everyWord(menu)
    expect(names).not.toContain('Set a breakpoint')
    expect(names.indexOf(CLEAR_ALL_TITLE)).toBe(names.indexOf('Clear the breakpoint') + 1)
    rowNamed(menu, 'Clear the breakpoint')?.onSelect?.()
    expect([...breakpointsNow(doc())]).toEqual([])
  })

  it('says how many where several are selected', () => {
    expect(everyWord(shapeMenu(a, b))).toContain('Set a breakpoint on 2 shapes')
  })

  it('offers “Clear all breakpoints” on any shape while one stands anywhere, and that row clears them', () => {
    rowNamed(shapeMenu(a), 'Set a breakpoint')?.onSelect?.()
    const menu = shapeMenu(b)
    expect(everyWord(menu)).toContain('Set a breakpoint')
    rowNamed(menu, CLEAR_ALL_TITLE)?.onSelect?.()
    expect([...breakpointsNow(doc())]).toEqual([])
  })
})

describe('a right click on the canvas', () => {
  it('has no row of a breakpoint while none stands', () => {
    expect(everyWord(canvasMenu()).some((name) => /breakpoint/i.test(name))).toBe(false)
  })

  it('has “Clear all breakpoints” just before “Select all” while one stands, with its key, and no other row of a breakpoint', () => {
    rowNamed(shapeMenu(a), 'Set a breakpoint')?.onSelect?.()
    const menu = canvasMenu()
    const names = everyWord(menu)
    expect(names.indexOf(CLEAR_ALL_TITLE)).toBe(names.indexOf('Select all') - 1)
    expect(rowNamed(menu, CLEAR_ALL_TITLE)?.shortcut).toBe('Alt+Shift+P')
    expect(names.filter((name) => /breakpoint/i.test(name))).toEqual([CLEAR_ALL_TITLE])
  })
})

describe('where a breakpoint has no row', () => {
  it('a connector’s menu has none', () => {
    rowNamed(shapeMenu(a), 'Set a breakpoint')?.onSelect?.()
    ui().select({ edgeIds: [edge] })
    expect(everyWord(buildContextMenu({ type: 'edge', id: edge }, AT)).some((name) => /breakpoint/i.test(name))).toBe(false)
  })

  it('Basic’s menus have them too: a shape’s menu sets and clears one, and the canvas’s clears them all while one stands', () => {
    ui().setAppMode('basic')
    expect(everyWord(canvasMenu()).some((name) => /breakpoint/i.test(name))).toBe(false)
    expect(rowNamed(shapeMenu(a), 'Set a breakpoint')).toMatchObject({ id: BREAKPOINT, shortcut: 'Alt+P', disabled: false })
    rowNamed(shapeMenu(a), 'Set a breakpoint')?.onSelect?.()
    expect([...breakpointsNow(doc())]).toEqual([a])
    expect(everyWord(shapeMenu(a))).toEqual(expect.arrayContaining(['Clear the breakpoint', CLEAR_ALL_TITLE]))
    expect(everyWord(canvasMenu()).filter((name) => /breakpoint/i.test(name))).toEqual([CLEAR_ALL_TITLE])
  })
})
