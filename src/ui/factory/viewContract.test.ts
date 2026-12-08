// @vitest-environment jsdom
import { Gauge } from 'lucide-react'
import { createElement } from 'react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs/index'
import { getCommand, runCommand } from '../../commands/registry'
import { useRun } from '../../factory'
import { FACTORY_VIEWS, isBuiltInView, useUI } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { enteredView, startViewLifecycle } from './lifecycle'
import { factoryViewParts, registerFactoryView } from './slots'
import type { FactoryViewParts } from './slots'
import { allViews, registerViewRow, rowRefusal, viewRow, VIEW_ABOUT_MAX, VIEW_NAME_MAX } from './viewList'
import type { ViewRow } from './viewList'
import { viewHasTab, viewsWithTab } from './views'

/*
 * The contract of a view (the built-in views are views of the same kind as one that is plugged in):
 * what every view on the list is held to, the five built-in ones and a view that is added
 * alike. A view gives a ROW (./viewList.ts) and PARTS (./slots.ts); the app gives it its places, `enter` and
 * `leave` once each, its tab and the command that opens it; and it may never leave a plate, a spotlight or a
 * caption behind when it is left.
 *
 * The two helpers are exported for the kit that holds an added view (src/extend/testkit.ts, `holdKind`): the
 * host of described views is held by the same `holdViewToContract` the five are held by here, and
 * `holdBuiltInViews` is the `builtIn` of the kind "view".
 */

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({
  startNewDocument: vi.fn(),
  openFromFile: vi.fn(async () => {}),
  saveToFile: vi.fn(),
  saveRunToFile: vi.fn(async () => true),
}))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false), onStageClick: vi.fn(() => () => {}) }))

/**
 * Holds one view to the contract as far as it can be held without a run: its row passes the check against the
 * others; it has registered its parts; it fills a card, a side tab or a dock; it offers five suggestions at most;
 * its command is the one its row names.
 */
export function holdViewToContract(view: AnyView): void {
  const row = viewRow(view)
  expect(row, `${view} has a row on the list of views`).toBeDefined()
  if (!row) return
  expect(
    rowRefusal(
      row,
      allViews().filter((other) => other.view !== view),
    ),
    `${view}: its row passes the check`,
  ).toBeNull()
  expect(row.name.length, `${view}: a name of ${VIEW_NAME_MAX} characters at most`).toBeLessThanOrEqual(VIEW_NAME_MAX)
  expect(row.about.length, `${view}: one line of ${VIEW_ABOUT_MAX} characters at most`).toBeLessThanOrEqual(VIEW_ABOUT_MAX)
  expect(row.command, `${view}: the command that opens it`).toBe(`factory.view.${view}`)
  const parts = factoryViewParts(view)
  expect(Object.keys(parts).length, `${view} has registered its parts`).toBeGreaterThan(0)
  expect(parts.Card !== undefined || parts.Panel !== undefined || parts.Dock !== undefined, `${view} fills a card, a side tab or a dock`).toBe(true)
  expect((parts.suggestions ?? []).length, `${view}: five suggestions at most`).toBeLessThanOrEqual(5)
  if (parts.part !== undefined) expect(['lead', 'load', 'keep'], `${view}: the part it plays`).toContain(parts.part)
  // An added view takes no chord and brings no commands of its own.
  if (!isBuiltInView(view)) expect(getCommand(`factory.view.${view}`)?.keys ?? [], `${view} has no key of its own`).toEqual([])
}

/**
 * Loads the five views' own folders, as the app does after its start (src/app/factoryViews.ts), and holds each to
 * the contract. What `holdKind` calls as the `builtIn` of the kind "view".
 */
export async function holdBuiltInViews(): Promise<void> {
  const folders = import.meta.glob('./{build,story,simulate,observe,bottleneck,movie,phases}/index.ts')
  expect(Object.keys(folders).length).toBe(FACTORY_VIEWS.length)
  await Promise.all(Object.values(folders).map((load) => load()))
  expect(allViews().slice(0, FACTORY_VIEWS.length).map((row) => row.view)).toEqual([...FACTORY_VIEWS])
  for (const view of FACTORY_VIEWS) holdViewToContract(view)
}

/* ------------------------------------------------------------- a view made for the test */

const OWNER = 'x-test'
const WORD = 'Counted'
const CAPTION = 'A caption of the test view'
const SPOTLIGHT = { nodes: ['a'], edges: [] }
const calls: string[] = []
/** Nothing of the test view stands on the stage: no plate of its owner, not its spotlight, not its caption. (The view that opened after it may have put its own there.) */
const nothingLeftBehind = (): void => {
  expect(useRun.getState().callouts.filter((plate) => plate.owner === OWNER)).toEqual([])
  expect(useRun.getState().spotlight).not.toEqual(SPOTLIGHT)
  expect(useRun.getState().caption?.text).not.toBe(CAPTION)
}

const testRow = (more: Partial<ViewRow> = {}): ViewRow => ({
  view: OWNER,
  name: 'Test view',
  about: 'A view made for the test of the contract',
  icon: Gauge,
  command: `factory.view.${OWNER}`,
  motion: 'beats',
  lens: 'none',
  ...more,
})

/** A card that draws one word, `enter` that sets a plate, a spotlight and a caption, `leave` that clears them. */
const testParts = (more: FactoryViewParts = {}): FactoryViewParts => ({
  Card: () => createElement('p', { 'data-testid': 'test-card' }, WORD),
  enter: () => {
    calls.push('enter')
    useRun.getState().setCallouts(OWNER, [{ id: 'one', at: { node: 'a' }, text: 'A plate of the test view' }])
    useRun.getState().setSpotlight(SPOTLIGHT)
    useRun.getState().setCaption({ text: CAPTION })
  },
  leave: () => {
    calls.push('leave')
    useRun.getState().setCallouts(OWNER, [])
    useRun.getState().setSpotlight(null)
    useRun.getState().setCaption(null)
  },
  suggestions: ['What costs the most here?'],
  ...more,
})

let undo: Array<() => void> = []
let stop: () => void = () => {}
const settle = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}
const platesOf = (owner: string) => useRun.getState().callouts.filter((plate) => plate.owner === owner)

beforeAll(() => {
  registerAllCommands()
})

afterEach(async () => {
  for (const take of undo.splice(0).reverse()) take()
  await settle()
  stop()
  stop = () => {}
  calls.length = 0
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
})

afterAll(() => {
  expect(viewsWithTab()).toEqual([...FACTORY_VIEWS])
})

describe('every view on the list', () => {
  it('has a row that passes the check against the others', () => {
    for (const row of allViews()) {
      expect(
        rowRefusal(
          row,
          allViews().filter((other) => other !== row),
        ),
        row.view,
      ).toBeNull()
    }
  })

  it('the five built-in views keep the contract: a row, parts, a card or a side tab or a dock, five suggestions at most', async () => {
    await holdBuiltInViews()
    // And each of the five is on the strip, with the command its row names in the registry.
    for (const view of FACTORY_VIEWS) {
      expect(viewHasTab(view), view).toBe(true)
      expect(getCommand(`factory.view.${view}`), view).toBeDefined()
    }
  })
})

describe('a view made for the test', () => {
  it('keeps the contract the five keep', () => {
    undo.push(registerFactoryView(OWNER, testParts()))
    undo.push(registerViewRow(testRow()))
    holdViewToContract(OWNER)
  })

  it('gets its tab and its command, opens by the command and is left: afterwards no plate of its owner, no spotlight and no caption stands', async () => {
    stop = startViewLifecycle()
    await settle()
    undo.push(registerFactoryView(OWNER, testParts()))
    undo.push(registerViewRow(testRow()))
    await settle()
    expect(viewsWithTab()).toEqual([...FACTORY_VIEWS, OWNER])
    expect(getCommand(`factory.view.${OWNER}`)).toMatchObject({ title: 'Go to Test view', group: 'Factory' })

    expect(runCommand(`factory.view.${OWNER}`)).toBe(true)
    expect(useUI.getState().factoryView).toBe(OWNER)
    expect(enteredView()).toBe(OWNER)
    expect(calls).toEqual(['enter'])
    expect(platesOf(OWNER).map((plate) => plate.text)).toEqual(['A plate of the test view'])
    expect(useRun.getState().spotlight).toEqual(SPOTLIGHT)
    expect(useRun.getState().caption?.text).toBe(CAPTION)

    expect(runCommand('factory.view.story')).toBe(true)
    expect(enteredView()).toBe('story')
    expect(calls).toEqual(['enter', 'leave'])
    nothingLeftBehind()
  })

  it('leaves nothing behind when it is taken out while it is open, and Build opens', async () => {
    stop = startViewLifecycle()
    await settle()
    const takeParts = registerFactoryView(OWNER, testParts())
    const takeRow = registerViewRow(testRow())
    useUI.getState().setFactoryView(OWNER)
    await settle()
    expect(platesOf(OWNER)).toHaveLength(1)
    takeRow()
    takeParts()
    await settle()
    expect(useUI.getState().factoryView).toBe('build')
    expect(calls).toEqual(['enter', 'leave'])
    nothingLeftBehind()
    expect(getCommand(`factory.view.${OWNER}`)).toBeUndefined()
  })

  it('stops nothing when its enter or its leave throws: the view is open, the next one opens', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      stop = startViewLifecycle()
      await settle()
      undo.push(
        registerFactoryView(
          OWNER,
          testParts({
            enter: () => {
              throw new Error('enter failed')
            },
            leave: () => {
              throw new Error('leave failed')
            },
          }),
        ),
      )
      undo.push(registerViewRow(testRow()))
      expect(() => useUI.getState().setFactoryView(OWNER)).not.toThrow()
      expect(useUI.getState().factoryView).toBe(OWNER)
      expect(enteredView()).toBe(OWNER)
      expect(() => useUI.getState().setFactoryView('simulate')).not.toThrow()
      expect(enteredView()).toBe('simulate')
      expect(said).toHaveBeenCalledTimes(2)
    } finally {
      said.mockRestore()
    }
  })

  it('is refused in the contract’s own sentences', () => {
    undo.push(registerViewRow(testRow()))
    const refusals: Array<[Partial<ViewRow>, string]> = [
      [{ view: 'costs' as AnyView, command: 'factory.view.costs' }, 'A view\'s id is one of the five or begins with x-: "costs" is neither.'],
      [{ view: 'x-other', command: 'factory.view.x-other', name: 'Simulate' }, 'The name "Simulate" is another view\'s.'],
      [{ view: 'x-other', command: 'factory.view.x-other', name: 'A name that is far too long for a tab' }, "A view's name has 24 characters at most."],
      [{}, `The view ${OWNER} is on the list already.`],
    ]
    for (const [more, sentence] of refusals) expect(() => registerViewRow(testRow(more)), sentence).toThrow(sentence)
  })
})
