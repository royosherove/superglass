import { vi } from 'vitest'
import type * as PictureSize from '../../files/pictureSize'

/** How many times the reader of a picture's first bytes was asked since a row set the count to nought. */
export const readerAsked = { times: 0 }

/**
 * The reader of a picture's bytes (src/files/pictureSize.ts) with each asking of an address's first bytes
 * counted, for a row that mocks that file: what a row holds is how often the bytes were read, not how long it took.
 */
export async function countedReader(): Promise<typeof PictureSize> {
  const real = await vi.importActual<typeof PictureSize>('../../files/pictureSize')
  return {
    ...real,
    saidRead: (read) => {
      readerAsked.times += 1
      return real.saidRead(read)
    },
  }
}
