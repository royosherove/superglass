import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LETTERS_LIMITS } from '../../art/lettersPath'
import { parseArtwork, serializeArtwork } from '../../art/parse'
import { inMarks } from '../format'
import { cardLines, cardLinesToInstall } from './card'
import type { PackCard } from './card'
import { LEFT_SAYS, WORD_BOUNDS } from './leftSays'
import { PACK_LIMITS } from './manifest'
import { laidSaid, pictureWorded } from './wordedPictures'
import { pictureToWrite } from './writtenByInstall'

/**
 * What an install writes of a picture of a pack that holds a word (`pictureToWrite`), the reason that it gives
 * where a word is not kept whole, and the line of a card that says what became of the words.
 */

const walk = vi.hoisted(() => ({ files: 0, raised: 0 }))
vi.mock('../../api/sentArtwork', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../api/sentArtwork')>()
  return {
    ...real,
    walkWordsOfFile: (...asked: Parameters<typeof real.walkWordsOfFile>) => {
      walk.files += 1
      return real.walkWordsOfFile(...asked)
    },
    wordsAsPaths: (...asked: Parameters<typeof real.wordsAsPaths>) => {
      walk.raised += 1
      return real.wordsAsPaths(...asked)
    },
  }
})

const SVG = 'xmlns="http://www.w3.org/2000/svg"'
const PLATE = '<rect x="2" y="2" width="96" height="96" fill="#dfe7d8" data-role="body"/>'
const picture = (inside: string): string => `<svg ${SVG} viewBox="0 0 100 100">${PLATE}${inside}</svg>`
const raisedWord = (letters: string): string => `<text x="10" y="60" font-size="12" fill="#243024" data-raise="2">${letters}</text>`
const MOST = PACK_LIMITS.svgBytes

beforeEach(() => {
  walk.files = 0
  walk.raised = 0
})

describe('what an install writes of a picture with a word', () => {
  it('writes a picture of the artwork format as the app writes it out, with its word as paths, and says how many were laid', () => {
    const form = pictureToWrite(picture(raisedWord('Loom')), MOST)
    if ('left' in form) throw new Error(`left: ${form.left}`)
    expect(form.writes).not.toMatch(/<text|Loom/)
    expect(form.writes.replace(/<(svg|rect|path)\b[^>]*>|\s/g, '')).toBe('</svg>')
    expect(form.writes).toBe(serializeArtwork(parseArtwork(form.writes).artwork!))
    expect(form.laid).toMatchObject({ texts: 1, letters: 4 })
  })

  it('writes a picture that is a drawing and not of the format as the reader of the words wrote it', () => {
    const beside = picture(`<g transform="translate(4 4)"><circle cx="20" cy="20" r="8" fill="#7a8f6a"/></g>${raisedWord('Weft')}`)
    const worded = pictureWorded(beside)
    expect(pictureToWrite(beside, MOST)).toEqual({ writes: worded.words === 'laid' ? worded.text : null, laid: { texts: 1, paths: expect.any(Number), letters: 4 } })
  })

  it('walks the picture once, and asks for the height of a word only where the word says no raise', () => {
    pictureToWrite(picture(raisedWord('Loom')), MOST)
    expect(walk).toEqual({ files: 1, raised: 0 })
    pictureToWrite(picture('<text x="10" y="60" font-size="12">Loom</text>'), MOST)
    expect(walk).toEqual({ files: 2, raised: 1 })
  })

  it('writes a picture without a text element to the same text as the app writes the picture out, with no word of what was laid', () => {
    const plain = picture('<circle cx="50" cy="50" r="20" fill="#7a8f6a"/>')
    expect(pictureToWrite(plain, MOST)).toEqual({ writes: serializeArtwork(parseArtwork(plain).artwork!) })
  })

  it('leaves a picture with a word of 41 letters by the reason of the words, and one with loose words between its tags by the reason of text', () => {
    expect(pictureToWrite(picture(raisedWord('w'.repeat(LETTERS_LIMITS.element + 1))), MOST)).toEqual({ left: 'words' })
    expect(pictureToWrite(picture('<g>loose words</g>'), MOST)).toEqual({ left: 'text' })
  })

  it('leaves a picture with a word inside a group that moves it by the reason of the words', () => {
    expect(pictureToWrite(picture(`<g transform="translate(4 4)">${raisedWord('Weft')}</g>`), MOST)).toEqual({ left: 'words' })
  })

  it('holds a picture to its bytes after its words became paths', () => {
    const worded = picture(raisedWord('Loom'))
    const came = new TextEncoder().encode(worded).length
    const form = pictureToWrite(worded, MOST)
    const written = 'writes' in form ? new TextEncoder().encode(form.writes).length : 0
    expect(written).toBeGreaterThan(came)
    expect(pictureToWrite(worded, written)).toEqual(form)
    expect(pictureToWrite(worded, written - 1)).toEqual({ left: 'heavy' })
  })
})

describe('the reason of a picture whose word is not kept whole', () => {
  const said = (files: number, name: string): string => LEFT_SAYS.notWritten(Array.from({ length: files }, () => ({ file: inMarks(`shapes/${name}.svg`), why: 'words' as const })))

  it('names the bounds of the letters as the layer of the letters holds them, in 100 letters at the most', () => {
    expect(WORD_BOUNDS).toEqual({ element: LETTERS_LIMITS.element, picture: LETTERS_LIMITS.picture })
    const reason = said(1, 'a').split('"shapes/a.svg" ')[1].split('. An install')[0]
    expect(reason).toBe(`holds a word that cannot be kept: one line of plain letters, in no group, ${LETTERS_LIMITS.element} at most, ${LETTERS_LIMITS.picture} a picture`)
    expect(reason.length).toBeLessThanOrEqual(100)
  })

  it('leaves the sentence of 2,000 pictures left, three of them named by 80 letters, within the room of a sentence of a pack', () => {
    expect(said(2_000, 'w'.repeat(80)).length).toBeLessThanOrEqual(PACK_LIMITS.sentence)
  })
})

describe('the card of a pack whose pictures hold words', () => {
  const card: PackCard = { id: 'weavers', name: 'Weavers', about: 'Made up for a row.', release: '', shapes: 1, icons: 1, samples: [], left: [], notes: [], faults: [] }
  const sentence = laidSaid({ texts: 2, paths: 3, letters: 9 })

  it('says what became of them in one line of its own under the line of what the pack brings', () => {
    for (const lines of [cardLines({ ...card, picturesWords: sentence }), cardLinesToInstall({ ...card, picturesWords: sentence })]) {
      const brings = lines.findIndex((line) => line.startsWith('  Brings '))
      expect(lines[brings + 1]).toBe(`  Words in pictures: ${sentence}`)
    }
  })

  it('has no such line where no picture holds a word', () => {
    expect(cardLines(card).join('\n')).not.toContain('Words in pictures')
  })
})
