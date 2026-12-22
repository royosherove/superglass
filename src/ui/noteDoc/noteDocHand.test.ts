import { describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { JPEG, PNG } from '../../model/testing/pictures'
import { LIMITS } from '../../model/validate'
import { picturesKept, placeForPicture, roomForPicture, sameAsOne } from './noteDocHand'

const line = (n: number): string => `![seen](picture ${n})`

describe('the place that a new picture takes in the hand of a note', () => {
  it.each([
    ['the first, in a hand that holds none', '', [], 0],
    ['one more, where every picture has its line', line(1), [PNG], 1],
    ['the first that no line names, there or gone', `${line(2)}\n${line(4)}`, [PNG, JPEG, '', PNG], 0],
    ['the place of a picture that is gone and named by no line', line(1), [PNG, ''], 1],
    ['none, where four have their lines', [1, 2, 3, 4].map(line).join('\n'), [PNG, JPEG, PNG, JPEG], null],
  ])('is %s', (_what, text, hand, place) => {
    expect(placeForPicture(text, hand)).toBe(place)
  })
})

describe('the pictures of a note as Done keeps them', () => {
  it('turn a picture whose line stands between two fences into one that is gone: a line of code names no picture', () => {
    expect(picturesKept(`${line(1)}\n\n~~~\n${line(2)}\n~~~`, [PNG, JPEG])).toEqual([PNG])
    expect(placeForPicture(`~~~\n${line(1)}\n~~~`, [PNG])).toBe(0)
  })

  it('turn a picture that no line names into one that is gone, keep the place of every other, and end with a picture that has a line', () => {
    expect(picturesKept(line(2), [PNG, JPEG])).toEqual(['', JPEG])
    expect(picturesKept(line(1), [PNG, JPEG, ''])).toEqual([PNG])
    expect(picturesKept(`${line(1)}\n${line(3)}`, [PNG, JPEG, ''])).toEqual([PNG, '', ''])
    expect(picturesKept('No picture here', [PNG, JPEG])).toEqual([])
  })
})

describe('the room for one more picture of a note', () => {
  it('is what the allowance of the drawing leaves, with the pictures of the note counted as the dialog holds them and the place that is taken counted out', () => {
    const doc = createDocument('Test')
    const layerId = doc.layers[0].id
    doc.nodes.note = { ...createNode({ kind: 'note', layerId }), id: 'note', labelAs: 'markdown', pictures: [PNG] }
    doc.nodes.other = { ...createNode({ kind: 'note', layerId }), id: 'other', labelAs: 'markdown', pictures: [JPEG] }
    const all = LIMITS.explanationPictures
    expect(roomForPicture(doc, 'note', [PNG], 1)).toBe(all - JPEG.length - PNG.length)
    expect(roomForPicture(doc, 'note', [PNG, PNG], 2)).toBe(all - JPEG.length - 2 * PNG.length)
    expect(roomForPicture(doc, 'note', [PNG, PNG], 0)).toBe(all - JPEG.length - PNG.length)
    expect(roomForPicture(doc, 'nobody', [], 0)).toBe(all - JPEG.length - PNG.length)
  })
})

describe('a file that holds the very bytes of one that came before it', () => {
  const file = (bytes: string, name = 'ladle.png'): File => new File([bytes], name, { type: 'image/png' })

  it.each([
    ['the bytes of the second before it, under another name', [file('a gate'), file('ladle', 'copy.png')], true],
    ['as many bytes as one before it, and one that differs', [file('ladel')], false],
    ['none before it', [], false],
  ])('%s', async (_what, before, same) => {
    expect(await sameAsOne(file('ladle'), before)).toBe(same)
  })

  it('is not read where none before it is of its size, and is like none where it cannot be read', async () => {
    const one = file('ladle')
    const read = vi.spyOn(one, 'arrayBuffer')
    expect([await sameAsOne(one, [file('a longer ladle')]), read.mock.calls.length]).toEqual([false, 0])
    read.mockRejectedValue(new Error('the file is gone'))
    expect([await sameAsOne(one, [file('ladel')]), read.mock.calls.length]).toEqual([false, 1])
  })
})
