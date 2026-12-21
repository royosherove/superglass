import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from './defaults'
import { blocksOfMarks, pictureMark, picturesOfBlocks } from './explanationMarks'
import { AS_NOTE, EXPLAIN_LIMITS, pictureOf, readExplanation, readHeld } from './explanationRead'
import { explanationHtml } from './explanationWords'
import { PICTURE_GONE, readNotePictures } from './noteDocPictures'
import { largestPng, lettersLookedAt } from './testing/lettersLookedAt'
import { JPEG, PNG } from './testing/pictures'
import { parseDocument, serializeDocument } from './validate'

/*
 * What a reading costs where the pictures are large, and who reads every letter of a picture. A note that is
 * read again at every key asks the head of each picture in hand: the same few letters whatever it weighs.
 * Where a picture comes in (a file, an operation, a copy that is laid in, a picture that is added) and where
 * one is written out, the whole address is read.
 */

/** Four different pictures, each as long as a picture may be. */
const HAND = ['A', 'B', 'C', 'D'].map((letter) => largestPng(EXPLAIN_LIMITS.picture, letter))
const TYPED = ['Gate rota', ...HAND.map((_, i) => pictureMark('', i + 1)), 'Keys stay at the desk.'].join('\n\n')
/** A hundredth of one picture: far more than the words and the heads of four pictures take. */
const FEW_LETTERS = EXPLAIN_LIMITS.picture / 100

const mark = (code: number): string => String.fromCodePoint(code)
const PNG_HEAD = 'data:image/png;base64,iVBORw0KGgo'
/** What base64 never holds, each by its number: quotes, a space, brackets, a line end, a backslash, a semicolon, a letter with an accent, a line separator. */
const NOT_BASE64 = [0x22, 0x27, 0x20, 0x3c, 0x3e, 0x28, 0x29, 0x0a, 0x5c, 0x60, 0x3b, 0x2c, 0xe9, 0x2028]
/** Addresses whose head is a PNG's and whose body is no base64: at its first letter, in its middle, at its end, and at the last letter of the longest picture. */
const BODY_IS_NOT_BASE64 = [
  ...NOT_BASE64.flatMap((code) => [`${PNG_HEAD}${mark(code)}AAAA`, `${PNG_HEAD}AAAA${mark(code)}AAAA`, `${PNG_HEAD}AAAA${mark(code)}`]),
  `${PNG_HEAD}AA=AA`,
  `${PNG_HEAD}AAAA===`,
  `${largestPng(EXPLAIN_LIMITS.picture - 1, 'A')}${mark(0x22)}`,
]
/** What is no picture by its head: a drawing as text, another kind than it says, an address of a server, a kind named in capitals, one letter past the bound, no text. */
const HEAD_IS_NO_PICTURE: unknown[] = [
  `data:image/svg+xml;base64,${btoa(`${mark(0x3c)}svg xmlns="http://www.w3.org/2000/svg"/${mark(0x3e)}`)}`,
  JPEG.replace('image/jpeg', 'image/png'),
  'https://pictures.example/gate.png',
  '/api/documents',
  'data:IMAGE/PNG;base64,iVBORw0KGgo=',
  largestPng(EXPLAIN_LIMITS.picture + 1, 'A'),
  7,
  {},
]
const pictureBlock = (src: unknown): unknown => ({ block: 'picture', src, alt: 'The gate' })
const asHtml = { level: 2, text: (words: string): string => words }

describe('a note with four pictures of the largest size in hand', () => {
  it('is read at a key by few letters: the weight of its pictures adds none', () => {
    expect(lettersLookedAt(() => blocksOfMarks(`${TYPED}x`, HAND, AS_NOTE))).toBeLessThan(FEW_LETTERS)
  })

  it('is read again from its blocks by few letters', () => {
    const { blocks } = blocksOfMarks(TYPED, HAND, AS_NOTE)
    expect(lettersLookedAt(() => readHeld(blocks, AS_NOTE))).toBeLessThan(FEW_LETTERS)
  })

  it('keeps every picture as it is in hand, in its place', () => {
    const { blocks, notes } = blocksOfMarks(TYPED, HAND, AS_NOTE)
    expect(picturesOfBlocks(blocks)).toEqual(HAND)
    expect(notes).toEqual([])
  })

  it('costs the whole of its pictures once, where they come in', () => {
    expect(lettersLookedAt(() => readNotePictures(HAND))).toBeGreaterThanOrEqual(HAND.length * EXPLAIN_LIMITS.picture)
  })
})

describe('what the app holds, read again', () => {
  it('is read as the one reader reads it, word for word and note for note', () => {
    const held = [{ block: 'heading', runs: [{ text: 'Gate' }], level: 2 }, pictureBlock(PNG), { block: 'list', ordered: true, items: [[{ text: 'Lock up', strong: true }]] }, { block: 'text', runs: [{ text: 'x'.repeat(AS_NOTE.bounds.text + 1) }] }]
    expect(readHeld(held, AS_NOTE)).toEqual(readExplanation(held, AS_NOTE))
    expect(readHeld(held)).toEqual(readExplanation(held))
    expect(readHeld('no list')).toEqual(readExplanation('no list'))
  })

  it.each(HEAD_IS_NO_PICTURE.map((src) => [String(src).slice(0, 40), src]))('leaves out what is no picture by its head: %s', (_, src) => {
    expect(readHeld([pictureBlock(src)]).blocks).toEqual([])
    expect(readHeld([pictureBlock(src)]).notes).toEqual(readExplanation([pictureBlock(src)]).notes)
    expect(picturesOfBlocks(blocksOfMarks(pictureMark('The gate', 1), [src as string], AS_NOTE).blocks)).toEqual([])
  })
})

describe('where a picture comes in or is written out, every letter of its address is read', () => {
  it('holds as many addresses as it says', () => {
    expect(BODY_IS_NOT_BASE64).toHaveLength(3 * NOT_BASE64.length + 3)
  })

  it('a picture that is added, a file and an operation take none whose body is no base64', () => {
    for (const src of BODY_IS_NOT_BASE64) {
      expect(pictureOf(src), src.slice(-12)).toBeNull()
      expect(readExplanation([pictureBlock(src)]).blocks, src.slice(-12)).toEqual([])
      expect(readExplanation([pictureBlock(src)], AS_NOTE).blocks, src.slice(-12)).toEqual([])
    }
  })

  it('the list of a note keeps none: each is a picture that is gone, in its place', () => {
    expect(readNotePictures([PNG, BODY_IS_NOT_BASE64[0], JPEG]).pictures).toEqual([PNG, PICTURE_GONE, JPEG])
    for (const src of BODY_IS_NOT_BASE64) expect(readNotePictures([src]).pictures, src.slice(-12)).toEqual([PICTURE_GONE])
  })

  it('a drawing that is opened keeps none, in a note or in an explanation', () => {
    const doc = createDocument()
    for (const src of BODY_IS_NOT_BASE64) {
      const raw = JSON.parse(serializeDocument(doc))
      raw.nodes = {
        note: { ...createNode({ kind: 'note', layerId: doc.layers[0].id }), id: 'note', label: pictureMark('The gate', 1), labelAs: 'markdown', pictures: [src] },
        shape: { ...createNode({ layerId: doc.layers[0].id }), id: 'shape', explainedBy: 'x_1' },
      }
      raw.explanations = { x_1: { id: 'x_1', blocks: [{ block: 'text', runs: ['words'] }, pictureBlock(src)] } }
      const opened = parseDocument(raw)
      expect(serializeDocument(opened.doc).includes(JSON.stringify(src).slice(1, -1)), src.slice(-12)).toBe(false)
      expect(opened.doc.explanations?.x_1.blocks.map((block) => block.block)).toEqual(['text'])
      expect(opened.doc.nodes.note.pictures ?? []).not.toContain(src)
    }
  })

  it('the HTML that is written holds none, whatever the blocks it is handed', () => {
    for (const src of BODY_IS_NOT_BASE64) {
      const written = explanationHtml([{ block: 'picture', src, alt: 'The gate' }], asHtml).join('')
      expect(written, src.slice(-12)).toBe('<p>(picture: The gate)</p>')
    }
  })
})
