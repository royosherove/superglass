// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shutdownPersistence } from '../../persistence'
import { noteWorkspaceLeft } from '../../persistence/opened'
import { diagram, edit, recordToasts } from '../../persistence/testing/app'
import { openDiagramOfWorkspace } from '../../remote/openDiagram'
import { useRemote } from '../../remote/status'
import { disconnectFromWorkspace, openWorkspaceDiagram } from '../../remote/sync'
import { aMoment, Stream, workspace } from '../../remote/testkit'
import { hearWorkspace } from '../agentSign/workspaceNews'
import { readWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { workspaceBehind } from './behind'
import { MADE_RUN_MS } from './made'
import { closeSeveral } from './commands'
import { closeTab, landNext } from './openTabs'
import { bringToFront } from './swap'
import { freshPage, keyOf, open, settled, tabNames } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('../linkedDiagram/workspaceNames', () => ({ readWorkspaceNames: vi.fn() }))

/**
 * What the page tells the server of its tabs behind the one in front: the real tabs and the real link, over a
 * workspace of the test's own. Its streams say hello when a case says so, as the server does first; the
 * workspace answers the page's word with "Not here.", so every case also holds that nothing is asked again.
 */

let server: ReturnType<typeof workspace>
let toasts: ReturnType<typeof recordToasts>
/** Each list that the page sent, as it was sent, in order. */
let said: string[]
/** The lists that are on their way to the server at this moment, and the most that ever were at once. */
let onTheirWay: number
let mostOnTheirWay: number
/** The lists whose answers a case holds back, oldest first, each with what lets its answer come or makes its request fail; null where the workspace answers at once. */
let held: { answer: () => void; fail: () => void }[] | null

/** The stream that the page opened last says hello: that of the diagram it is linked to, or that of the workspace. */
function hello(): void {
  Stream.open.at(-1)?.emit('hello', { revision: useRemote.getState().revision })
}

/** The page on the workspace's diagram "plan", linked, its stream having said hello. */
async function onThePlan(): Promise<void> {
  expect(await openWorkspaceDiagram('plan')).toBe(true)
  await aMoment()
  hello()
}

/** An agent makes the diagram "Made <n>" at `made-<n>`, and the page has laid its tab. */
async function agentMakes(n: number): Promise<void> {
  server.make(`made-${n}`, diagram(`Made ${n}`))
  await aMoment()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date(2026, 11, 14, 12, 0, 0))
  freshPage()
  server = workspace({ plan: diagram('Plan'), notes: diagram('Notes') })
  toasts = recordToasts()
  vi.mocked(readWorkspaceNames).mockReset()
  said = []
  onTheirWay = mostOnTheirWay = 0
  held = null
  const answers = globalThis.fetch
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) !== '/api/tabs/behind') return answers(input, init)
    said.push(`${init?.method} ${String(init?.body)}`)
    mostOnTheirWay = Math.max(mostOnTheirWay, (onTheirWay += 1))
    const waiting = held
    const answer = waiting === null ? answers(input, init) : new Promise<Response>((comes, fails) => waiting.push({ answer: () => comes(new Response('{}')), fail: () => fails(new TypeError('Failed to fetch')) }))
    return answer.finally(() => (onTheirWay -= 1))
  })
})

/** The answer of the list that a case held back as number `at` comes, or its request fails, and what follows from it has happened. */
async function listEnds(at: number, how: 'answer' | 'fail' = 'answer'): Promise<void> {
  held?.[at]?.[how]()
  await aMoment()
}

afterEach(async () => {
  // Every list that a case held back ends, so that none is on its way as the next case begins.
  const waiting = held
  held = null
  waiting?.forEach((list) => list.answer())
  await vi.advanceTimersByTimeAsync(MADE_RUN_MS)
  disconnectFromWorkspace()
  noteWorkspaceLeft()
  shutdownPersistence()
  toasts.stop()
  document.head.querySelector('meta[name="superglass-server"]')?.remove()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('what the page tells the server of its tabs behind the one in front', () => {
  it('says nothing while it follows no stream that has said hello, and then the tabs that stand', async () => {
    expect(await openWorkspaceDiagram('plan')).toBe(true)
    await agentMakes(1)
    expect(tabNames()).toEqual(['Plan*', 'Made 1'])
    expect(said).toEqual([])
    hello()
    expect(said).toEqual(['PUT ["made-1"]'])
  })

  it('says a tab that the news of a new diagram laid, once: an empty set is never said first, and nothing is asked again while the set stays', async () => {
    await onThePlan()
    expect(said).toEqual([])
    await agentMakes(1)
    expect(said).toEqual(['PUT ["made-1"]'])
    edit('Mine')
    await aMoment()
    expect(said).toEqual(['PUT ["made-1"]'])
    expect(toasts.messages()).toEqual([])
  })

  it('says each tab behind that is closed, once', async () => {
    await onThePlan()
    await agentMakes(1)
    await agentMakes(2)
    await closeTab(keyOf('Made 2'))
    await aMoment()
    await closeTab(keyOf('Made 1'))
    await aMoment()
    expect(said).toEqual(['PUT ["made-1"]', 'PUT ["made-1","made-2"]', 'PUT ["made-1"]', 'PUT []'])
  })

  it('says the diagram that went behind when another tab is brought to the front, at the hello of the stream of that tab', async () => {
    await onThePlan()
    await agentMakes(1)
    said.length = 0
    expect(await bringToFront(keyOf('Made 1'))).toBe(true)
    await aMoment()
    hello()
    expect(workspaceBehind()).toEqual(['plan'])
    expect(said.at(-1)).toBe('PUT ["plan"]')
    expect(said.filter((list) => list === 'PUT ["plan"]')).toHaveLength(1)
  })

  it('says a workspace diagram that the person sent behind by opening another', async () => {
    await onThePlan()
    landNext('tab')
    await openDiagramOfWorkspace('notes')
    await aMoment()
    hello()
    expect(tabNames()).toEqual(['Plan', 'Notes*'])
    expect(said.at(-1)).toBe('PUT ["plan"]')
    expect(said.filter((list) => list === 'PUT ["plan"]')).toHaveLength(1)
  })

  it('says a set that is not empty anew at every hello, and nothing for an empty one', async () => {
    await onThePlan()
    await agentMakes(1)
    hello()
    expect(said).toEqual(['PUT ["made-1"]', 'PUT ["made-1"]'])
    await closeTab(keyOf('Made 1'))
    await aMoment()
    hello()
    hello()
    expect(said).toEqual(['PUT ["made-1"]', 'PUT ["made-1"]', 'PUT []'])
  })

  it('says nothing once its stream has dropped or closed, until a stream says hello again', async () => {
    await onThePlan()
    await agentMakes(1)
    await agentMakes(2)
    said.length = 0
    // The stream has dropped, and the browser asks for it again.
    const stream = Stream.open.at(-1) as Stream
    stream.readyState = 0
    await closeTab(keyOf('Made 2'))
    await aMoment()
    expect(said).toEqual([])
    stream.readyState = 1
    hello()
    expect(said).toEqual(['PUT ["made-1"]'])
    disconnectFromWorkspace()
    await closeTab(keyOf('Made 1'))
    await aMoment()
    expect(said).toEqual(['PUT ["made-1"]'])
  })

  it('never says the tab in front, nor a tab of a drawing that is in no workspace', async () => {
    await onThePlan()
    landNext('tab')
    open(diagram('Sketch'))
    await settled()
    await aMoment()
    const hangUp = hearWorkspace()
    hello()
    landNext('tab')
    open(diagram('Another sketch'))
    await settled()
    await aMoment()
    hangUp()
    expect(tabNames()).toEqual(['Plan', 'Sketch', 'Another sketch*'])
    expect(workspaceBehind()).toEqual(['plan'])
    expect(said).toEqual(['PUT ["plan"]'])
  })
})

describe('one list of the tabs behind is on its way at a time', () => {
  it('sends nothing for two more changes of the tabs while the answer of a list is awaited, and then one list: the set as it stands', async () => {
    await onThePlan()
    held = []
    await agentMakes(1)
    await agentMakes(2)
    await agentMakes(3)
    expect(said).toEqual(['PUT ["made-1"]'])
    await listEnds(0)
    expect(said).toEqual(['PUT ["made-1"]', 'PUT ["made-1","made-2","made-3"]'])
    expect(mostOnTheirWay).toBe(1)
  })

  it('never has two lists on their way when "Close other tabs" closes three tabs behind, and the last list sent is the empty one', async () => {
    await onThePlan()
    await agentMakes(1)
    await agentMakes(2)
    await agentMakes(3)
    said.length = 0
    held = []
    await closeSeveral('others')
    await aMoment()
    expect(tabNames()).toEqual(['Plan*'])
    for (let at = 0; at < held.length; at += 1) await listEnds(at)
    expect({ mostOnTheirWay, lists: said.length, last: said.at(-1) }).toEqual({ mostOnTheirWay: 1, lists: 2, last: 'PUT []' })
  })

  it('sends the next list after a list whose request failed', async () => {
    await onThePlan()
    held = []
    await agentMakes(1)
    await agentMakes(2)
    await listEnds(0, 'fail')
    await agentMakes(3)
    await listEnds(1)
    expect(said).toEqual(['PUT ["made-1"]', 'PUT ["made-1","made-2"]', 'PUT ["made-1","made-2","made-3"]'])
    expect(mostOnTheirWay).toBe(1)
  })

  it('says the set for a stream that said hello while a list was on its way, once that list has ended: the same list again, and an empty one', async () => {
    await onThePlan()
    held = []
    await agentMakes(1)
    hello()
    expect(said).toEqual(['PUT ["made-1"]'])
    await listEnds(0)
    expect(said).toEqual(['PUT ["made-1"]', 'PUT ["made-1"]'])
    await listEnds(1)
    await closeTab(keyOf('Made 1'))
    await aMoment()
    hello()
    await listEnds(2)
    expect(said).toEqual(['PUT ["made-1"]', 'PUT ["made-1"]', 'PUT []', 'PUT []'])
    expect(mostOnTheirWay).toBe(1)
  })
})
