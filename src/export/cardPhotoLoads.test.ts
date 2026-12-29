import { describe, expect, it } from 'vitest'
import { fileOf, importsOf, sourcesOf } from '../testing/imports'

/** The photographer of the cards of a video, with the pen of the dots of their small map, comes when a video that has a card is made, and not with the page. Held from the text of the imports. */

const PHOTO = 'src/export/cardPhoto.ts'
const DOTS = 'src/export/mapDots.ts'

describe('what of the photograph of a card loads with the app', () => {
  it('nothing: the maker of a video alone asks for it, by `import()`, and it alone for the pen of the dots', () => {
    const askers = (of: string): string[][] =>
      sourcesOf('src').flatMap((file) =>
        importsOf(file)
          .filter((line) => line.runs && line.from.endsWith(of.slice(of.lastIndexOf('/'), -'.ts'.length)) && fileOf(line.from, file) === of)
          .map((line) => [file, line.takes]),
      )
    expect(askers(PHOTO)).toEqual([['src/export/recording.ts', '']])
    expect(askers(DOTS).map(([file]) => file)).toEqual([PHOTO])
  })

  it('and the two import no other file, so the page is handed no list of files that they would need', () => {
    const needed = (of: string) => importsOf(of).filter((line) => line.runs).map((line) => fileOf(line.from, of))
    expect([needed(PHOTO), needed(DOTS)]).toEqual([[DOTS], []])
  })
})
