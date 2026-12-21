// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { node, press, resetApp, select } from '../../commands/defs/testkit'
import { installHotkeys } from '../../commands/registry'
import { READY_STATES, STATE_MAX_LENGTH } from '../../model/shapeState'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { stateFull } from '../inspector/stateWords'
import { SetStateMenu } from './SetStateMenu'
import { openStateMenu, useStateMenu } from './stateMenuStore'
import { STATE_MENU_KEYS } from './stateMenuWords'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * The menu "Set state…" in a DOM without layout: its rows and what the keys do, on the sample drawing with the
 * state "in review" on its shape m. Where it opens is the running app's (e2e/set-state-menu.spec.ts).
 */

let host: HTMLElement
let root: Root
let stopHotkeys: () => void
/** The rows that were asked into sight, by their words. A browser answers the asking with a promise. */
let broughtIntoSight: (string | null)[]

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  registerAllCommands()
  stopHotkeys = installHotkeys()
  Element.prototype.scrollIntoView = function (this: Element) {
    broughtIntoSight.push(this.querySelector('.k-menu__label')?.textContent ?? null)
    return Promise.resolve()
  }
})
afterAll(() => stopHotkeys())

beforeEach(() => {
  resetApp()
  useDoc.getState().updateNodes(['m'], { state: 'in review' })
  useStateMenu.setState({ menu: null })
  broughtIntoSight = []
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<SetStateMenu />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const openFor = (...ids: string[]): void =>
  act(() => {
    select(ids)
    openStateMenu({ x: 100, y: 100 })
  })
const key = (name: string): void => act(() => void document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: name, code: name, bubbles: true, cancelable: true })))
/** Types into the field that has the keyboard, as a person does: the whole text at once. */
function type(text: string): void {
  const input = document.activeElement as HTMLInputElement
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const menu = (): HTMLElement | null => document.querySelector('.state-menu')
const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.state-menu [role="option"]')]
const texts = (): string[] => rows().map((row) => `${row.querySelector('.k-menu__label')?.textContent}${row.querySelector('.state-menu__tick') ? ' ✓' : ''}`)
const lit = (): string | null | undefined => document.querySelector('.state-menu [aria-selected="true"] .k-menu__label')?.textContent
const steps = () => useDoc.getState().past.length

describe('the menu "Set state…"', () => {
  it('opens with the keyboard in its field and lists "None", the ready states and the states of the drawing; it says its keys', () => {
    openFor('a')
    expect(document.activeElement?.getAttribute('role')).toBe('combobox')
    expect(texts()).toEqual(['None ✓', ...READY_STATES, 'in review'])
    expect(lit()).toBe('planned')
    expect(menu()?.textContent).toContain(STATE_MENU_KEYS)
  })

  it('ticks and lights the state that every selected shape says', () => {
    act(() => useDoc.getState().updateNodes(['a', 'b'], { state: 'Tested' }))
    openFor('a', 'b')
    expect(texts()).toEqual(['None', 'planned', 'built', 'tested ✓', 'open', 'closed', 'in review'])
    expect(lit()).toBe('tested')
  })

  it('sets the lit row by Enter on every selected shape in one step, and closes', () => {
    openFor('a', 'b', 'c')
    const before = steps()
    key('ArrowDown')
    key('Enter')
    expect(['a', 'b', 'c'].map((id) => node(id).state)).toEqual(['built', 'built', 'built'])
    expect(steps()).toBe(before + 1)
    expect(menu()).toBeNull()
    act(() => useDoc.getState().undo())
    expect(['a', 'b', 'c'].map((id) => node(id).state)).toEqual([undefined, undefined, undefined])
  })

  it('walks round by the arrows: down from the last row is "None", which takes the state off', () => {
    openFor('m')
    expect(lit()).toBe('in review')
    key('ArrowDown')
    expect(lit()).toBe('None')
    key('ArrowUp')
    key('ArrowDown')
    key('Enter')
    expect('state' in node('m')).toBe(false)
  })

  it('narrows as a word is typed and sets a word that no row says as it is typed', () => {
    openFor('a', 'b')
    type('view')
    expect(texts()).toEqual(['in review', 'view'])
    expect(lit()).toBe('in review')
    type('Waits for Ada')
    expect(texts()).toEqual(['Waits for Ada'])
    expect(rows()[0].textContent).toContain('new')
    key('Enter')
    expect([node('a').state, node('b').state]).toEqual(['Waits for Ada', 'Waits for Ada'])
  })

  it('keeps the lit row in sight where the list scrolls, and opens and closes with a browser that answers the asking', () => {
    openFor('a')
    key('ArrowDown')
    key('ArrowDown')
    expect(broughtIntoSight).toEqual(['planned', 'built', 'tested'])
    key('Escape')
    expect(menu()).toBeNull()
  })

  it('lights the first row again when the typing changes, after the arrows moved', () => {
    openFor('a')
    key('ArrowDown')
    key('ArrowDown')
    expect(lit()).toBe('tested')
    type('e')
    expect(lit()).toBe('planned')
  })

  it('closes on Escape and files no step', () => {
    const before = useDoc.getState().doc
    openFor('a')
    type('Waits')
    key('Escape')
    expect(menu()).toBeNull()
    expect(useDoc.getState().doc).toBe(before)
  })

  it('closes when nothing is selected any more', () => {
    openFor('a')
    act(() => select([]))
    expect(menu()).toBeNull()
    expect(useStateMenu.getState().menu).toBeNull()
  })

  it('keeps a key pressed in its field from the commands of the app', () => {
    openFor('a')
    const before = useDoc.getState().doc
    const tool = useUI.getState().tool
    for (const chord of ['Delete', 'R', 'Mod+D']) act(() => void press(chord, document.activeElement!))
    expect(useDoc.getState().doc).toBe(before)
    expect(useUI.getState().tool).toBe(tool)
    expect(menu()).not.toBeNull()
  })

  it('says the bound of a state in place of its keys while the field is full, and its keys again after', () => {
    openFor('a')
    type('W'.repeat(STATE_MAX_LENGTH))
    expect(menu()?.textContent).toContain(stateFull(STATE_MAX_LENGTH))
    expect(menu()?.textContent).not.toContain(STATE_MENU_KEYS)
    type('Waits')
    expect(menu()?.textContent).toContain(STATE_MENU_KEYS)
  })
})
