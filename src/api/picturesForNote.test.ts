import { describe, expect, it } from 'vitest'
import { bytesOfPayload, dataUrl } from '../files/base64'
import { sha256 } from '../files/sha256'
import type { FileTable } from '../files/table'
import { createDocument } from '../model/defaults'
import { pictureMark } from '../model/explanationMarks'
import { EXPLAIN_LIMITS } from '../model/explanationRead'
import { PICTURE_SHOWS } from '../model/noteDocPictures'
import { JPEG_ONE_PIXEL, PNG } from '../model/testing/pictures'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { OpError } from './fields'
import { applyOps } from './ops'
import { CARD_LETTERS_A_UNIT, layAddedPictures, PICTURE_LETTERS_A_UNIT, ROOM_THING_WORK } from './picturesForNote'

/*
 * "addPictures" of addShape and updateShape: pictures land behind those that a sticky note has, each by an id of
 * the drawing's files or by a card with its bytes, within the bounds of one note and of one drawing.
 */

const NAMED = '# Gate\n\n![the gate](picture 1)'
const PNG_CARD = { name: 'gate.png', data: PNG }
const JPEG_CARD = { name: 'yard.jpg', data: JPEG_ONE_PIXEL }

const HEAD = PNG.indexOf(',') + 1
/** The longest picture that a note keeps: the PNG of one pixel with bytes behind its end, which no reader of a picture asks. */
const LARGEST = PNG.replace(/=+$/, '').padEnd(HEAD + 4 * Math.floor((EXPLAIN_LIMITS.picture - HEAD) / 4), 'A')

const bytesOf = (address: string): Uint8Array => bytesOfPayload(address.slice(address.indexOf(',') + 1))
const factsOf = (address: string): { hash: string; bytes: number } => ({ hash: sha256(bytesOf(address)), bytes: bytesOf(address).length })

/** A note with a picture, a plain note, a box, and a table of files: a picture with its bytes, one whose bytes are elsewhere, and a text. */
function start(): ArchDocument {
  const doc = structuredClone(
    applyOps(createDocument('Test'), [
      { op: 'addShape', id: 'note', kind: 'note', label: NAMED, labelAs: 'markdown', position: { x: 0, z: 0 } },
      { op: 'addShape', id: 'plain', kind: 'note', label: 'Call at six', position: { x: 400, z: 0 } },
      { op: 'addShape', id: 'box', kind: 'box', label: 'Orders', position: { x: 800, z: 0 } },
    ]).doc,
  )
  doc.nodes.note.pictures = [PNG]
  doc.files = {
    f1: { name: 'yard.jpg', type: 'image/jpeg', ...factsOf(JPEG_ONE_PIXEL), data: JPEG_ONE_PIXEL },
    f2: { name: 'far.png', type: 'image/png', hash: 'ab'.repeat(32), bytes: 900 },
    f3: { name: 'spec.txt', type: 'text/plain', hash: 'cd'.repeat(32), bytes: 90 },
  } satisfies FileTable
  return doc
}

const update = (doc: ArchDocument, fields: Record<string, unknown>): ReturnType<typeof applyOps> => applyOps(doc, [{ op: 'updateShape', shape: 'note', ...fields }])
const saidBy = ({ results }: ReturnType<typeof applyOps>): unknown => (results.at(-1) as { say?: string }).say

const refusal = (doc: ArchDocument, ops: unknown[]): string => {
  const before = structuredClone(doc)
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (!(error instanceof OpError)) throw error
    expect(doc).toEqual(before)
    return error.message.replace(/^ops\[\d+\] \(\w+\): /, '')
  }
  return 'applied'
}
const refused = (fields: Record<string, unknown>, doc = start()): string => refusal(doc, [{ op: 'updateShape', shape: 'note', ...fields }])

describe('pictures that an operation adds to a sticky note', () => {
  it('land behind those that the note has, and each that the label does not name gets a line at its end', () => {
    const made = update(start(), { addPictures: [JPEG_CARD, PNG_CARD] })
    expect(made.doc.nodes.note).toMatchObject({ pictures: [PNG, JPEG_ONE_PIXEL, PNG], labelAs: 'markdown', label: `${NAMED}\n![what it shows](picture 2)\n![what it shows](picture 3)` })
    expect(saidBy(made)).toBe('Added pictures 2 and 3. The label has a new line at its end for pictures 2 and 3.')
  })

  it('are named by the label of the same operation where it names the new numbers', () => {
    const label = `![the yard](picture 2)\n\n${NAMED}`
    const made = update(start(), { label, addPictures: [JPEG_CARD] })
    expect([made.doc.nodes.note.label, saidBy(made)]).toEqual([label, 'Added picture 2.'])
  })

  it('leave the lines and the places of the pictures that are there, also of one that is gone', () => {
    const doc = start()
    doc.nodes.note.pictures = [PNG, '']
    expect(update(doc, { addPictures: [JPEG_CARD] }).doc.nodes.note.pictures).toEqual([PNG, '', JPEG_ONE_PIXEL])
    expect(refused({ label: '![the yard](picture 2)', addPictures: [JPEG_CARD] })).toContain('"label" names no line for picture 1 of the sticky note "note", and no operation takes a picture off a note')
  })

  it('turn a plain note into one that reads as Markdown, and the answer says so', () => {
    const made = applyOps(start(), [{ op: 'updateShape', shape: 'plain', addPictures: [PNG_CARD] }])
    expect(made.doc.nodes.plain).toMatchObject({ labelAs: 'markdown', pictures: [PNG], label: 'Call at six\n![what it shows](picture 1)' })
    expect(saidBy(made)).toBe('Added picture 1. The note reads as Markdown now. The label has a new line at its end for picture 1.')
  })

  it('come with a new note, also with one that has no words', () => {
    const made = applyOps(start(), [{ op: 'addShape', id: 'new', kind: 'note', label: '', addPictures: [PNG_CARD] }])
    expect(made.doc.nodes.new).toMatchObject({ labelAs: 'markdown', pictures: [PNG], label: '![what it shows](picture 1)' })
  })

  it('are taken by the id of a file with its bytes in the drawing, and by a card of the same bytes', () => {
    const { hash, bytes } = factsOf(JPEG_ONE_PIXEL)
    const { doc } = update(start(), { addPictures: ['f1', { hash, bytes, type: 'image/jpeg', name: 'yard.jpg' }] })
    expect(doc.nodes.note.pictures).toEqual([PNG, JPEG_ONE_PIXEL, JPEG_ONE_PIXEL])
  })

  it('add no file to the drawing, and are read back from its file', () => {
    const doc = start()
    const made = update(doc, { addPictures: [JPEG_CARD] }).doc
    expect(made.files).toEqual(doc.files)
    expect(parseDocument(serializeDocument(made)).doc.nodes.note.pictures).toEqual([PNG, JPEG_ONE_PIXEL])
  })
})

describe('pictures that an operation may not add', () => {
  it.each([
    ['nothing in the list', []],
    ['one picture that is in no list', PNG_CARD],
    ['a text', 'f1'],
  ])('are refused as %s', (_what, addPictures) => {
    expect(refused({ addPictures })).toBe('"addPictures" must be a list of 1 to 4 pictures, each the id of a file of this drawing or a card with the picture as "data".')
  })

  it.each([
    ['an address of the web', 'https://drawings.example.com/a.png', 'which is not among this document\'s files'],
    ['a data address on its own', PNG, 'which is not among this document\'s files'],
    ['a number', 7, 'must be the id of a file of this drawing or a card with the picture as "data", not 7.'],
    ['a card of nothing', { name: 'a.png' }, 'not an object that is no such card.'],
    ['a card with a web address as its bytes', { name: 'a.png', data: 'https://drawings.example.com/a.png' }, 'not an object that is no such card.'],
    ['an SVG', { name: 'a.svg', data: dataUrl('application/octet-stream', new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')) }, 'which is no picture. Send the id or the card of a PNG, JPEG, GIF or WebP picture.'],
    ['a text under the name of a picture', { name: 'a.png', data: dataUrl('image/png', new TextEncoder().encode('no picture')) }, 'which is no picture.'],
    ['a file of the drawing that is no picture', 'f3', 'which is no picture.'],
    ['a file of the drawing with its bytes elsewhere', 'f2', '"addPictures[0]" names "far.png", whose bytes are not in the drawing: a sticky note keeps its pictures itself, so send the card with "data", the picture as a base64 data URL.'],
    ['a card with its bytes elsewhere', { hash: 'ef'.repeat(32), bytes: 900, type: 'image/png', name: 'far.png' }, 'whose bytes are not in the drawing'],
  ])('are refused where one is %s', (_what, sent, says) => {
    expect(refused({ addPictures: [sent] })).toContain(says)
  })

  it('are asked for with their bytes where no file of the drawing has the id that was sent', () => {
    expect(refused({ addPictures: ['f9'] })).toBe('"addPictures[0]" names "f9", which is not among this document\'s files ("f1", "f2", "f3"). Send the id of a picture among them, or a card with the picture as "data".')
  })

  it('are refused whole where the second of two is none, and the sentence says which', () => {
    expect(refused({ addPictures: [PNG_CARD, 'f3'] })).toContain('"addPictures[1]" names "f3"')
  })

  it('are refused past the characters of one picture', () => {
    expect(refused({ addPictures: [{ name: 'gate.png', data: LARGEST }] })).toBe('applied')
    expect(refused({ addPictures: [{ name: 'gate.png', data: `${LARGEST}AAAA` }] })).toBe('"addPictures[0]" is "gate.png", a picture of 1,500,002 characters as text: a sticky note takes one of 1,500,000 at the most. Send a smaller copy.')
  })

  it('are refused past the places of the note, with how many are left', () => {
    const four = Array.from({ length: 4 }, () => PNG_CARD)
    expect(refused({ addPictures: four })).toBe('a sticky note has 4 places for pictures, and this one has 3 left: send 3 pictures at the most.')
    const doc = start()
    doc.nodes.note.pictures = [PNG, '', '', PNG]
    expect(refused({ addPictures: [PNG_CARD] }, doc)).toBe('a sticky note has 4 places for pictures, and this one has none left: a person takes a picture out in the app.')
    expect(refusal(start(), [{ op: 'addShape', kind: 'note', addPictures: [...four, PNG_CARD] }])).toContain('this one has 4 left')
  })

  it('are refused past the room of the drawing, with how much is left', () => {
    const doc = start()
    const note = doc.nodes.note
    for (let n = 0; n < 4; n++) doc.nodes[`full${n}`] = { ...note, id: `full${n}`, label: [1, 2, 3, 4].map((at) => `![seen](picture ${at})`).join('\n'), pictures: n < 3 ? [LARGEST, LARGEST, LARGEST, LARGEST] : [LARGEST, '', '', ''] }
    const left = 20_000_000 - 13 * LARGEST.length - PNG.length
    expect(refused({ addPictures: [{ name: 'gate.png', data: LARGEST }] }, doc)).toBe(
      `the pictures of a drawing take 20,000,000 characters at the most, so there is room for ${left.toLocaleString('en-US')} more, and these take 1,499,998: send smaller pictures or fewer.`,
    )
    expect(refused({ addPictures: [PNG_CARD] }, doc)).toBe('applied')
  })

  it('are refused on a shape that is no sticky note, on several shapes and beside a plain note', () => {
    expect(refusal(start(), [{ op: 'updateShape', shape: 'box', addPictures: [PNG_CARD] }])).toBe('"addPictures" adds pictures to a sticky note ("kind": "note" and no concept), which "Orders" (box) is not: leave "addPictures" out, or name a sticky note.')
    expect(refusal(start(), [{ op: 'addShape', kind: 'box', addPictures: [PNG_CARD] }])).toBe('"addPictures" adds pictures to a sticky note ("kind": "note" and no concept), which this shape is not: leave "addPictures" out.')
    expect(refusal(start(), [{ op: 'updateShape', shapes: ['note', 'plain'], addPictures: [PNG_CARD] }])).toBe('"addPictures" belongs to one sticky note, and this operation names 2 shapes: send it for one at a time.')
    expect(refusal(start(), [{ op: 'updateShape', shape: 'plain', labelAs: null, addPictures: [PNG_CARD] }])).toBe('"addPictures" needs a sticky note that reads as Markdown: leave "labelAs" out.')
  })

  it('are refused where their line has no room in the label, or is read as words there', () => {
    expect(refusal(start(), [{ op: 'updateShape', shape: 'plain', label: 'x'.repeat(9_990), addPictures: [PNG_CARD] }])).toBe('the label is too long with a line for picture 1 (10,018 characters; the limit is 10,000). Send a shorter "label".')
    expect(refusal(start(), [{ op: 'updateShape', shape: 'plain', label: '~~~\ncode', addPictures: [PNG_CARD] }])).toBe('the label ends where a line for picture 1 is read as words, as inside a block of code: send a "label" with a line of its own that reads ![what it shows](picture 1).')
  })

  it('count from no later phase on', () => {
    expect(refusal(start(), [{ op: 'setPhase', name: 'One' }, { op: 'setPhase', name: 'Two' }, { op: 'updateShape', shape: 'note', fromPhase: 'Two', addPictures: [PNG_CARD] }])).toContain('"addPictures" counts in every phase')
  })
})

describe('the work of a batch that adds pictures', () => {
  /** What the pictures of one operation tell the count of their batch, and how often it is asked. */
  const told = (doc: ArchDocument, sent: unknown[]): { work: number; asked: number } => {
    const count = { work: 0, asked: 0 }
    const walking = { work: 0 }
    const fail = (message: string): never => {
      throw new Error(message)
    }
    const askTheCount = (): void => {
      count.asked += 1
      count.work = walking.work
    }
    layAddedPictures({ doc, fail, walking, askTheCount }, structuredClone(doc.nodes.note), sent, 'is not', false)
    return count
  }

  it('counts the characters of each picture, of a card also those that its reader reads, each shape of every diagram, and the label each time that it is read', () => {
    const doc = start()
    const label = doc.nodes.note.label
    const byId = { ...doc, files: { f1: { name: 'gate.png', type: 'image/png' as const, ...factsOf(LARGEST), data: LARGEST } } }
    const read = (sent: number): number => label.length + `${label}${[...Array(sent)].map((_, at) => `\n${pictureMark(PICTURE_SHOWS, (doc.nodes.note.pictures ?? []).length + at + 1)}`).join('')}`.length
    expect(told(byId, ['f1', 'f1'])).toEqual({ work: 2 * Math.ceil(LARGEST.length / PICTURE_LETTERS_A_UNIT) + 3 * ROOM_THING_WORK + read(2), asked: 5 })
    expect(told(doc, [{ name: 'gate.png', data: LARGEST }])).toEqual({ work: Math.ceil(LARGEST.length / CARD_LETTERS_A_UNIT) + Math.ceil(LARGEST.length / PICTURE_LETTERS_A_UNIT) + 3 * ROOM_THING_WORK + read(1), asked: 5 })
  })
})
