import { describe, expect, it } from 'vitest'
import { drawingWith } from '../art/testing/drawingWith'
import { HUGE_PHOTO, LARGE_PHOTO } from '../art/testing/madePhotos'
import { picturesToLoad } from './glb'

/** The pictures that the 3D file hands to the browser to be decoded. */
describe('the photos a 3D model shows', () => {
  it('leave out one whose first bytes say more pixels than a page draws', () => {
    expect([...picturesToLoad(drawingWith(HUGE_PHOTO, LARGE_PHOTO))]).toEqual([LARGE_PHOTO])
  })
})
