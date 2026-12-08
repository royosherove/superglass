// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { connectorsFrom, doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { runWithName } from '../../commands/palette/typedName'
import { runCommand } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import { ConnectToDialog } from './ConnectToDialog'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** The dialog as the app mounts it: its body comes when the command first runs, and nothing typed meanwhile is lost. */

let host: HTMLDivElement
let root: Root

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
  registerAllCommands()
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  resetApp()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ConnectToDialog />))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
})

const search = () => document.querySelector<HTMLInputElement>('[data-connect-to-search]')
const names = () => [...document.querySelectorAll('[data-connect-to] .pick__name')].map((name) => name.textContent)
/** Presses a key on the page; answers whether the key was taken (its letter is then typed nowhere else). */
function typeKey(key: string): boolean {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  act(() => void window.dispatchEvent(event))
  return event.defaultPrevented
}

let openings = 0
/**
 * Mounts the dialog as a session's first opening finds it, its body not fetched yet, and asks for it: with Store
 * in hand by "Connect this shape to…", unless another command and selection are named. React keeps a fetched
 * body for good, so each such test takes the mount's module afresh (by a query of its own; what the module
 * imports is what this file has). `named`: with that name typed after the command's words in the list of commands.
 */
async function firstOpening(command = 'insert.connectTo', selected = ['c'], named?: string): Promise<void> {
  const fresh = (await import(/* @vite-ignore */ `./ConnectToDialog?opening=${++openings}`)) as typeof import('./ConnectToDialog')
  act(() => root.render(<fresh.ConnectToDialog />))
  select(selected)
  act(() => void (named === undefined ? runCommand(command) : runWithName(command, named)))
}

/** Lets the body arrive. */
async function bodyComes(): Promise<void> {
  await act(async () => {
    await import('./ConnectToBody')
    await new Promise((done) => setTimeout(done, 0))
  })
}

describe('the dialog of "Connect this shape to…" as the app mounts it', () => {
  it('is not on the page until the command runs', () => {
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('begins its search with what was typed while its body was on its way', async () => {
    select(['c'])
    act(() => void runCommand('insert.connectTo'))
    // Each letter is taken where it is kept, so that the field which arrives does not get it a second time.
    expect(['c', 'l', 'x', 'Backspace', 'i'].map(typeKey)).toEqual([true, true, true, true, true])
    expect(typeKey('ArrowDown')).toBe(false)
    await bodyComes()
    expect(search()?.value).toBe('cli')
    expect(names()).toEqual(['Client'])
    expect(document.activeElement).toBe(search())
  })

  it('presses the Enter typed while its body was on its way: the connector is drawn, and what was typed after it is not searched for', async () => {
    await firstOpening()
    expect(['c', 'l', 'i', 'Enter', 'x'].map(typeKey)).toEqual([true, true, true, true, true])
    await bodyComes()
    expect(ui().dialog).toBeNull()
    expect(search()).toBeNull()
    expect(connectorsFrom('c', 'a')).toHaveLength(1)
    expect(toasts().at(-1)).toMatch(/^Store now leads to Client\./)
  })

  it('takes an Enter that follows no letters for no answer: the dialog comes, and nothing is connected', async () => {
    await firstOpening()
    expect(['x', 'Backspace', 'Enter'].map(typeKey)).toEqual([true, true, true])
    await bodyComes()
    expect(ui().dialog).toBe('connectTo')
    expect(names()).toEqual(['Cache', 'Client', 'Route'])
    expect(connectorsFrom('c', 'm')).toHaveLength(0)
  })

  it('is the dialog of "Select a shape by its name…" too: a name and Enter typed while its body is on its way take the shape in hand', async () => {
    await firstOpening('select.byName', [])
    expect(['s', 't', 'o', 'Enter'].map(typeKey)).toEqual([true, true, true, true])
    await bodyComes()
    expect(ui().dialog).toBeNull()
    expect(ui().selection.nodeIds).toEqual(['c'])
  })

  it('closes on Esc while its body is on its way, with nothing changed', async () => {
    await firstOpening()
    expect(typeKey('Escape')).toBe(true)
    expect(ui().dialog).toBeNull()
    await bodyComes()
    expect(search()).toBeNull()
    expect(ui().selection.nodeIds).toEqual(['c'])
  })

  it('starts afresh at every opening', async () => {
    select(['c'])
    act(() => void runCommand('insert.connectTo'))
    typeKey('c')
    await bodyComes()
    act(() => useUI.getState().openDialog(null))
    act(() => void runCommand('insert.connectTo'))
    await bodyComes()
    expect(search()?.value).toBe('')
    expect(names()).toEqual(['Cache', 'Client', 'Route'])
  })

  it('begins its search with the name typed after its words in the list of commands: the shape that was named is the one listed, and Enter joins to it and to nothing else', async () => {
    select(['c'])
    const connectors = Object.keys(doc().edges).length
    act(() => runWithName('insert.connectTo', 'client'))
    await bodyComes()
    expect(search()?.value).toBe('client')
    expect(names()).toEqual(['Client'])
    act(() => void search()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    expect(ui().dialog).toBeNull()
    expect(connectorsFrom('c', 'a')).toHaveLength(1)
    expect(Object.keys(doc().edges)).toHaveLength(connectors + 1)
    expect(toasts().at(-1)).toMatch(/^Store now leads to Client\./)
  })

  it('presses an Enter that came at once after that name, while its body was on its way, on the shape that was named', async () => {
    await firstOpening('insert.connectTo', ['c'], 'client')
    expect(typeKey('Enter')).toBe(true)
    await bodyComes()
    expect(ui().dialog).toBeNull()
    expect(connectorsFrom('c', 'a')).toHaveLength(1)
  })

  it('takes the name for “Select a shape by its name…” too, and begins empty when it is opened again', async () => {
    act(() => runWithName('select.byName', 'sto'))
    await bodyComes()
    expect(search()?.value).toBe('sto')
    act(() => useUI.getState().openDialog(null))
    act(() => void runCommand('select.byName'))
    await bodyComes()
    expect(search()?.value).toBe('')
  })
})
