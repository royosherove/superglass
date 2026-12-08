// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { standInImages } from '../../art/testing/browserImages'
import { HUGE_PHOTO, LARGE_PHOTO } from '../../art/testing/madePhotos'
import { loadImageFootprint } from './imageSize'

/** The measure of a picture that is armed on the place tool: a photo of more pixels than a page draws is not handed to the browser. */

let handed: string[] = []

beforeEach(() => {
  handed = standInImages()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the footprint of an armed photo', () => {
  it('is not read of one whose first bytes say more pixels than a page draws', async () => {
    expect(await loadImageFootprint(HUGE_PHOTO)).toBeNull()
    expect(handed).toEqual([])
  })

  it('is read of one within the bound as before', async () => {
    expect(await loadImageFootprint(LARGE_PHOTO)).toEqual({ width: 240, depth: 120 })
    expect(handed).toEqual([LARGE_PHOTO])
  })
})
