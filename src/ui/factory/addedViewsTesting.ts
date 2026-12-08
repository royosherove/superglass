import { Gauge } from 'lucide-react'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest'
import { registerAllCommands } from '../../commands/defs/index'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { addedTabsSheet } from './addedTabsSheet'
import { startViewLifecycle } from './lifecycle'
import { registerFactoryView } from './slots'
import type { FactoryViewParts } from './slots'
import { registerViewRow } from './viewList'
import type { ViewRow } from './viewList'
import { ViewTabs } from './ViewTabs'
import { viewsWithTab } from './views'

/**
 * For the tests of a view that is added while the app runs, as the shell has it (AddedTabs.test.tsx,
 * AddedLifecycle.test.tsx, addedTabsSheet.test.tsx): a row made for a test, a view put on the real lists and
 * taken back when the test ends, the strip drawn into a page, the lifecycle started and stopped. The registries
 * and the stores are the real ones.
 */

export const FIVE = ['Build', 'Story', 'Simulate', 'Observe', 'Bottleneck', 'Movie', 'Phases']
export const SomeCard = () => null

/** A row as a host gives it: "Look" says "Look: a view of my own" of itself unless `more` says otherwise. */
export const row = (view: string, name: string, more: Partial<ViewRow> = {}): ViewRow => ({
  view: view as AnyView,
  name,
  about: `${name}: a view of my own`,
  icon: Gauge,
  command: `factory.view.${view}`,
  motion: 'beats',
  lens: 'none',
  ...more,
})

/** What a test put on the lists: taken back when it ends, the last first. A test pushes what it registers itself. */
export const undo: Array<() => void> = []

/** Puts a view on the list as a host does: its parts, then its row. What is answered gives both back, the row first. */
export function add(view: ViewRow, parts: FactoryViewParts = { Card: SomeCard }): () => void {
  const takeParts = registerFactoryView(view.view, parts)
  const takeRow = registerViewRow(view)
  const take = (): void => {
    takeRow()
    takeParts()
  }
  undo.push(take)
  return take
}

let host: HTMLDivElement
let root: Root
let stopLifecycle: () => void = () => {}

/** Draws the strip's tabs into the page of the test. */
export function drawStrip(): void {
  act(() => root.render(createElement(ViewTabs)))
}

export const tabs = (): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
export const words = (): Array<string | null> => tabs().map((tab) => tab.textContent)
export const selected = (): Array<string | null> =>
  tabs()
    .filter((tab) => tab.getAttribute('aria-selected') === 'true')
    .map((tab) => tab.textContent)

/** Lets what was promised in this tick come: the lifecycle's look after a row came or went. */
export const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

/** Starts the shell's lifecycle for the test; it is stopped when the test ends, after its views were taken back. */
export function startLifecycle(): void {
  stopLifecycle = startViewLifecycle()
}

/**
 * What every test of an added view starts on and leaves behind: the app's commands registered, Build open in
 * AI factory, nothing kept in the browser, an empty page; after it every view of the test is taken back, and at
 * the file's end the strip is the five's again. Called once at the head of a test file. `rulesThere: false`
 * leaves the added tabs' rules (./addedTabs.css) to be asked for by the strip, as in a page that never had an
 * added view; otherwise they are there before the first test, and a tab is drawn the moment its view is added.
 */
export function onTheShell({ rulesThere = true }: { rulesThere?: boolean } = {}): void {
  beforeAll(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    registerAllCommands()
    if (rulesThere) await addedTabsSheet()
  })

  beforeEach(() => {
    undo.length = 0
    localStorage.clear()
    useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true })
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(async () => {
    act(() => root.unmount())
    host.remove()
    for (const take of undo.splice(0).reverse()) take()
    await settle()
    stopLifecycle()
    stopLifecycle = () => {}
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
  })

  afterAll(() => {
    expect(viewsWithTab()).toEqual([...FACTORY_VIEWS])
  })
}
