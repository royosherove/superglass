// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { shownAsKept, undoStartsAgain } from '../../docTabs/words'
import { flattenToRoot } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { shutdownPersistence, startNewDocument } from '../../persistence'
import { noteWorkspaceLeft } from '../../persistence/opened'
import { diagram, edit, labels, recordToasts } from '../../persistence/testing/app'
import { disconnectFromWorkspace, openWorkspaceDiagram } from '../../remote/sync'
import { aMoment, diagramAt, link, thingsSettle, workspace } from '../../remote/testkit'
import { useDoc } from '../../store/docStore'
import { docTabCommands, TABS } from './commands'
import { landNext } from './openTabs'
import { bringToFront } from './swap'
import { freshPage, keyOf, tabNames } from './testkit'

/**
 * The Undo and Redo steps of a workspace diagram whose tab went behind and comes back: the real tabs, the real
 * link and the browser's real keeping, over a workspace of the test's own.
 */

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())

type Server = ReturnType<typeof workspace>
let toasts: ReturnType<typeof recordToasts>
const ids = docTabCommands().map((command) => command.id)
const stage = () => useDoc.getState()
/** How many steps Undo and Redo have on the stage. */
const steps = (): { undo: number; redo: number } => ({ undo: stage().past.length, redo: stage().future.length })

/** How often the page has read the plan's file. */
const readsOf = (server: Server): number => server.asked.filter((request) => request === diagramAt('plan')).length

/** The workspace's diagram "Plan" linked in the one tab, with one step to undo and one to redo, all of it saved. */
async function planWithSteps(): Promise<Server> {
  const server = workspace({ plan: diagram('Plan') })
  expect(await openWorkspaceDiagram('plan')).toBe(true)
  edit('One')
  edit('Two')
  stage().undo()
  await thingsSettle()
  expect(steps()).toEqual({ undo: 1, redo: 1 })
  expect(labels(server.holds('plan')!)).toContain('One')
  toasts = recordToasts()
  return server
}

/** The person opens a new tab, which leaves the plan in a tab behind; what the new tab said has left the screen. */
async function planGoesBehind(): Promise<void> {
  landNext('tab')
  startNewDocument()
  await aMoment()
  expect(tabNames()).toEqual(['Plan', 'Untitled diagram*'])
  toasts.clear()
}

/** The workspace answers that it has no diagram at `place` from here on. */
function goneFromWorkspace(place: string): void {
  const asks = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) =>
    `${init?.method ?? 'GET'} ${String(input)}` === diagramAt(place) ? new Response(JSON.stringify({ error: 'Not here.' }), { status: 404 }) : asks(input, init),
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date(2026, 11, 17, 12, 0, 0))
  freshPage()
  registerCommands(splitDefs(docTabCommands()))
})

afterEach(() => {
  unregisterCommands(ids)
  disconnectFromWorkspace()
  noteWorkspaceLeft()
  shutdownPersistence()
  toasts.stop()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('a workspace diagram whose tab comes back and that the workspace holds as the tab left it', () => {
  it('has its Undo and Redo steps again, says nothing, and a step that is undone then goes to its file', async () => {
    const server = await planWithSteps()
    await planGoesBehind()
    const [reads, saves] = [readsOf(server), server.written.length]
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    await thingsSettle()
    expect(steps()).toEqual({ undo: 1, redo: 1 })
    expect(link()).toBe('plan saved')
    expect(toasts.messages()).toEqual([])
    // The switch read the file once, as it did before the steps came back with it, and sent nothing.
    expect([readsOf(server), server.written.length]).toEqual([reads + 1, saves])
    stage().undo()
    await thingsSettle()
    expect(labels()).not.toContain('One')
    expect(labels(server.holds('plan')!)).not.toContain('One')
    stage().redo()
    stage().redo()
    expect(labels()).toEqual(expect.arrayContaining(['One', 'Two']))
  })

  it('has them again where the person changed it a moment before they left: the link sends that change as the diagram leaves', async () => {
    const server = await planWithSteps()
    edit('At the last moment')
    await planGoesBehind()
    expect(labels(server.holds('plan')!)).toContain('At the last moment')
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(steps()).toEqual({ undo: 2, redo: 0 })
    expect(toasts.messages()).toEqual([])
  })

  it('has them again each time it comes back', async () => {
    await planWithSteps()
    await planGoesBehind()
    await bringToFront(keyOf('Plan'))
    await bringToFront(keyOf('Untitled diagram'))
    await bringToFront(keyOf('Plan'))
    expect(steps()).toEqual({ undo: 1, redo: 1 })
  })
})

describe('a workspace diagram that changed in the workspace while its tab was behind', () => {
  /** Another hand (an agent, a second window) gives a shape of the plan another name in its file. */
  function otherHandWrites(server: Server): void {
    const file = server.holds('plan')!
    server.change('plan', { ...file, nodes: { ...file.nodes, n_api: { ...file.nodes.n_api, label: 'The other hand’s work' } } })
  }

  it('comes back as the workspace has it, without its steps, and says once that Undo starts again', async () => {
    const server = await planWithSteps()
    await planGoesBehind()
    otherHandWrites(server)
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(labels()).toContain('The other hand’s work')
    expect(steps()).toEqual({ undo: 0, redo: 0 })
    expect(toasts.messages()).toEqual([undoStartsAgain('Plan')])
    await bringToFront(keyOf('Untitled diagram'))
    otherHandWrites(server)
    await bringToFront(keyOf('Plan'))
    expect(toasts.messages()).toEqual([undoStartsAgain('Plan')])
  })

  it('says nothing of Undo where its tab kept no step', async () => {
    const server = workspace({ plan: diagram('Plan') })
    expect(await openWorkspaceDiagram('plan')).toBe(true)
    toasts = recordToasts()
    await planGoesBehind()
    otherHandWrites(server)
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(toasts.messages()).toEqual([])
  })
})

describe('the steps that a tab kept are never laid on another diagram', () => {
  it('where the name answers with a diagram that was deleted and made anew, the same but for its id', async () => {
    const server = await planWithSteps()
    const left: ArchDocument = flattenToRoot(stage().doc)
    await planGoesBehind()
    server.make('plan', { ...left, id: `${left.id}-anew` })
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(stage().doc.id).toBe(`${left.id}-anew`)
    expect(steps()).toEqual({ undo: 0, redo: 0 })
    expect(toasts.messages()).toEqual([undoStartsAgain('Plan')])
  })

  it('where the name answers no longer (the diagram was renamed): the copy that the tab kept comes, with its own steps', async () => {
    await planWithSteps()
    const left = stage().doc
    await planGoesBehind()
    goneFromWorkspace('plan')
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(stage().doc).toBe(left)
    expect(steps()).toEqual({ undo: 1, redo: 1 })
    expect(toasts.messages()).toContain(shownAsKept('Plan'))
    expect(toasts.messages()).not.toContain(undoStartsAgain('Plan'))
  })

  it('where the tab was duplicated: the copy has the steps made in the copy, the first its own', async () => {
    await planWithSteps()
    const first = stage().doc.id
    runCommand(TABS.duplicate)
    await thingsSettle()
    const copy = stage().doc.id
    expect(copy).not.toBe(first)
    expect(steps()).toEqual({ undo: 0, redo: 0 })
    edit('Drawn in the copy')
    await thingsSettle()
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(steps()).toEqual({ undo: 1, redo: 1 })
    expect([...stage().past, ...stage().future].map((step) => step.id)).toEqual([first, first])
    expect(await bringToFront(keyOf(tabNames().find((name) => name !== 'Plan*')!))).toBe(true)
    expect(steps()).toEqual({ undo: 1, redo: 0 })
    expect(stage().past.map((step) => step.id)).toEqual([copy])
  })
})
