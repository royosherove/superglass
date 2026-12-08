import { describe, expect, it } from 'vitest'
import { quickestOf } from '../testing/time'
import { withoutAddresses } from './webStands'

describe('a text without its addresses', () => {
  it.each([
    ['Read https://example.com/style-tips now', 'Read now'],
    ['Read ftp://example.com/style-tips now', 'Read now'],
    ['Read https: //example.com/style-tips now', 'Read now'],
    ['Read www.styleguides.example/notes now', 'Read now'],
    ['Read example.com/style-tips now', 'Read now'],
    ['Read styleguides.example now', 'Read styleguides.example now'],
    ['No address here: just words.', 'No address here: just words.'],
  ])('%s', (text, left) => {
    expect(withoutAddresses(text).split(/\s+/).join(' ')).toBe(left)
  })

  it('letters written against a broken address go out with it, and no two words join where an address stood', () => {
    expect(withoutAddresses('your prompthttps: //x')).toBe('your ')
    expect(withoutAddresses('yourhttps://x.example prompt')).toBe('  prompt')
  })

  it('an address that carries broken addresses in its question goes out with every one of them', () => {
    expect(withoutAddresses('www.a.example/?u=https: //b/?v=https: //style-tips')).toBe(' ')
    expect(withoutAddresses('Read https: //a/?u=http: //style-tips //not-an-address now')).toBe('Read  //not-an-address now')
  })

  it('a dotted name with a path goes out whole, with every dot it has', () => {
    expect(withoutAddresses('style.a.b.c.d.e.f.g.h.i.j.k.l.m.n/tips')).toBe(' ')
    expect(withoutAddresses('see ...style..guides.example/notes')).toBe('see ')
  })

  it('is read in well under a second at 200,000 letters, whatever the text is made of', () => {
    const pieces = ['a.', 'a-', 'a', 'http', 'a:', 'www.', 'a.a/', 'a-.', `${'a-'.repeat(31)}.`, 'a.a-a ', 'https: //', 'x://https: ', 'https:\t//a']
    for (const piece of pieces) {
      const text = piece.repeat(Math.ceil(200_000 / piece.length)).slice(0, 200_000)
      expect([piece.slice(0, 8), quickestOf(3, () => withoutAddresses(text)) < 500]).toEqual([piece.slice(0, 8), true])
    }
  })
})
