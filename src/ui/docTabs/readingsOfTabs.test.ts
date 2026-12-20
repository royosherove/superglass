// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boundsBrokenIn } from '../../art/imageText'
import { forgetPhotoHeads, photoHeadsKept } from '../../art/photoSize'
import { drawingWith } from '../../art/testing/drawingWith'
import { jpegComment, jpegHead, photoAddress } from '../../art/testing/madePhotos'
import { readerAsked } from '../../art/testing/readerAsked'
import type { ArchDocument } from '../../model/types'
import { shutdownPersistence } from '../../persistence'
import { replaceDocument } from '../../persistence/replace'
import { diagram } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { closeTab, inNewTab, landNext } from './openTabs'
import { bringToFront } from './swap'
import { freshPage, keyOf, open, settled, tabNames } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
vi.mock('../../files/pictureSize', async () => (await import('../../art/testing/readerAsked')).countedReader())

/**
 * What was read of the pictures of a drawing stays while a tab keeps the drawing, and goes where its tab is
 * closed: the rows count the readings of first bytes and the addresses that are kept.
 */

/** Twelve photos whose size stands behind three thousand bytes of notes, each an address of over a hundred thousand letters. */
const ADDRESSES = Array.from({ length: 12 }, (_, n) => `${photoAddress(jpegHead(100 + n, 80, jpegComment(3_000)), 'image/jpeg')}${'A'.repeat(100_000)}`)

const heavy = (): ArchDocument => ({ ...drawingWith(...ADDRESSES), name: 'Heavy' })
/** Asks every picture of the drawing on the stage, as a notice does. */
const ask = (): unknown => boundsBrokenIn(useDoc.getState().doc)

/** The heavy drawing in a tab behind, asked once, and a light one in a tab of its own in front. */
async function heavyBehind(): Promise<void> {
  open(heavy())
  ask()
  landNext('tab')
  open(diagram('Light'))
  await settled()
  ask()
}

beforeEach(() => {
  freshPage()
  forgetPhotoHeads()
  readerAsked.times = 0
})

afterEach(() => shutdownPersistence())

describe('what was read of the pictures of a drawing that has a tab', () => {
  it('is read once more by no switch: away from its tab and back, five times, no address is asked again', async () => {
    await heavyBehind()
    expect(tabNames()).toEqual(['Heavy', 'Light*'])
    for (let round = 0; round < 5; round++) {
      expect(await bringToFront(keyOf('Heavy'))).toBe(true)
      ask()
      expect(await bringToFront(keyOf('Light'))).toBe(true)
      ask()
    }
    expect(readerAsked.times).toBe(12)
    expect(photoHeadsKept().addresses).toBe(12)
  })

  it('stays where a door opens a drawing of the person in a tab of its own beside it, and no address is asked again when its tab comes back', async () => {
    open(heavy())
    ask()
    await inNewTab(() => void replaceDocument(diagram('Light'), { unsaved: true }))
    expect(tabNames()).toEqual(['Heavy', 'Light*'])
    expect(photoHeadsKept().addresses).toBe(12)
    expect(await bringToFront(keyOf('Heavy'))).toBe(true)
    ask()
    expect(readerAsked.times).toBe(12)
  })

  it('is let go where its tab behind is closed', async () => {
    await heavyBehind()
    expect(photoHeadsKept().addresses).toBe(12)
    await closeTab(keyOf('Heavy'))
    expect(tabNames()).toEqual(['Light*'])
    expect(photoHeadsKept()).toEqual({ addresses: 0, counted: 0 })
  })

  it('is let go where its tab is closed in front', async () => {
    await heavyBehind()
    await bringToFront(keyOf('Heavy'))
    expect(photoHeadsKept().addresses).toBe(12)
    await closeTab(keyOf('Heavy'))
    expect(tabNames()).toEqual(['Light*'])
    expect(photoHeadsKept()).toEqual({ addresses: 0, counted: 0 })
  })

  it('is let go where another drawing takes its tab', () => {
    open(heavy())
    ask()
    open(diagram('Next'))
    expect(tabNames()).toEqual(['Next*'])
    expect(photoHeadsKept()).toEqual({ addresses: 0, counted: 0 })
  })
})
