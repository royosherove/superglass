// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boundsBrokenIn } from '../art/imageText'
import { forgetPhotoHeads, photoHeadsKept } from '../art/photoSize'
import { drawingWith } from '../art/testing/drawingWith'
import { jpegComment, jpegHead, photoAddress } from '../art/testing/madePhotos'
import { readerAsked } from '../art/testing/readerAsked'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { adoptDocument, replaceDocument, watchReplacements } from './replace'

vi.mock('../files/pictureSize', async () => (await import('../art/testing/readerAsked')).countedReader())

/**
 * What was read of the pictures of a drawing is kept by their addresses, and let go where the drawing in hand is
 * replaced by another: the rows count the readings of first bytes and the addresses that are kept.
 */

/** Twelve photos whose size stands behind three thousand bytes of notes, each an address of over a hundred thousand letters. */
const ADDRESSES = Array.from({ length: 12 }, (_, n) => `${photoAddress(jpegHead(100 + n, 80, jpegComment(3_000)), 'image/jpeg')}${'A'.repeat(100_000)}`)
const COUNTED = 2 * ADDRESSES.reduce((letters, address) => letters + address.length, 0)

const stage = (): ArchDocument => useDoc.getState().doc
/** Asks every picture of the drawing in hand, as a notice does. */
const ask = (): unknown => boundsBrokenIn(stage())

let stopWatching: () => void

beforeEach(() => {
  localStorage.clear()
  forgetPhotoHeads()
  useDoc.getState().setDocument(drawingWith(...ADDRESSES))
  stopWatching = watchReplacements()
  readerAsked.times = 0
  ask()
})

afterEach(() => stopWatching())

describe('what was read of the pictures of the drawing in hand', () => {
  it('is read once and kept while the drawing stands', () => {
    ask()
    expect(readerAsked.times).toBe(12)
    expect(photoHeadsKept()).toEqual({ addresses: 12, counted: COUNTED })
  })

  it('is kept where the same drawing is adopted again, three times: nothing is read again', () => {
    for (const name of ['Second', 'Third', 'Fourth']) {
      adoptDocument({ ...stage(), name }, false)
      ask()
    }
    expect(readerAsked.times).toBe(12)
    expect(photoHeadsKept().addresses).toBe(12)
  })

  it('is kept over a change and a step of Undo', () => {
    useDoc.getState().renameDocument('Renamed')
    useDoc.getState().undo()
    ask()
    expect(readerAsked.times).toBe(12)
  })

  it('is let go where a door replaces the drawing by another, whose pictures are then read at their first asking', () => {
    replaceDocument(drawingWith(ADDRESSES[0], ADDRESSES[1]))
    expect(photoHeadsKept()).toEqual({ addresses: 0, counted: 0 })
    ask()
    expect(readerAsked.times).toBe(14)
    expect(photoHeadsKept().addresses).toBe(2)
  })

  it('is let go where an empty drawing is put straight on the stage in its place', () => {
    useDoc.getState().newDocument()
    expect(photoHeadsKept()).toEqual({ addresses: 0, counted: 0 })
  })
})
