// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Object3D } from 'three'
import { shortcutSections } from '../../commands/cheatsheet/model'
import { registerAllCommands } from '../../commands/defs/index'
import { press, resetApp, toasts } from '../../commands/defs/testkit'
import { commandHint } from '../../commands/meta'
import { paletteRows } from '../../commands/palette/model'
import type { PaletteItem } from '../../commands/palette/model'
import { allCommands, chordConflicts, commandsForChord, getCommand, installHotkeys, isEnabled, runCommand } from '../../commands/registry'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { registryLookup, resolveMenu } from '../../ui/chrome/menuModel'
import type { CommandRow, MenuRow, SubmenuRow } from '../../ui/chrome/menuModel'
import { menusFor } from '../../ui/chrome/menuSpec'
import { registerSmallName, smallName } from './index'
import type { SmallName } from './index'

/*
 * The switch of the readable names and its command.
 * `useUI.names` is the one reader of the browser's key `arch3d.names`, the key a person may have
 * set by hand before there was a command; `view.names`, "Readable names", flips it in both interfaces. It is
 * this browser's switch: not in a document, so not undone, and kept over a reload.
 */

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({
  startNewDocument: vi.fn(),
  openFromFile: vi.fn(async () => {}),
  saveToFile: vi.fn(),
  saveRunToFile: vi.fn(async () => true),
}))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false), onStageClick: vi.fn(() => () => {}) }))

/** A fresh copy of the interface's store, as a page load makes it, over the given storage. */
async function load(storage: unknown) {
  vi.resetModules()
  vi.stubGlobal('localStorage', storage)
  const { useUI: fresh } = await import('../../store/uiStore')
  return () => fresh.getState()
}

/** The key a person could set by hand before there was a command (`localStorage.setItem('arch3d.names', 'off')`): the store's own, held here by its words. */
const NAMES_KEY = 'arch3d.names'

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  }
}

describe('the switch of the readable names, as the browser keeps it', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('is on at first and writes nothing until a person chooses', async () => {
    const storage = memoryStorage()
    const ui = await load(storage)
    expect(ui().names).toBe(true)
    expect(storage.items.has(NAMES_KEY)).toBe(false)
    // Asked for what it is already, it writes nothing either.
    ui().setNames(true)
    expect(storage.items.has(NAMES_KEY)).toBe(false)
  })

  it('stays off in a browser that holds "off" there from before there was a command', async () => {
    const storage = memoryStorage({ [NAMES_KEY]: 'off' })
    const ui = await load(storage)
    expect(ui().names).toBe(false)
    expect(storage.items.get(NAMES_KEY)).toBe('off')
  })

  it('keeps what a person chose over a reload, either way', async () => {
    const storage = memoryStorage()
    const ui = await load(storage)
    ui().setNames(false)
    expect(ui().names).toBe(false)
    expect(storage.items.get(NAMES_KEY)).toBe('off')
    const again = await load(storage)
    expect(again().names).toBe(false)
    again().setNames(true)
    expect(storage.items.get(NAMES_KEY)).toBe('on')
    expect((await load(storage))().names).toBe(true)
  })

  it('takes anything else that is kept there as never chosen, and works when storage refuses', async () => {
    expect((await load(memoryStorage({ [NAMES_KEY]: 'nonsense' })))().names).toBe(true)
    expect((await load(memoryStorage({ [NAMES_KEY]: '' })))().names).toBe(true)
    const ui = await load({
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    })
    expect(ui().names).toBe(true)
    ui().setNames(false)
    expect(ui().names).toBe(false)
  })
})

describe('the command "Readable names"', () => {
  let uninstall = () => {}
  beforeAll(() => {
    registerAllCommands()
    uninstall = installHotkeys(window)
  })
  afterAll(() => uninstall())
  beforeEach(() => {
    resetApp()
    useUI.setState({ names: true })
  })
  afterEach(() => useUI.setState({ names: true }))

  const command = () => getCommand('view.names')!
  const found = (query: string): string[] =>
    paletteRows(allCommands(), query)
      .filter((row): row is PaletteItem => row.type === 'command')
      .map((row) => row.command.id)

  it('is a ticked row of View, after "Labels face the camera", with its hint', () => {
    expect(command().title).toBe('Readable names')
    expect(command().group).toBe('View')
    expect(command().hidden).toBeFalsy()
    expect(commandHint('view.names')).toBe('Names smaller than 11 pixels are drawn at 11')
    const ids = allCommands().map((c) => c.id)
    expect(ids.indexOf('view.names')).toBe(ids.indexOf('view.labels') + 1)
    expect(command().checked?.()).toBe(true)
    useUI.getState().setNames(false)
    expect(command().checked?.()).toBe(false)
  })

  it('is found in the palette by "names", "labels" and "read", and first by its own name', () => {
    for (const query of ['names', 'labels', 'read']) expect(found(query), query).toContain('view.names')
    // As every switch of View is: by what a person would do with it.
    for (const query of ['hide names', 'show names', 'toggle names']) expect(found(query), query).toContain('view.names')
    expect(found('readable names')[0]).toBe('view.names')
    // "Labels face the camera" is still what "labels" finds before it.
    expect(found('labels').indexOf('view.labels')).toBeLessThan(found('labels').indexOf('view.names'))
  })

  it('flips the switch that the names read, and says what the stage now shows', () => {
    expect(useUI.getState().names).toBe(true)
    runCommand('view.names')
    expect(useUI.getState().names).toBe(false)
    expect(toasts()).toEqual(['Names are drawn as the diagram has them.'])
    runCommand('view.names')
    expect(useUI.getState().names).toBe(true)
    expect(toasts()).toEqual(['Names are drawn as the diagram has them.', 'Names smaller than 11 pixels are drawn at 11.'])
  })

  it('is the browser’s switch: nothing of the document changes, and undo does not take it back', () => {
    const before = useDoc.getState().doc
    const text = JSON.stringify(before)
    runCommand('view.names')
    expect(useDoc.getState().doc).toBe(before)
    expect(JSON.stringify(useDoc.getState().doc)).toBe(text)
    runCommand('edit.undo')
    press('Mod+Z')
    expect(useUI.getState().names).toBe(false)
    // Another diagram on the stage: the switch is as it was left.
    resetApp()
    expect(useUI.getState().names).toBe(false)
  })

  it('answers Alt+N alone, in Basic as in AI factory, and stands on the sheet of both', () => {
    expect(command().keys).toEqual(['Alt+N'])
    expect(commandsForChord('Alt+N').map((c) => c.id)).toEqual(['view.names'])
    expect(chordConflicts().filter((clash) => JSON.stringify(clash).includes('view.names'))).toEqual([])
    for (const appMode of ['factory', 'basic'] as const) {
      useUI.setState({ appMode, names: true })
      expect(isEnabled(command()), appMode).toBe(true)
      const event = press('Alt+N')
      expect(event.defaultPrevented, appMode).toBe(true)
      expect(useUI.getState().names, appMode).toBe(false)
      press('Alt+N')
      expect(useUI.getState().names, appMode).toBe(true)
      const row = shortcutSections(allCommands(), true, { appMode, factoryView: 'build' })
        .flatMap((section) => section.rows.map((r) => ({ section: section.title, ...r })))
        .find((r) => r.key === 'view.names')
      expect(row?.section, appMode).toBe('View')
      expect(row?.title, appMode).toBe('Readable names')
      expect(row?.chords, appMode).toEqual(['Alt+N'])
    }
  })
})

describe('the row "Names" of the View menu', () => {
  beforeAll(() => registerAllCommands())
  beforeEach(() => {
    resetApp()
    useUI.setState({ names: true })
  })
  afterEach(() => useUI.setState({ names: true }))

  const viewRows = (appMode: 'factory' | 'basic'): MenuRow[] => {
    useUI.setState({ appMode })
    const view = menusFor(appMode).find((menu) => menu.id === 'view')!
    return resolveMenu(view.entries, { lookup: registryLookup, doc: createDocument(), viewMode: '2d' })
  }
  const names = (rows: MenuRow[]): SubmenuRow => rows.find((row): row is SubmenuRow => row.type === 'submenu' && row.title === 'Names')!
  const commandsOf = (rows: MenuRow[]): CommandRow[] => rows.filter((row): row is CommandRow => row.type === 'command')

  it('holds "Labels face the camera" with Shift+B as it was and "Readable names" with its tick, in both interfaces', () => {
    for (const appMode of ['factory', 'basic'] as const) {
      const rows = viewRows(appMode)
      const inside = commandsOf(names(rows).rows)
      expect(inside.map((row) => row.id), appMode).toEqual(['view.labels', 'view.names'])
      expect(inside.map((row) => row.title), appMode).toEqual(['Labels face the camera', 'Readable names'])
      expect(inside[0].chord, appMode).toBe('Shift+B')
      expect(inside[1].chord, appMode).toBe('Alt+N')
      expect(inside[1].checked, appMode).toBe(true)
      expect(inside[1].enabled, appMode).toBe(true)
      // One level down, and no longer a row of View itself: the menu is as long as it was.
      expect(commandsOf(rows).map((row) => row.id), appMode).not.toContain('view.labels')
      expect(commandsOf(rows).map((row) => row.id), appMode).not.toContain('view.names')
    }
  })

  it('shows the tick gone once the names are off', () => {
    useUI.getState().setNames(false)
    const inside = commandsOf(names(viewRows('factory')).rows)
    expect(inside[1].checked).toBe(false)
  })
})

describe('a shape’s small name and the switch', () => {
  beforeEach(() => useUI.setState({ names: true }))
  afterEach(() => useUI.setState({ names: true }))

  const small = (): SmallName => ({ object: new Object3D(), drawnAt: 14, lies: true, strength: 1 })

  it('hands itself over while the names are on, and not while they are off', () => {
    const takeBack = registerSmallName('a', small())
    expect(smallName('a')).toBeDefined()
    takeBack()
    expect(smallName('a')).toBeUndefined()
    useUI.getState().setNames(false)
    const nothing = registerSmallName('a', small())
    expect(smallName('a')).toBeUndefined()
    nothing()
    expect(smallName('a')).toBeUndefined()
  })
})
