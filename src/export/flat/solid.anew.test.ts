import { describe, expect, it, vi } from 'vitest'
import { pictureDrawnOf } from '../../art/imageText'
import { photoAddress, photoOfBytes } from '../../art/testing/madePhotos'
import { PNG_ADDRESS } from '../../art/testing/madePictures'
import { FILE_LIMITS } from '../../files/limits'
import { shownPicture } from './solid'

/*
 * What a flat drawing costs for a photo under a head that the app does not write. Its bytes are read out of the
 * address and written anew, megabytes of them: so the work is held here by the count of the readings, not by a
 * clock. The count's own reader stands in for itself and is counted.
 */
vi.mock('../../art/imageText', async (original) => {
  const real = await original<typeof import('../../art/imageText')>()
  return { ...real, pictureDrawnOf: vi.fn(real.pictureDrawnOf) }
})

describe('the address that a flat drawing writes for a photo under a head that the app does not write', () => {
  it('is written anew once for an address, however many flat drawings and pages ask for it', () => {
    const odd = PNG_ADDRESS.replace('data:image/png', 'DATA:IMAGE/PNG')
    expect([shownPicture(odd, null), shownPicture(odd, null), shownPicture(odd, new Map())]).toEqual([PNG_ADDRESS, PNG_ADDRESS, PNG_ADDRESS])
    expect(vi.mocked(pictureDrawnOf).mock.calls.filter(([address]) => address === odd)).toHaveLength(1)
  })

  it('is not written anew for a photo of more bytes than a picture may have: the count reads no photo of that size, and the address stands as it came', () => {
    const odd = photoAddress(photoOfBytes(FILE_LIMITS.pictureBytes + 1)).replace('data:image/png', 'DATA:IMAGE/PNG')
    expect(shownPicture(odd, null)).toBe(odd)
  })

  it('is written anew without the breaks for a photo whose base64 is broken into lines: every reader reads such a body alike, and the writer would change it', () => {
    expect(shownPicture(`${PNG_ADDRESS.slice(0, 60)}\n ${PNG_ADDRESS.slice(60)}`, null)).toBe(PNG_ADDRESS)
  })
})
