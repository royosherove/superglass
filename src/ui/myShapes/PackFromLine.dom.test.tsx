// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { MyShapesDialog } from './MyShapesDialog'
import { openMyShapesAt } from './shownPack'

/**
 * The line that says where an installed pack is from, in the open group of the pack in "My shapes": in a DOM
 * without layout, with the server stood in.
 */

/** Where a pack was installed from, as a row of the server's list says it: a repository, folders, a commit and a day of this file's own. */
const FROM = { host: 'github.com', owner: 'tidewater-yard', repo: 'signal-shapes', folder: 'sets/buoys', asked: 'v3', commit: '5eaf00d2'.repeat(5), at: '2026-10-19T16:45:00.000Z' }
const pack = (id: string, from: unknown = null) => ({ id, name: `${id} pack`, from, icons: [], shapes: [], mark: `mark of ${id}`, left: [], faults: [] })

let host: HTMLDivElement
let root: Root
/** The packs that the stood-in server lists. */
let listed: unknown[] = []

const row = (id: string): HTMLButtonElement => [...document.querySelectorAll<HTMLButtonElement>('.my-shapes__pack')].find((button) => button.textContent!.includes(`${id} pack`))!
const group = (id: string): HTMLElement => row(id).closest('section')!
const fromLines = () => [...document.querySelectorAll('[data-pack-from]')]
/** How many buttons, links and stops of the Tab key the dialog holds. */
const controls = () => ['button', 'a', 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'].map((query) => document.querySelectorAll(`.k-dialog ${query}`).length)

/** Draws the dialog with these packs listed, open at one of them, and waits for the list and for what a group takes by `import()`. */
async function drawnAt(id: string, packs: unknown[]): Promise<void> {
  listed = packs
  act(() => useUI.setState({ dialog: null }))
  openMyShapesAt(id)
  await act(async () => root.render(<MyShapesDialog />))
  await act(async () => undefined)
  await act(async () => void (await new Promise((turn) => setTimeout(turn))))
}

beforeAll(async () => {
  // The line is a chunk of its own, loaded when a pack first carries what the server said of it: here it is at hand before a row asks.
  await import('./PackFromLine')
})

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

describe('where an installed pack is from, in My shapes', () => {
  it('is said once in the open group of the pack, in one line with one chip that holds the address as text; a closed group says nothing of it', async () => {
    await drawnAt('buoys', [pack('buoys', FROM), pack('cranes', FROM)])
    expect(fromLines().map((line) => line.textContent)).toEqual(['From “tidewater-yard/signal-shapes/sets/buoys”, commit 5eaf00d, installed on 2026-10-19.'])
    expect(fromLines()[0].closest('section')).toBe(group('buoys'))
    expect([...document.querySelectorAll('.k-namechip')].map((chip) => chip.textContent)).toEqual(['tidewater-yard/signal-shapes/sets/buoys'])
    expect(row('cranes').getAttribute('aria-expanded')).toBe('false')
    // The title of a group stays the name alone.
    expect(row('buoys').textContent).not.toContain('tidewater')
  })

  it('adds no button, no link and no stop of the Tab key to the dialog', async () => {
    await drawnAt('buoys', [pack('buoys')])
    const without = controls()
    await drawnAt('buoys', [pack('buoys', FROM)])
    expect(fromLines()).toHaveLength(1)
    expect(controls()).toEqual(without)
  })

  it.each([
    ['a host that is not github.com', { ...FROM, host: 'example.org' }],
    ['a commit of seven digits', { ...FROM, commit: '5eaf00d' }],
    ['a list', [FROM]],
  ])('leaves the open group to the letter as that of a pack with no note where the server says %s', async (_, said) => {
    await drawnAt('buoys', [pack('buoys')])
    const asToday = group('buoys').innerHTML
    await drawnAt('buoys', [pack('buoys', said)])
    expect(group('buoys').innerHTML).toBe(asToday)
    expect(row('buoys').getAttribute('aria-expanded')).toBe('true')
  })
})
