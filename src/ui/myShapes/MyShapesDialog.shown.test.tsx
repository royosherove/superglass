// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { MyShapesDialog } from './MyShapesDialog'
import { openMyShapesAt } from './shownPack'

/** "My shapes" opened at one pack of the workspace, in a DOM without layout, with the server stood in. */

const pack = (id: string) => ({ id, name: `${id} pack`, from: null, icons: ['a.svg'], shapes: [], mark: `mark of ${id}`, left: [], faults: [] })
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#1c7ed6"/></svg>'

let host: HTMLDivElement
let root: Root
let asked: string[] = []
const scrolled = vi.fn()

const row = (id: string): HTMLButtonElement => [...document.querySelectorAll<HTMLButtonElement>('.my-shapes__pack')].find((button) => button.textContent!.includes(`${id} pack`))!
const isOpen = (id: string): boolean => row(id).getAttribute('aria-expanded') === 'true'
/** Draws the dialog as the store says it is, and waits for the list of packs. */
async function drawn(): Promise<void> {
  await act(async () => root.render(<MyShapesDialog />))
  await act(async () => undefined)
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  asked = []
  document.head.innerHTML = '<meta name="superglass-packs" content="1">'
  Element.prototype.scrollIntoView = scrolled
  vi.stubGlobal('fetch', (address: string) => {
    asked.push(address)
    const body = address === '/api/packs' ? { folder: '/w/packs', packs: [pack('one'), pack('two'), pack('three')], left: [], unread: null } : { icons: [{ name: 'a.svg', svg: ICON }] }
    return Promise.resolve({ ok: true, json: async () => body })
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  document.head.innerHTML = ''
  useUI.setState({ dialog: null })
  scrolled.mockClear()
  vi.unstubAllGlobals()
})

describe('My shapes, opened at a pack', () => {
  it('opens the group of that pack as it comes, at the head of the list with the keyboard on its row, and reads its first icons then; the other groups stay closed', async () => {
    openMyShapesAt('two')
    await drawn()
    expect([isOpen('one'), isOpen('two'), isOpen('three')]).toEqual([false, true, false])
    expect(document.activeElement).toBe(row('two'))
    expect(scrolled.mock.contexts).toEqual([row('two').closest('section')])
    expect(asked.filter((address) => address.includes('/icons'))).toEqual(['/api/packs/two/icons?name=a.svg'])
  })

  it('opens every group closed again at its next opening, and asks for no icon', async () => {
    openMyShapesAt('two')
    await drawn()
    act(() => useUI.setState({ dialog: null }))
    asked = []
    act(() => useUI.setState({ dialog: 'myShapes' }))
    await drawn()
    expect([isOpen('one'), isOpen('two'), isOpen('three')]).toEqual([false, false, false])
    expect(asked).toEqual(['/api/packs'])
  })
})
