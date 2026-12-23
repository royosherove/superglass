// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { reasonOf } from '../../../commands/defs/reasons'
import { resetApp } from '../../../commands/defs/testkit'
import { commandUnavailable } from '../../../commands/meta'
import { allCommands, getCommand, isEnabled, runCommand } from '../../../commands/registry'
import { makeBlock } from '../../../embed/block/makeBlock'
import { createDocument, createNode } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { buildContextMenu } from '../../../scene/overlay/contextMenu'
import { useUI } from '../../../store/uiStore'
import { menusFor, staticCommandIds } from '../../../ui/chrome/menuSpec'
import type { MenuActionItem, MenuItem } from '../../../ui/kit/Menu'
import { ExportDialog } from '../../ExportDialog'
import { useExportRun } from '../run'
import { EMBED_WORDS } from './embedWords'

vi.mock('../../../embed/block/makeBlock', async (original) => {
  const real = await original<typeof import('../../../embed/block/makeBlock')>()
  return { ...real, makeBlock: vi.fn(real.makeBlock) }
})

/** The command of the list of commands that opens the Export window on the row Embed in HTML. */

const EMBED = 'file.embed'
const EXPORT = 'file.export'

let host: HTMLDivElement
let root: Root

/** A made-up drawing of three shapes. */
function bakery(): ArchDocument {
  const doc = createDocument('Bakery on the quay')
  for (const id of ['oven', 'counter', 'cart']) doc.nodes[id] = createNode({ id, kind: 'box', layerId: doc.layers[0].id })
  return doc
}

const windows = () => document.querySelectorAll('[role="dialog"]')
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
const inHand = () => options().filter((row) => row.getAttribute('aria-selected') === 'true').map((row) => row.dataset.format ?? row.querySelector('.xd__format-name')!.textContent)
const panel = () => document.querySelector<HTMLElement>(`[aria-label="${EMBED_WORDS.field}"]`)
const run = (id: string) => {
  let ran = false
  act(() => void (ran = runCommand(id)))
  return ran
}
const close = () => act(() => useUI.getState().openDialog(null))

/** The views a drawing is exported from, each reached from the app as it opens. */
const PLACES: ReadonlyArray<readonly [place: string, go: () => void]> = [
  ['Build', () => {}],
  ['Story', () => useUI.setState({ appMode: 'factory', factoryView: 'story' })],
  ['Basic', () => useUI.setState({ appMode: 'basic' })],
]

beforeAll(() => registerAllCommands())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  act(() => void resetApp(bakery()))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ExportDialog />))
  vi.clearAllMocks()
})

afterEach(() => {
  act(() => {
    useExportRun.setState({ phase: 'idle', format: null, what: null })
    useUI.setState({ dialog: null, exporting: false })
  })
  act(() => root.unmount())
  host.remove()
})

describe('the command Embed in HTML', () => {
  it('is one command of the group File, with no key, titled by the word of the row', () => {
    const found = allCommands().filter((command) => command.id === EMBED || command.title === EMBED_WORDS.row)
    expect(found.map((command) => [command.id, command.group, command.title, command.keys ?? []])).toEqual([[EMBED, 'File', EMBED_WORDS.row, []]])
  })

  it.each(PLACES)('run in %s opens one Export window with the row in hand, one block made and the keyboard on Copy the block', (_place, go) => {
    act(go)
    expect(run(EMBED)).toBe(true)
    expect(windows()).toHaveLength(1)
    expect(inHand()).toEqual([EMBED_WORDS.row])
    expect(panel()).not.toBeNull()
    expect(makeBlock).toHaveBeenCalledTimes(1)
    expect(document.activeElement?.textContent).toBe(EMBED_WORDS.copyBlock)
  })

  it('does not keep the row: the window that Export opens next is out of hand, and the command opens on the row again', () => {
    run(EMBED)
    close()
    run(EXPORT)
    expect(windows()).toHaveLength(1)
    expect(inHand()).not.toContain(EMBED_WORDS.row)
    expect(panel()).toBeNull()
    close()
    run(EMBED)
    expect(inHand()).toEqual([EMBED_WORDS.row])
    expect(panel()).not.toBeNull()
  })

  it.each([
    ['a picture is being taken', () => useUI.setState({ exporting: true })],
    ['the window shows a run', () => useExportRun.setState({ phase: 'running', format: 'json', what: 'diagram' })],
  ] as const)('is greyed while %s, says what the commands of the formats say, and opens nothing', (_while, start) => {
    act(start)
    const command = getCommand(EMBED)!
    expect(isEnabled(command)).toBe(false)
    expect(commandUnavailable(EMBED)).toBe(reasonOf('file.export.png'))
    expect(commandUnavailable(EMBED)).toBeTruthy()
    expect(run(EMBED)).toBe(false)
    expect(windows()).toHaveLength(0)
  })

  it('is a row of no menu of the bar and of no right-click menu of an empty place: the list of commands is its way', () => {
    const ofTheBar = (['factory', 'basic'] as const).flatMap((mode) => staticCommandIds(menusFor(mode).flatMap((menu) => menu.entries)))
    expect(ofTheBar).toContain(EXPORT)
    expect(ofTheBar).not.toContain(EMBED)
    const rows = (items: MenuItem[]): MenuActionItem[] => items.flatMap((item) => (item.type === undefined || item.type === 'item' ? [item, ...rows(item.submenu ?? [])] : []))
    const ofTheClick = rows(buildContextMenu({ type: 'empty' }, { x: 400, y: 300 }))
    expect(ofTheClick.map((row) => row.id)).toContain(EXPORT)
    expect(ofTheClick.filter((row) => row.id === EMBED || row.label === getCommand(EMBED)?.title)).toEqual([])
  })
})
