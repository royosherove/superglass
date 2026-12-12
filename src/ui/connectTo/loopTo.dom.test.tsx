// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { ADD_HOME_LOOP, addHomeLoopBetween } from '../../commands/defs/homeLoop'
import { doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { runCommand } from '../../commands/registry'
import { createNode } from '../../model/defaults'
import { homeLoopsOf } from '../../model/homeLoop'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { asked } from './asks'
import { ConnectToDialog } from './ConnectToDialog'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** The dialog that finds a shape, asked which shape a loop goes to from the one in hand ("Add a loop" with one shape selected). */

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

const loops = () => homeLoopsOf(doc()).map(({ home, end }) => `${home}>${end}`)
const steps = () => useDoc.getState().past.length
const search = () => document.querySelector<HTMLInputElement>('[data-connect-to-search]')
const rows = () => [...document.querySelectorAll('[data-connect-to] [data-pick]')].map((row) => row.textContent)
/** Types a name into the search field. */
function type(text: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(search(), text)
    search()!.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
/** Presses a key in the search field. */
function key(k: string): void {
  act(() => void search()!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })))
}

/** Opens the list from Client by the command and lets its body arrive. */
async function listFromClient(): Promise<void> {
  select(['a'])
  act(() => void runCommand(ADD_HOME_LOOP))
  await act(async () => {
    await import('./ConnectToBody')
    await new Promise((done) => setTimeout(done, 0))
  })
}

describe('the list of shapes that "Add a loop" opens from one shape', () => {
  it('the list for a loop holds every other shape; one that a loop already runs to from here cannot be chosen and says why', async () => {
    addHomeLoopBetween('a', 'c')
    useDoc.getState().addNode(createNode({ id: 'z', layerId: 'base', kind: 'zone', x: 0, z: 240, label: 'Edge' }))
    await listFromClient()
    expect(document.querySelector('.connect-to__title')?.textContent).toBe('Add a loop from Client to…')
    expect(search()?.placeholder).toBe('Type the name of the shape the loop goes to')
    expect(document.querySelector('.connect-to__keys')?.textContent).toContain('Add')
    const what = asked('loopTo', doc(), doc().nodes.a)!
    expect(what.listing.index.items.map((item) => item.id).sort()).toEqual(['b', 'c', 'm', 'z'])
    expect([...what.listing.barred].map(([id, barred]) => [id, barred.row]).sort()).toEqual([
      ['c', 'Has a loop from here already'],
      ['z', 'A zone cannot have a loop'],
    ])
    expect(rows().find((row) => row?.startsWith('Store'))).toContain('Has a loop from here already')
    expect(rows().find((row) => row?.startsWith('Edge'))).toContain('A zone cannot have a loop')
    // The very name of a taken end chooses nothing, and the line under the field says why.
    type('store')
    key('Enter')
    expect(document.querySelector('.connect-to__says')?.textContent).toBe('Client already has a loop to Store, so Enter adds nothing. Type another name.')
    expect(ui().dialog).toBe('loopTo')
    expect(loops()).toEqual(['a>c'])
  })

  it('choosing a shape lays one loop from the shape in hand to it', async () => {
    await listFromClient()
    const before = steps()
    type('rou')
    key('Enter')
    expect(ui().dialog).toBeNull()
    expect(loops()).toEqual(['a>b'])
    expect(steps()).toBe(before + 1)
    expect(ui().pickedHomeLoopId).toBe(homeLoopsOf(doc())[0].id)
    expect(ui().selection.nodeIds).toEqual([])
    expect(toasts()).toEqual([])
  })

  it('Escape makes nothing and keeps the selection', async () => {
    await listFromClient()
    const before = steps()
    key('Escape')
    expect(ui().dialog).toBeNull()
    expect(loops()).toEqual([])
    expect(steps()).toBe(before)
    expect(ui().selection.nodeIds).toEqual(['a'])
    expect(ui().pickedHomeLoopId).toBeNull()
  })
})
