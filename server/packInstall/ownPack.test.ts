import { describe, expect, it } from 'vitest'
import { SHIPPED_PACKS, SHIPPED_ROW_PACKS } from '../../src/model/defaults'
import { packOfTheApp } from './ownPack'

describe('the pack of the app that an id names', () => {
  it('is each pack that comes with the app, the icon sets too, under its own id', () => {
    const ids = SHIPPED_PACKS.map(({ id }) => id)
    expect(ids).toEqual(expect.arrayContaining(['c4', 'slate']))
    expect(ids.map(packOfTheApp)).toEqual(ids)
  })

  it('is found by an id that a disk holds under the same name: capitals', () => {
    expect([packOfTheApp('C4'), packOfTheApp('Cloud')]).toEqual(['c4', 'cloud'])
  })

  it('is found by a name that only looks like such an id: blanks at its ends, a wide letter, a letter of another script that is drawn as an ASCII letter, a mark over a letter', () => {
    const [wide, cyrillic, greek, mark] = [0xff43, 0x0441, 0x03bf, 0x0301].map((point) => String.fromCodePoint(point))
    const alike = [' c4', 'c4 ', `${wide}4`, `${cyrillic}4`, `c4${mark}`, `cl${greek}ud`, `${cyrillic.toUpperCase()}4`]
    expect(alike.map(packOfTheApp)).toEqual(['c4', 'c4', 'c4', 'c4', 'c4', 'cloud', 'c4'])
  })

  it('is found by a name that holds a mark no eye sees, before it, inside it or after it: a soft hyphen, a mark of no width, a mark that only joins or turns letters, a filler, the braille pattern of no dots, a blank that is not the plain one', () => {
    const unseen = [0x00ad, 0x200b, 0x200c, 0x200d, 0x2060, 0x2064, 0xfeff, 0x180e, 0xe0020, 0x061c, 0x200e, 0x202e, 0x3164, 0x115f, 0x1160, 0xffa0, 0x2800, 0x00a0, 0x2009, 0x200a, 0x202f, 0x3000].map((point) => String.fromCodePoint(point))
    const held = unseen.map((mark) => [`${mark}c4`, `c${mark}4`, `c4${mark}`, `cl${mark}${mark}oud`].map(packOfTheApp))
    expect(held).toEqual(unseen.map(() => ['c4', 'c4', 'c4', 'cloud']))
    const wide = String.fromCodePoint(0xff43)
    expect(packOfTheApp(`${wide}${unseen[0]}4`)).toBe('c4')
  })

  it('is none for a name of its own that holds such a mark, and for names in other scripts', () => {
    const word = (...points: number[]): string => String.fromCodePoint(...points)
    const others = [word(0x5d2, 0x5df), word(0x82b1, 0x5712), word(0x441, 0x430, 0x434), word(0x645, 0x6cc, 0x200c, 0x62e), `c${word(0x200d)}-4`]
    const plain = ['garden', 'uml-extra', 'my-pack', 'pack2', 'network-2026', 'k8s', 'aws-icons', 'team.icons', 'Flowers', 'a', 'x1', 'office_plan', 'db', 'c44', 'c-4', 'c4-extra', 'clouds', 'kiro2', 'slates', 'tile', 'pictogram', '2d', '3d-parts', 'io', 'hello', 'north-wind', 'robots']
    expect([...plain, ...others].filter((name) => packOfTheApp(name) !== undefined)).toEqual([])
    expect(plain.length + others.length).toBe(32)
  })

  it('is none for the folder of the app that holds its shapes as rows of a table: it is not listed among the packs', () => {
    expect(SHIPPED_ROW_PACKS.map(({ id }) => [id, packOfTheApp(id)])).toEqual([['aws', undefined]])
  })

  it('is none for an id that no pack of the app has', () => {
    expect([packOfTheApp('hello'), packOfTheApp('c 4'), packOfTheApp('c44'), packOfTheApp(''), packOfTheApp('toString')]).toEqual([undefined, undefined, undefined, undefined, undefined])
  })
})
