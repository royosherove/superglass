// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_MADE_TABS, MAX_TABS } from '../../docTabs/tabs'
import { EVERY_TAB_TAKEN, moreMade } from '../../docTabs/words'
import { createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { shutdownPersistence, startNewDocument } from '../../persistence'
import { noteWorkspaceLeft } from '../../persistence/opened'
import { diagram, edit, labels, recordToasts, visit } from '../../persistence/testing/app'
import { openDiagramOfWorkspace } from '../../remote/openDiagram'
import { disconnectFromWorkspace, openWorkspaceDiagram } from '../../remote/sync'
import { aMoment, diagramAt, link, THE_SAVE, workspace } from '../../remote/testkit'
import { useDoc } from '../../store/docStore'
import { flagsOf } from '../../store/flags'
import { useUI } from '../../store/uiStore'
import { saveToWorkspace } from '../agent/workspace'
import { hearWorkspace } from '../agentSign/workspaceNews'
import { readWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { noNewTab } from './commands'
import { openLinkOf } from './linked'
import { hearMade, MADE_RUN_MS } from './made'
import { closeTab, landNext } from './openTabs'
import { standAgain } from './remembered'
import { freshTabs, useDocTabs } from './store'
import { bringToFront } from './swap'
import { freshPage, keyOf, open, settled, tabNames } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('../linkedDiagram/workspaceNames', () => ({ readWorkspaceNames: vi.fn() }))

/**
 * A tab for a diagram that an agent made: the real tabs, the real link and the real reader of the workspace,
 * over a workspace of the test's own whose streams say the news as the server does.
 */

type Server = ReturnType<typeof workspace>
let server: Server
let toasts: ReturnType<typeof recordToasts>

/** The requests for a diagram that the page made, without its looks for the server. */
const askedFor = (): string[] => server.asked.filter((request) => request !== 'GET /api/health')

/** The page on the workspace's diagram "plan", linked, with nothing asked or said yet. */
async function onThePlan(): Promise<void> {
  expect(await openWorkspaceDiagram('plan')).toBe(true)
  await aMoment()
  server.asked.length = 0
  toasts.clear()
}

/** An agent makes `count` diagrams, "Made 1" at `made-1` and so on, without a pause between them. */
function agentMakes(count: number, from = 1): void {
  for (let n = from; n < from + count; n += 1) server.make(`made-${n}`, diagram(`Made ${n}`))
}

/** A diagram with one shape more, as an agent draws on. */
const withShape = (doc: ArchDocument, label: string): ArchDocument => {
  const node = createNode({ layerId: doc.layers[0].id, label, x: 600, z: 0 })
  return { ...doc, nodes: { ...doc.nodes, [node.id]: node } }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date(2026, 11, 14, 12, 0, 0))
  freshPage()
  server = workspace({ plan: diagram('Plan') })
  toasts = recordToasts()
  vi.mocked(readWorkspaceNames).mockReset()
})

afterEach(async () => {
  // A run of news that got no tab ends here, so that the next row begins with none counted.
  await vi.advanceTimersByTimeAsync(MADE_RUN_MS)
  disconnectFromWorkspace()
  noteWorkspaceLeft()
  shutdownPersistence()
  toasts.stop()
  document.head.querySelector('meta[name="superglass-server"]')?.remove()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('a diagram that an agent made while the app is open', () => {
  it('gets one tab at the end of the strip, behind, with the name the workspace gave: the stage, the selection, Undo, the link, the address and the tab in front stay as they were, and nothing is said', async () => {
    await onThePlan()
    const shape = edit('Mine')
    useUI.getState().select({ nodeIds: [shape], edgeIds: [] })
    await aMoment()
    server.asked.length = 0
    const before = { doc: useDoc.getState().doc, past: useDoc.getState().past, selection: useUI.getState().selection, front: useDocTabs.getState().strip.front, tabs: tabNames(), link: link(), address: window.location.href }
    agentMakes(1)
    await aMoment()
    expect(tabNames()).toEqual([...before.tabs, 'Made 1'])
    expect({ doc: useDoc.getState().doc, past: useDoc.getState().past, selection: useUI.getState().selection, front: useDocTabs.getState().strip.front, link: link(), address: window.location.href }).toEqual({
      doc: before.doc,
      past: before.past,
      selection: before.selection,
      front: before.front,
      link: before.link,
      address: before.address,
    })
    expect(useDoc.getState().doc).toBe(before.doc)
    expect(askedFor()).toEqual([diagramAt('made-1')])
    expect(toasts.messages()).toEqual([])
    const kept = useDocTabs.getState().kept[keyOf('Made 1')]
    expect(kept).toMatchObject({ workspace: 'made-1', dirty: false, past: [], future: [], picturesUnder: null, selection: { nodeIds: [], edgeIds: [] } })
    expect(kept.view.pose).toBeNull()
  })

  it('gets its tab on a page that is linked to no diagram, which hears the news on the stream of the workspace', async () => {
    const mark = document.createElement('meta')
    mark.name = 'superglass-server'
    document.head.append(mark)
    const front = tabNames()
    const hangUp = hearWorkspace()
    agentMakes(1)
    await aMoment()
    hangUp()
    expect(tabNames()).toEqual([...front, 'Made 1'])
    expect(link()).toBe('null idle')
    expect(toasts.messages()).toEqual([])
  })

  it('gets no second tab: not where its news is heard twice, not where a tab shows it already, and not for the diagram in front', async () => {
    await onThePlan()
    agentMakes(1)
    agentMakes(1)
    await aMoment()
    hearMade('{"id":"made-1","by":"mcp"}')
    hearMade('{"id":"plan","by":"mcp"}')
    await aMoment()
    expect(tabNames()).toEqual(['Plan*', 'Made 1'])
    expect(askedFor()).toEqual([diagramAt('made-1')])
  })

  it('gets no tab from a news of another shape, and such a news throws nothing', async () => {
    await onThePlan()
    for (const news of ['', 'not a news', '[]', '{}', '{"id":7}', '{"id":""}', `{"id":"${'x'.repeat(500)}"}`, 'null']) hearMade(news)
    await aMoment()
    expect(tabNames()).toEqual(['Plan*'])
    expect(askedFor()).toEqual([])
  })

  it('lays no tab and says nothing where the workspace has no such diagram, answers nothing or answers late', async () => {
    await onThePlan()
    hearMade('{"id":"never-there","by":"mcp"}')
    await aMoment()
    expect(askedFor()).toEqual([diagramAt('never-there')])
    server.heldBack(diagramAt('made-1'))
    agentMakes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    server.silent = true
    agentMakes(1, 2)
    await aMoment()
    expect(tabNames()).toEqual(['Plan*'])
    expect(toasts.messages()).toEqual([])
    server.silent = false
    await server.answers(diagramAt('made-1'))
  })

  it('asks nothing and lays nothing in the page that the server opens for its own pictures, in a practice drawing, and while the tabs of a reload are waited for', async () => {
    await onThePlan()
    visit('?doc=plan&ui=0')
    agentMakes(1)
    await aMoment()
    visit('?doc=plan')
    const practice = vi.spyOn(await import('../../persistence/practice'), 'inPractice').mockReturnValue(true)
    agentMakes(1, 2)
    await aMoment()
    practice.mockRestore()
    expect(askedFor()).toEqual([])
    // A tab that a reload waits for: the row of the open tabs names the diagram, and its answer is held back.
    agentMakes(1, 3)
    await aMoment()
    await settled()
    useDocTabs.setState(freshTabs())
    server.asked.length = 0
    server.heldBack(diagramAt('made-3'))
    standAgain()
    agentMakes(1, 4)
    await aMoment()
    expect(askedFor()).toEqual([diagramAt('made-3')])
    await server.answers(diagramAt('made-3'))
    expect(tabNames()).toEqual(['Plan*', 'Made 3'])
    expect(toasts.messages()).toEqual([])
  })
})

describe('many diagrams that an agent made at once', () => {
  it('get four tabs and four requests, and one message says how many got none: 46 of fifty', async () => {
    await onThePlan()
    agentMakes(50)
    await aMoment()
    expect(tabNames()).toEqual(['Plan*', 'Made 1', 'Made 2', 'Made 3', 'Made 4'])
    expect(askedFor()).toEqual([1, 2, 3, 4].map((n) => diagramAt(`made-${n}`)))
    expect(toasts.messages()).toEqual([])
    await vi.advanceTimersByTimeAsync(MADE_RUN_MS)
    expect(toasts.messages()).toEqual([moreMade(50 - MAX_MADE_TABS)])
    await vi.advanceTimersByTimeAsync(60_000)
    expect(toasts.messages().length).toBe(1)
  })

  it('get four tabs and four requests where a thousand come at once', async () => {
    await onThePlan()
    agentMakes(1000)
    await aMoment()
    expect(tabNames().length).toBe(1 + MAX_MADE_TABS)
    expect(askedFor().length).toBe(MAX_MADE_TABS)
    await vi.advanceTimersByTimeAsync(MADE_RUN_MS)
    expect(toasts.messages()).toEqual([moreMade(1000 - MAX_MADE_TABS)])
  })

  it('are asked for one at a time', async () => {
    await onThePlan()
    server.heldBack(diagramAt('made-1'))
    agentMakes(3)
    await aMoment()
    expect(askedFor()).toEqual([diagramAt('made-1')])
    await server.answers(diagramAt('made-1'))
    expect(askedFor()).toEqual([1, 2, 3].map((n) => diagramAt(`made-${n}`)))
    expect(tabNames()).toEqual(['Plan*', 'Made 1', 'Made 2', 'Made 3'])
  })

  it('never take the last free place of the strip: with one tab still to be had a news lays none, "New tab" still makes one, and the sentence of every tab taken is not said', async () => {
    await onThePlan()
    for (let n = 2; n < MAX_TABS; n += 1) {
      landNext('tab')
      open(diagram(`Mine ${n}`))
      await settled()
    }
    // Back on the diagram of the workspace, whose stream says the news.
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    await aMoment()
    expect(tabNames().length).toBe(MAX_TABS - 1)
    server.asked.length = 0
    toasts.clear()
    agentMakes(1)
    await aMoment()
    expect(tabNames().length).toBe(MAX_TABS - 1)
    expect(askedFor()).toEqual([])
    expect(noNewTab()).toBeUndefined()
    landNext('tab')
    startNewDocument()
    await settled()
    expect(tabNames().length).toBe(MAX_TABS)
    await vi.advanceTimersByTimeAsync(MADE_RUN_MS)
    expect(toasts.messages().filter((said) => said.includes('new diagram is'))).toEqual([moreMade(1)])
    expect(toasts.messages().join(' ')).not.toContain(EVERY_TAB_TAKEN)
  })

  it('get a tab again once one of the four was visited or closed, and the diagrams that got none are not asked for afterwards', async () => {
    await onThePlan()
    agentMakes(5)
    await aMoment()
    await vi.advanceTimersByTimeAsync(MADE_RUN_MS)
    expect(await bringToFront(keyOf('Made 1'))).toBe(true)
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    await closeTab(keyOf('Made 2'))
    await aMoment()
    expect(tabNames()).toEqual(['Plan*', 'Made 1', 'Made 3', 'Made 4'])
    server.asked.length = 0
    agentMakes(2, 6)
    await aMoment()
    expect(tabNames()).toEqual(['Plan*', 'Made 1', 'Made 3', 'Made 4', 'Made 6', 'Made 7'])
    expect(askedFor()).toEqual([diagramAt('made-6'), diagramAt('made-7')])
  })

  it('are left out of what is said while a person presents', async () => {
    await onThePlan()
    useUI.getState().setPresenting(true)
    agentMakes(6)
    await aMoment()
    await vi.advanceTimersByTimeAsync(MADE_RUN_MS)
    useUI.getState().setPresenting(false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(tabNames().length).toBe(1 + MAX_MADE_TABS)
    expect(toasts.messages()).toEqual([])
  })
})

describe('the tab of a diagram that an agent made', () => {
  it('shows, at a press, the diagram as the workspace has it now, linked, with no change flag and nothing said of what the agent drew since; a second visit flags what changed meanwhile, as any tab of the workspace', async () => {
    await onThePlan()
    agentMakes(1)
    await aMoment()
    const first = server.holds('made-1')!
    server.change('made-1', withShape(first, 'Drawn since'))
    await aMoment()
    expect(await bringToFront(keyOf('Made 1'))).toBe(true)
    await aMoment()
    expect(link()).toBe('made-1 saved')
    expect(labels()).toContain('Drawn since')
    expect(flagsOf(first.id)).toEqual([])
    expect(toasts.messages()).toEqual([])
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    await aMoment()
    server.change('made-1', withShape(server.holds('made-1')!, 'Drawn later'))
    await aMoment()
    expect(await bringToFront(keyOf('Made 1'))).toBe(true)
    await aMoment()
    expect(flagsOf(first.id).map((flag) => flag.changed.name)).toEqual(['Drawn later'])
  })

  it('is the tab that a door of the workspace goes to, by the id of the diagram and by the link of a Diagram shape: no second tab is made', async () => {
    await onThePlan()
    agentMakes(2)
    await aMoment()
    await openDiagramOfWorkspace('made-1')
    await aMoment()
    await settled()
    expect(tabNames()).toEqual(['Plan', 'Made 1*', 'Made 2'])
    vi.mocked(readWorkspaceNames).mockResolvedValue(new Map([['made-2', 'Made 2']]))
    await openLinkOf({ linkedDiagram: 'made-2.superglass.json' })
    await aMoment()
    expect(tabNames()).toEqual(['Plan', 'Made 1', 'Made 2*'])
    expect(link()).toBe('made-2 saved')
  })

  it('stands again after the page is loaded anew, at its place, as the workspace has the diagram', async () => {
    await onThePlan()
    agentMakes(2)
    await aMoment()
    await settled()
    // The page as a reload begins it: one tab, and the row of the open tabs as it was written.
    useDocTabs.setState(freshTabs())
    standAgain()
    await aMoment()
    expect(tabNames()).toEqual(['Plan*', 'Made 1', 'Made 2'])
    expect(useDocTabs.getState().kept[keyOf('Made 2')].workspace).toBe('made-2')
  })

  it('is not laid a second time for a drawing that this page saved into the workspace, where the news is heard before the answer of the save', async () => {
    const mark = document.createElement('meta')
    mark.name = 'superglass-server'
    document.head.append(mark)
    open(diagram('Mine'))
    await settled()
    // The page is linked to no diagram yet: it hears the news on the stream of the workspace.
    const hangUp = hearWorkspace()
    server.heldBack(THE_SAVE)
    const saving = saveToWorkspace()
    await aMoment()
    // The workspace holds the drawing by now, and a news of it reaches the page, whoever is named in it.
    server.make('mine', useDoc.getState().doc, 'someone')
    await aMoment()
    // The news was heard: the workspace was asked for the diagram, which is the drawing on the stage.
    expect(askedFor()).toEqual([THE_SAVE, diagramAt('mine')])
    expect(tabNames()).toEqual(['Mine*'])
    await server.answers(THE_SAVE)
    await saving
    await aMoment()
    hangUp()
    expect(link()).toBe('mine saved')
    expect(tabNames()).toEqual(['Mine*'])
  })

  it('shows a name of the workspace within the bounds of every name: 200 letters at the most, and no control character', async () => {
    await onThePlan()
    const hostile = `${String.fromCharCode(7)}Named${String.fromCharCode(0x1b)} by a stranger ${'x'.repeat(400)}`
    server.make('made-1', { ...diagram('x'), name: hostile })
    await aMoment()
    const shown = tabNames()[1]
    expect(shown.length).toBe(200)
    expect(shown.startsWith('Named by a stranger x')).toBe(true)
  })

  it('is laid while a shape is in hand, and the hand is not dropped', async () => {
    await onThePlan()
    const shape = edit('Held')
    useDoc.getState().begin()
    useDoc.getState().updateNode(shape, { position: { x: 99, z: 0 } })
    agentMakes(1)
    await aMoment()
    expect(useDoc.getState().inGesture()).toBe(true)
    expect(tabNames()).toEqual(['Plan*', 'Made 1'])
    useDoc.getState().commit()
    expect(useDoc.getState().doc.nodes[shape].position.x).toBe(99)
  })
})

describe('a tab that could not be laid', () => {
  it('does not stand in the way of the next: after a listener of the strip threw once while a tab was laid, the next diagram is asked for and gets its tab', async () => {
    await onThePlan()
    let threw = 0
    const off = useDocTabs.subscribe(() => {
      if (threw > 0) return
      threw += 1
      throw new Error('a listener of the strip threw')
    })
    agentMakes(1)
    await aMoment()
    off()
    expect(threw).toBe(1)
    agentMakes(1, 2)
    await aMoment()
    expect(askedFor()).toEqual([diagramAt('made-1'), diagramAt('made-2')])
    expect(tabNames()).toEqual(['Plan*', 'Made 1', 'Made 2'])
    expect(toasts.messages()).toEqual([])
  })

  it('gives its place back where the workspace could not be asked at all: six more diagrams get four tabs and one message says 2 more, and after a tab is closed the next diagram gets its tab', async () => {
    await onThePlan()
    agentMakes(1)
    // The news was heard in the line above; the workspace is asked in the turn after it, and there the address of the page cannot be read, once.
    const address = vi.spyOn(URLSearchParams.prototype, 'get').mockImplementationOnce(() => {
      throw new Error('the address of the page could not be read')
    })
    await aMoment()
    expect(address.mock.results.map((result) => result.type)).toEqual(['throw'])
    address.mockRestore()
    expect(tabNames()).toEqual(['Plan*'])
    expect(askedFor()).toEqual([])
    agentMakes(6, 2)
    await aMoment()
    expect(tabNames()).toEqual(['Plan*', 'Made 2', 'Made 3', 'Made 4', 'Made 5'])
    await vi.advanceTimersByTimeAsync(MADE_RUN_MS)
    expect(toasts.messages()).toEqual([moreMade(2)])
    await closeTab(keyOf('Made 2'))
    await aMoment()
    agentMakes(1, 8)
    await aMoment()
    expect(tabNames()).toEqual(['Plan*', 'Made 3', 'Made 4', 'Made 5', 'Made 8'])
    expect(askedFor()).toEqual([2, 3, 4, 5, 8].map((n) => diagramAt(`made-${n}`)))
  })
})
