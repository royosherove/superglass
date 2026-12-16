import { create } from 'zustand'
import { parseArtwork } from '../../art'
import type { Artwork } from '../../art'
import type { Sample, SamplePicture } from '../../extend/packs/sampleFiles'
import { readWaiting } from '../myShapes/packs'

/**
 * The pictures of the samples in the list of "Install packs from GitHub". The texts of the pictures of one
 * answer wait here, and nowhere else, until each had its turn at the reader of a pack's picture. What is drawn is
 * the artwork which that reader wrote, kept here under its sample while the list stands. Nothing of a sample is
 * kept longer, and no text of one is written or said anywhere.
 */

/** The artwork of each sample whose picture was read. */
export const useSamplesDrawn = create<{ drawn: ReadonlyMap<Sample, Artwork> }>(() => ({ drawn: new Map() }))

/** The texts that wait for their turn: those of the list that stands. */
let waiting: SamplePicture[] = []

/** Lets every text that waits go: no further picture is read. What was drawn stays. */
export function readNoMore(): void {
  waiting.length = 0
  waiting = []
}

/** The list is gone: nothing waits and nothing that was drawn is kept. */
export function forgetSamples(): void {
  readNoMore()
  if (useSamplesDrawn.getState().drawn.size > 0) useSamplesDrawn.setState({ drawn: new Map() })
}

/** Reads the pictures of a new list one after another, in place of whatever waited. */
export function readSamples(pictures: SamplePicture[]): void {
  forgetSamples()
  waiting = pictures
  void readWaiting(pictures, (sample, artSvg) => {
    const { artwork } = parseArtwork(artSvg)
    // A picture whose reading ends after its list was let go is laid nowhere.
    if (artwork && waiting === pictures) useSamplesDrawn.setState(({ drawn }) => ({ drawn: new Map(drawn).set(sample, artwork) }))
  })
}
