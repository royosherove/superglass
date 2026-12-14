// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fileCommands } from '../../commands/defs/file'
import { commandMeta, commandUnavailable, splitDefs } from '../../commands/meta'
import { getCommand, registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { isPinned, MAX_TABS } from '../../docTabs/tabs'
import { createNode } from '../../model/defaults'
import { DUPLICATE_HINT, WHY_NOT } from '../../docTabs/words'
import { serializeDocument } from '../../model/validate'
import { shutdownPersistence, startNewDocument } from '../../persistence'
import { fileOf } from '../../persistence/openFile'
import { keepPictures, pictureHomes } from '../../persistence/pictures'
import { diagram, diskFile, edit, installPickers, labels, recordToasts, removePickers } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { docTabCommands, duplicateTab, setPinned, TABS } from './commands'
import { useDocTabs } from './store'
import { bringToFront } from './swap'
import { hasChangesToLose } from './taken'
import { tabMenuItems } from './tabMenu'
import { freshPage, keyOf, open, openChanged, settled, tabNames } from './testkit'

/**
 * "Duplicate tab" for a drawing of the browser: the real tabs, the real keeping of the browser and the real
 * commands. The copy is a diagram of its own in a new tab in front, and the first tab is as it was.
 */

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())

let toasts: ReturnType<typeof recordToasts>
const defs = [...docTabCommands(), ...fileCommands()]
const ids = defs.map((command) => command.id)
const asked = vi.fn(async () => new Response('{}'))

/** What was put off by a few moments has happened: a tab that is behind comes to the front before it is copied. */
const turns = async (): Promise<void> => {
  for (let turn = 0; turn < 12; turn++) await settled()
}
/** The row "Duplicate tab" of the menu of the tab that shows `name`, chosen. */
const chooseRow = async (name: string): Promise<void> => {
  const row = tabMenuItems(keyOf(name)).find((item) => item.type !== 'separator' && item.type !== 'label' && item.id === TABS.duplicate)
  if (row && 'onSelect' in row) row.onSelect?.()
  await turns()
}
/** The command of the list of commands, for the tab in front. */
const runIt = async (): Promise<boolean> => {
  const ran = runCommand(TABS.duplicate)
  await turns()
  return ran
}
const beside = (name: string): void => {
  useDocTabs.setState({ next: 'tab' })
  open(diagram(name))
}
const stage = () => useDoc.getState()
const behind = (name: string) => useDocTabs.getState().kept[keyOf(name)]

beforeEach(() => {
  freshPage()
  registerCommands(splitDefs(defs))
  toasts = recordToasts()
  vi.stubGlobal('fetch', asked)
  asked.mockClear()
})

afterEach(() => {
  unregisterCommands(ids)
  removePickers()
  shutdownPersistence()
  toasts.stop()
  vi.unstubAllGlobals()
})

describe('“Duplicate tab”', () => {
  it('opens a copy of the diagram in front in a new tab in front, directly right of it, named after it with “copy” at its end', async () => {
    open(diagram('Plan'))
    for (const name of ['Costs', 'Roadmap']) beside(name)
    await bringToFront(keyOf('Costs'))
    expect(await runIt()).toBe(true)
    expect(tabNames()).toEqual(['Plan', 'Costs', 'Costs copy*', 'Roadmap'])
  })

  it('gives the copy an id of its own and the shapes of the first, with no step of Undo, nothing selected and no layer in focus, which the first keeps', async () => {
    const first = openChanged('Plan')
    useUI.getState().select({ nodeIds: ['n_api'], edgeIds: [] })
    useUI.getState().setFocusLayers([first.layers[0].id])
    expect(stage().past.length).toBeGreaterThan(0)
    await runIt()
    expect(stage().doc.id).not.toBe(first.id)
    expect(labels()).toEqual(labels(first))
    expect([stage().past, stage().future]).toEqual([[], []])
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(useUI.getState().focusLayerIds).toEqual([])
    // The first has them when it comes back.
    await bringToFront(keyOf('Plan'))
    expect(useUI.getState().selection.nodeIds).toEqual(['n_api'])
    expect(useUI.getState().focusLayerIds).toEqual([first.layers[0].id])
  })

  it('calls a second copy “copy 2”, and the copy of a copy by the copy’s own name', async () => {
    open(diagram('Plan'))
    await runIt()
    await chooseRow('Plan')
    expect(tabNames()).toEqual(['Plan', 'Plan copy 2*', 'Plan copy'])
    await chooseRow('Plan copy')
    expect(tabNames()).toEqual(['Plan', 'Plan copy 2', 'Plan copy', 'Plan copy copy*'])
    expect(new Set([stage().doc.id, ...['Plan', 'Plan copy 2', 'Plan copy'].map((name) => behind(name).doc.id)]).size).toBe(4)
  })

  it('makes a diagram of its own: a change in the copy leaves the first to the letter, and a change in the first leaves the copy', async () => {
    const first = serializeDocument(openChanged('Plan'))
    await runIt()
    edit('Drawn in the copy')
    expect(serializeDocument(behind('Plan').doc)).toBe(first)
    const copy = serializeDocument(stage().doc)
    await bringToFront(keyOf('Plan'))
    edit('Drawn in the first')
    expect(serializeDocument(behind('Plan copy').doc)).toBe(copy)
    expect(labels()).not.toContain('Drawn in the copy')
  })

  it('wears the dot of changes that are not saved, asks no server and says nothing', async () => {
    open(diagram('Plan'))
    toasts.clear()
    await runIt()
    expect(hasChangesToLose(stage())).toBe(true)
    expect(asked).not.toHaveBeenCalled()
    expect(toasts.messages()).toEqual([])
  })

  it('wears no dot as the copy of a drawing with nothing drawn', async () => {
    startNewDocument()
    await runIt()
    expect(tabNames()).toEqual(['Untitled diagram', 'Untitled diagram copy*'])
    expect(hasChangesToLose(stage())).toBe(false)
  })

  it('copies the tab that its row was opened on: a tab behind comes to the front first, and its copy stands right of it', async () => {
    openChanged('Plan')
    for (const name of ['Costs', 'Roadmap']) beside(name)
    await chooseRow('Plan')
    expect(tabNames()).toEqual(['Plan', 'Plan copy*', 'Costs', 'Roadmap'])
    expect(labels()).toEqual(labels(behind('Plan').doc))
  })

  it('does nothing while a label is typed', async () => {
    open(diagram('Plan'))
    useUI.setState({ editing: { type: 'node', id: 'n_api' } })
    await runIt()
    await chooseRow('Plan')
    expect(tabNames()).toEqual(['Plan*'])
  })

  it(`is greyed with the sentence of “New tab” at ${MAX_TABS} tabs, in the list of commands and on the row, and never makes one more`, async () => {
    for (let n = 2; n <= MAX_TABS; n++) beside(`Tab ${n}`)
    expect(await runIt()).toBe(false)
    expect(commandUnavailable(TABS.duplicate)).toBe(WHY_NOT.full)
    expect(tabMenuItems(keyOf('Tab 2')).find((item) => item.type !== 'separator' && item.type !== 'label' && item.id === TABS.duplicate)).toMatchObject({ disabled: true, description: WHY_NOT.full })
    await duplicateTab()
    await duplicateTab(keyOf('Tab 2'))
    expect(useDocTabs.getState().strip.tabs).toHaveLength(MAX_TABS)
    expect(tabNames().at(-1)).toBe(`Tab ${MAX_TABS}*`)
  })

  it('is greyed over a practice drawing of a tutorial, with the sentence of “New tab”', async () => {
    const practice = await import('../../persistence/practice')
    vi.spyOn(practice, 'inPractice').mockReturnValue(true)
    expect(await runIt()).toBe(false)
    expect(commandUnavailable(TABS.duplicate)).toBe(WHY_NOT.practice)
    await duplicateTab()
    expect(useDocTabs.getState().strip.tabs).toHaveLength(1)
    vi.restoreAllMocks()
  })

  it('has no key, and says in the list of commands that the copy is a diagram of its own', () => {
    expect(getCommand(TABS.duplicate)?.keys ?? []).toEqual([])
    expect(commandMeta(TABS.duplicate)?.hint).toBe(DUPLICATE_HINT)
  })
})

describe('“Duplicate tab” of a tab that holds its drawing without its largest pictures', () => {
  const PICTURE = 'data:image/png;base64,iVBORw0KGgo='

  /** IndexedDB as far as the keeper of pictures asks it: values by key, each answered in the next moment. */
  function standInDatabase(): void {
    const kept = new Map<string, unknown>()
    const soon = (run: () => void): void => void Promise.resolve().then(run)
    const answer = (result: unknown) => {
      const request: { result: unknown; onsuccess?: () => void } = { result }
      soon(() => request.onsuccess?.())
      return request
    }
    const store = { put: (value: unknown, key: string) => void kept.set(key, structuredClone(value)), delete: (key: string) => void kept.delete(key), get: (key: string) => answer(kept.get(key)) }
    const database = {
      objectStoreNames: { contains: () => true },
      close: () => undefined,
      transaction: () => {
        const transaction: { objectStore: () => typeof store; oncomplete?: () => void } = { objectStore: () => store }
        soon(() => transaction.oncomplete?.())
        return transaction
      },
    }
    vi.stubGlobal('indexedDB', { open: () => answer(database) })
  }

  it('waits for them as the tab comes to the front: the copy has them, and so has the first', async () => {
    standInDatabase()
    const album = diagram('Album')
    album.nodes.n_photo = createNode({ id: 'n_photo', layerId: album.layers[0].id, kind: 'image', label: 'Photo', x: 640, z: 0 })
    const [home] = [...pictureHomes(album)].filter((one) => one.empty)
    expect(await keepPictures(album.id, { [home.key]: PICTURE })).toBe(true)
    open(album)
    beside('Costs')
    const key = keyOf('Album')
    useDocTabs.setState(({ kept }) => ({ kept: { ...kept, [key]: { ...kept[key], picturesUnder: album.id } } }))
    await chooseRow('Album')
    for (let more = 0; more < 5; more++) await turns()
    expect(tabNames()).toEqual(['Album', 'Album copy*', 'Costs'])
    expect(stage().doc.nodes.n_photo.imageSrc).toBe(PICTURE)
    expect(behind('Album').doc.nodes.n_photo.imageSrc).toBe(PICTURE)
  })
})

describe('the first tab, after “Duplicate tab”', () => {
  /** A diagram that was opened from a file on the disk, in a tab beside the first, which is pinned and has one change with its step of Undo. */
  const fromAFile = async () => {
    open(diagram('First'))
    const file = diskFile('Plan.superglass.json', serializeDocument(diagram('Plan')))
    installPickers({ open: file.handle })
    await getCommand(TABS.openInTab)?.run()
    await turns()
    setPinned(true)
    edit('Mine')
    return file
  }
  const first = () => {
    const { strip } = useDocTabs.getState()
    const key = keyOf('Plan')
    const at = key === strip.front ? { ...stage(), file: fileOf(stage().doc.id) } : behind('Plan')
    return { name: at.doc.name, text: serializeDocument(at.doc), changed: at.dirty, file: at.file, undo: at.past.length, pinned: isPinned(strip, key), place: strip.tabs.findIndex((tab) => tab.key === key) }
  }

  it('is as it was when it was in front: its name, its changes, its file, its steps of Undo, its pin and its place; the copy is not pinned', async () => {
    const file = await fromAFile()
    const before = first()
    expect(before).toMatchObject({ changed: true, file: file.handle, undo: 1, pinned: true, place: 0 })
    await runIt()
    expect(tabNames()).toEqual(['Plan', 'Plan copy*', 'First'])
    expect(first()).toEqual(before)
    expect(isPinned(useDocTabs.getState().strip, keyOf('Plan copy'))).toBe(false)
    await bringToFront(keyOf('Plan'))
    expect(first()).toEqual(before)
  })

  it('is as it was when it was behind, and a first with no change is not marked as changed', async () => {
    open(diagram('Plan'))
    beside('Costs')
    const before = first()
    expect(before).toMatchObject({ changed: false, place: 0 })
    await chooseRow('Plan')
    expect(tabNames()).toEqual(['Plan', 'Plan copy*', 'Costs'])
    expect(first()).toEqual(before)
  })

  it('keeps its file to itself: “Save diagram” of the copy asks where its file goes, by the copy’s name, and writes nothing into the file of the first', async () => {
    const file = await fromAFile()
    await runIt()
    expect(fileOf(stage().doc.id)).toBeNull()
    const own = diskFile('Plan copy.superglass.json')
    const pickers = installPickers({ save: own.handle })
    runCommand('file.save')
    await turns()
    expect(pickers.save.mock.calls[0][0].suggestedName).toBe('Plan copy.superglass.json')
    expect(file.writes).toEqual([])
    expect(own.writes).toHaveLength(1)
    expect(JSON.parse(own.writes[0])).toMatchObject({ id: stage().doc.id, name: 'Plan copy' })
    expect(JSON.parse(own.writes[0]).id).not.toBe(behind('Plan').doc.id)
  })
})
