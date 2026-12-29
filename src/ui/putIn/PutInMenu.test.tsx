// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select, toasts } from '../../commands/defs/testkit'
import { drawnAsFile, showLaterNames, wearNames } from '../../commands/phaseShownTestkit'
import { runCommand } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useOffers } from '../suggest/store'
import { PUT_IN } from './commands'
import { PutInMenu } from './PutInMenu'
import { usePutIn } from './store'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * The menu of "Put in…" in a DOM without layout: its head, its rows and their order, what is greyed, what the
 * keys do. Where it opens is the running app's.
 */

let host: HTMLElement
let root: Root

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // The kit keeps a row that the keyboard lit in view; this DOM has no such thing.
  Element.prototype.scrollIntoView ??= () => {}
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
})

beforeEach(() => {
  const drawing = createDocument()
  const layerId = drawing.layers[0].id
  drawing.settings.snapToGrid = false
  drawing.nodes.agent = createNode({ id: 'agent', concept: 'agent', layerId, x: 0, z: 0 })
  drawing.nodes.tool = createNode({ id: 'tool', concept: 'mcp-server', label: 'Tools', layerId, x: 250, z: 0 })
  drawing.nodes.store = createNode({ id: 'store', concept: 'database', layerId, x: 120, z: 300 })
  resetApp(drawing)
  useUI.setState({ appMode: 'factory' })
  usePutIn.setState({ menu: null })
  useOffers.setState({ put: new Set(), menu: null, said: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<PutInMenu />))
})
afterEach(() => {
  act(drawnAsFile)
  act(() => root.unmount())
  host.remove()
})

/** Selects the shapes and opens the menu as every door does: by the command. */
const openFor = (...ids: string[]): void =>
  act(() => {
    select(ids)
    runCommand(PUT_IN)
  })
const key = (name: string): void => act(() => void document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: name, code: name, bubbles: true, cancelable: true })))
const head = (): string | undefined => document.querySelector('.k-menu__heading')?.textContent ?? undefined
const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
const texts = (): string[] => rows().map((row) => row.textContent ?? '')
const zones = (): string[] =>
  Object.values(doc().nodes)
    .filter((node) => node.kind === 'zone')
    .map((node) => node.label)

describe('the menu of "Put in…"', () => {
  it('is headed by the name that the stage draws, also when a phase or a step turns it while the menu is open', () => {
    openFor('agent')
    expect(head()).toBe('Put “Agent” in…')
    act(() => showLaterNames({ agent: 'Night agent' }))
    expect(head()).toBe('Put “Night agent” in…')
    act(() => wearNames({ agent: 'Agent at noon' }))
    expect(head()).toBe('Put “Agent at noon” in…')
  })

  it('is headed by what is selected and offers an agent the kinds that fit, each with its one sentence, then "More kinds of zone"', () => {
    openFor('agent')
    expect(head()).toBe('Put “Agent” in…')
    expect(texts()).toEqual([
      'SandboxAn isolated workspace where an agent runs code',
      'Agent runtimeOne agent\'s own isolated runtime: its loop, its state and its session, walled off from the others',
      'StageOne stage of the factory: plan, build, verify or ship',
      'BoundaryA network, account, team or bounded context',
      'More kinds of zone',
    ])
    expect(document.querySelector('[role="menu"]')?.getAttribute('aria-label')).toBe('Put in a zone')
    expect(rows().every((row) => row.querySelector('svg') !== null)).toBe(true)
  })

  it('counts several shapes in its head', () => {
    openFor('agent', 'tool', 'store')
    expect(head()).toBe('Put 3 shapes in…')
  })

  it('opens the other kinds behind "More kinds of zone", the plain "Zone" last', () => {
    openFor('agent')
    key('ArrowUp')
    key('ArrowRight')
    expect(texts().slice(5).map((text) => text.split(/(?<=[a-z]|[A-Z]{2})(?=[A-Z][a-z ])/)[0])).toEqual(['App container', 'Durable workflow', 'Shared filesystem', 'Warm pool', 'Strands Box', 'Tenant', 'System boundary', 'Deployment node', 'Cloud account', 'Region', 'Virtual network', 'Availability zone', 'Public subnet', 'Private subnet', 'Security group', 'Site', 'Rack', 'VLAN', 'Data lake', 'Trust boundary', 'Legend', 'Response phase', 'Zone'])
  })

  it('has its first row lit when it opens: Down and Enter take the second kind, in one step', () => {
    openFor('agent')
    key('ArrowDown')
    key('Enter')
    expect(zones()).toEqual(['Agent runtime'])
    expect(usePutIn.getState().menu).toBeNull()
    expect(toasts()).toEqual(['Put “Agent” in a new “Agent runtime”. It stays on this drawing.'])
  })

  it('takes the first kind with Enter alone', () => {
    openFor('agent')
    key('Enter')
    expect(zones()).toEqual(['Sandbox'])
  })

  it('changes nothing with Escape', () => {
    const before = doc()
    const steps = useDoc.getState().past.length
    openFor('agent')
    key('Escape')
    expect(usePutIn.getState().menu).toBeNull()
    expect(doc()).toBe(before)
    expect(useDoc.getState().past.length).toBe(steps)
    expect(toasts()).toEqual([])
  })

  it('greys the very kind the shape stands in and says which zone, and leaves the other kinds to pick', () => {
    openFor('agent')
    key('ArrowDown')
    key('Enter')
    openFor('agent')
    const greyed = rows().filter((row) => row.getAttribute('aria-disabled') === 'true')
    expect(greyed.map((row) => row.textContent)).toEqual(['Agent runtimeIt stands in “Agent runtime” already'])

    key('Enter')
    expect(zones()).toEqual(['Agent runtime', 'Sandbox'])
  })

  it('leads with the zone that is here, and a pick makes it grow', () => {
    openFor('agent')
    key('Enter')
    openFor('tool')
    expect(texts()[0]).toBe('“Sandbox”, here beside itThe zone grows to take it')
    // Then the kinds: a tool's family has no surrounding kind, so the two that fit anything.
    expect(texts().slice(1)).toEqual(['StageOne stage of the factory: plan, build, verify or ship', 'BoundaryA network, account, team or bounded context', 'More kinds of zone'])

    key('Enter')
    expect(zones()).toEqual(['Sandbox'])
    expect(toasts().at(-1)).toBe('Put “Tools” in “Sandbox”: the zone grew to take it.')
  })

  it('closes when nothing is selected any more', () => {
    openFor('agent')
    act(() => select([]))
    expect(rows()).toEqual([])
    expect(usePutIn.getState().menu).toBeNull()
  })
})
