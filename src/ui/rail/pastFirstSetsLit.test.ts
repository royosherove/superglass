import { describe, expect, it } from 'vitest'
import { metTooFew, namedWhole, packsWithAWord, shapesOfPack, walksPastFirstSets } from '../../testing/pastFirstSetsWalk'
import { awsForLibrary, searchWithAws } from './aws'
import { beginsAWord, isNamedWith, isPassedOver, libraryEntries, searchLibrary } from './library'
import type { LibraryEntry } from './library'

const catalogue = libraryEntries()
const aws = awsForLibrary()
const WALKS = walksPastFirstSets()
const litAmong = (entries: readonly LibraryEntry[], typed: string): LibraryEntry | undefined => {
  const found = searchWithAws(entries, aws, typed)
  return found.entries[found.best]
}
const lit = (typed: string): string | undefined => litAmong(catalogue, typed)?.id
const without = catalogue.filter((entry) => !WALKS.some((walked) => walked.shape === entry.id))
/** Whether what was typed finds the entry by more than the words of its name typed as one: such a match is lit before no other. */
const isFoundAsItStands = (entry: LibraryEntry, typed: string): boolean => searchLibrary([entry], typed).bestBy?.endsWith('as one') !== true
/** Whether an entry is called each typed word: by its name, its label, the name of its kind or an everyday word. */
const isCalled = (entry: LibraryEntry, typed: string): boolean =>
  typed.split(/[^a-z0-9]+/).filter(Boolean).every((word) => beginsAWord(`${entry.name} ${entry.aliases}`, word))
/** Whether the entry may lead for what was typed: its name has each word whole, and what is lit without the shapes of the walks is not called so. */
const mayLead = (entry: LibraryEntry, typed: string): boolean => {
  const led = litAmong(without, typed)
  return isNamedWith(entry, typed) && led !== undefined && !isCalled(led, typed)
}

describe('a shape that came to a pack after the first set of that pack, in the Library', () => {
  it('is lit beside another shape that is not passed over only where its name has the typed words whole and the shape lit without it is not called so, for every typing short of its whole name, its whole label and the word of its pack', () => {
    expect(WALKS.length).toBeGreaterThan(0)
    const few: string[] = []
    const litBesideAnother: string[] = []
    for (const walked of WALKS) {
      const walkedEntry = catalogue.find((entry) => entry.id === walked.shape)!
      const besideAnother = walked.typings.filter((typed) =>
        searchWithAws(catalogue, aws, typed).entries.some((other) => other.id !== walked.shape && !isPassedOver(other, typed) && isFoundAsItStands(other, typed)),
      )
      if (metTooFew(walked, besideAnother.length)) few.push(walked.shape)
      litBesideAnother.push(...besideAnother.filter((typed) => lit(typed) === walked.shape && !mayLead(walkedEntry, typed)).map((typed) => `${typed}: ${walked.shape}`))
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
