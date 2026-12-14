// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { asDrawn, sameDrawing, stageGapsOf, withStageGaps } from '../model/stageGaps'
import { storeys } from '../model/testing/drawing'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { initPersistence, shutdownPersistence } from './index'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY, BACKUP_KEY } from './storage'
import { hidePage, leavePage, showPage, storageContents, visit, watchWrites } from './testing/app'

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/*
 * Room under the layers of the drawing on the stage is no change of the drawing (../model/stageGaps.ts): the
 * browser's own keeping writes nothing for it, puts nothing away and turns no mark, and what it keeps of an
 * edit made while room stands holds the drawing alone.
 */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  visit()
})

afterEach(() => {
  shutdownPersistence()
  useUI.setState({ toasts: [] })
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

/** A drawing of three layers on the stage, kept by the browser, with nothing left to write; `inside`: the diagram inside its shape b is open. */
function kept(inside: boolean): void {
  initPersistence()
  useDoc.getState().setDocument(storeys())
  if (inside) expect(useDoc.getState().enterDiagram('b')).toBe(true)
  vi.advanceTimersByTime(60_000)
}

/** Lays room under the middle layer of the drawing on the stage, and holds that nothing else of it differs. */
function layRoom(gap = 120): void {
  const before = useDoc.getState().doc
  const laid = withStageGaps(before, { mid: gap })
  expect(laid).not.toBe(before)
  expect(stageGapsOf(laid).mid).toBe(gap)
  expect(sameDrawing(laid, before)).toBe(true)
  useDoc.getState().setLayerGap('mid', gap)
}

describe('room laid under a layer of the drawing on the stage', () => {
  it('writes nothing into the browser, with the main diagram open and inside a shape', () => {
    for (const inside of [false, true]) {
      kept(inside)
      const written = vi.spyOn(Storage.prototype, 'setItem')
      const ofTheDrawing = watchWrites()
      const before = storageContents()

      layRoom()
      layRoom(300)
      vi.advanceTimersByTime(60_000)
      expect(written).not.toHaveBeenCalled()

      // The last chance to write, when the page is hidden and left, finds nothing of the drawing to write either.
      hidePage()
      leavePage()
      expect([AUTOSAVE_KEY, AUTOSAVE_META_KEY, BACKUP_KEY].map(ofTheDrawing)).toEqual([0, 0, 0])
      expect(storageContents()[AUTOSAVE_KEY]).toBe(before[AUTOSAVE_KEY])

      shutdownPersistence()
      vi.restoreAllMocks()
      showPage()
      localStorage.clear()
    }
  })

  it('puts no drawing away as replaced and leaves the mark of unsaved work as it was, off and on', () => {
    kept(false)
    const ofTheDrawing = watchWrites()
    expect(useDoc.getState().dirty).toBe(false)
    layRoom()
    vi.advanceTimersByTime(60_000)
    expect(useDoc.getState().dirty).toBe(false)

    useDoc.getState().renameDocument('Edited')
    vi.advanceTimersByTime(60_000)
    const [mark, writes] = [useDoc.getState().dirty, ofTheDrawing(AUTOSAVE_KEY)]
    layRoom(300)
    vi.advanceTimersByTime(60_000)
    expect(useDoc.getState().dirty).toBe(mark)
    expect(ofTheDrawing(AUTOSAVE_KEY)).toBe(writes)
    expect(ofTheDrawing(BACKUP_KEY)).toBe(0)
  })

  it('is not in what the browser keeps of an edit made while it stands: the drawing is read back whole, with no room and no repair', () => {
    for (const inside of [false, true]) {
      kept(inside)
      layRoom()
      useDoc.getState().renameDocument('Edited over room')
      vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)

      const onStage = useDoc.getState().doc
      expect(stageGapsOf(onStage).mid).toBe(120)
      const text = localStorage.getItem(AUTOSAVE_KEY)!
      const read = parseDocument(text)
      expect([read.doc.name, read.repairs]).toEqual(['Edited over room', 0])
      expect(Object.keys(stageGapsOf(read.doc))).toEqual([])
      // To the byte what is written of the same drawing with no room.
      if (!inside) expect(text).toBe(serializeDocument(asDrawn(onStage), { compact: true }))

      shutdownPersistence()
      showPage()
      localStorage.clear()
    }
  })
})
