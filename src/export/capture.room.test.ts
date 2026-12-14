import { afterEach, describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { sameDrawing, stageGapsOf } from '../model/stageGaps'
import { storeys } from '../model/testing/drawing'
import type { ArchDocument } from '../model/types'
import { sameContent } from '../persistence/wholeDocument'
import { useDoc } from '../store/docStore'
import { borrowDocument } from './capture'

/*
 * The room under layers while a capture holds the document: a picture or a clip changes the document for a
 * while and hands it back, and the room that stands on the stage stays through both, also where it was
 * changed meanwhile. The drawing is three layers (low, mid, top) with a box on each.
 */

const RAISED = { mid: 120, top: 40 }
const s = () => useDoc.getState()
const room = (doc: ArchDocument = s().doc): Record<string, number> => ({ ...stageGapsOf(doc) })
const white = (draft: ArchDocument): void => {
  draft.settings.background = '#ffffff'
}

/**
 * The drawing on the stage, with room under two of its layers where `raised`, and from then on every document
 * that a listener is shown and what the title bar and persistence would make of each change.
 */
function onStage(raised = true) {
  s().setDocument(storeys())
  if (raised) {
    s().setLayerGap('mid', RAISED.mid)
    s().setLayerGap('top', RAISED.top)
  }
  const found = s().doc
  const own = found.settings.background
  const shown: ArchDocument[] = []
  const misread: string[] = []
  const stop = useDoc.subscribe((state, previous) => {
    shown.push(state.doc)
    // ui/chrome/useKeeping.ts: the mark went and the document stayed, so it was saved to a file.
    if (previous.dirty && !state.dirty && state.doc === previous.doc) misread.push('saved to a file')
    // persistence/replace.ts: other content, no unsaved changes and no history, so another diagram was opened.
    const loaded = !state.dirty && state.past.length === 0 && state.future.length === 0
    if (state.doc !== previous.doc && loaded && !sameContent(state.doc, previous.doc)) misread.push('another diagram')
  })
  const putBack = (draft: ArchDocument): void => {
    draft.settings.background = own
  }
  return { found, putBack, shown, misread, stop }
}

afterEach(() => {
  if (s().inGesture()) s().cancel()
  s().setDocument(createDocument())
})

describe('a capture that borrows the document, with room laid on the stage', () => {
  it('changes it with the room on every document that a listener is shown, as often as with none laid', () => {
    const counts = [false, true].map((raised) => {
      const { putBack, shown, stop } = onStage(raised)
      const loan = borrowDocument(putBack)
      loan.change(white)
      expect(s().doc.settings.background).toBe('#ffffff')
      expect(s().dirty).toBe(false)
      expect(shown.map((doc) => room(doc))).toEqual(shown.map(() => (raised ? RAISED : {})))
      loan.giveBack()
      stop()
      return shown.length
    })
    expect(counts[1]).toBe(counts[0])
  })

  it('hands back the very document that it found where the room did not change', () => {
    const { found, putBack, shown, stop } = onStage()
    const loan = borrowDocument(putBack)
    loan.change(white)
    loan.giveBack()
    stop()
    expect(s().doc).toBe(found)
    expect(shown.map((doc) => room(doc))).toEqual(shown.map(() => RAISED))
    expect([s().dirty, s().inGesture(), s().past.length, s().future.length]).toEqual([false, false, 0, 0])
  })

  it('hands back the room of now, not that of the loan: room that changed meanwhile stands on the drawing that was found', () => {
    const { found, putBack, stop } = onStage()
    const loan = borrowDocument(putBack)
    loan.change(white)
    s().setLayerGap('top', 60)
    s().setLayerGap('mid', 0)
    loan.giveBack()
    stop()
    expect(room()).toEqual({ top: 60 })
    expect(room(found)).toEqual(RAISED)
    expect(sameDrawing(s().doc, found)).toBe(true)
    expect([s().dirty, s().inGesture(), s().past.length, s().future.length]).toEqual([false, false, 0, 0])
  })

  it('hands back the room of now where it changed before the capture changed anything', () => {
    const { found, putBack, stop } = onStage()
    const loan = borrowDocument(putBack)
    s().lowerAllLayers()
    loan.change(white)
    loan.giveBack()
    stop()
    expect(room()).toEqual({})
    expect(sameDrawing(s().doc, found)).toBe(true)
    expect([s().dirty, s().inGesture(), s().past.length]).toEqual([false, false, 0])
  })

  it('leaves a document that had unsaved changes with them, with its steps and with the room of now', () => {
    const { putBack, stop } = onStage()
    s().renameDocument('Changed by hand')
    const found = s().doc
    const loan = borrowDocument(putBack)
    loan.change(white)
    s().setLayerGap('top', 60)
    loan.giveBack()
    stop()
    expect(sameDrawing(s().doc, found)).toBe(true)
    expect(room()).toEqual({ mid: 120, top: 60 })
    expect([s().dirty, s().inGesture(), s().past.length]).toEqual([true, false, 1])
  })

  it.each([
    ['after the capture changed the document', false, true],
    ['before the capture changed the document', true, false],
    ['before and after', true, true],
    ['not at all', false, false],
  ])('goes unnoticed where the room changed %s: no other diagram, no save to a file, the mark and the history as before', (_when, before, after) => {
    const { found, putBack, misread, stop } = onStage()
    const loan = borrowDocument(putBack)
    if (before) s().setLayerGap('top', 60)
    loan.change(white)
    expect(s().dirty).toBe(false)
    if (after) s().lowerAllLayers()
    loan.giveBack()
    stop()
    expect(misread).toEqual([])
    expect(sameDrawing(s().doc, found)).toBe(true)
    expect(room()).toEqual(after ? {} : before ? { mid: 120, top: 60 } : RAISED)
    expect([s().dirty, s().inGesture(), s().past.length, s().future.length]).toEqual([false, false, 0, 0])
  })
})
