// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select } from '../../commands/defs/testkit'
import { listed } from '../../commands/palette/testkit'
import { allCommands, getCommand, runCommand } from '../../commands/registry'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { flattenToRoot } from '../../model/diagrams'
import { browserKey } from '../../store/browserMemory'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useTutorial } from '../../tutorials/store'
import { suggestCommands, SUGGEST_OPEN, SUGGEST_SWITCH } from './commands'
import { Offers } from './Offers'
import { setOffersOn, useOffers } from './store'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
vi.mock('../../persistence/practice', () => ({ inPractice: () => false }))

/*
 * The switch of the offers beside a new shape: what the browser keeps of it, what stands beside a shape while
 * it is off, its command with a tick, and the last row of the list that the offer "More…" opens.
 */

const KEPT_UNDER = browserKey('offers')
const ON_SAID = 'Offers are on: what goes with a new shape is offered beside it, in Build of AI factory.'
const OFF_SAID =
  'Nothing is offered beside a new shape any more. “Add what goes with this shape…” (Alt+R) still opens the list; the command “Offer what goes with an added shape” brings the offers back.'
const LAST_ROW = 'Do not offer these again'

let host: HTMLElement
let root: Root

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView ??= () => {}
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
})

beforeEach(() => {
  localStorage.clear()
  const drawing = createDocument()
  const layerId = drawing.layers[0].id
  drawing.settings.snapToGrid = false
  drawing.nodes.ada = createNode({ id: 'ada', concept: 'agent', label: 'Ada', layerId, x: 0, z: 0 })
  drawing.nodes.ben = createNode({ id: 'ben', concept: 'agent', label: 'Ben', layerId, x: 1200, z: 0 })
  drawing.nodes.post = createNode({ id: 'post', concept: 'inbox', label: 'Post', layerId, x: 0, z: 1800 })
  const handsOn = createEdge({ source: 'post', target: 'ben' })
  drawing.edges[handsOn.id] = handsOn
  resetApp(drawing)
  useTutorial.setState({ phase: 'none' })
  useUI.setState({ appMode: 'factory', factoryView: 'build', presenting: false, exporting: false })
  useUI.getState().toasts.forEach((toast) => useUI.getState().dismissToast(toast.id))
  // "Ada" was put by a person in this session; "Ben" and the inbox came with the drawing.
  useOffers.setState({ put: new Set(['ada']), menu: null, said: null, on: true })
  host = document.createElement('div')
  host.className = 'app__overlay'
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Offers />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const inHand = (...ids: string[]): void => act(() => select(ids))
const offers = (): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>('.offers button')]
const press = (id: string): void => act(() => offers().find((button) => button.dataset.offer === id)!.click())
const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
const lines = (): number => document.querySelectorAll('[role="menu"] [role="separator"]').length
const lastRow = (): HTMLElement | undefined => rows().find((row) => row.textContent === LAST_ROW)
const messages = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const drawingNow = () => ({ content: JSON.stringify(flattenToRoot(doc())), steps: useDoc.getState().past.length, dirty: useDoc.getState().dirty })
const counts = () => ({ shapes: Object.keys(doc().nodes).length, connectors: Object.keys(doc().edges).length, steps: useDoc.getState().past.length })
const run = (id: string): boolean => {
  let ran = false
  act(() => {
    ran = runCommand(id)
  })
  return ran
}
/** Whether the switch is on in a store that is made now, as a page that loads makes it. */
async function onInAStoreMadeAnew(): Promise<boolean> {
  vi.resetModules()
  return (await import('./store')).useOffers.getState().on
}

describe('the switch of the offers beside a new shape', () => {
  it('is on in a browser that keeps nothing', async () => {
    expect(localStorage.getItem(KEPT_UNDER)).toBeNull()
    expect(await onInAStoreMadeAnew()).toBe(true)
  })

  it('is kept by the browser as the word off or on under one key, and a store made anew reads it', async () => {
    const keptBefore = Object.keys(localStorage)
    setOffersOn(false)
    expect(localStorage.getItem(KEPT_UNDER)).toBe('off')
    expect(Object.keys(localStorage).filter((key) => !keptBefore.includes(key))).toEqual([KEPT_UNDER])
    expect(await onInAStoreMadeAnew()).toBe(false)

    setOffersOn(true)
    expect(localStorage.getItem(KEPT_UNDER)).toBe('on')
    expect(await onInAStoreMadeAnew()).toBe(true)
  })

  it('reads a kept word that is neither on nor off as on', async () => {
    localStorage.setItem(KEPT_UNDER, 'never')
    expect(await onInAStoreMadeAnew()).toBe(true)
  })

  it('holds for the page, and throws nothing, where the storage refuses every call', async () => {
    const refuse = (): never => {
      throw new Error('refused')
    }
    for (const call of ['getItem', 'setItem', 'removeItem'] as const) vi.spyOn(Storage.prototype, call).mockImplementation(refuse)

    expect(await onInAStoreMadeAnew()).toBe(true)
    expect(() => setOffersOn(false)).not.toThrow()
    expect(useOffers.getState().on).toBe(false)
  })

  it('off: nothing stands beside a new agent, while the command still opens the list and a press on a row adds one shape and one connector', () => {
    inHand('ada')
    expect(offers().length).toBeGreaterThan(0)
    act(() => setOffersOn(false))
    expect(offers()).toHaveLength(0)

    const before = counts()
    expect(run(SUGGEST_OPEN)).toBe(true)
    expect(rows()).toHaveLength(13)
    act(() => rows()[0].click())
    expect(counts()).toEqual({ shapes: before.shapes + 1, connectors: before.connectors + 1, steps: before.steps + 1 })
    expect(offers()).toHaveLength(0)
  })

  it('goes on noting what a person puts while it is off: turned on, that agent has its offers when it is taken in hand', () => {
    vi.useFakeTimers()
    act(() => setOffersOn(false))
    const cleo = createNode({ id: 'cleo', concept: 'agent', label: 'Cleo', layerId: doc().layers[0].id, x: 0, z: 2400 })
    act(() => {
      useDoc.getState().apply((draft) => {
        draft.nodes.cleo = cleo
      })
      select(['cleo'])
      vi.runAllTimers()
    })
    expect(useOffers.getState().put.has('cleo')).toBe(true)
    expect(offers()).toHaveLength(0)

    inHand('ben')
    act(() => setOffersOn(true))
    expect(offers()).toHaveLength(0)
    inHand('cleo')
    expect(offers().map((button) => button.dataset.offer)).toEqual(['memory', 'sandbox', 'trigger', 'model', 'tools', 'more'])
  })

  it('changes nothing of the drawing: the document, the steps of Undo and the mark of unsaved changes', () => {
    inHand('ada')
    const before = drawingNow()
    act(() => setOffersOn(false))
    expect(drawingNow()).toEqual(before)
    act(() => setOffersOn(true))
    expect(drawingNow()).toEqual(before)
    expect(run(SUGGEST_SWITCH)).toBe(true)
    expect(drawingNow()).toEqual(before)
  })
})

describe('"Offer what goes with an added shape"', () => {
  it('is the second of the two commands of the offers', () => {
    expect(suggestCommands().map((command) => command.id)).toEqual(['suggest.open', 'suggest.switch'])
  })

  it.each(['factory', 'basic'] as const)('is a command of both interfaces beside its sister, with no key of its own, never greyed (%s)', (appMode) => {
    useUI.setState({ appMode })
    const command = getCommand(SUGGEST_SWITCH)
    expect(command).toMatchObject({ title: 'Offer what goes with an added shape', group: getCommand(SUGGEST_OPEN)?.group })
    expect(command?.keys ?? []).toEqual([])
    expect(command?.enabled?.() ?? true).toBe(true)
  })

  it('is ticked while the switch is on, through two runs, and says one sentence of the state after each: never two', () => {
    expect(getCommand(SUGGEST_SWITCH)?.checked?.()).toBe(true)

    expect(run(SUGGEST_SWITCH)).toBe(true)
    expect(getCommand(SUGGEST_SWITCH)?.checked?.()).toBe(false)
    expect(useOffers.getState().on).toBe(false)
    expect(messages()).toEqual([OFF_SAID])

    expect(run(SUGGEST_SWITCH)).toBe(true)
    expect(getCommand(SUGGEST_SWITCH)?.checked?.()).toBe(true)
    expect(messages()).toEqual([ON_SAID])
  })

  it('is found by the words a person types to stop the offers, and the list of what goes with a shape leads where it led', () => {
    inHand('ada')
    const found = (typed: string): string[] => listed(allCommands(), typed).map((row) => row.command.id)
    for (const typed of ['goes with', 'recommended', 'suggest']) expect(found(typed)[0], typed).toBe(SUGGEST_OPEN)
    for (const typed of ['do not offer', 'stop offers', 'turn off offers']) expect(found(typed), typed).toContain(SUGGEST_SWITCH)
    expect(found('offers').slice(0, 2).sort()).toEqual([SUGGEST_OPEN, SUGGEST_SWITCH])
  })
})

describe('the last row of the list that "More…" opens beside a new shape', () => {
  it('stands after the rows of the shape and one separator', () => {
    inHand('ada')
    press('more')
    expect(rows()).toHaveLength(14)
    expect(lines()).toBe(1)
    expect(rows().at(-1)?.textContent).toBe(LAST_ROW)
    expect(rows().at(-1)?.previousElementSibling?.getAttribute('role')).toBe('separator')
  })

  it('stands in no list that the key or the command opened, and in no list of what starts an agent', () => {
    inHand('ada')
    expect(run(SUGGEST_OPEN)).toBe(true)
    expect(rows()).toHaveLength(13)
    expect([lines(), lastRow()]).toEqual([0, undefined])

    act(() => useOffers.setState({ menu: null }))
    press('trigger')
    expect(rows()).toHaveLength(15)
    expect([lines(), lastRow()]).toEqual([0, undefined])
  })

  it('is no row that Enter could reach where every row of a shape is greyed', () => {
    inHand('post')
    expect(run(SUGGEST_OPEN)).toBe(true)
    expect(rows().map((row) => row.getAttribute('aria-disabled'))).toEqual(['true'])

    act(() => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    expect(useOffers.getState().on).toBe(true)
    expect(messages()).toEqual([])
  })

  it('turns the offers off at a press: nothing is made, the list closes, no offer stays beside the shape, and the app says so once', () => {
    inHand('ada')
    press('more')
    const before = counts()
    act(() => lastRow()!.click())

    expect(counts()).toEqual(before)
    expect(useOffers.getState()).toMatchObject({ on: false, menu: null })
    expect(rows()).toHaveLength(0)
    expect(offers()).toHaveLength(0)
    expect(messages()).toEqual([OFF_SAID])
    expect(localStorage.getItem(KEPT_UNDER)).toBe('off')
  })
})
