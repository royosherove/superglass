// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dataUrl } from '../files/base64'
import { entry, factsOf } from '../files/table'
import { createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { initPersistence, shutdownPersistence } from './index'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY } from './storage'
import { fakeSamples, labels, openDocument, otherTabWrites, recordToasts, showPage, visit } from './testing/app'

/**
 * Two tabs and a drawing that keeps a file inside itself (src/files/homes.ts): a version the other tab stored
 * without the file's bytes gets them from this tab, as it gets a picture, and a file of the workspace's store,
 * which has no bytes inside, is never called missing.
 */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

const BYTES = new TextEncoder().encode('Notes of the meeting, kept inside the drawing.')
const DATA = dataUrl('text/plain', BYTES)

let toasts: ReturnType<typeof recordToasts>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  visit()
  fakeSamples.state = 'ok'
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

const pause = (): void => void vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)

/** This tab's drawing with one file in its table, written to the browser's copy. */
function mineWith(data: string | undefined): ArchDocument {
  initPersistence()
  useDoc.getState().apply((draft) => void (draft.files = { f1: entry('notes.txt', factsOf(BYTES), { data }) }))
  pause()
  return openDocument()
}

/** The other tab's version of it: one more shape, and no bytes inside the file's entry. */
function otherTabStoresWithoutBytes(mine: ArchDocument): void {
  const theirs = structuredClone(mine)
  delete theirs.files!.f1.data
  theirs.nodes.n_b = createNode({ id: 'n_b', layerId: theirs.layers[0].id, label: 'TAB B one' })
  otherTabWrites(AUTOSAVE_KEY, serializeDocument(theirs, { compact: true }))
  otherTabWrites(AUTOSAVE_META_KEY, JSON.stringify({ dirty: true, withoutPictures: true, id: mine.id, rev: 'tab-b:1' }))
}

describe('two tabs and a file kept inside the drawing', () => {
  it('takes over a version stored without the file’s bytes, and gives it the bytes this tab has', () => {
    otherTabStoresWithoutBytes(mineWith(DATA))
    expect(labels()).toContain('TAB B one')
    expect(openDocument().files?.f1.data).toBe(DATA)
    expect(toasts.all).toEqual([])
  })

  it('calls nothing missing where the file’s bytes are in the workspace’s store and in neither tab', () => {
    otherTabStoresWithoutBytes(mineWith(undefined))
    expect(labels()).toContain('TAB B one')
    expect(openDocument().files?.f1).toEqual(entry('notes.txt', factsOf(BYTES)))
    expect(toasts.all).toEqual([])
  })
})
