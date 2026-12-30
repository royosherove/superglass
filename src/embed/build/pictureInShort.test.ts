import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { flattenPath } from '../../art/flatten'
import { parseArtwork } from '../../art/parse'
import type { ArtElement } from '../../art/parse'
import { pathInShort, pictureInShort } from './pictureInShort.ts'

const BUILTIN = resolve(import.meta.dirname, '../../../builtin')
const PICTURES = readdirSync(BUILTIN, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.svg'))
  .map((file) => ({ file, text: readFileSync(resolve(BUILTIN, file), 'utf8') }))

/** An element with the points of its path in the place of the letters of it. */
const byItsPoints = (element: ArtElement): unknown => (element.tag === 'path' ? { ...element, geometry: flattenPath(element.geometry.d) } : element)

describe('a picture of a pack as the build of the viewer loads it', () => {
  it('is read as the same artwork with the same points in every path, for every picture that the app brings', () => {
    expect(PICTURES.length).toBeGreaterThan(2000)
    const other = PICTURES.filter(({ text }) => {
      const [whole, short] = [text, pictureInShort(text)].map((one) => parseArtwork(one))
      const drawn = ({ artwork, problems }: typeof whole): string => JSON.stringify({ ...artwork, elements: artwork?.elements.map(byItsPoints), problems })
      return whole.artwork === null || drawn(whole) !== drawn(short)
    })
    expect(other.map(({ file }) => file)).toEqual([])
  })

  it('is a seventh shorter over all of them', () => {
    const lengthOf = (texts: readonly string[]): number => texts.reduce((sum, text) => sum + text.length, 0)
    expect(lengthOf(PICTURES.map(({ text }) => pictureInShort(text)))).toBeLessThan((lengthOf(PICTURES.map(({ text }) => text)) * 6) / 7)
  })

  it('keeps each mark that the reader does not take for granted', () => {
    const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" data-height="8">
  <path d="M0 0 L10 0" fill="none" stroke="#aabbcc" stroke-width="1" stroke-linecap="butt" stroke-linejoin="round"/>
  <rect x="0.50" y="1" width="8" height="8" fill="#aabbcd" fill-rule="evenodd" data-role="body" data-raise="0"/>
</svg>
`
    expect(pictureInShort(picture)).toBe(
      '<svg viewBox="0 0 40 40" data-height="8"><path d="M0 0H10" fill="none" stroke="#abc" stroke-linecap="butt"/><rect x="0.50" y="1" width="8" height="8" fill="#aabbcd" fill-rule="evenodd" data-role="body" data-raise="0"/></svg>',
    )
  })
})

describe('a path in fewer letters', () => {
  it('loses the zeros, the separators and the letters that say nothing', () => {
    expect(pathInShort('M 0.50,1.0 L 2,3 L -4 5.250')).toBe('M.5 1L2 3-4 5.25')
    expect(pathInShort('M1.5 0.5C0.25 0.75 1 -2 +3 04')).toBe('M1.5.5C.25.75 1-2 3 4')
  })

  it('says a line straight across or straight up by one number, where it knows where the line starts', () => {
    expect(pathInShort('M1 2L5 2L5 9L7 9L7 9Z')).toBe('M1 2H5V9H7 7Z')
    expect(pathInShort('M1 2l3 0l0 4l5 6L1 2')).toBe('M1 2h3v4l5 6L1 2')
  })

  it('takes the start of the line for where the pen stands after its end', () => {
    expect(pathInShort('M1 2L5 7ZL9 2')).toBe('M1 2L5 7ZH9')
  })

  it('takes the pairs after the first of a start for the lines that they are', () => {
    expect(pathInShort('M1 2 5 2 6 8')).toBe('M1 2H5L6 8')
    expect(pathInShort('m1 2 3 0 0 4')).toBe('m1 2h3v4')
  })

  it('stays as it is where it is not written number by number', () => {
    for (const path of ['M0 0a5 5 0 0110 0', 'M1e2 3L4 5', 'M1 2L3', 'L1 2', 'M1 2L.5.5', '']) expect(pathInShort(path)).toBe(path)
  })
})
