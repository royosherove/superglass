// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { officialArtReady } from '../../../art/registry'
import { applyShapeTheme } from '../../../model/themes'
import type { ArchDocument } from '../../../model/types'
import { loadSample } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { awayNotice } from './away'
import { LONGEST_ON_ITS_WAY_MS, startIconSets } from './start'

/**
 * A shelf that neither answers nor fails never ends the page's first taking. A set is taken to be on its way
 * for a bounded while only: past it an export is made with what stands in, and the person is told what does.
 */

const drawing: ArchDocument = { ...applyShapeTheme(loadSample('ticket-to-pull-request')!, 'x-start-never-comes'), id: 'waits-1' }
const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

beforeAll(() => {
  vi.useFakeTimers()
  startIconSets(new Promise<void>(() => {}))
  useDoc.getState().setDocument(drawing)
})
afterAll(() => vi.useRealTimers())

describe('a set that is on its way while the shelf does not answer', () => {
  it('holds an export and the notice of what stands in, and no longer than the longest a set is on its way', async () => {
    let exportGoesOn = false
    void officialArtReady(drawing).then(() => {
      exportGoesOn = true
    })
    await vi.advanceTimersByTimeAsync(LONGEST_ON_ITS_WAY_MS - 1)
    expect(exportGoesOn).toBe(false)
    expect(said()).toEqual([])

    await vi.advanceTimersByTimeAsync(1)
    expect(exportGoesOn).toBe(true)
    expect(said()).toEqual([awayNotice(drawing)])
  })
})
