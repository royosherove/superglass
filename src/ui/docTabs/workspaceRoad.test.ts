// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closedWithChanges } from '../../docTabs/words'
import type { ArchDocument } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { shutdownPersistence, startNewDocument } from '../../persistence'
import { recentRows } from '../../persistence/recentList'
import { diagram, edit, labels, recordToasts } from '../../persistence/testing/app'
import { useRemote } from '../../remote/status'
import { disconnectFromWorkspace, openWorkspaceDiagram } from '../../remote/sync'
import { useDoc } from '../../store/docStore'
import { flagsOf, noteOutsideChange, useFlags } from '../../store/flags'
import { useUI } from '../../store/uiStore'
import { saveToWorkspace } from '../agent/workspace'
import { listenWhileFlagged } from '../flags/listen'
import { closeTab, keptOnPageOnly, landNext } from './openTabs'
import { useDocTabs } from './store'
import { bringToFront } from './swap'
import { freshPage, keyOf, settled, tabNames } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())

/**
 * The workspace's road with the link's own opener (`openWorkspaceDiagram`, not a stand-in for it): only the
 * server is made up. What the keeping of the browser says and does when a workspace diagram takes the stage is
 * the real thing here, which is where a message at a switch would come from.
 */

/**
 * A server that holds one diagram, "plan", hands it out as it is now (once `late` has come, where the test holds
 * its answer back) and takes every save. A drawing of the browser that is saved there is "mine", handed out likewise.
 */
function workspaceHolds(held: { doc: ArchDocument; late?: Promise<void>; mine?: ArchDocument }): void {
  const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
  vi.stubGlobal(
    'EventSource',
    class {
      static readonly CLOSED = 2
      readyState = 1
      addEventListener(): void {}
      close(): void {}
    },
  )
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    if (path === '/api/health') return answer({ name: 'arch3d' })
    if (path === '/api/diagrams' && init?.method === 'POST') {
      held.mine = parseDocument(String(init.body)).doc
      return answer({ id: 'mine' }, 201)
    }
    if (path === '/api/diagrams/mine' && (init?.method ?? 'GET') === 'GET' && held.mine) {
      await held.late
      return answer({ document: JSON.parse(serializeDocument(held.mine)) as unknown, revision: 1 })
    }
    if (path === '/api/diagrams/plan' && (init?.method ?? 'GET') === 'GET') {
      await held.late
      return answer({ document: JSON.parse(serializeDocument(held.doc)) as unknown, revision: 1 })
    }
    if (path.startsWith('/api/diagrams/plan')) return answer({ revision: 2 })
    return answer({ error: 'Not here.' }, 404)
  })
}

let toasts: ReturnType<typeof recordToasts>
const workspace: Parameters<typeof workspaceHolds>[0] = { doc: diagram('Plan') }

const up = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

/** The workspace's diagram in one tab and, beside it and in front, a drawing of the browser's own with a change. */
async function mineBesideThePlan(): Promise<ArchDocument> {
  expect(await openWorkspaceDiagram('plan')).toBe(true)
  landNext('tab')
  startNewDocument()
  edit('Mine')
  await settled()
  expect(tabNames()).toEqual(['Plan', 'Untitled diagram*'])
  toasts.clear()
  useUI.setState({ toasts: [] })
  return useDoc.getState().doc
}

beforeEach(() => {
  freshPage()
  workspace.doc = diagram('Plan')
  workspace.late = undefined
  workspace.mine = undefined
  workspaceHolds(workspace)
  toasts = recordToasts()
})

afterEach(() => {
  disconnectFromWorkspace()
  shutdownPersistence()
  toasts.stop()
  vi.unstubAllGlobals()
})

describe('a switch to a workspace diagram’s tab, by the link’s own opener', () => {
  it('shows the diagram as the workspace has it now, linked again, and leaves no message on the screen', async () => {
    await mineBesideThePlan()
    workspace.doc = { ...workspace.doc, name: 'Plan, changed outside' }
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(tabNames()).toEqual(['Plan, changed outside*', 'Untitled diagram'])
    expect(useRemote.getState().documentId).toBe('plan')
    expect(up()).toEqual([])
  })

  it('and the switch back says nothing either: the drawing is as it was, with its Undo step', async () => {
    const mine = await mineBesideThePlan()
    await bringToFront(keyOf('Plan'))
    expect(await bringToFront(keyOf('Untitled diagram'))).toBe(true)
    expect(useDoc.getState().doc).toEqual(mine)
    expect(useDoc.getState().past).toHaveLength(1)
    expect(useRemote.getState().documentId).toBeNull()
    expect(up()).toEqual([])
    expect(toasts.matching(/no longer linked/)).toEqual([])
  })
})

describe('a switch to a workspace diagram’s tab that the person overtakes', () => {
  it('leaves the stage to the diagram they started before the workspace answered: the switch is not made, the workspace’s diagram keeps its tab behind, and nothing is said of it', async () => {
    await mineBesideThePlan()
    let answers = (): void => undefined
    workspace.late = new Promise<void>((resolve) => {
      answers = resolve
    })
    const switched = bringToFront(keyOf('Plan'))
    await settled()
    startNewDocument()
    toasts.clear()
    answers()
    expect(await switched).toBe(false)
    expect(useDoc.getState().doc.nodes).toEqual({})
    expect(useRemote.getState().documentId).toBeNull()
    expect(tabNames()).toEqual(['Plan', 'Untitled diagram*'])
    expect(toasts.messages()).toEqual([])
  })
})

describe('a drawing that was saved into the workspace and waits in a tab behind the stage as the workspace answers', () => {
  it('is the workspace’s own in its tab: the tab comes back linked to the diagram it was saved as, and wears no mark of changes', async () => {
    await mineBesideThePlan()
    let answers = (): void => undefined
    workspace.late = new Promise<void>((resolve) => {
      answers = resolve
    })
    const saved = saveToWorkspace()
    await settled()
    // A new diagram beside it: the drawing has a change, so it keeps its tab.
    landNext('tab')
    startNewDocument()
    await settled()
    expect(tabNames()).toEqual(['Plan', 'Untitled diagram', 'Untitled diagram*'])
    const waits = useDocTabs.getState().strip.tabs[1].key
    expect(await saved).toBe('mine')
    expect(useDocTabs.getState().kept[waits]).toMatchObject({ workspace: 'mine', dirty: false })
    answers()
    expect(await bringToFront(waits)).toBe(true)
    expect(useRemote.getState().documentId).toBe('mine')
    expect(labels()).toContain('Mine')
  })
})

describe('the browser’s drawing that a workspace diagram took the stage from', () => {
  it('is the browser’s one kept drawing, a row of File, Recent diagrams: its tab wears no warning dot', async () => {
    const mine = await mineBesideThePlan()
    await bringToFront(keyOf('Plan'))
    expect(recentRows().map((row) => row.name)).toContain(mine.name)
    expect(keptOnPageOnly(useDocTabs.getState().kept[keyOf('Untitled diagram')])).toBe(false)
  })

  it('says where its changes are kept when its tab is closed from there', async () => {
    await mineBesideThePlan()
    await bringToFront(keyOf('Plan'))
    toasts.clear()
    await closeTab(keyOf('Untitled diagram'))
    expect(tabNames()).toEqual(['Plan*'])
    expect(toasts.messages()).toEqual([closedWithChanges('Untitled diagram')])
  })
})

describe('the flags on what others changed in a workspace diagram whose tab goes behind', () => {
  afterEach(() => useFlags.setState({ runs: {} }))

  it('stand as the tab comes back with the diagram as the workspace has it now, but for the flag of a shape that is gone from it by then', async () => {
    listenWhileFlagged()
    expect(await openWorkspaceDiagram('plan')).toBe(true)
    const plan = useDoc.getState().doc
    const renamed = { ...plan, nodes: Object.fromEntries(Object.values(plan.nodes).map((node) => [node.id, { ...node, label: `${node.label} again` }])) }
    workspace.doc = renamed
    noteOutsideChange(plan, renamed, { by: 'mcp' })
    useDoc.setState((state) => ({ doc: renamed, revision: state.revision + 1 }))
    expect(flagsOf(plan.id)).toHaveLength(2)
    landNext('tab')
    startNewDocument()
    await settled()
    expect(tabNames()).toEqual(['Plan', 'Untitled diagram*'])
    expect(flagsOf(plan.id)).toHaveLength(2)
    const { n_db: _gone, ...left } = renamed.nodes
    workspace.doc = { ...renamed, nodes: left, edges: {} }
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(labels()).toEqual(['API again'])
    expect(flagsOf(plan.id).map((flag) => flag.changed.name)).toEqual(['API again'])
  })
})
