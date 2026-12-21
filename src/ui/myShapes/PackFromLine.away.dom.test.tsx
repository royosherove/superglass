// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { MyShapesDialog } from './MyShapesDialog'
import { openMyShapesAt } from './shownPack'

/**
 * "My shapes" where the line that says where a pack is from does not load: the chunk is stood in by one that
 * fails, as a page meets it when the network drops between the app's first download and the line's.
 */

const asked = vi.hoisted(() => ({ times: 0 }))
vi.mock('./PackFromLine', () => {
  asked.times += 1
  throw new Error('the chunk did not come')
})

const FROM = { host: 'github.com', owner: 'tidewater-yard', repo: 'signal-shapes', folder: 'sets/buoys', asked: 'v3', commit: '5eaf00d2'.repeat(5), at: '2026-10-19T16:45:00.000Z' }
const pack = (from: unknown) => ({ id: 'buoys', name: 'buoys pack', from, icons: [], shapes: [], mark: 'mark of buoys', left: [], faults: [] })

let host: HTMLDivElement
let root: Root
let listed: unknown[] = []

const group = (): HTMLElement => document.querySelector<HTMLElement>('.my-shapes__pack')!.closest('section')!

/** Draws the dialog with this pack listed and its group open, and waits for the list and for what the group takes by `import()`. */
async function drawnWith(from: unknown): Promise<void> {
  listed = [pack(from)]
  act(() => useUI.setState({ dialog: null }))
  openMyShapesAt('buoys')
  await act(async () => root.render(<MyShapesDialog />))
  await act(async () => undefined)
  await act(async () => void (await new Promise((turn) => setTimeout(turn))))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  document.head.innerHTML = '<meta name="superglass-packs" content="1">'
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, json: async () => ({ folder: '/srv/packs', packs: listed, left: [], unread: null }) }))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  document.head.innerHTML = ''
  useUI.setState({ dialog: null })
  vi.unstubAllGlobals()
})

describe('where the line that says where a pack is from does not load', () => {
  it('the open group of a pack that carries the word is to the letter that of a pack with no note, and the dialog stands', async () => {
    await drawnWith(null)
    const asToday = group().innerHTML
    expect(asked.times).toBe(0)
    await drawnWith(FROM)
    expect(asked.times).toBeGreaterThan(0)
    expect(group().innerHTML).toBe(asToday)
    expect(document.querySelector('.k-dialog')).not.toBeNull()
    expect(document.querySelectorAll('[data-pack-from]')).toHaveLength(0)
  })
})
