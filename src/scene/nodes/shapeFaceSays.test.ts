import { describe, expect, it } from 'vitest'
import { faceNotDrawn, facesNotDrawn } from './shapeFaceSays'

describe('faceNotDrawn: the one sentence of a picture that is not drawn on the tops of shapes', () => {
  it.each([
    ['not-here', 'The picture "reeds.png" is not drawn on its shapes: its file is not here. The shapes keep their colour.'],
    ['no-picture', 'The picture "reeds.png" is not drawn on its shapes: its file is not a PNG, JPEG, GIF or WebP picture. The shapes keep their colour.'],
    ['unread', 'The picture "reeds.png" is not drawn on its shapes: it cannot be read. The shapes keep their colour.'],
    ['no-share', 'The picture "reeds.png" is not drawn on its shapes: the stage draws as many pixels of pictures as it holds at once. The shapes keep their colour.'],
  ] as const)('says why: %s', (why, sentence) => {
    expect(faceNotDrawn('reeds.png', why)).toBe(sentence)
  })

  it('says a name on one line, between marks that no mark of its own closes', () => {
    const name = `a${String.fromCodePoint(34)}b${String.fromCodePoint(10)}c.png`
    const said = faceNotDrawn(name, 'not-here')
    expect(said.split(String.fromCodePoint(10)).length).toBe(1)
    expect(said.split(String.fromCodePoint(34)).length).toBe(3)
  })

  it('calls a file with no name a file', () => {
    expect(faceNotDrawn('', 'unread')).toContain('The picture "file" is not drawn')
  })
})

describe('facesNotDrawn: the one sentence of a stage for the pictures that its shapes do not draw', () => {
  const undrawn = (count: number) => Array.from({ length: count }, (_, at) => ({ name: `reeds-${at}.png`, says: faceNotDrawn(`reeds-${at}.png`, 'unread') }))

  it('says nothing of none', () => {
    expect(facesNotDrawn([])).toBeNull()
  })

  it('says of one picture the sentence of that picture, to the letter', () => {
    expect(facesNotDrawn(undrawn(1))).toBe('The picture "reeds-0.png" is not drawn on its shapes: it cannot be read. The shapes keep their colour.')
  })

  it.each([
    [2, '2 pictures are not drawn on their shapes. The first is "reeds-0.png". The shapes keep their colour.'],
    [2000, '2,000 pictures are not drawn on their shapes. The first is "reeds-0.png". The shapes keep their colour.'],
  ])('says of %d pictures how many they are and the name of the first', (count, sentence) => {
    expect(facesNotDrawn(undrawn(count))).toBe(sentence)
  })

  it('cuts a long first name, on one line, between marks that no mark of its own closes', () => {
    const name = `a${String.fromCodePoint(34)}b${String.fromCodePoint(10)}${'c'.repeat(300)}.png`
    const said = facesNotDrawn([{ name, says: '' }, { name: 'next.png', says: '' }]) ?? ''
    expect(said.split(String.fromCodePoint(10)).length).toBe(1)
    expect(said.split(String.fromCodePoint(34)).length).toBe(3)
    // Forty letters of the name at the most, however long it is.
    expect(said.length).toBe(facesNotDrawn([{ name: 'x'.repeat(40), says: '' }, { name: 'next.png', says: '' }])?.length)
  })
})
