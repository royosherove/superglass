// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { DID, OPEN_NAMES_NO_OTHER_DIAGRAM, OPEN_STANDS_ALONE } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { forgetAskedPart } from '../ui/settings/openAt'
import { takeListAt } from '../ui/tutorials/commands'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, workspace } from './testkit'
import { EARLIER_IN_WORK_SAID, NOT_ALONE_SAID, OTHER_DIAGRAM_SAID, WHILE_TYPING_SAID, WINDOW_STANDS_SAID, windowOpened } from './windowDoors'

/*
 * A window of the app is opened at once or not at all. Each list is handed to the listener of the stream of a
 * page, as the server sends it, over the real registry of commands and the made clock of the runner: a list
 * that holds an `open` is answered as it arrives, and no window comes up after a wait.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const go = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const dialog = (): string | null => useUI.getState().dialog

function bakery(): ArchDocument {
  const doc = createDocument('Bakery')
  return { ...doc, nodes: { oven: createNode({ id: 'oven', label: 'Oven', layerId: doc.layers[0].id }) } }
}

/** A page that follows the bakery: what it answered to each numbered request, and every window that came up on it. */
async function page(drawing: ArchDocument = bakery()) {
  workspace({ checkout: drawing })
  const answered = new Map<number, string[]>()
  const served = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const said = String(input).endsWith('/ui') && init?.body ? (JSON.parse(String(init.body)) as { request?: number; did?: string[] }) : {}
    if (said.request !== undefined && said.did !== undefined) answered.set(said.request, said.did)
    return served(input, init)
  })
  expect(await openWorkspaceDiagram('checkout')).toBe(true)
  await go(500)
  useUI.setState({ toasts: [], dialog: null })
  const came: string[] = []
  useUI.subscribe((now, was) => {
    if (now.dialog !== null && now.dialog !== was.dialog) came.push(now.dialog)
  })
  /** Hands the listener a list as the server sends it; `diagram`: the diagram that the event names, left out where it names none. */
  const sendIn = (diagram: string | null | undefined, request: number, ...actions: object[]): void => Stream.open[Stream.open.length - 1].emit('ui', { ...(diagram === undefined ? {} : { diagram }), request, actions })
  const send = (request: number, ...actions: object[]): void => sendIn(null, request, ...actions)
  return { answered, came, send, sendIn, open: (request: number, what: string): void => send(request, { type: 'open', what }) }
}

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', presenting: false, dialog: null, toasts: [], editing: null })
})
afterEach(() => {
  disconnectFromWorkspace()
  forgetAskedPart()
  takeListAt()
  useUI.setState({ dialog: null, editing: null, toasts: [] })
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a list that holds an open, at the listener of the stream of a page', () => {
  it('opens one window of ten opens in a line, and answers the nine others as they arrive', async () => {
    const p = await page()
    for (let request = 1; request <= 10; request++) p.open(request, request % 2 ? 'settings' : 'tutorials')
    await go(1)
    for (let request = 2; request <= 10; request++) expect(p.answered.get(request), `request ${request}`).toEqual([EARLIER_IN_WORK_SAID])
    for (let closes = 0; closes < 5; closes++) {
      await go(700)
      useUI.getState().openDialog(null)
    }
    await go(40_000)
    expect(p.came).toEqual(['settings'])
    expect(dialog()).toBeNull()
    expect(p.answered.get(1)).toEqual([windowOpened('settings')])
    expect(p.answered.size).toBe(10)
  })

  it('drops an open that arrives while a name is typed on a shape, and opens nothing when the name is entered', async () => {
    const p = await page()
    useUI.setState({ editing: { type: 'node', id: 'oven' } })
    p.open(1, 'tutorials')
    await go(1)
    expect(p.answered.get(1)).toEqual([WHILE_TYPING_SAID])
    await go(1200)
    useUI.setState({ editing: null })
    await go(5000)
    expect(p.came).toEqual([])
  })

  it('drops an open that arrives behind twenty lists of the view that wait for a window of the person, and opens nothing when that window is closed', async () => {
    const p = await page()
    useUI.getState().openDialog('export')
    for (let request = 1; request <= 20; request++) p.send(request, { type: 'factory', view: request % 2 ? 'story' : 'build' })
    p.open(21, 'tutorials')
    await go(1)
    expect(p.answered.get(21)).toEqual([WINDOW_STANDS_SAID])
    await go(40_000)
    expect(dialog()).toBe('export')
    useUI.getState().openDialog(null)
    await go(30_000)
    expect(p.came).toEqual(['export'])
    expect(dialog()).toBeNull()
  })

  it('answers a message that arrives one second behind a hundred opens within a second', async () => {
    const p = await page()
    for (let request = 1; request <= 100; request++) p.open(request, 'shortcuts')
    await go(1000)
    expect([...p.answered.values()].filter(([did]) => did.startsWith(DID.busy))).toHaveLength(99)
    p.send(101, { type: 'toast', message: 'An honest word' })
    await go(1000)
    expect(p.answered.get(101)).toEqual([DID.done])
    expect(p.came).toEqual(['shortcuts'])
  })

  it('drops a list that holds another action beside its open whole as it arrives: no action of it is done and no window comes up', async () => {
    const p = await page()
    useUI.getState().setFactoryView('build')
    p.send(1, { type: 'factory', view: 'story' }, { type: 'open', what: 'tutorials' })
    p.send(2, { type: 'open', what: 'settings' }, { type: 'toast', message: 'Two loaves left' })
    p.send(3, { type: 'open', what: 'shortcuts' }, { type: 'open', what: 'settings' })
    await go(1)
    for (const request of [1, 2, 3]) expect(p.answered.get(request), `request ${request}`).toEqual([NOT_ALONE_SAID, NOT_ALONE_SAID])
    await go(40_000)
    expect([useUI.getState().factoryView, useUI.getState().toasts, p.came, dialog()]).toEqual(['build', [], [], null])
    expect(NOT_ALONE_SAID).toBe(`${DID.refused}: ${OPEN_STANDS_ALONE}`)
    // The page is not held by them: an open alone, behind the three, is taken.
    p.open(4, 'shortcuts')
    await go(1000)
    expect(p.came).toEqual(['shortcuts'])
  })

  it('drops an open whose event names another diagram than the stage shows, as it arrives: the stage stays and no window comes up', async () => {
    const drawing = applyOps(bakery(), [{ op: 'createSubDiagram', shape: 'oven', name: 'In the oven' }]).doc
    const inner = drawing.nodes.oven.explodesTo
    expect(typeof inner).toBe('string')
    const p = await page(drawing)
    const stage = (): string | null => useDoc.getState().doc.openDiagramId ?? null
    p.sendIn(inner, 1, { type: 'open', what: 'tutorials' })
    await go(1)
    expect(p.answered.get(1)).toEqual([OTHER_DIAGRAM_SAID])
    await go(40_000)
    expect([stage(), p.came, dialog()]).toEqual([null, [], null])
    expect(OTHER_DIAGRAM_SAID).toBe(`${DID.refused}: ${OPEN_NAMES_NO_OTHER_DIAGRAM}`)
    // A list with no open still takes the stage to the diagram that its event names.
    p.sendIn(inner, 2, { type: 'showAll' })
    await go(5000)
    expect(stage()).toBe(inner)
    // The diagram that the stage shows, and no diagram named: the window opens at once.
    p.sendIn(inner, 3, { type: 'open', what: 'shortcuts' })
    await go(1)
    expect(p.came).toEqual(['shortcuts'])
    useUI.setState({ dialog: null })
    p.sendIn(undefined, 4, { type: 'open', what: 'settings' })
    await go(1)
    expect(p.came).toEqual(['shortcuts', 'settings'])
  })

  it('drops an open that arrives while a change of another is being fetched, and opens nothing when the fetch answers', async () => {
    const p = await page()
    let answers = (): void => undefined
    const held = new Promise<void>((resolve) => (answers = resolve))
    const served = globalThis.fetch
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET' && String(input).includes('/api/diagrams/checkout') && !String(input).endsWith('/ui')) await held
      return served(input, init)
    })
    Stream.open[Stream.open.length - 1].emit('change', { kind: 'updated', revision: 2, by: 'another-window' })
    await go(50)
    p.open(1, 'tutorials')
    await go(1)
    expect(p.answered.get(1)).toEqual([EARLIER_IN_WORK_SAID])
    answers()
    await go(20_000)
    expect([p.came, dialog()]).toEqual([[], null])
    // Once the change is in, an open is taken.
    p.open(2, 'shortcuts')
    await go(1000)
    expect(p.came).toEqual(['shortcuts'])
  })

  it('says the two sentences of an open that was dropped as it arrived as the sentence of a busy hand begins', () => {
    expect(EARLIER_IN_WORK_SAID).toBe(`${DID.busy}. An earlier request is still in work on that page, and a window is opened at once or not at all: nothing was changed. Try again.`)
    expect(EARLIER_IN_WORK_SAID.length).toBeLessThan(200)
  })
})

describe('a list of the view that holds no open', () => {
  it('waits for the hand as before: it is applied when the window of the person is closed', async () => {
    const p = await page()
    useUI.getState().setFactoryView('build')
    useUI.getState().openDialog('export')
    p.send(1, { type: 'factory', view: 'story' })
    await go(1000)
    expect(p.answered.has(1)).toBe(false)
    expect(useUI.getState().factoryView).toBe('build')
    useUI.getState().openDialog(null)
    await go(2000)
    expect(useUI.getState().factoryView).toBe('story')
    expect(p.answered.get(1)?.[0].startsWith(DID.waited)).toBe(true)
  })
})
