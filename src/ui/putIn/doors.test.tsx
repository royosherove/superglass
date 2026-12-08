// @vitest-environment jsdom
import { act, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select, toasts } from '../../commands/defs/testkit'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { useSelectedEdges, useSelectedNodes } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { FACTORY_MENUS, MENUS } from '../chrome/menuSpec'
import type { MenuEntry } from '../chrome/menuSpec'
import { MixedTools } from '../inspector/toolbar/MixedTools'
import { ShapeTools } from '../inspector/toolbar/ShapeTools'
import { Toolbar } from '../kit'
import { PUT_IN } from './commands'
import { usePutIn } from './store'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * The doors of "Put in…" that a person sees: the row of the Insert menu, the button on the bar over several
 * shapes and over one, the first row of "More actions" on the bar over one. In a DOM without layout: that each is there in
 * AI factory, opens the menu, and is not there in Basic.
 */

function Bar() {
  const nodes = useSelectedNodes()
  const edges = useSelectedEdges()
  const ids = useMemo(() => nodes.map((n) => n.id), [nodes])
  if (nodes.length === 0) return null
  return (
    <Toolbar aria-label="Selection">
      {edges.length === 0 ? <ShapeTools nodes={nodes} ids={ids} away="top" /> : <MixedTools nodes={nodes} edges={edges} edgeIds={edges.map((e) => e.id)} away="top" />}
    </Toolbar>
  )
}

let host: HTMLElement
let root: Root

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView ??= () => {}
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
})

beforeEach(() => {
  const drawing = createDocument()
  const layerId = drawing.layers[0].id
  drawing.nodes.agent = createNode({ id: 'agent', concept: 'agent', layerId, x: 0, z: 0 })
  drawing.nodes.tool = createNode({ id: 'tool', concept: 'mcp-server', layerId, x: 300, z: 0 })
  drawing.edges.call = createEdge({ id: 'call', source: 'agent', target: 'tool' })
  const above = createLayer('Above', 1)
  drawing.layers.push(above)
  drawing.nodes.high = createNode({ id: 'high', concept: 'database', layerId: above.id, x: 0, z: 300 })
  resetApp(drawing)
  useUI.setState({ appMode: 'factory' })
  usePutIn.setState({ menu: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Bar />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const inHand = (nodeIds: string[], edgeIds: string[] = []): void => act(() => select(nodeIds, edgeIds))
const basic = (): void => act(() => useUI.setState({ appMode: 'basic' }))
const named = (label: string): HTMLButtonElement | undefined => [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.getAttribute('aria-label')?.startsWith(label))
/** The names of the buttons of one group of the bar, in its order. */
const groupOf = (name: string): string[] => [...(host.querySelector(`[aria-label="${name}"]`)?.querySelectorAll('button') ?? [])].map((button) => button.getAttribute('aria-label') ?? '')
const actions = (): string[] => groupOf('Actions')
/** The rows of "More actions", opened as a press opens it. */
function moreRows(): string[] {
  act(() => named('More actions')?.click())
  return [...document.querySelectorAll('[role="menuitem"]')].map((row) => row.textContent ?? '')
}

/** The ids of a menu's rows that run a command, in its order, submenus apart. */
const commandIds = (entries: readonly MenuEntry[]): string[] => entries.flatMap((entry) => (entry.type === 'command' ? [entry.id] : []))
const insertOf = (menus: typeof MENUS) => menus.find((menu) => menu.id === 'insert')!

describe('the Insert menu', () => {
  it('has the row "Put in…" directly under "Add what goes with this shape…", greyed with its reason, in both lists of menus', () => {
    for (const menus of [MENUS, FACTORY_MENUS]) {
      const { entries } = insertOf(menus)
      const ids = commandIds(entries)
      expect(ids[ids.indexOf('suggest.open') + 1]).toBe(PUT_IN)
      expect(entries.find((entry) => entry.type === 'command' && entry.id === PUT_IN)).toMatchObject({ label: 'Put in…', optional: true, saysWhy: true })
    }
  })
})

describe('the bar over several shapes', () => {
  it('has the button "Put in…" before the Wrap’s, with its key, and a press opens the menu', () => {
    inHand(['agent', 'tool'])
    expect(actions().slice(0, 2)).toEqual(['Put in…', 'Wrap in a new shape'])
    expect(named('Put in…')?.getAttribute('aria-keyshortcuts')).toBe('Alt+I')
    // This bar has no "More actions": its button never gives way (putIn.css).
    expect(named('Put in…')?.classList.contains('put-in-gives-way')).toBe(false)

    act(() => named('Put in…')?.click())
    expect(usePutIn.getState().menu).not.toBeNull()
  })

  it('is greyed over shapes of two layers and says why: in its name, and once more on a press, which opens nothing', () => {
    const why = 'These shapes stand on 2 layers: select shapes of one layer'
    inHand(['agent', 'high'])
    expect(named('Put in…')?.getAttribute('aria-disabled')).toBe('true')
    expect(named('Put in…')?.getAttribute('aria-label')).toBe(`Put in… ${why}.`)

    act(() => named('Put in…')?.click())
    expect(usePutIn.getState().menu).toBeNull()
    expect(toasts()).toEqual([why])
  })

  it('is lit again, under its own name, once the shapes in hand are of one layer', () => {
    inHand(['agent', 'high'])
    inHand(['agent', 'tool'])
    expect(named('Put in…')?.getAttribute('aria-disabled')).toBeNull()
    expect(named('Put in…')?.getAttribute('aria-label')).toBe('Put in…')
  })

  it('has it over shapes selected with their connector too', () => {
    inHand(['agent', 'tool'], ['call'])
    expect(actions().slice(0, 2)).toEqual(['Put in…', 'Wrap in a new shape'])
  })

  it('has no such button in Basic', () => {
    basic()
    inHand(['agent', 'tool'])
    expect(named('Put in…')).toBeUndefined()
    expect(actions()[0]).toBe('Wrap in a new shape')
  })
})

describe('the bar over one shape', () => {
  it('has the button "Put in…" after "Move to layer", and a press opens the menu', () => {
    inHand(['agent'])
    expect(groupOf('Shape and layer').slice(-2)).toEqual(['Move to layer', 'Put in…'])
    // Over one shape the button gives way to the bar's place (putIn.css): the row of "More actions" is the door then.
    expect(named('Put in…')?.classList.contains('put-in-gives-way')).toBe(true)

    act(() => named('Put in…')?.click())
    expect(usePutIn.getState().menu).not.toBeNull()
  })

  it('leads "More actions" with the row "Put in…" and its key, and a pick opens the menu', () => {
    inHand(['agent'])
    // The row's name, then its key as two caps.
    expect(moreRows()[0]).toBe('Put in…AltI')

    act(() => document.querySelector<HTMLElement>('[role="menuitem"]')?.click())
    expect(usePutIn.getState().menu).not.toBeNull()
  })

  it('has no such button and no such row in Basic: the bar and the menu are what they were', () => {
    basic()
    inHand(['agent'])
    expect(named('Put in…')).toBeUndefined()
    expect(moreRows()).toEqual(['Create a diagram inside'])
  })
})
