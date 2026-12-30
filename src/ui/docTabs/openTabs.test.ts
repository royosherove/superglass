// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FakeCamera } from '../../commands/defs/testkit'
import { MAX_TABS } from '../../docTabs/tabs'
import { useRun } from '../../factory'
import { closedSeveral, closedWithChanges, EVERY_TAB_TAKEN, onlyOnThisPage, shownAsKept } from '../../docTabs/words'
import { reworded } from '../../factory/words/reworded'
import { newSubDiagram } from '../../model/diagrams'
import type { CameraPose } from '../../model/types'
import { openFromText, openRecent, pausePersistence, recentDiagrams, reopenPrevious, shutdownPersistence, startNewDocument } from '../../persistence'
import { fileOf, rememberFile } from '../../persistence/openFile'
import { inPractice } from '../../persistence/practice'
import { saveShortcut } from '../../persistence/notify'
import { noteWorkspaceDiagram } from '../../persistence/opened'
import { hasRecent, removeRecent } from '../../persistence/recent'
import { putAwayStage, saysAnew } from '../../persistence/replace'
import { askedOnLeaving, diagram, edit, recordToasts } from '../../persistence/testing/app'
import { serializeDocument } from '../../model/validate'
import { openWorkspaceDiagram, sayNothingOf } from '../../remote/sync'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { closeTab, closeTabs, inNewTab, keptOnPageOnly, landNext } from './openTabs'
import { useDocTabs } from './store'
import { bringToFront } from './swap'
import { fillTheList, freshPage, keyOf, open, openChanged, settled, tabNames } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('../../remote/sync', async (original) => ({ ...(await original<typeof import('../../remote/sync')>()), openWorkspaceDiagram: vi.fn(async () => false), sayNothingOf: vi.fn() }))

/** What the keeper handed the workspace's link as this file's modules loaded: asked of a diagram that leaves the stage. */
const keepsItsTab = vi.mocked(sayNothingOf).mock.calls[0]?.[0]

let camera: FakeCamera & { pose: CameraPose }
let toasts: ReturnType<typeof recordToasts>

const POSE: CameraPose = { position: [10, 400, 10], target: [10, 0, 10], projection: 'orthographic', zoom: 2.5 }
const handle = (name: string) => ({ name, kind: 'file' }) as unknown as FileSystemFileHandle
const stage = () => useDoc.getState()

beforeEach(() => {
  camera = freshPage()
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  vi.mocked(openWorkspaceDiagram).mockClear()
})

describe('an opening the keeper hears', () => {
  it('takes the tab in front where that diagram has no changes: one tab, as before there were tabs', () => {
    open(diagram('Plan'))
    expect(tabNames()).toEqual(['Plan*'])
  })

  it('opens beside a diagram with changes that are not saved, by any door, and asks nothing', () => {
    openChanged('Mine')
    open(diagram('Example'))
    expect(tabNames()).toEqual(['Mine', 'Example*'])
    expect(useUI.getState().dialog).toBeNull()
  })

  it('takes the tab of an empty diagram though the store marks it as changed', () => {
    startNewDocument()
    useDoc.getState().renameDocument('Still empty')
    open(diagram('Plan'))
    expect(tabNames()).toEqual(['Plan*'])
  })

  it('opens in a new tab by a door’s word, over an untouched diagram too, and the word is for that opening alone', () => {
    open(diagram('Plan'))
    landNext('tab')
    open(diagram('Beside'))
    open(diagram('After'))
    expect(tabNames()).toEqual(['Plan', 'After*'])
  })

  it('keeps for the tab that left its file, its selection, its layer and flat or 3D: a direct `setDocument` over a changed diagram', () => {
    const mine = openChanged('Mine')
    rememberFile(handle('mine.superglass.json'), mine.id)
    useUI.setState({ selection: { nodeIds: ['n_api'], edgeIds: ['e_reads'] }, viewMode: '2d', activeLayerId: mine.layers[0].id, pinnedLayerId: mine.layers[0].id })
    camera.pose = POSE
    open(diagram('Example'))
    const kept = useDocTabs.getState().kept[keyOf('Mine')]
    expect(kept.file?.name).toBe('mine.superglass.json')
    expect(kept.fileName).toBe('mine.superglass.json')
    expect(kept.selection).toEqual({ nodeIds: ['n_api'], edgeIds: ['e_reads'] })
    expect(kept.view).toMatchObject({ id: mine.id, mode: '2d', layer: mine.layers[0].id, pinned: true, pose: POSE })
    expect(kept.past).toHaveLength(1)
    expect(kept.dirty).toBe(true)
  })

  // Every message the app was ever handed is read (`recordToasts`), not what the store holds a moment later: a
  // sentence that is said and taken off again is drawn for seconds, since the page draws a message's first words.
  it.each([
    ['New diagram', () => startNewDocument(), 'Started a new diagram.'],
    ['a diagram’s text (a file, a drop, a paste)', () => openFromText(serializeDocument(diagram('From text'))), 'Opened "From text".'],
    ['Reopen previous diagram', () => reopenPrevious(), 'Reopened "Welcome example".'],
    ['a row of Recent diagrams', () => openRecent(recentDiagrams()[0].id), 'Reopened "Welcome example".'],
  ])('never says “… is kept: File, Reopen previous.” of a diagram that keeps its tab: %s', async (_door, door, says) => {
    openChanged('Mine')
    toasts.clear()
    door()
    await settled()
    expect(toasts.messages()).toEqual([says])
    expect(tabNames()[0]).toBe('Mine')
    expect(tabNames()).toHaveLength(2)
  })

  it('never says it before the fact either: a workspace diagram is on its way to a tab beside changed work', () => {
    openChanged('Mine')
    toasts.clear()
    putAwayStage()
    expect(toasts.messages()).toEqual([])
  })

  it(`says it before the fact where ${MAX_TABS} tabs are open: the diagram on its way takes the changed work’s place`, () => {
    for (let n = 1; n <= MAX_TABS; n++) openChanged(`Tab ${n}`)
    toasts.clear()
    putAwayStage()
    expect(toasts.messages()).toEqual(['The diagram you were working on is kept: File, Reopen previous.'])
  })

  it('says nothing at an example over changed work, and leaves a message that was up before the opening', async () => {
    startNewDocument()
    const before = useUI.getState().toasts.map((toast) => toast.message)
    expect(before.join(' ')).toContain('is kept: File, Reopen previous.')
    edit()
    toasts.clear()
    open(diagram('Example'))
    await settled()
    expect(toasts.messages()).toEqual([])
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(before)
  })

  it('still says that the diagram is kept where the opening replaced it: the list is then the way back', async () => {
    open(diagram('Plan'))
    startNewDocument()
    await settled()
    expect(useUI.getState().toasts.at(-1)?.message).toContain('is kept: File, Reopen previous.')
  })

  it(`lands in front as it did before there were tabs once ${MAX_TABS} tabs are open`, () => {
    for (let n = 1; n <= MAX_TABS; n++) openChanged(`Tab ${n}`)
    expect(useDocTabs.getState().strip.tabs).toHaveLength(MAX_TABS)
    open(diagram('One more'))
    expect(useDocTabs.getState().strip.tabs).toHaveLength(MAX_TABS)
    expect(tabNames().at(-1)).toBe('One more*')
    expect(hasRecent(stage().doc.id)).toBe(false)
  })
})

describe('a switch to a kept tab', () => {
  it('brings back the document, every Undo and Redo step and the mark of changes that are not saved', async () => {
    const mine = openChanged('Mine')
    edit('Second')
    useDoc.getState().undo()
    const left = stage()
    open(diagram('Example'))
    expect(stage().past).toHaveLength(0)
    await bringToFront(keyOf('Mine'))
    expect(stage().doc).toEqual(left.doc)
    expect(stage().past).toHaveLength(left.past.length)
    expect(stage().future).toHaveLength(left.future.length)
    expect(stage().dirty).toBe(true)
    useDoc.getState().undo()
    expect(Object.keys(stage().doc.nodes)).toEqual(Object.keys(diagram().nodes))
    expect(stage().doc.id).toBe(mine.id)
  })

  it('hands the camera the pose the tab was left at, in the same turn, and gives back flat or 3D, the layer and its pin', async () => {
    const mine = openChanged('Mine')
    useUI.setState({ viewMode: '2d', projection: 'orthographic', activeLayerId: mine.layers[0].id, pinnedLayerId: mine.layers[0].id })
    camera.pose = POSE
    open(diagram('Example'))
    useUI.setState({ viewMode: '3d', projection: 'perspective', pinnedLayerId: null })
    camera.calls.length = 0
    const switching = bringToFront(keyOf('Mine'))
    expect(camera.calls.filter(([name]) => name === 'setPose')).toEqual([['setPose', POSE, { animate: false }]])
    await switching
    expect(useUI.getState()).toMatchObject({ viewMode: '2d', projection: 'orthographic', activeLayerId: mine.layers[0].id, pinnedLayerId: mine.layers[0].id })
  })

  it('gives back the selection and the layers in focus', async () => {
    const mine = openChanged('Mine')
    useUI.setState({ selection: { nodeIds: ['n_db'], edgeIds: [] }, focusLayerIds: [mine.layers[0].id] })
    open(diagram('Example'))
    useUI.setState({ selection: { nodeIds: [], edgeIds: ['e_reads'] }, focusLayerIds: [] })
    await bringToFront(keyOf('Mine'))
    expect(useUI.getState().selection).toEqual({ nodeIds: ['n_db'], edgeIds: [] })
    expect(useUI.getState().focusLayerIds).toEqual([mine.layers[0].id])
  })

  it('gives back the file, so that Save goes on saving in place, and the other tab has none', async () => {
    const mine = openChanged('Mine')
    const file = handle('mine.superglass.json')
    rememberFile(file, mine.id)
    const example = open(diagram('Example'))
    expect(fileOf(example.id)).toBeNull()
    expect(fileOf(mine.id)).toBeNull()
    await bringToFront(keyOf('Mine'))
    expect(fileOf(mine.id)).toBe(file)
    await bringToFront(keyOf('Example'))
    expect(fileOf(example.id)).toBeNull()
    expect(fileOf(mine.id)).toBeNull()
  })

  it('comes back with the scenario that was in hand, by the run store’s own memory of each diagram', async () => {
    await import('../../factory/runStore')
    openChanged('Mine')
    const second = useDoc.getState().addScenario({ name: 'A busy week' })
    useUI.getState().setScenario(second)
    open(diagram('Example'))
    expect(useUI.getState().scenarioId).not.toBe(second)
    await bringToFront(keyOf('Mine'))
    expect(useUI.getState().scenarioId).toBe(second)
  })

  it('comes back inside the diagram the tab was left in, on its layer, at its pose', async () => {
    const mine = diagram('Mine')
    const inside = newSubDiagram('Inside API', 'g_in')
    mine.diagrams = { g_in: inside }
    mine.nodes.n_api.explodesTo = 'g_in'
    open(mine)
    useDoc.getState().enterDiagram('n_api')
    edit('Made inside')
    useUI.setState({ viewMode: '2d' })
    camera.pose = POSE
    const layer = useUI.getState().activeLayerId
    open(diagram('Example'))
    camera.calls.length = 0
    await bringToFront(keyOf('Mine'))
    expect(stage().doc.openDiagramId).toBe('g_in')
    expect(Object.values(stage().doc.nodes).map((node) => node.label)).toEqual(['Made inside'])
    expect(useUI.getState()).toMatchObject({ viewMode: '2d', activeLayerId: layer })
    expect(camera.calls.filter(([name]) => name === 'setPose')).toEqual([['setPose', POSE, { animate: false }]])
  })

  it('does nothing while a shape is in hand or a label is typed', async () => {
    openChanged('Mine')
    open(diagram('Example'))
    useUI.setState({ editing: { type: 'node', id: 'n_api' } })
    expect(await bringToFront(keyOf('Mine'))).toBe(false)
    expect(tabNames()).toEqual(['Mine', 'Example*'])
    useUI.setState({ editing: null })
    useDoc.getState().begin()
    expect(await bringToFront(keyOf('Mine'))).toBe(false)
    useDoc.getState().cancel()
    expect(await bringToFront(keyOf('Mine'))).toBe(true)
  })

  it.each([
    ['a connector is drawn', { gesture: 'connect' }],
    ['a box is drawn around shapes', { gesture: 'marquee' }],
    ['the name of a layer is typed', { renamingLayerId: 'l_any' }],
    ['the name of the drawing is typed', { renamingDocument: true }],
    ['the name of the open diagram is typed', { renamingDiagram: true }],
    ['a dialog is open', { dialog: 'export' }],
    ['the app presents', { presenting: true }],
  ] as const)('does nothing while %s, and that stays', async (_what, hand) => {
    openChanged('Mine')
    open(diagram('Example'))
    useUI.setState(hand)
    expect(await bringToFront(keyOf('Mine'))).toBe(false)
    expect(tabNames()).toEqual(['Mine', 'Example*'])
    expect(useUI.getState()).toMatchObject(hand)
    useUI.setState({ gesture: null, renamingLayerId: null, renamingDocument: false, renamingDiagram: false, dialog: null, presenting: false })
  })

  it('goes while the camera is moved by hand and while a run plays: the tab carries its run', async () => {
    openChanged('Mine')
    open(diagram('Example'))
    useUI.setState({ gesture: 'orbit' })
    useRun.setState({ playing: true })
    expect(await bringToFront(keyOf('Mine'))).toBe(true)
    useUI.setState({ gesture: null })
    useRun.setState({ playing: false })
  })

  it('says nothing and drops nothing in ten switches, from a list that five changed diagrams fill: all five stay', async () => {
    const listed = fillTheList(5)
    openChanged('Mine')
    open(diagram('Example'))
    edit('Changed too')
    toasts.clear()
    for (let n = 0; n < 10; n++) await bringToFront(keyOf(n % 2 === 0 ? 'Mine' : 'Example'))
    expect(toasts.all).toEqual([])
    expect(recentDiagrams().map((recent) => recent.name).filter((name) => listed.includes(name))).toHaveLength(5)
  })

  it(`keeps the changes of every tab in this browser with ${MAX_TABS} changed diagrams open over that full list, which stays whole`, async () => {
    const listed = fillTheList(5)
    for (let n = 1; n <= MAX_TABS; n++) openChanged(`Tab ${n}`)
    toasts.clear()
    for (const tab of useDocTabs.getState().strip.tabs) await bringToFront(tab.key)
    expect(toasts.all).toEqual([])
    const { strip, kept } = useDocTabs.getState()
    expect(strip.tabs).toHaveLength(MAX_TABS)
    for (const waiting of Object.values(kept)) expect(keptOnPageOnly(waiting), waiting.doc.name).toBe(false)
    expect(recentDiagrams().map((recent) => recent.name).filter((name) => listed.includes(name))).toHaveLength(5)
  })
})

describe('with ?mode=3d in the address', () => {
  it('a tab left inside a diagram in flat view comes back flat: the address is startup’s alone', async () => {
    camera = freshPage('?mode=3d')
    const mine = diagram('Mine')
    mine.diagrams = { g_in: newSubDiagram('Inside API', 'g_in') }
    mine.nodes.n_api.explodesTo = 'g_in'
    open(mine)
    useDoc.getState().enterDiagram('n_api')
    edit('Made inside')
    useUI.setState({ viewMode: '2d' })
    open(diagram('Example'))
    useUI.setState({ viewMode: '3d' })
    await bringToFront(keyOf('Mine'))
    expect(stage().doc.openDiagramId).toBe('g_in')
    expect(useUI.getState().viewMode).toBe('2d')
  })
})

describe('a door that opens a diagram whose tab is kept', () => {
  it('goes to that tab, with its Undo steps, and makes no second tab of it', async () => {
    const mine = openChanged('Mine')
    open(diagram('Example'))
    edit('Changed too')
    openRecent(mine.id)
    await settled()
    expect(tabNames()).toEqual(['Mine*', 'Example'])
    expect(stage().past).toHaveLength(1)
    expect(stage().dirty).toBe(true)
    expect(useUI.getState().toasts.map((toast) => toast.message).join(' ')).not.toContain('is kept')
    // The one that left keeps its tab, with its change.
    await bringToFront(keyOf('Example'))
    expect(stage().past).toHaveLength(1)
  })
})

describe('a tab of a workspace diagram', () => {
  function workspaceTabBesideMine(): void {
    const shared = open(diagram('Shared'))
    noteWorkspaceDiagram(shared.id, shared.name, 'shared-place', () => undefined)
    landNext('tab')
    open(diagram('Mine'))
  }

  it('has the link say nothing of letting go a diagram that keeps its tab, and say it of one that keeps none', () => {
    workspaceTabBesideMine()
    expect(keepsItsTab?.(useDocTabs.getState().kept[keyOf('Shared')].doc.id)).toBe(true)
    expect(keepsItsTab?.('d_in_no_tab')).toBe(false)
  })

  it('comes back by the workspace’s own door, as the workspace has it now', async () => {
    workspaceTabBesideMine()
    expect(useDocTabs.getState().kept[keyOf('Shared')].workspace).toBe('shared-place')
    vi.mocked(openWorkspaceDiagram).mockImplementationOnce(async (_place, leaving) => {
      leaving?.()
      const now = diagram('Shared')
      now.id = useDocTabs.getState().kept[keyOf('Shared')].doc.id
      now.name = 'Shared, as the workspace has it'
      useDoc.getState().setDocument(now)
      return true
    })
    await bringToFront(keyOf('Shared'))
    expect(vi.mocked(openWorkspaceDiagram).mock.calls[0][0]).toBe('shared-place')
    expect(tabNames()).toEqual(['Shared, as the workspace has it*', 'Mine'])
  })

  it('comes back as the browser kept it where the workspace does not answer, and says so', async () => {
    workspaceTabBesideMine()
    await bringToFront(keyOf('Shared'))
    expect(tabNames()).toEqual(['Shared*', 'Mine'])
    expect(toasts.messages()).toContain(shownAsKept('Shared'))
  })
})

describe('closing a tab', () => {
  it('forgets a tab that is not in front: its diagram is on the list of recent diagrams, and the app says where its changes are', async () => {
    const mine = openChanged('Mine')
    open(diagram('Example'))
    toasts.clear()
    await closeTab(keyOf('Mine'))
    expect(tabNames()).toEqual(['Example*'])
    expect(hasRecent(mine.id)).toBe(true)
    expect(toasts.messages()).toEqual([closedWithChanges('Mine')])
  })

  it('closes the tab in front by a switch to its neighbour, which puts its diagram on the list', async () => {
    openChanged('Mine')
    const example = open(diagram('Example'))
    edit('Changed too')
    toasts.clear()
    await closeTab(keyOf('Example'))
    expect(tabNames()).toEqual(['Mine*'])
    expect(stage().past).toHaveLength(1)
    expect(hasRecent(example.id)).toBe(true)
    expect(toasts.messages()).toEqual([closedWithChanges('Example')])
  })

  it('says nothing of a diagram that had no changes', async () => {
    openChanged('Mine')
    open(diagram('Example'))
    toasts.clear()
    await closeTab(keyOf('Example'))
    expect(toasts.all).toEqual([])
  })

  it('says the closings together while their message still stands, by how many they are, and begins anew once it has left', async () => {
    for (const name of ['One', 'Two', 'Three']) openChanged(name)
    open(diagram('Example'))
    toasts.clear()
    await closeTab(keyOf('One'))
    await closeTab(keyOf('Two'))
    expect(toasts.messages()).toEqual([closedWithChanges('One'), closedWithChanges('Two', 2)])
    // The second takes the place of the first on the screen: one message stands.
    expect(saysAnew(closedWithChanges('Two', 2), closedWithChanges('One'))).toBe(true)
    toasts.clear()
    await closeTab(keyOf('Three'))
    expect(toasts.messages()).toEqual([closedWithChanges('Three')])
  })

  it('never closes the last tab', async () => {
    open(diagram('Only'))
    await closeTab(keyOf('Only'))
    expect(tabNames()).toEqual(['Only*'])
  })

  it('brings a closed diagram back in a tab of its own, never over the tab in front', async () => {
    const mine = openChanged('Mine')
    open(diagram('Example'))
    await closeTab(keyOf('Mine'))
    openRecent(mine.id)
    await settled()
    expect(tabNames()).toEqual(['Example', 'Mine*'])
  })

  it('brings a tab whose changes are in the page’s memory alone to the front first, and closes it from there', async () => {
    const mine = openChanged('Mine')
    open(diagram('Example'))
    // The list lost its copy (another browser tab's opening made it make way): the tab's own is the only one.
    removeRecent(mine.id)
    expect(keptOnPageOnly(useDocTabs.getState().kept[keyOf('Mine')])).toBe(true)
    await closeTab(keyOf('Mine'))
    expect(tabNames()).toEqual(['Example*'])
    expect(hasRecent(mine.id)).toBe(true)
  })
})

describe('leaving the page', () => {
  /** Diagrams with changes, each in a tab behind an untouched one that is in front. */
  const behind = (...names: string[]) => {
    const changed = names.map(openChanged)
    open(diagram('Example'))
    return changed
  }

  it('asks nothing while this browser keeps the changes of every tab', () => {
    behind('One', 'Two')
    expect(askedOnLeaving()).toBe(false)
  })

  it('is asked about where one tab behind has changes that the page alone keeps, and no longer once that tab is closed', async () => {
    const [, two] = behind('One', 'Two', 'Three')
    removeRecent(two.id)
    expect(keptOnPageOnly(useDocTabs.getState().kept[keyOf('Two')])).toBe(true)
    expect(askedOnLeaving()).toBe(true)
    await closeTab(keyOf('Two'))
    expect(tabNames()).toHaveLength(3)
    expect(askedOnLeaving()).toBe(false)
  })

  it('names to a person who stays the tabs that need a file, in the order of the strip, and none that this browser keeps', () => {
    vi.useFakeTimers()
    const [one, , three] = behind('One', 'Two', 'Three')
    removeRecent(three.id)
    removeRecent(one.id)
    toasts.clear()
    askedOnLeaving()
    expect(toasts.messages()).toEqual([])
    vi.runAllTimers()
    vi.useRealTimers()
    expect(toasts.messages()).toEqual([onlyOnThisPage(['One', 'Three'], saveShortcut())])
  })

  it('is asked about so with a workspace diagram in front, which the workspace keeps', () => {
    const [one] = behind('One')
    removeRecent(one.id)
    pausePersistence()
    expect(askedOnLeaving()).toBe(true)
  })

  it('reads the list of recent diagrams once, however many tabs there are', () => {
    const reads = (): number => {
      const read = vi.spyOn(Storage.prototype, 'getItem')
      askedOnLeaving()
      const count = read.mock.calls.length
      read.mockRestore()
      return count
    }
    behind('One')
    const ofOne = reads()
    expect(ofOne).toBeGreaterThan(0)
    behind('Two', 'Three', 'Four', 'Five')
    expect(reads()).toBe(ofOne)
  })
})

describe('a pinned tab', () => {
  it('stays pinned where an opening takes its tab, and where its diagram is closed and another is in front', async () => {
    open(diagram('Plan'))
    const { setPinned } = await import('./commands')
    setPinned(true)
    open(diagram('Example'))
    expect(tabNames()).toEqual(['Example*'])
    expect(useDocTabs.getState().strip.tabs[0].pinned).toBe(true)
  })

  it('is passed by where several close, and closes by its own “Close” as any tab does', async () => {
    const mine = openChanged('Mine')
    const { setPinned, closeSeveral } = await import('./commands')
    setPinned(true)
    for (const name of ['Two', 'Three']) {
      landNext('tab')
      open(diagram(name))
    }
    await closeSeveral('others')
    expect(tabNames()).toEqual(['Mine', 'Three*'])
    toasts.clear()
    await closeTab(keyOf('Mine'))
    expect(tabNames()).toEqual(['Three*'])
    expect(hasRecent(mine.id)).toBe(true)
    expect(toasts.messages()).toEqual([closedWithChanges('Mine')])
  })
})

describe('closing several tabs by one press', () => {
  /** Five tabs: “One” and “Three” have changes, “Two”, “Four” and “Example” have none; “Example” is in front. */
  const five = () => {
    const changed = [openChanged('One')]
    open(diagram('Two'))
    landNext('tab')
    changed.push(openChanged('Three'))
    for (const name of ['Four', 'Example']) {
      landNext('tab')
      open(diagram(name))
    }
    expect(tabNames()).toEqual(['One', 'Two', 'Three', 'Four', 'Example*'])
    toasts.clear()
    return changed
  }
  const keys = (...names: string[]): string[] => names.map(keyOf)

  it('closes each of them with nothing asked, keeps the changes of each where closing one keeps them, and says one message for the press: how many are closed and of how many the changes are kept', async () => {
    const changed = five()
    await closeTabs(keys('One', 'Two', 'Three', 'Four'), keyOf('Example'))
    expect(tabNames()).toEqual(['Example*'])
    for (const mine of changed) expect(hasRecent(mine.id)).toBe(true)
    expect(toasts.messages()).toEqual([closedSeveral(4, 2)])
    expect(toasts.messages()).toEqual(['4 diagrams are closed. The changes of 2 are kept: File, Recent diagrams.'])
  })

  it('leaves the tab in front in front, as it stood, where it stays open', async () => {
    five()
    edit('In hand')
    const before = stage().doc
    await closeTabs(keys('Three', 'Four'), keyOf('Two'))
    expect(tabNames()).toEqual(['One', 'Two', 'Example*'])
    expect(stage().doc).toBe(before)
    expect(stage().past).toHaveLength(1)
  })

  it('brings the tab that was asked to the front first where the tab in front is among those closed, and closes the others behind it', async () => {
    const [, three] = five()
    edit('In hand')
    const front = stage().doc
    await closeTabs(keys('One', 'Three', 'Four', 'Example'), keyOf('Two'))
    expect(tabNames()).toEqual(['Two*'])
    expect(hasRecent(front.id)).toBe(true)
    expect(hasRecent(three.id)).toBe(true)
    expect(toasts.messages()).toEqual([closedSeveral(4, 3)])
  })

  it('closes a tab whose changes the page alone keeps from the front, as closing one does, and the tab that was in front is in front again', async () => {
    const [one] = five()
    removeRecent(one.id)
    expect(keptOnPageOnly(useDocTabs.getState().kept[keyOf('One')])).toBe(true)
    await closeTabs(keys('One', 'Two'), keyOf('Three'))
    expect(tabNames()).toEqual(['Three', 'Four', 'Example*'])
    expect(hasRecent(one.id)).toBe(true)
  })

  it('says nothing where no closed diagram had changes, and of one closed tab what closing one says', async () => {
    five()
    await closeTabs(keys('Two', 'Four'), keyOf('Example'))
    expect(toasts.all).toEqual([])
    await closeTabs(keys('Three'), keyOf('Example'))
    expect(toasts.messages()).toEqual([closedWithChanges('Three')])
  })

  it('closes nothing while a name is typed', async () => {
    five()
    useUI.setState({ editing: { type: 'node', id: 'any' } })
    await closeTabs(keys('One', 'Two'), keyOf('Example'))
    useUI.setState({ editing: null })
    expect(tabNames()).toEqual(['One', 'Two', 'Three', 'Four', 'Example*'])
  })

  it('says its message in the simple UI by that interface’s own road to the recent drawings', () => {
    const handed = { menu: 'Menu', name: 'the drawing’s name', recent: 'Recent', back: '', chat: '', properties: '', more: '', shape: '', hand: '', enter: '', does: '', look: '', typing: '' }
    expect(reworded(closedSeveral(5, 2), handed)).toBe('5 diagrams are closed. The changes of 2 are kept: the drawing’s name, Recent.')
  })
})

describe('a tutorial’s practice drawing', () => {
  beforeEach(() => {
    freshPage('?tutorial=firstSteps')
    expect(inPractice()).toBe(true)
  })

  it('keeps no tab though it was changed: it is nobody’s work, and the diagram opened over it takes its tab', () => {
    const practice = stage().doc
    edit('Tried in the lesson')
    open(diagram('Example'))
    expect(tabNames()).toEqual(['Example*'])
    expect(hasRecent(practice.id)).toBe(false)
  })

  it('keeps no tab by a door’s word for a new tab either, and the word is for that opening alone', () => {
    edit('Tried in the lesson')
    landNext('tab')
    open(diagram('Example'))
    expect(tabNames()).toEqual(['Example*'])
    openChanged('Mine')
    open(diagram('Next'))
    expect(tabNames()).toEqual(['Mine', 'Next*'])
  })
})

describe('an opening by a person’s word for a tab', () => {
  it('lands beside an untouched diagram, and the word is for that opening alone', async () => {
    open(diagram('Plan'))
    await inNewTab(() => void open(diagram('From a file')))
    expect(tabNames()).toEqual(['Plan', 'From a file*'])
    open(diagram('Example'))
    expect(tabNames()).toEqual(['Plan', 'Example*'])
  })

  it('takes the tab of a blank diagram, one with nothing drawn that was never changed: no empty tab is left', async () => {
    startNewDocument()
    await inNewTab(() => void open(diagram('From a file')))
    expect(tabNames()).toEqual(['From a file*'])
  })

  it('lands beside a diagram that was emptied or renamed: it was changed, and stays as it is', async () => {
    startNewDocument()
    useDoc.getState().renameDocument('Still empty')
    await inNewTab(() => void open(diagram('From a file')))
    expect(tabNames()).toEqual(['Still empty', 'From a file*'])
  })

  it('takes its word back where nothing was opened, and where the opening failed', async () => {
    open(diagram('Plan'))
    await inNewTab(() => undefined)
    await expect(inNewTab(() => Promise.reject(new Error('no such file')))).rejects.toThrow('no such file')
    open(diagram('Example'))
    expect(tabNames()).toEqual(['Example*'])
  })

  it('keeps its word for an opening that is still under way while a second one is asked and ends with nothing opened: the first lands in a tab of its own', async () => {
    open(diagram('Plan'))
    let converted: () => void = () => undefined
    const first = inNewTab(() => new Promise<void>((resolve) => (converted = resolve)).then(() => void open(diagram('Converted'))))
    await inNewTab(() => undefined)
    converted()
    await first
    expect(tabNames()).toEqual(['Plan', 'Converted*'])
    // The word was for those openings alone.
    open(diagram('Example'))
    expect(tabNames()).toEqual(['Plan', 'Example*'])
  })
})

describe('an opening by a person’s word that finds every tab taken', () => {
  it('lands in front and says why, after the door has said where the changed diagram is kept: that is said once', async () => {
    for (let n = 1; n <= MAX_TABS; n++) openChanged(`Tab ${n}`)
    toasts.clear()
    await inNewTab(() => void open(diagram('One more')))
    await settled()
    expect(tabNames().at(-1)).toBe('One more*')
    expect(toasts.messages()).toEqual(['The diagram you were working on is kept: File, Reopen previous.', EVERY_TAB_TAKEN])
  })

  it('says where an untouched diagram went as well, which no door says', async () => {
    for (let n = 1; n < MAX_TABS; n++) openChanged(`Tab ${n}`)
    await inNewTab(() => void open(diagram('Untouched')))
    expect(useDocTabs.getState().strip.tabs).toHaveLength(MAX_TABS)
    toasts.clear()
    await inNewTab(() => void open(diagram('One more')))
    await settled()
    expect(tabNames().at(-1)).toBe('One more*')
    expect(toasts.messages()).toEqual([`${EVERY_TAB_TAKEN} The one that was there is kept: File, Reopen previous.`])
  })

  it('takes a blank tab in front without a word: that is where such an opening lands with a place free as well', async () => {
    for (let n = 1; n < MAX_TABS; n++) openChanged(`Tab ${n}`)
    landNext('tab')
    startNewDocument()
    expect(useDocTabs.getState().strip.tabs).toHaveLength(MAX_TABS)
    toasts.clear()
    await inNewTab(() => void open(diagram('One more')))
    await settled()
    expect(tabNames().at(-1)).toBe('One more*')
    expect(useDocTabs.getState().strip.tabs).toHaveLength(MAX_TABS)
    expect(toasts.messages()).toEqual([])
  })

  it('is the only one told why: without that word an opening lands in front as it did before there were tabs', async () => {
    for (let n = 1; n <= MAX_TABS; n++) openChanged(`Tab ${n}`)
    toasts.clear()
    open(diagram('One more'))
    await settled()
    expect(toasts.messages()).toEqual(['The diagram you were working on is kept: File, Reopen previous.'])
  })
})
