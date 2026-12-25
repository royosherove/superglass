import { readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { loadedWith } from '../testing/imports'
import { parseArtwork } from './parse'
import { alreadyArtwork } from './writtenForFormat'

/**
 * The test of a picture, "is this written for the artwork format", is asked by the page's importer and by code
 * that runs with no window. These rows run in Node with no DOM and hold what is loaded with the test, each of
 * its answers, and what it answers for the pictures of the example packs.
 */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))

/** A sundial of the rows' own: a plate and a gnomon, drawn in the format. */
const PLATE = '<rect x="6" y="8" width="88" height="54" fill="#2f6f4e"/>'
const GNOMON = '<path d="M50 12 L72 58 L28 58 Z" fill="#e9c46a"/>'
const sundial = (box: string, root = '', parts = PLATE + GNOMON): string => `<svg viewBox="0 0 ${box}"${root}>${parts}</svg>`

/** What the test answers, in one word: `authored`, `kept` (by its size alone) or `nothing`. */
function answer(text: string): 'authored' | 'kept' | 'nothing' {
  const read = alreadyArtwork(text)
  return read === null ? 'nothing' : read.authored ? 'authored' : 'kept'
}

describe('what is loaded with the test of a picture', () => {
  it('loads six files of the artwork and of the model, no package and nothing of the page', () => {
    const loaded = loadedWith('src/art/writtenForFormat.ts')
    expect(loaded.files).toEqual([
      'src/art/flatten.ts',
      'src/art/hidesItself.ts',
      'src/art/parse.ts',
      'src/art/run.ts',
      'src/art/writtenForFormat.ts',
      'src/model/cssColour.ts',
    ])
    expect([...loaded.packages.keys()]).toEqual([])
    expect([...loaded.others.keys()]).toEqual([])
  })
})

describe('the answers of the test of a picture', () => {
  it('runs with no DOM', () => {
    expect([typeof DOMParser, typeof document, typeof window]).toEqual(['undefined', 'undefined', 'undefined'])
  })

  it('answers the artwork as the strict parser reads it, and one word', () => {
    const text = sundial('100 70')
    expect(alreadyArtwork(text)).toEqual({ artwork: parseArtwork(text).artwork, authored: false })
  })

  it.each([
    ['a text that is no artwork', 'a sundial, told in words', 'nothing'],
    ['artwork that the strict parser has a word about', sundial('100 70', '', `${PLATE}<blink/>`), 'nothing'],
    [
      'an element with a run',
      sundial('100 70', '', `<linearGradient id="dusk"><stop offset="0" stop-color="#264653"/><stop offset="1" stop-color="#e76f51"/></linearGradient><rect x="6" y="8" width="88" height="54" fill="url(#dusk)"/>`),
      'nothing',
    ],
    ['a root that sets a paint', sundial('100 70', ' fill="none" stroke="#1d3557"'), 'nothing'],
    ['a path whose arc flags are glued to the next number', sundial('100 70', '', `${PLATE}<path d="M20 40a15 15 0 0130 0z" fill="#e9c46a"/>`), 'nothing'],
    ['the same path with its flags apart', sundial('100 70', '', `${PLATE}<path d="M20 40a15 15 0 0 1 30 0z" fill="#e9c46a"/>`), 'kept'],
  ])('%s: %s', (_what, text, expected) => {
    expect(answer(text)).toBe(expected)
  })

  // Each picture is 600 units wide, too large to be kept by its size: the marker alone decides.
  it.each([
    ['data-role', sundial('600 400', '', PLATE.replace('/>', ' data-role="body"/>'))],
    ['data-raise', sundial('600 400', '', PLATE.replace('/>', ' data-raise="4"/>'))],
    ['data-height', sundial('600 400', ' data-height="30"')],
    ['data-label', sundial('600 400', ' data-label="face"')],
  ])('a picture that says %s alone is authored', (_marker, text) => {
    expect(parseArtwork(text).problems).toEqual([])
    expect(answer(text)).toBe('authored')
  })

  it('a marker that stands in a comment alone makes no picture authored', () => {
    const comment = '<!-- data-role="body" data-height="30" -->'
    expect(answer(sundial('600 400', '', comment + PLATE))).toBe('nothing')
    expect(answer(sundial('100 70', '', comment + PLATE))).toBe('kept')
  })

  it.each([
    [47, 'nothing'],
    [48, 'kept'],
    [480, 'kept'],
    [481, 'nothing'],
  ])('with no marker a longer side of %i is answered with %s, wide or deep', (side, expected) => {
    const part = '<rect x="2" y="2" width="16" height="16" fill="#2f6f4e"/>'
    expect(answer(sundial(`${side} 20`, '', part))).toBe(expected)
    expect(answer(sundial(`20 ${side}`, '', part))).toBe(expected)
  })
})

describe('the pictures of the example packs', () => {
  /** Every picture under a folder of the repository, with the name of the folder it lies in. */
  function pictures(folder: string): { kind: string; text: string }[] {
    return readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.svg'))
      .sort()
      .map((file) => ({ kind: basename(dirname(file)), text: readFileSync(join(ROOT, folder, file), 'utf8') }))
  }

  /** How many pictures of each kind of folder get each answer. */
  function counted(folder: string): Record<string, Record<string, number>> {
    const counts: Record<string, Record<string, number>> = {}
    for (const { kind, text } of pictures(folder)) {
      counts[kind] ??= { authored: 0, kept: 0, nothing: 0 }
      counts[kind][answer(text)] += 1
    }
    return counts
  }

  it('the pictures of a set of icons are authored, the others are kept by their size', () => {
    expect(counted('examples/packs')).toEqual({
      shapes: { authored: 0, kept: 1, nothing: 0 },
      icons: { authored: 0, kept: 3, nothing: 0 },
      iconSet: { authored: 3, kept: 0, nothing: 0 },
    })
  })
})
