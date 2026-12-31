// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { brandCommands, followBrands } from '../../commands/defs/brandCommands'
import { splitDefs } from '../../commands/meta'
import { registerCommands } from '../../commands/registry'
import { CRUMB, SPOKE } from '../../look/testing/brandsMadeUp'
import { createDocument } from '../../model/defaults'
import { brandShelf, noShelf } from '../../remote/brandShelfTestkit'
import { askBrands } from '../../remote/brandsKept'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { BrandRow } from './BrandRow'

/** How long a row waits for what the page loads when it is first asked for. */
const SOON = { timeout: 20_000 }

let host: HTMLDivElement
let root: Root
let stop: () => void = () => {}
const list = (): HTMLButtonElement | null => host.querySelector('[role="combobox"]')
const shown = (): string | undefined => list()?.textContent?.trim()
const options = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
const worn = (): string | undefined => useDoc.getState().doc.settings.brand?.name
const press = (where: HTMLElement): Promise<void> => act(async () => where.click())
/** The rows of the list, which is then closed again. */
async function rows(): Promise<(string | undefined)[]> {
  await press(list()!)
  const said = options().map((one) => one.textContent?.trim())
  await press(list()!)
  return said
}
async function choose(label: string): Promise<void> {
  await press(list()!)
  await press(options().find((one) => one.textContent?.trim() === label)!)
}
async function beside(files: Record<string, Record<string, unknown>>): Promise<void> {
  brandShelf(files)
  stop = followBrands()
  await act(() => askBrands())
}

registerCommands(splitDefs(brandCommands()))
Element.prototype.scrollIntoView = () => {}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().setDocument(createDocument('Bakery'))
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<BrandRow />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  noShelf()
  stop()
  vi.unstubAllGlobals()
})

describe('the row "Brand" of the settings', () => {
  it('is not there without a brand', async () => {
    expect(host.textContent).toBe('')
    await beside({})
    expect(host.textContent).toBe('')
  })

  it('lists "None" and the brands of the workspace by their names, and lays the one that is chosen', async () => {
    await beside({ spoke: SPOKE, crumb: CRUMB })
    expect(await rows()).toEqual(['None', 'Crumb & Kettle', 'Spoke & Wheel'])
    expect(shown()).toBe('None')
    await choose('Spoke & Wheel')
    await vi.waitFor(() => expect(worn()).toBe('Spoke & Wheel'), SOON)
    await vi.waitFor(() => expect(shown()).toBe('Spoke & Wheel'), SOON)
    await choose('None')
    await vi.waitFor(() => expect(worn()).toBeUndefined(), SOON)
  })

  it('asks which brands there are as it is shown', async () => {
    const { asked } = brandShelf({ crumb: CRUMB })
    await vi.waitFor(() => expect(host.textContent).toContain('Brand'), SOON)
    expect(asked).toEqual(['GET /api/brands'])
  })

  it('asks no second time while the page knows them, and once for the next diagram that the page is linked to', async () => {
    const { asked } = brandShelf({ crumb: CRUMB })
    stop = followBrands()
    await vi.waitFor(() => expect(host.textContent).toContain('Brand'), SOON)
    act(() => root.render(null))
    act(() => root.render(<BrandRow />))
    expect(shown()).toBe('None')
    expect(asked).toEqual(['GET /api/brands'])
    act(() => useRemote.setState({ state: 'loading' }))
    expect(shown()).toBe('None')
    await act(async () => useRemote.setState({ state: 'saved' }))
    act(() => root.render(null))
    act(() => root.render(<BrandRow />))
    expect(asked).toEqual(['GET /api/brands', 'GET /api/brands'])
  })

  it('asks once for the diagram that is opened, whether the row is shown or the drawing comes first', async () => {
    const { asked } = brandShelf({ crumb: CRUMB })
    stop = followBrands()
    act(() => useRemote.setState({ state: 'loading' }))
    await act(async () => useRemote.setState({ state: 'saved' }))
    await vi.waitFor(() => expect(host.textContent).toContain('Brand'), SOON)
    expect(asked).toEqual(['GET /api/brands'])
  })

  it('asks anew once the workspace answers again after it was gone', async () => {
    const { asked } = brandShelf({ crumb: CRUMB })
    stop = followBrands()
    await vi.waitFor(() => expect(host.textContent).toContain('Brand'), SOON)
    act(() => useRemote.setState({ connected: false }))
    expect(host.textContent).toBe('')
    act(() => useRemote.setState({ connected: true }))
    await vi.waitFor(() => expect(host.textContent).toContain('Brand'), SOON)
    expect(asked).toEqual(['GET /api/brands', 'GET /api/brands'])
  })

  it('names the brand of the drawing on a page that no server answers', async () => {
    act(() => useDoc.getState().updateSettings({ brand: { name: 'Crumb & Kettle' } }))
    expect(await rows()).toEqual(['None', 'Crumb & Kettle'])
    expect(shown()).toBe('Crumb & Kettle')
  })
})
