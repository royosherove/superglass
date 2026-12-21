// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BLOCK_BOUND } from '../../../embed/block/blockForm'
import { makeBlock } from '../../../embed/block/makeBlock'
import { createDocument, createNode } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { ExportDialog } from '../../ExportDialog'
import { saveExports } from '../../index'
import { FORMAT_GROUPS, formatList } from '../formats'
import { useExportRun } from '../run'
import { useExportSettings } from '../settings'
import { usePreview } from '../usePreview'
import { useEmbedRow } from './embedRow'
import { embedSaid } from './embedSaid'
import { EMBED_WORDS } from './embedWords'

vi.mock('../../index', async (original) => ({ ...(await original<typeof import('../../index')>()), saveExports: vi.fn(() => Promise.resolve()) }))
vi.mock('../usePreview', async (original) => {
  const real = await original<typeof import('../usePreview')>()
  return { ...real, usePreview: vi.fn(real.usePreview) }
})
vi.mock('../../../embed/block/makeBlock', async (original) => {
  const real = await original<typeof import('../../../embed/block/makeBlock')>()
  return { ...real, makeBlock: vi.fn(real.makeBlock) }
})

/** The row Embed in HTML as the Export window draws it: where it stands, how it is taken in hand and let go, and what the keys that export do while it is. */

let host: HTMLDivElement
let root: Root
let held: string | null

/** A made-up drawing of two shapes. */
function mill(name = 'Mill by the weir'): ArchDocument {
  const doc = createDocument(name)
  for (const id of ['wheel', 'sluice']) doc.nodes[id] = createNode({ id, kind: 'box', layerId: doc.layers[0].id })
  return doc
}

const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
const embedRow = () => options().find((row) => row.textContent.startsWith(EMBED_WORDS.row))
const formatRow = (format: string) => document.querySelector<HTMLElement>(`[role="option"][data-format="${format}"]`)!
const inHand = () => options().filter((row) => row.getAttribute('aria-selected') === 'true').map((row) => row.dataset.format ?? row.querySelector('.xd__format-name')!.textContent)
const panel = () => document.querySelector<HTMLElement>(`[aria-label="${EMBED_WORDS.field}"]`)
const footButtons = () => [...document.querySelectorAll<HTMLButtonElement>('footer button, .k-dialog__footer button')].map((button) => button.textContent)
const key = (target: Element, name: string, more: KeyboardEventInit = {}) => act(() => void target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more })))
const press = async (target: Element, type = 'click') => {
  await act(async () => {
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }))
    await Promise.resolve()
  })
}
const open = () => act(() => useUI.getState().openDialog('export'))
const close = () => act(() => useUI.getState().openDialog(null))
const lastFormat = () => formatList('diagram').at(-1)!.id

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  held = null
  const writeText = (text: string): Promise<void> => {
    held = text
    return Promise.resolve()
  }
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => {
    useUI.setState({ appMode: 'basic', dialog: null })
    useDoc.setState({ doc: mill() })
  })
  act(() => root.render(<ExportDialog />))
  vi.clearAllMocks()
})

afterEach(() => {
  act(() => {
    useExportRun.setState({ phase: 'idle', format: null, what: null })
    useUI.setState({ dialog: null })
  })
  act(() => root.unmount())
  host.remove()
})

describe('the row under the formats of the diagram', () => {
  it('is the eleventh row, in a sixth group, and has no tick box', () => {
    open()
    const rows = options()
    expect(rows).toHaveLength(FORMAT_GROUPS.flatMap((group) => group.formats).length + 1)
    expect(rows).toHaveLength(11)
    expect([...document.querySelectorAll('.xd__group-title')].map((title) => title.textContent)).toEqual([...FORMAT_GROUPS.map((group) => group.title), EMBED_WORDS.group])
    expect(rows.at(-1)!.textContent).toBe(`${EMBED_WORDS.row}${EMBED_WORDS.about}`)
    expect([rows.at(-1)!.querySelector('input'), rows.at(-1)!.getAttribute('aria-checked')]).toEqual([null, null])
    expect(rows.slice(0, -1).every((row) => row.querySelector('input[type="checkbox"]') !== null)).toBe(true)
  })

  it('opens out of hand: the window opens on a format, and no block is made', () => {
    open()
    expect([inHand().length, embedRow()!.getAttribute('aria-selected'), panel()]).toEqual([1, 'false', null])
    expect(makeBlock).toHaveBeenCalledTimes(0)
  })

  it('is not there under another entry of What to export, and is let go when the entry leaves the diagram', () => {
    act(() => useUI.setState({ appMode: 'factory', factoryView: 'build' }))
    open()
    act(() => useEmbedRow.getState().take())
    expect(panel()).not.toBeNull()
    act(() => useExportSettings.getState().setWhat('factory'))
    expect([embedRow(), panel(), useEmbedRow.getState().inHand]).toEqual([undefined, null, false])
    act(() => useExportSettings.getState().setWhat('diagram'))
    expect([embedRow()!.getAttribute('aria-selected'), panel()]).toEqual(['false', null])
  })
})

describe('taking the row in hand', () => {
  it('by ArrowDown from the last format, and ArrowUp goes back to it', () => {
    open()
    act(() => useExportSettings.getState().setFormat(lastFormat()))
    key(formatRow(lastFormat()), 'ArrowDown')
    expect([inHand(), document.activeElement === embedRow()]).toEqual([[EMBED_WORDS.row], true])
    key(embedRow()!, 'ArrowDown')
    expect(inHand()).toEqual([EMBED_WORDS.row])
    key(embedRow()!, 'ArrowUp')
    expect([inHand(), document.activeElement === formatRow(lastFormat())]).toEqual([[lastFormat()], true])
  })

  it('by ArrowDown and ArrowUp where the keyboard stands on no control of the window', () => {
    open()
    act(() => useExportSettings.getState().setFormat(lastFormat()))
    key(document.body, 'ArrowDown')
    expect(inHand()).toEqual([EMBED_WORDS.row])
    key(document.body, 'ArrowDown')
    expect(inHand()).toEqual([EMBED_WORDS.row])
    key(document.body, 'ArrowUp')
    expect(inHand()).toEqual([lastFormat()])
  })

  it('by End, by its first letter and by a press; Home goes to the first format', async () => {
    open()
    const first = formatList('diagram')[0].id
    key(formatRow(first), 'End')
    expect(inHand()).toEqual([EMBED_WORDS.row])
    key(embedRow()!, 'Home')
    expect(inHand()).toEqual([first])
    key(formatRow(first), 'e')
    expect(inHand()).toEqual([EMBED_WORDS.row])
    await press(formatRow('pdf'))
    expect(inHand()).toEqual(['pdf'])
    await press(embedRow()!)
    expect(inHand()).toEqual([EMBED_WORDS.row])
  })

  it('leaves the ticks as they are, and Space on it turns none', async () => {
    open()
    const ticked = () => options().filter((row) => row.getAttribute('aria-checked') === 'true').map((row) => row.dataset.format)
    const before = ticked()
    await press(embedRow()!)
    key(embedRow()!, ' ')
    expect([ticked(), inHand()]).toEqual([before, [EMBED_WORDS.row]])
  })
})

describe('with the row in hand', () => {
  it('the panel stands in the place of the options, no preview is asked for, and the foot holds Close alone', async () => {
    open()
    expect(document.querySelector('[role="group"][aria-label$=" options"]')).not.toBeNull()
    await press(embedRow()!)
    vi.mocked(usePreview).mockClear()
    act(() => root.render(<ExportDialog />))
    expect(panel()).not.toBeNull()
    expect(document.querySelector('[role="group"][aria-label$=" options"]')).toBeNull()
    expect(usePreview).toHaveBeenCalledTimes(0)
    expect(footButtons()).toEqual([EMBED_WORDS.close])
    expect(document.querySelector('.xd__file')).toBeNull()
  })

  it('Enter on the row, a double press on it and Ctrl with Enter anywhere copy the block and start no export', async () => {
    open()
    const block = (embedSaid(useDoc.getState().doc) as { block: string }).block
    await press(embedRow()!)
    const ways: (() => unknown)[] = [() => key(embedRow()!, 'Enter'), () => press(embedRow()!, 'dblclick'), () => key(panel()!, 'Enter', { ctrlKey: true }), () => key(embedRow()!, 'Enter', { metaKey: true })]
    for (const way of ways) {
      held = null
      await act(async () => {
        await way()
        await Promise.resolve()
      })
      expect(held).toBe(block)
    }
    expect(saveExports).toHaveBeenCalledTimes(0)
  })

  it('the same keys do nothing where the drawing has no block', async () => {
    act(() => useDoc.setState({ doc: mill('k'.repeat(BLOCK_BOUND)) }))
    open()
    await press(embedRow()!)
    key(embedRow()!, 'Enter')
    await press(embedRow()!, 'dblclick')
    key(embedRow()!, 'Enter', { ctrlKey: true })
    expect([held, vi.mocked(saveExports).mock.calls.length]).toEqual([null, 0])
  })

  it('Enter on a format exports again once a format is in hand', async () => {
    open()
    await press(embedRow()!)
    key(embedRow()!, 'ArrowUp')
    key(formatRow(lastFormat()), 'Enter')
    expect([held, vi.mocked(saveExports).mock.calls.length]).toEqual([null, 1])
  })
})

describe('the row is not kept', () => {
  it('is out of hand after the window was closed and opened again', async () => {
    open()
    await press(embedRow()!)
    close()
    expect(useEmbedRow.getState().inHand).toBe(false)
    open()
    expect([inHand().length, embedRow()!.getAttribute('aria-selected'), panel()]).toEqual([1, 'false', null])
  })

  it('is let go when the window shows a run that was started elsewhere', async () => {
    open()
    await press(embedRow()!)
    act(() => useExportRun.setState({ phase: 'running', format: 'png', what: 'diagram' }))
    expect([useEmbedRow.getState().inHand, panel()]).toEqual([false, null])
  })
})

describe('the two fields of the panel', () => {
  const height = () => document.querySelector<HTMLInputElement>('.xd__options input[type="text"]')!
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!

  it('keep what they hold while the window is open and a format is in hand, and are at rest in a window opened again', async () => {
    open()
    await press(embedRow()!)
    act(() => {
      setValue.call(height(), '480')
      height().dispatchEvent(new Event('input', { bubbles: true }))
    })
    await press(formatRow(lastFormat()))
    expect(panel()).toBeNull()
    await press(embedRow()!)
    expect(height().value).toBe('480')
    close()
    open()
    await press(embedRow()!)
    expect(height().value).toBe('')
  })
})

describe('the store said before the window opens', () => {
  it('opens the window on the row, on the diagram whatever the view, with the keyboard on Copy the block', () => {
    act(() => useUI.setState({ appMode: 'factory', factoryView: 'story' }))
    act(() => useEmbedRow.getState().take())
    open()
    expect(inHand()).toEqual([EMBED_WORDS.row])
    expect(panel()).not.toBeNull()
    expect(document.activeElement?.textContent).toBe(EMBED_WORDS.copyBlock)
    expect(makeBlock).toHaveBeenCalledTimes(1)
  })
})
