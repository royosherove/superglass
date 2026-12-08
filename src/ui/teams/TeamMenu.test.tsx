// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { press, resetApp, select, toasts } from '../../commands/defs/testkit'
import { installHotkeys } from '../../commands/registry'
import { threeTeams } from '../../factory/teams/testkit'
import { MENU_KEYS, NAME_AT_MOST, RENAME_KEYS } from '../../factory/teams/words'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { teamsNow } from './actions'
import { openTeamMenu, useTeamMenu } from './store'
import { TeamMenu } from './TeamMenu'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * The menu "Set the team…" in a DOM without layout: its rows, what the keys do, the pencil. Where it opens is
 * the running app's (e2e/teams.spec.ts).
 */

let host: HTMLElement
let root: Root

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

beforeEach(() => {
  resetApp(threeTeams().doc)
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
  useUI.getState().setLens('teams')
  useTeamMenu.setState({ menu: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<TeamMenu />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const openFor = (...ids: string[]): void =>
  act(() => {
    select(ids)
    openTeamMenu({ x: 100, y: 100 })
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
const menu = (): HTMLElement | null => document.querySelector('.team-menu')
const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.team-menu [role="option"]')]
const texts = (): string[] => rows().map((row) => `${row.querySelector('.k-menu__label')?.textContent}${row.querySelector('.team-menu__count') ? ` ${row.querySelector('.team-menu__count')?.textContent}` : ''}`)
const lit = (): string | null | undefined => document.querySelector('.team-menu [aria-selected="true"] .k-menu__label')?.textContent
const teamOn = (id: string) => useDoc.getState().doc.nodes[id].factory?.facts?.team
const said = () => teamsNow().list.map((team) => `${team.name} ${team.count}`)

describe('the menu "Set the team…"', () => {
  it('opens with the keyboard in its field and lists the drawing’s teams with their counts, then "No team"; it says its keys', () => {
    openFor('lonely')
    expect(document.activeElement?.getAttribute('role')).toBe('combobox')
    expect(texts()).toEqual(['Platform 4', 'Security 4', 'Operations 2', 'No team'])
    expect(lit()).toBe('Platform')
    expect(menu()?.textContent).toContain(MENU_KEYS)
  })

  it('ticks the team every selected shape carries itself', () => {
    openFor('intake', 'holder')
    expect(rows().map((row) => row.querySelector('.team-menu__tick') !== null)).toEqual([true, false, false, false])
  })

  it('walks by the arrows and gives the lit team by Enter, in one step', () => {
    openFor('lonely')
    key('ArrowDown')
    expect(lit()).toBe('Security')
    key('ArrowUp')
    key('ArrowUp')
    expect(lit()).toBe('No team')
    key('ArrowDown')
    key('ArrowDown')
    key('Enter')
    expect(teamOn('lonely')).toBe('Security')
    expect(menu()).toBeNull()
    expect(toasts()).toEqual(['1 shape is of Security now. Ctrl+Z takes it back.'])
  })

  it('narrows as a name is typed and makes a new team of a name the drawing has not', () => {
    openFor('lonely', 'deploy')
    type('Data')
    expect(texts()).toEqual(['New team “Data”'])
    key('Enter')
    expect([teamOn('lonely'), teamOn('deploy')]).toEqual(['Data', 'Data'])
    expect(said()).toContain('Data 2')
  })

  it('says the bound of a name in place of its keys while the field is full, and its keys again after', () => {
    openFor('lonely')
    type('A name of a team that fills the field up')
    expect(menu()?.textContent).toContain(NAME_AT_MOST)
    expect(menu()?.textContent).not.toContain(MENU_KEYS)
    type('Ops')
    expect(menu()?.textContent).toContain(MENU_KEYS)
    expect(menu()?.textContent).not.toContain(NAME_AT_MOST)
  })

  it('gives a team that is there in the drawing’s spelling, however it is typed', () => {
    openFor('lonely')
    type('platform')
    expect(texts()).toEqual(['Platform 4'])
    key('Enter')
    expect(teamOn('lonely')).toBe('Platform')
  })

  it('takes the team away by its last row', () => {
    openFor('intake')
    key('ArrowUp')
    key('Enter')
    expect(teamOn('intake')).toBeUndefined()
  })

  it('closes on Escape and changes nothing', () => {
    const before = useDoc.getState().doc
    openFor('lonely')
    type('Data')
    key('Escape')
    expect(menu()).toBeNull()
    expect(useDoc.getState().doc).toBe(before)
    expect(toasts()).toEqual([])
  })

  it('closes when nothing is selected any more', () => {
    openFor('lonely')
    act(() => select([]))
    expect(menu()).toBeNull()
    expect(useTeamMenu.getState().menu).toBeNull()
  })
})

describe('the open menu owns the keyboard', () => {
  let uninstall = () => {}
  beforeAll(() => {
    registerAllCommands()
    uninstall = installHotkeys(window)
  })
  afterAll(() => uninstall())

  it.each(['Shift+S', 'L', 'C', 'Mod+A'])('%s, pressed with the focus on a pencil, changes nothing of the document, the selection or the tool', (chord) => {
    openFor('lonely')
    act(() => rows()[0].querySelector<HTMLElement>('.team-menu__pencil')?.focus())
    const doc = useDoc.getState().doc
    const ui = useUI.getState()
    act(() => void press(chord, document.activeElement ?? undefined))
    expect(useDoc.getState().doc).toBe(doc)
    expect(useUI.getState()).toBe(ui)
    expect(menu()).not.toBeNull()
  })

  it('keeps a chord of the app’s from the browser too', () => {
    openFor('lonely')
    act(() => rows()[0].querySelector<HTMLElement>('.team-menu__pencil')?.focus())
    expect(press('Mod+A', document.activeElement ?? undefined).defaultPrevented).toBe(true)
  })
})

describe('the pencil of a team’s row', () => {
  it('is the lit row’s stop of Tab, named by what it does, and left by the arrow Left', () => {
    openFor('lonely')
    const pencil = rows()[0].querySelector<HTMLElement>('.team-menu__pencil')
    expect(pencil?.tabIndex).toBe(0)
    act(() => pencil?.focus())
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Rename Platform')
    key('ArrowLeft')
    expect(document.activeElement?.getAttribute('role')).toBe('combobox')
  })

  it('opens at the arrow Right, as the menu’s keys say: the lit row is a field with the team’s name, and the name typed, then Enter, renames it', () => {
    openFor('lonely')
    key('ArrowRight')
    expect(document.activeElement?.tagName).toBe('INPUT')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Rename Platform')
    expect((document.activeElement as HTMLInputElement).value).toBe('Platform')
    type('Platform team')
    key('Enter')
    expect(said()).toEqual(['Platform team 4', 'Security 4', 'Operations 2'])
    expect(document.activeElement?.getAttribute('role')).toBe('combobox')
  })

  it('makes the row a field: Enter writes the new name on every shape and zone, and the menu stays', () => {
    openFor('lonely')
    key('ArrowDown')
    key('ArrowDown')
    key('ArrowRight')
    expect((document.activeElement as HTMLInputElement).value).toBe('Operations')
    expect(menu()?.textContent).toContain(RENAME_KEYS)
    type('A name of a team that fills the field up')
    expect(menu()?.textContent).toContain(NAME_AT_MOST)
    type('Run')
    key('Enter')
    expect(useDoc.getState().doc.nodes.ops.factory?.facts?.team).toBe('Run')
    expect(texts()).toEqual(['Platform 4', 'Security 4', 'Run 2', 'No team'])
    expect(document.activeElement?.getAttribute('role')).toBe('combobox')
    expect(toasts()).toEqual(['Operations is called Run now: 2 shapes. Ctrl+Z takes it back.'])
  })

  it('joins two teams when the new name is another team’s, in ONE step of Undo', () => {
    const before = useDoc.getState().doc
    openFor('lonely')
    act(() => rows()[2].querySelector<HTMLElement>('.team-menu__pencil')?.click())
    type('security')
    key('Enter')
    expect(said()).toEqual(['Platform 4', 'Security 6'])
    act(() => useDoc.getState().undo())
    expect(useDoc.getState().doc).toEqual(before)
  })

  it('gives the row back on Escape, and the menu stays open', () => {
    openFor('lonely')
    act(() => rows()[0].querySelector<HTMLElement>('.team-menu__pencil')?.click())
    type('Core')
    key('Escape')
    expect(menu()).not.toBeNull()
    expect(texts()).toEqual(['Platform 4', 'Security 4', 'Operations 2', 'No team'])
    expect(document.activeElement?.getAttribute('role')).toBe('combobox')
  })
})
