// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closedWithChanges, shownAsKept } from '../../docTabs/words'
import { QUIET_MS } from '../../flags/flagRules'
import { whatChanged } from '../../flags/whatChanged'
import { removedSaid } from '../../flags/words'
import { createNode } from '../../model/defaults'
import { flattenToRoot } from '../../model/diagrams'
import { SHAPE_KINDS } from '../../model/shapeFilter'
import type { ArchDocument } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { shutdownPersistence, startNewDocument } from '../../persistence'
import { recentRows } from '../../persistence/recentList'
import { replaceDocument } from '../../persistence/replace'
import { diagram, edit, labels, recordToasts } from '../../persistence/testing/app'
import { full } from '../../persistence/testing/documents'
import { openDiagramOfWorkspace } from '../../remote/openDiagram'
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
import { freshPage, keyOf, open, openChanged, settled, tabNames } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
// The one door of the flags, as it is, with its calls counted.
vi.mock('../../store/flags', async (original) => {
  const flags = await original<typeof import('../../store/flags')>()
  return { ...flags, noteOutsideChange: vi.fn(flags.noteOutsideChange) }
})

/**
 * The workspace's road with the link's own opener (`openWorkspaceDiagram`, not a stand-in for it): only the
 * server is made up. What the keeping of the browser says and does when a workspace diagram takes the stage is
 * the real thing here, which is where a message at a switch would come from.
 */

/**
 * A server that holds one diagram, "plan", hands it out as it is now (once `late` has come, where the test holds
 * its answer back) and takes every save. A drawing of the browser that is saved there is "mine", handed out likewise.
 * Where it `keeps` what it is sent, a save of "plan" is the diagram it holds from then on; while it is `down` it
 * answers nothing.
 */
function workspaceHolds(held: { doc: ArchDocument; late?: Promise<void>; mine?: ArchDocument; keeps?: boolean; down?: boolean }): void {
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
    if (held.down) return answer({ error: 'Not now.' }, 503)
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
    if (path === '/api/diagrams/plan' && held.keeps) held.doc = asTheFileHolds(parseDocument(String(init?.body)).doc)
    if (path.startsWith('/api/diagrams/plan')) return answer({ revision: 2 })
    return answer({ error: 'Not here.' }, 404)
  })
}

/** A drawing as the workspace holds it once it was sent there: written to its file and read again. */
const asTheFileHolds = (doc: ArchDocument): ArchDocument => parseDocument(serializeDocument(flattenToRoot(doc))).doc

let toasts: ReturnType<typeof recordToasts>
const workspace: Parameters<typeof workspaceHolds>[0] = { doc: diagram('Plan') }

const up = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

/** What stands flagged on a drawing, a line a flag: how its item changed, the item's name, and who is named for it. */
const flagged = (drawing: string): string[] => flagsOf(drawing).map((flag) => `${flag.changed.how} ${flag.changed.name} ${flag.by ?? 'nobody named'}`)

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
  workspace.keeps = false
  workspace.down = false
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

  it('stand as the tab comes back with the diagram as the workspace has it now, and a shape that is gone from it by then is flagged as removed', async () => {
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
    expect(flagged(plan.id)).toEqual(['changed API again mcp', 'removed Orders again nobody named'])
  })
})

describe('a workspace diagram that others changed while its tab was behind', () => {
  afterEach(() => {
    vi.useRealTimers()
    useFlags.setState({ runs: {} })
  })

  /** The workspace's diagram in a tab behind a new drawing of the browser's own: the diagram as its tab keeps it. */
  async function planGoesBehind(): Promise<ArchDocument> {
    expect(await openWorkspaceDiagram('plan')).toBe(true)
    const plan = useDoc.getState().doc
    landNext('tab')
    startNewDocument()
    await settled()
    expect(tabNames()).toEqual([plan.name, 'Untitled diagram*'])
    vi.mocked(noteOutsideChange).mockClear()
    return plan
  }

  /** The plan as somebody else leaves it in the workspace: "API" has another name, "Orders" is gone with its connector, and "Cache" is new. */
  function changedOutside(plan: ArchDocument): ArchDocument {
    const { n_db: _gone, ...left } = plan.nodes
    const cache = createNode({ id: 'n_cache', layerId: plan.layers[0].id, label: 'Cache', x: 0, z: 320 })
    return { ...plan, nodes: { ...left, n_api: { ...plan.nodes.n_api, label: 'Gateway' }, [cache.id]: cache }, edges: {} }
  }

  const CHANGED = ['changed Gateway nobody named', 'added Cache nobody named', 'removed Orders nobody named']

  it('comes back, by a switch to its tab, with what they changed flagged in one run and nobody named', async () => {
    const plan = await planGoesBehind()
    workspace.doc = changedOutside(plan)
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(labels()).toEqual(['Gateway', 'Cache'])
    expect(flagged(plan.id)).toEqual(CHANGED)
    expect(useFlags.getState().runs[plan.id]).toHaveLength(1)
    expect(noteOutsideChange).toHaveBeenCalledTimes(1)
  })

  it('comes back flagged the same where a door of the workspace opens it and its tab takes it', async () => {
    const plan = await planGoesBehind()
    workspace.doc = changedOutside(plan)
    expect(await openDiagramOfWorkspace('plan')).toBe(true)
    await settled()
    expect(tabNames()).toEqual(['Plan*', 'Untitled diagram'])
    expect(flagged(plan.id)).toEqual(CHANGED)
    expect(noteOutsideChange).toHaveBeenCalledTimes(1)
  })

  it('says what they removed once, a moment after it stands, and the switch itself says nothing', async () => {
    const plan = await planGoesBehind()
    workspace.doc = changedOutside(plan)
    toasts.clear()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(toasts.messages()).toEqual([])
    await vi.advanceTimersByTimeAsync(QUIET_MS)
    const removed = flagsOf(plan.id).filter((flag) => flag.changed.how === 'removed')
    expect(toasts.messages()).toEqual([removedSaid(removed.map((flag) => flag.changed), null)])
    await vi.advanceTimersByTimeAsync(QUIET_MS)
    expect(toasts.messages()).toHaveLength(1)
  })

  it('comes back with no flag where nobody changed it', async () => {
    const plan = await planGoesBehind()
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(noteOutsideChange).toHaveBeenCalledTimes(1)
    expect(flagged(plan.id)).toEqual([])
  })

  it('comes back with no flag whatever it holds: a drawing with one of everything is, through the file, the drawing that its tab kept', async () => {
    const everything = parseDocument(full()).doc
    const shapes = SHAPE_KINDS.map((kind, at) => createNode({ id: `n_kind_${at}`, layerId: everything.layers[0].id, kind, label: kind, x: 240 * at, z: 2400 }))
    workspace.doc = { ...everything, nodes: { ...everything.nodes, ...Object.fromEntries(shapes.map((shape) => [shape.id, shape])) }, cover: { for: 'The board', by: 'The platform team', intro: 'How a request becomes a merged change.' } }
    const kept = await planGoesBehind()
    // The page's own save of it, as the link writes one, and the workspace's file of that save.
    workspace.doc = asTheFileHolds(parseDocument(serializeDocument(flattenToRoot(kept), { compact: true })).doc)
    expect(await bringToFront(keyOf(kept.name))).toBe(true)
    expect(whatChanged(kept, useDoc.getState().doc)).toEqual([])
    expect(flagged(kept.id)).toEqual([])
  })

  it('comes back with no flag for what the person did a moment before they left: the link sends it as the diagram leaves', async () => {
    workspace.keeps = true
    expect(await openWorkspaceDiagram('plan')).toBe(true)
    edit('Mine')
    const plan = useDoc.getState().doc
    landNext('tab')
    startNewDocument()
    await settled()
    await vi.waitFor(() => expect(labels(workspace.doc)).toContain('Mine'))
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(labels()).toContain('Mine')
    expect(flagged(plan.id)).toEqual([])
  })

  it('comes back selected as it left and flagged all the same, while another flag stands on the page', async () => {
    listenWhileFlagged()
    expect(await openWorkspaceDiagram('plan')).toBe(true)
    const plan = useDoc.getState().doc
    const renamed: ArchDocument = { ...plan, nodes: { ...plan.nodes, n_db: { ...plan.nodes.n_db, label: 'Orders again' } } }
    noteOutsideChange(plan, renamed, { by: 'mcp' })
    useDoc.setState((state) => ({ doc: renamed, revision: state.revision + 1 }))
    useUI.setState({ selection: { nodeIds: ['n_api'], edgeIds: [] } })
    landNext('tab')
    startNewDocument()
    await settled()
    workspace.doc = { ...renamed, nodes: { ...renamed.nodes, n_api: { ...renamed.nodes.n_api, label: 'Gateway' } } }
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(useUI.getState().selection.nodeIds).toEqual(['n_api'])
    expect(flagged(plan.id)).toEqual(['changed Orders again mcp', 'changed Gateway nobody named'])
  })
})

describe('nothing is told the flags', () => {
  afterEach(() => useFlags.setState({ runs: {} }))

  /** The workspace's diagram in a tab behind a new drawing of the browser's own, and changed in the workspace meanwhile. */
  async function planChangedBehind(): Promise<ArchDocument> {
    expect(await openWorkspaceDiagram('plan')).toBe(true)
    const plan = useDoc.getState().doc
    landNext('tab')
    startNewDocument()
    await settled()
    workspace.doc = { ...plan, nodes: { ...plan.nodes, n_api: { ...plan.nodes.n_api, label: 'Gateway' } } }
    vi.mocked(noteOutsideChange).mockClear()
    return plan
  }

  it('where the workspace does not answer: the copy that the tab kept comes, and the app says so', async () => {
    const plan = await planChangedBehind()
    workspace.down = true
    toasts.clear()
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(labels()).toEqual(['API', 'Orders'])
    expect(toasts.messages()).toEqual([shownAsKept('Plan')])
    expect(noteOutsideChange).not.toHaveBeenCalled()
    expect(flagged(plan.id)).toEqual([])
  })

  it('where the stage holds a copy of the browser’s own that is not linked to the workspace', async () => {
    const plan = await planChangedBehind()
    replaceDocument(workspace.doc)
    await settled()
    expect(tabNames()).toEqual(['Plan*', 'Untitled diagram'])
    expect(useRemote.getState().documentId).toBeNull()
    expect(noteOutsideChange).not.toHaveBeenCalled()
    expect(flagged(plan.id)).toEqual([])
  })

  it('where the workspace hands out another drawing than the tab kept', async () => {
    const plan = await planChangedBehind()
    workspace.doc = { ...workspace.doc, id: 'd_other' }
    expect(await bringToFront(keyOf('Plan'))).toBe(true)
    expect(useDoc.getState().doc.id).toBe('d_other')
    expect(noteOutsideChange).not.toHaveBeenCalled()
    expect(flagged(plan.id)).toEqual([])
    expect(flagged('d_other')).toEqual([])
  })

  it('at a switch between two drawings of the browser’s own', async () => {
    openChanged('Mine')
    open(diagram('Example'))
    expect(tabNames()).toEqual(['Mine', 'Example*'])
    vi.mocked(noteOutsideChange).mockClear()
    expect(await bringToFront(keyOf('Mine'))).toBe(true)
    expect(noteOutsideChange).not.toHaveBeenCalled()
    expect(useFlags.getState().runs).toEqual({})
  })
})
