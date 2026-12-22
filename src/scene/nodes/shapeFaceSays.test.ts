import { describe, expect, it } from 'vitest'
import { faceNotDrawn } from './shapeFaceSays'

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
