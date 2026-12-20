import { create } from 'zustand'
import { parseArtwork } from '../../art'
import type { Artwork } from '../../art'
import { drawableConcepts } from '../../art/grammar'
import { makerOf } from '../../extend/icons/handOver'
import type { PackSetFiles } from '../../extend/packs/manifest'
import { packIconSet } from '../../extend/packs/packIconSet'
import { SET_SHOWN_LIMITS } from '../../extend/packs/sampleFiles'
import type { Sample, SamplePicture, SetShown } from '../../extend/packs/sampleFiles'
import { readWaiting } from '../myShapes/packs'

/**
 * The pictures of the samples in the list of "Install packs from GitHub". The texts of the pictures of one
 * answer wait here, and nowhere else, until each had its turn at the reader of a pack's picture. What is drawn is
 * the artwork which that reader wrote, kept here under its sample while the list stands. Nothing of a sample is
 * kept longer, and no text of one is written or said anywhere.
 *
 * The icon set of a pack is drawn here too, on a few concepts, before the pack is installed. What an answer hands
 * of a set passes the one check of an icon set again (`packIconSet`), and what is drawn is made of what that
 * check wrote: a set that it faults draws nothing. The set never reaches the registry of sets, and no text of it
 * is kept.
 */

/** One concept as the icon set of a pack draws it, with the app's own name of the concept. */
export interface SetConcept {
  name: string
  artwork: Artwork
}

/**
 * The first `SET_SHOWN_LIMITS.pictures` concepts as a set draws them: those that it draws by hand in the order of the
 * catalogue, then those that its grammar makes. None for a set that the check of a set faults.
 */
export function conceptsDrawnIn(files: PackSetFiles): SetConcept[] {
  const { content } = packIconSet(files)
  if (content === null) return []
  const make = makerOf(content)
  const byHand = (id: string): boolean => Object.hasOwn(content.pictures, id)
  const concepts = drawableConcepts()
  const shown = [...concepts.filter(({ id }) => byHand(id)), ...(make ? concepts.filter(({ id }) => !byHand(id)) : [])].slice(0, SET_SHOWN_LIMITS.pictures)
  return shown.flatMap(({ id, name }) => {
    const text = byHand(id) ? content.pictures[id] : make?.(id)
    const artwork = text ? parseArtwork(text).artwork : null
    return artwork ? [{ name, artwork }] : []
  })
}

interface Drawn {
  /** The artwork of each sample whose picture was read. */
  drawn: ReadonlyMap<Sample, Artwork>
  /** The concepts drawn in the icon set of a pack, by the id of the pack. */
  sets: ReadonlyMap<string, readonly SetConcept[]>
}

const NOTHING: Drawn = { drawn: new Map(), sets: new Map() }

export const useSamplesDrawn = create<Drawn>(() => NOTHING)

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
  if (useSamplesDrawn.getState() !== NOTHING) useSamplesDrawn.setState(NOTHING, true)
}

/** Draws the icon sets of a new list, and reads the pictures of its samples one after another, in place of whatever waited. */
export function readSamples(pictures: SamplePicture[], sets: readonly SetShown[]): void {
  forgetSamples()
  if (sets.length > 0) useSamplesDrawn.setState({ sets: new Map(sets.map(({ of, files }) => [of, conceptsDrawnIn(files)])) })
  waiting = pictures
  void readWaiting(pictures, (sample, artSvg) => {
    const { artwork } = parseArtwork(artSvg)
    // A picture whose reading ends after its list was let go is laid nowhere.
    if (artwork && waiting === pictures) useSamplesDrawn.setState(({ drawn }) => ({ drawn: new Map(drawn).set(sample, artwork) }))
  })
}
