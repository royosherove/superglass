// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { officialArtReady } from '../../../art/registry'
import { applyShapeTheme } from '../../../model/themes'
import type { ArchDocument } from '../../../model/types'
import { loadSample } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { awayNotice } from './away'
import { startIconSets } from './start'

/**
 * The icon set of a pack may still be on its way until the page's first look at the packs is over, as an added
 * set may be until the first taking is: an export and the notice of what stands in wait for both.
 */

const look = vi.hoisted(() => {
  let over: () => void = () => undefined
  const first = new Promise<void>((resolve) => (over = resolve))
  return { first, over: () => over() }
})
vi.mock('../../myShapes/start', () => ({ packsFirstLooked: () => look.first }))

const drawing: ArchDocument = { ...applyShapeTheme(loadSample('ticket-to-pull-request')!, 'x-pack-on-its-way'), id: 'waits-for-packs-1' }
const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const aTick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe('a drawing in the set of a pack, while the first look at the packs is not over', () => {
  it('holds an export and the notice of what stands in, though the first taking is over, and lets both go when the look ends', async () => {
    startIconSets(Promise.resolve())
    useDoc.getState().setDocument(drawing)
    let exportGoesOn = false
    void officialArtReady(drawing).then(() => {
      exportGoesOn = true
    })
    await aTick()
    expect(exportGoesOn).toBe(false)
    expect(said()).toEqual([])

    look.over()
    await aTick()
    expect(exportGoesOn).toBe(true)
    expect(said()).toEqual([awayNotice(drawing)])
  })
})
