// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { copyNotSaved } from '../../docTabs/words'
import type { ArchDocument } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { NAME } from '../../name.mjs'
import { initPersistence, shutdownPersistence } from '../../persistence'
import { noteWorkspaceLeft } from '../../persistence/opened'
import { diagram, edit, labels, recordToasts, visit } from '../../persistence/testing/app'
import { disconnectFromWorkspace, openWorkspaceDiagram } from '../../remote/sync'
import { aMoment, diagramAt, link, THE_SAVE, thingsSettle, workspace } from '../../remote/testkit'
import { useDoc } from '../../store/docStore'
import { savedToWorkspace } from '../agent/words'
import { docTabCommands, TABS } from './commands'
import { freshTabs, useDocTabs } from './store'
import { bringToFront } from './swap'
import { hasChangesToLose } from './taken'
import { tabMenuItems } from './tabMenu'
import { keyOf, open, tabNames } from './testkit'

/**
 * "Duplicate tab" for a diagram of the workspace: the real tabs, the real link and the browser's real keeping,
 * over a workspace of the test's own. The copy is saved there at once as a new diagram by one request, and no
 * request writes the place of the first.
 */

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())

type Server = ReturnType<typeof workspace>
let toasts: ReturnType<typeof recordToasts>
const ids = docTabCommands().map((command) => command.id)
const OTHER = 'The other hand’s work'
const stage = () => useDoc.getState()
const behind = (name: string) => useDocTabs.getState().kept[keyOf(name)]
const saves = (server: Server): number => server.asked.filter((request) => request === THE_SAVE).length

/** A page on its first visit with the workspace's diagram "Plan" linked, in the one tab. */
async function linkedPlan(): Promise<Server> {
  const server = workspace({ plan: diagram('Plan') })
  visit()
  initPersistence()
  useDocTabs.setState(freshTabs())
  registerCommands(splitDefs(docTabCommands()))
  expect(await openWorkspaceDiagram('plan')).toBe(true)
  await aMoment()
  toasts = recordToasts()
  expect(tabNames()).toEqual(['Plan*'])
  expect(link()).toBe('plan saved')
  return server
}

/** The row "Duplicate tab" of the menu of the tab that shows `name`, chosen. */
function chooseRow(name: string): void {
  const row = tabMenuItems(keyOf(name)).find((item) => item.type !== 'separator' && item.type !== 'label' && item.id === TABS.duplicate)
  if (row && 'onSelect' in row) row.onSelect?.()
}

/** The workspace answers `request` with `answer` from here on, in place of what it would say. */
function answersWith(request: string, answer: () => Response): void {
  const asks = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => (`${init?.method ?? 'GET'} ${String(input)}` === request ? answer() : asks(input, init)))
}

/** Another hand (an agent, a second window) writes into the file of the first. */
function otherHandWrites(server: Server): void {
  const file = server.holds('plan')!
  server.change('plan', { ...file, nodes: { ...file.nodes, n_api: { ...file.nodes.n_api, label: OTHER } } })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date(2026, 10, 24, 12, 0, 0))
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  unregisterCommands(ids)
  disconnectFromWorkspace()
  noteWorkspaceLeft()
  shutdownPersistence()
  toasts.stop()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('“Duplicate tab” of a diagram of the workspace', () => {
  it('saves the copy there at once by one request, links its tab to the new diagram and says where it is; no request writes the place of the first', async () => {
    const server = await linkedPlan()
    const first = serializeDocument(server.holds('plan')!)
    runCommand(TABS.duplicate)
    await thingsSettle()
    expect(saves(server)).toBe(1)
    expect(server.made).toEqual(['plan-copy'])
    expect([server.written, server.refused]).toEqual([[], []])
    expect(serializeDocument(server.holds('plan')!)).toBe(first)
    expect(tabNames()).toEqual(['Plan', 'Plan copy*'])
    expect(link()).toBe('plan-copy saved')
    expect(hasChangesToLose(stage())).toBe(false)
    expect(toasts.messages()).toEqual([savedToWorkspace('plan-copy', false)])
  })

  it('makes a second file with another id inside it, and a second copy a third', async () => {
    const server = await linkedPlan()
    runCommand(TABS.duplicate)
    await thingsSettle()
    chooseRow('Plan')
    await thingsSettle()
    expect(server.made).toEqual(['plan-copy', 'plan-copy-2'])
    expect(tabNames()).toEqual(['Plan', 'Plan copy 2*', 'Plan copy'])
    expect(new Set(['plan', 'plan-copy', 'plan-copy-2'].map((place) => server.holds(place)!.id)).size).toBe(3)
    expect(behind('Plan copy').workspace).toBe('plan-copy')
  })

  it('leaves the first linked: a change in the copy is saved into the copy alone, and the first comes back as the workspace has it', async () => {
    const server = await linkedPlan()
    runCommand(TABS.duplicate)
    await thingsSettle()
    edit('Drawn in the copy')
    await thingsSettle()
    expect(server.written).toEqual(['plan-copy'])
    expect(labels(server.holds('plan')!)).not.toContain('Drawn in the copy')
    expect(behind('Plan').workspace).toBe('plan')
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    await aMoment()
    expect(link()).toBe('plan saved')
    expect(hasChangesToLose(stage())).toBe(false)
  })

  it('holds nothing of what another hand writes into the first a moment later', async () => {
    const server = await linkedPlan()
    runCommand(TABS.duplicate)
    await thingsSettle()
    otherHandWrites(server)
    await thingsSettle()
    expect(labels()).not.toContain(OTHER)
    expect(labels(server.holds('plan-copy')!)).not.toContain(OTHER)
    expect(server.written).toEqual([])
  })

  it('copies a tab that is behind as the workspace has it when it comes to the front', async () => {
    const server = await linkedPlan()
    useDocTabs.setState({ next: 'tab' })
    open(diagram('Costs'))
    await aMoment()
    otherHandWrites(server)
    chooseRow('Plan')
    await thingsSettle()
    expect(tabNames()).toEqual(['Plan', 'Plan copy*', 'Costs'])
    expect(labels(server.holds('plan-copy')!)).toContain(OTHER)
    expect(link()).toBe('plan-copy saved')
  })

  it('makes no copy and says nothing where the tab does not come to the front: the person put another drawing on the stage before the workspace answered', async () => {
    const server = await linkedPlan()
    useDocTabs.setState({ next: 'tab' })
    open(diagram('Costs'))
    await aMoment()
    server.heldBack(diagramAt('plan'))
    chooseRow('Plan')
    await aMoment()
    open(diagram('Roadmap'))
    await server.answers(diagramAt('plan'))
    await thingsSettle()
    expect(saves(server)).toBe(0)
    expect(tabNames().some((name) => name.includes('copy'))).toBe(false)
    expect(toasts.messages()).toEqual([])
  })

  it('keeps the copy open as a drawing of the browser, with its dot, where the workspace refuses it, and says once that it was not saved and why', async () => {
    const server = await linkedPlan()
    answersWith(THE_SAVE, () => new Response(JSON.stringify({ error: 'The diagram is too large.' }), { status: 413 }))
    runCommand(TABS.duplicate)
    await thingsSettle()
    expect(tabNames()).toEqual(['Plan', 'Plan copy*'])
    expect(hasChangesToLose(stage())).toBe(true)
    expect(toasts.messages()).toEqual([copyNotSaved('The diagram is too large.')])
    expect(server.made).toEqual([])
    await thingsSettle()
    expect(toasts.all).toHaveLength(1)
    expect(toasts.all[0].tone).toBe('error')
  })

  it('keeps the copy open with its dot where no server answers, and asks nothing a second time by itself', async () => {
    const server = await linkedPlan()
    server.silent = true
    runCommand(TABS.duplicate)
    await thingsSettle()
    await thingsSettle()
    expect(tabNames()).toEqual(['Plan', 'Plan copy*'])
    expect(hasChangesToLose(stage())).toBe(true)
    expect(toasts.messages()).toEqual([copyNotSaved(`The local ${NAME.display} server is not answering, so the diagram was not saved.`)])
    expect(saves(server)).toBe(0)
  })

  it('says as it is that the workspace has the copy where this page could not open it from there', async () => {
    const server = await linkedPlan()
    answersWith(diagramAt('plan-copy'), () => new Response(JSON.stringify({ error: 'Not here.' }), { status: 404 }))
    runCommand(TABS.duplicate)
    await thingsSettle()
    expect(server.made).toEqual(['plan-copy'])
    // The link says first that it found no such diagram; then the save says that the workspace has it.
    expect(toasts.messages().at(-1)).toContain('was saved as "plan-copy" in the workspace')
    expect(toasts.messages().join(' ')).not.toContain('was not saved')
  })
})

describe('“Duplicate tab” while shapes glide after another hand moved them', () => {
  it('holds the shapes where they were going: the press on the row lands them first', async () => {
    vi.useRealTimers()
    vi.useFakeTimers()
    const server = await linkedPlan()
    const file: ArchDocument = server.holds('plan')!
    server.change('plan', { ...file, nodes: { ...file.nodes, n_db: { ...file.nodes.n_db, position: { x: 900, z: 0 } } } })
    await vi.advanceTimersByTimeAsync(100)
    const onTheWay = stage().doc.nodes.n_db.position.x
    expect(onTheWay).toBeGreaterThan(320)
    expect(onTheWay).toBeLessThan(900)
    window.dispatchEvent(new Event('pointerdown'))
    chooseRow('Plan')
    await thingsSettle()
    expect(tabNames()).toEqual(['Plan', 'Plan copy*'])
    expect(stage().doc.nodes.n_db.position).toEqual({ x: 900, z: 0 })
    expect(server.holds('plan-copy')!.nodes.n_db.position).toEqual({ x: 900, z: 0 })
    expect(server.written).toEqual([])
  })
})
