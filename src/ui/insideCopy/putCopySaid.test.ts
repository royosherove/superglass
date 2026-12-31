import { describe, expect, it } from 'vitest'
import { putSaid, replaceQuestion, rowDetail } from './putCopySaid'

describe('what is said of a copy that was put in', () => {
  const plain = { original: 'Bakery', shape: 'Bread', shapes: 2, connectors: 1, further: 0 }

  it('counts what came and names the way back', () => {
    expect(putSaid({ ...plain, undo: '⌘Z' })).toBe('Put a copy of “Bakery” inside “Bread”: 2 shapes and 1 connector. ⌘Z takes it out again.')
    expect(putSaid({ ...plain, connectors: 0 })).toBe('Put a copy of “Bakery” inside “Bread”: 2 shapes. Undo takes it out again.')
  })

  it('says the phase it shows, what stayed behind and what found no room', () => {
    expect(putSaid({ ...plain, further: 2, phase: 'Today', leftOut: 'Not copied: 2 stories. They stay in the original.', filesLeft: 1, picturesLeft: 3 })).toBe(
      'Put a copy of “Bakery” inside “Bread”: 2 shapes, 1 connector and 2 diagrams further in. It shows “Bakery” as of its phase “Today”. Not copied: 2 stories. They stay in the original. 1 file did not come along: the drawing has no room for more. 3 pictures did not come along: the drawing has no room for more. Undo takes it out again.',
    )
  })
})

describe('what is asked before a diagram gives way', () => {
  it('names it and says whether another shape still opens it', () => {
    expect(replaceQuestion('In the bread', 4, 0, 'Bakery')).toBe('“In the bread” is inside now, with 4 shapes. The copy of “Bakery” takes its place.')
    expect(replaceQuestion('In the bread', 1, 2, 'Bakery')).toBe('“In the bread” is inside now, with 1 shape. Here the copy of “Bakery” takes its place. 2 other shapes still open it.')
  })

  it('a name stays inside its marks: a curly mark in it is a single one, and a mark that is not seen is written out', () => {
    const [opens, closes, turns] = [0x201c, 0x201d, 0x202e].map((code) => String.fromCharCode(code))
    expect(replaceQuestion(`Bread${closes} is new. ${opens}Rye`, 4, 0, `Bake${turns}ry`)).toBe('“Bread’ is new. ‘Rye” is inside now, with 4 shapes. The copy of “Bake\\u202ery” takes its place.')
  })

  it('a name of ten signs that are several letters each is said whole', () => {
    const family = String.fromCodePoint(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467).repeat(10)
    expect(replaceQuestion('Bread', 4, 0, family)).toBe(`“Bread” is inside now, with 4 shapes. The copy of “${family}” takes its place.`)
  })
})

describe('what a row says under the name', () => {
  it('has the id where it is another word than the name', () => {
    expect(rowDetail({ id: 'orders', name: 'orders', shapes: 1, inside: 0, unreadable: false })).toBe('1 shape')
    expect(rowDetail({ id: 'our-bakery', name: 'Our bakery', shapes: 12, inside: 3, unreadable: false })).toBe('our-bakery · 12 shapes, 3 diagrams inside')
  })
})
