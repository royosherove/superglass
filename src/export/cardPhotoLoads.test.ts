import { describe, expect, it } from 'vitest'
import { fileOf, importsOf, sourcesOf } from '../testing/imports'

/** The photographer of the cards of a video comes when a video that has a card is made, and not with the page. Held from the text of the imports. */

const PHOTO = 'src/export/cardPhoto.ts'

describe('what of the photograph of a card loads with the app', () => {
  it('nothing: the maker of a video alone asks for it, and by `import()`', () => {
    const askers = sourcesOf('src').flatMap((file) =>
      importsOf(file)
        .filter((line) => line.runs && line.from.endsWith('/cardPhoto') && fileOf(line.from, file) === PHOTO)
        .map((line) => [file, line.takes]),
    )
    expect(askers).toEqual([['src/export/recording.ts', '']])
  })

  it('and it imports no other file, so the page is handed no list of files that it would need', () => {
    expect(importsOf(PHOTO).filter((line) => line.runs)).toEqual([])
  })
})
