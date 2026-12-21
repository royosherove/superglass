import { describe, expect, it } from 'vitest'
import { FIRST_ELEMENT } from './firstElement'
import { carriesDrawing } from './inPicture'
import { counting } from './testing/carrier'
import { ENCODED_PICTURES } from './testing/encodedPictures'
import { drawingOf } from './unpack'

const WORDS = Object.values(FIRST_ELEMENT)

describe('a picture carries a drawing only where it is written in UTF-8', () => {
  it.each(ENCODED_PICTURES)('a picture that %s', (_, picture, carries) => {
    expect(carriesDrawing(picture, WORDS)).toBe(carries)
    expect('bytes' in drawingOf(picture)).toBe(carries)
  })

  it('answers that the svg element is not the first of such bytes, where another encoding is declared and where a control byte stands before the element', () => {
    const others = ENCODED_PICTURES.filter(([, , carries]) => !carries)
    expect(others.map(([, picture]) => drawingOf(picture))).toEqual(others.map(() => ({ refused: 'noSvgFirst' })))
  })

  it('reads each byte a few times at the most: a megabyte of dashes in a comment before the element', () => {
    const picture = new TextEncoder().encode(`<!--${'- '.repeat(1 << 19)}--><svg content="&lt;mxfile&gt;">`)
    const counted = counting(picture)
    expect(carriesDrawing(counted.bytes, WORDS)).toBe(true)
    expect(counted.looked()).toBeLessThanOrEqual(4 * picture.length + 16)
  })
})
