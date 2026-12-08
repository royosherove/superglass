// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawingWith } from '../art/testing/drawingWith'
import { HUGE_PHOTO, LARGE_PHOTO } from '../art/testing/madePhotos'
import { parseDocument, serializeDocument } from '../model/validate'
import { initPersistence, openFromText, shutdownPersistence } from './index'
import { fakeSamples, recordToasts, showPage, visit } from './testing/app'

/** What is said once of an opened drawing that holds a photo of more pixels than a page draws, and what the file keeps of it. */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

let toasts: ReturnType<typeof recordToasts>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  visit()
  fakeSamples.state = 'ok'
  initPersistence()
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

const KEPT = ' The diagram you were working on is kept: File, Reopen previous.'

describe('an opened drawing with a photo of more pixels than a page draws', () => {
  it('says so once, with what to do about it', () => {
    openFromText(serializeDocument(drawingWith(HUGE_PHOTO, LARGE_PHOTO)))
    expect(toasts.all.map(({ message, tone }) => `${tone}: ${message.replace(KEPT, '')}`)).toEqual([
      'info: Opened "Pictures". 1 picture in it is not drawn: it has more than 120 million pixels. Replace it with a smaller copy.',
    ])
  })

  it('keeps the photo in its file to the byte, through two reads and two writes', () => {
    const written = serializeDocument(parseDocument(JSON.parse(serializeDocument(drawingWith(HUGE_PHOTO)))).doc)
    const again = serializeDocument(parseDocument(JSON.parse(written)).doc)
    expect(again).toBe(written)
    expect(Object.values(parseDocument(JSON.parse(again)).doc.nodes).map((node) => node.imageSrc)).toEqual([HUGE_PHOTO])
  })
})
