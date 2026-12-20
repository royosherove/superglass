import { describe, expect, it } from 'vitest'
import { EXPLAIN_LIMITS } from './explanationRead'
import { noteDocBlocks, picturesInHand, picturesNamed, picturesNotNamed } from './noteDocBlocks'
import { noRoomForPicture, notAPictureOfNote, PICTURE_GONE, picturesOfNoteAtMost, readNotePictures } from './noteDocPictures'
import { JPEG, PNG } from './testing/pictures'

/*
 * The list of pictures of a sticky note that reads as Markdown: what is kept of a stranger's list, which of
 * its pictures a label names, and the blocks of a note read with its pictures in hand.
 */

const from = (...codes: number[]) => String.fromCodePoint(...codes)
/** A PNG by its first bytes that is so many characters long. */
const pngOf = (characters: number): string => `data:image/png;base64,iVBORw0KGgo${'A'.repeat(characters - 33)}`
const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
const WEBP = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA=='

describe('the list of pictures of a note, read from a list that a stranger wrote', () => {
  it('keeps a PNG, a JPEG, a GIF and a WebP as they are, in their places, and says nothing', () => {
    expect(readNotePictures([PNG, JPEG, GIF, WEBP])).toEqual({ pictures: [PNG, JPEG, GIF, WEBP], notes: [] })
  })

  it('keeps a picture that is gone in its place', () => {
    expect(readNotePictures([PICTURE_GONE, PNG, PICTURE_GONE])).toEqual({ pictures: ['', PNG, ''], notes: [] })
  })

  it.each([
    ['a drawing as text', `data:image/svg+xml;utf8,${from(60)}svg xmlns="http://www.w3.org/2000/svg"/${from(62)}`],
    ['a drawing as text that says it is a PNG', `data:image/png;base64,${btoa(`${from(60)}svg/${from(62)}`)}`],
    ['an address', 'https://pictures.example/gate.png'],
    ['an address of this server', '/api/files/gate.png'],
    ['a picture over the bound of one picture', pngOf(2_000_000)],
    ['a number', 7],
    ['a list', [PNG]],
    ['an object that says it is a text', { toString: () => PNG, length: PNG.length }],
    ['nothing', null],
    ['true', true],
  ])('keeps %s as a picture that is gone, in its place, and says which', (_what, entry) => {
    expect(readNotePictures([PNG, entry, JPEG])).toEqual({ pictures: [PNG, PICTURE_GONE, JPEG], notes: [notAPictureOfNote(2)] })
  })

  it('keeps the first four of a longer list and says once that the rest were left out', () => {
    const read = readNotePictures([PNG, JPEG, PNG, JPEG, PNG, 'x', 9])
    expect(read).toEqual({ pictures: [PNG, JPEG, PNG, JPEG], notes: [picturesOfNoteAtMost()] })
    expect(read.pictures).toHaveLength(EXPLAIN_LIMITS.pictures)
  })

  it('reads four entries of a list of a million, whatever the others are', () => {
    const many = Array.from({ length: 1_000_000 }, () => 7)
    expect(readNotePictures(many).pictures).toEqual(['', '', '', ''])
  })

  it('keeps a picture that the drawing has no room for as one that is gone, and a smaller one after it', () => {
    let left = 100
    const room = { characters: 100, fits: (picture: string) => picture.length <= left && ((left -= picture.length), true) }
    const read = readNotePictures([pngOf(200), JPEG, PICTURE_GONE], room)
    expect(read).toEqual({ pictures: [PICTURE_GONE, JPEG, PICTURE_GONE], notes: [noRoomForPicture(1, 100)] })
    expect(left).toBe(100 - JPEG.length)
  })

  it('says each thing in one short sentence that holds nothing of what was written', () => {
    expect([notAPictureOfNote(2), noRoomForPicture(3, 20_000_000), picturesOfNoteAtMost()]).toEqual([
      'picture 2 is not an embedded PNG, JPEG, GIF or WebP of 1,500,000 characters at the most: kept as a picture that is gone.',
      'picture 3 is past the 20,000,000 characters that the pictures of a drawing may take together: kept as a picture that is gone.',
      'a note keeps 4 pictures at most: the rest were left out.',
    ])
  })
})

describe('the pictures that a label names', () => {
  const label = '# Gate\n\n![the gate](picture 2)\n\nSee ![x](picture 1) in a line\n\n![past the list](picture 4)\n\n`![in code](picture 3)`'

  it('are those named on a line of their own, by number, among the pictures that the note has', () => {
    expect([...picturesNamed(label, 3)]).toEqual([2])
    expect([...picturesNamed(label, 4)]).toEqual([2, 4])
    expect([...picturesNamed('plain words', 4)]).toEqual([])
  })

  it('are those that the reader shows: four lines at the most, in the order they are written', () => {
    const lines = (...numbers: number[]) => numbers.map((n) => `![a view](picture ${n})`).join('\n\n')
    expect([...picturesNamed(lines(3, 1, 1, 1, 2), 3)]).toEqual([3, 1])
    expect([...picturesNamed(lines(4, 3, 2, 1), 4)]).toEqual([4, 3, 2, 1])
  })

  it('leave unnamed every picture that is there and that no line names; a picture that is gone is never missed', () => {
    expect(picturesNotNamed(label, [PNG, JPEG, PNG])).toEqual([1, 3])
    expect(picturesNotNamed(label, [PICTURE_GONE, JPEG, PICTURE_GONE])).toEqual([])
    expect(picturesNotNamed('', [PICTURE_GONE, PICTURE_GONE])).toEqual([])
  })
})

describe('the blocks of a note with its pictures in hand', () => {
  const text = 'Before\n\n![the gate](picture 1)\n\n![the yard](picture 2)\n\n![no such](picture 3)'

  it('hold each picture that a line names, one that is gone without it, and the words of a line that names none', () => {
    expect(picturesInHand([PNG, PICTURE_GONE])).toEqual([PNG, undefined])
    expect(noteDocBlocks(text, [PNG, PICTURE_GONE])).toEqual([
      { block: 'text', runs: [{ text: 'Before' }] },
      { block: 'picture', src: PNG, alt: 'the gate' },
      { block: 'picture', alt: 'the yard' },
      { block: 'text', runs: [{ text: '![no such](picture 3)' }] },
    ])
  })

  it('are read once for one text and one list, and again for another list or another text', () => {
    const list = [PNG, JPEG]
    const first = noteDocBlocks(text, list)
    expect(noteDocBlocks(text, list)).toBe(first)
    expect(noteDocBlocks(text, [PNG, JPEG])).not.toBe(first)
    expect(noteDocBlocks(`${text}\n\nMore`, list)).not.toBe(first)
    expect(noteDocBlocks(`${text}\n\nMore`, list)).toHaveLength(first.length + 1)
  })

  it('are the blocks of the text alone for a note without pictures: a line that names one is words', () => {
    expect(noteDocBlocks(text, [])).toBe(noteDocBlocks(text))
    expect(noteDocBlocks(text).every((block) => block.block === 'text')).toBe(true)
  })
})
