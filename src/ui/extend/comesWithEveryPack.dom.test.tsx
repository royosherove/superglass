// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { EVERY_SHIPPED_PACK, SHIPPED_PACKS } from '../../model/defaults'
import { comesWith } from '../../packs/said'
import { useUI } from '../../store/uiStore'
import { ExtensionsDialog } from './ExtensionsDialog'
import { closeExtensions, openExtensions } from './open'

/** File, Extensions drawn in a page: what its first line says of the packs that come with the app. */

let host: HTMLDivElement
let root: Root

beforeAll(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // The body of the dialog is a chunk of its own: here it is at hand before the row asks for it.
  await import('./ExtensionsBody')
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})

beforeEach(async () => {
  useUI.setState({ dialog: null, toasts: [], showUI: true, presenting: false })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<ExtensionsDialog />))
})

afterEach(async () => {
  await act(async () => closeExtensions())
  await act(async () => root.unmount())
  host.remove()
})

/** The shapes and the packs that a sentence counts, as numbers. */
const counts = (said: string): number[] => (/: ([\d,]+) shapes in (\d+) packs/.exec(said) ?? []).slice(1).map((count) => Number(count.replace(',', '')))

describe('the first line of File, Extensions', () => {
  it('counts every pack that comes with the app: the 762 shapes of AWS services and one pack more than the packs of files, a count past 999 with its comma', async () => {
    await act(async () => openExtensions())
    const line = document.querySelector('[data-extend-shipped]')?.textContent ?? ''
    const [shapes, packs] = counts(comesWith(SHIPPED_PACKS))
    expect(line).toBe(comesWith(EVERY_SHIPPED_PACK))
    expect(counts(line)).toEqual([shapes + 762, packs + 1])
    expect(line).toMatch(/: \d,\d{3} shapes in /)
  })
})
