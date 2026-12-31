import { describe, expect, it } from 'vitest'
import { metTooFew, namedWhole, packsWithAWord, shapesOfPack, walksPastFirstSets } from '../../testing/pastFirstSetsWalk'
import { awsForLibrary, searchWithAws } from './aws'
import { isPassedOver, libraryEntries, searchLibrary } from './library'
import type { LibraryEntry } from './library'

const catalogue = libraryEntries()
const aws = awsForLibrary()
const WALKS = walksPastFirstSets()
const lit = (typed: string): string | undefined => {
  const found = searchWithAws(catalogue, aws, typed)
  return found.entries[found.best]?.id
}
/** Whether what was typed finds the entry by more than the words of its name typed as one: such a match is lit before no other. */
const isFoundAsItStands = (entry: LibraryEntry, typed: string): boolean => searchLibrary([entry], typed).bestBy?.endsWith('as one') !== true

describe('a shape that came to a pack after the first set of that pack, in the Library', () => {
  it('is never lit where another shape that is not passed over matches, for every typing short of its whole name, its whole label and the word of its pack', () => {
    expect(WALKS.length).toBeGreaterThan(0)
    const few: string[] = []
    const litBesideAnother: string[] = []
    for (const walked of WALKS) {
      const besideAnother = walked.typings.filter((typed) =>
        searchWithAws(catalogue, aws, typed).entries.some((other) => other.id !== walked.shape && !isPassedOver(other, typed) && isFoundAsItStands(other, typed)),
      )
      if (metTooFew(walked, besideAnother.length)) few.push(walked.shape)
      litBesideAnother.push(...besideAnother.filter((typed) => lit(typed) === walked.shape).map((typed) => `${typed}: ${walked.shape}`))
    }
    expect(few).toEqual([])
    expect(litBesideAnother).toEqual([])
  }, 600_000)

  it('is lit for its whole name and for its whole label, in small letters and in capitals', () => {
    const elsewhere = WALKS.flatMap((walked) => namedWhole(walked).flatMap((typed) => (lit(typed) === walked.shape ? [] : [`${typed}: ${lit(typed)}`])))
    expect(elsewhere).toEqual([])
  })

  it('is listed with its pack in the order of the pack, the first shape of the pack lit, where the word of the pack is typed', () => {
    for (const pack of packsWithAWord(WALKS)) {
      const shapes = shapesOfPack(pack)
      for (const typed of [pack, pack.toUpperCase(), `${pack} bindings`]) {
        const found = searchLibrary(catalogue, typed)
        expect(found.entries.map((entry) => entry.id).filter((shape) => shapes.includes(shape)), typed).toEqual(shapes)
        expect(found.entries[found.best]?.id, typed).toBe(shapes[0])
      }
    }
  })
})
