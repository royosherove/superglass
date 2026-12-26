import { describe, expect, it } from 'vitest'
import { NAME } from '../../name.mjs'
import { CARD_SAYS, cardLines, notWrittenAs, packCard, passedOver, refusedByName } from './card'
import type { CardShape } from './card'
import { NO_MANIFEST } from './manifest'

const ROW = { id: 'hello', name: 'Hello pack', about: 'Two shapes to try a pack with.', release: '1.0.0', icons: ['router', 'crate', 'lighthouse'], left: [], faults: [] }
const SHAPES: CardShape[] = [
  { id: 'crate', name: 'Crate', order: 2 },
  { id: 'router', name: 'Router', order: 1 },
]
/** A letter that is drawn as the Latin "a" and is not it (the Cyrillic one), written by its number. */
const CYRILLIC_A = String.fromCharCode(0x0430)

describe('the card of a pack', () => {
  it('says what the pack says of itself, and its author and license as the pack\'s own words', () => {
    const card = packCard(ROW, { author: 'Ada', license: 'MIT', use: 'When you try packs.', together: 'A router sends to a crate.', samples: ['crate'] }, SHAPES)
    expect(cardLines(card)).toEqual([
      '"hello": "Hello pack", release "1.0.0"',
      '  About: "Two shapes to try a pack with."',
      '  Says its author is "Ada".',
      '  Says its license is "MIT".',
      '  When to use it: "When you try packs."',
      '  How its shapes go together: "A router sends to a crate."',
      '  Brings 2 shapes and 3 pictures.',
      '  Samples: "Crate".',
    ])
  })

  it('has no line for an author, a license, a use or a together that the pack does not give', () => {
    expect(cardLines(packCard(ROW, {}, SHAPES))).toEqual(['"hello": "Hello pack", release "1.0.0"', '  About: "Two shapes to try a pack with."', '  Brings 2 shapes and 3 pictures.', '  Samples: "Router", "Crate".'])
  })

  it('with no samples named shows the first six shapes by their order, then by id; of a pack with no shape its first six pictures by name', () => {
    const eight = ['h', 'g', 'f', 'e', 'd', 'c', 'b'].map((id) => ({ id, name: id.toUpperCase() }))
    expect(packCard(ROW, {}, [...eight, { id: 'z', name: 'Z', order: 0 }]).samples.map((sample) => sample.id)).toEqual(['z', 'b', 'c', 'd', 'e', 'f'])
    expect(packCard(ROW, {}, []).samples).toEqual([{ id: 'crate', name: 'crate' }, { id: 'lighthouse', name: 'lighthouse' }, { id: 'router', name: 'router' }])
  })

  it('leaves a sample that names no shape that was taken, and says so', () => {
    const card = packCard(ROW, { samples: ['router', 'gone'] }, SHAPES)
    expect(card.samples).toEqual([{ id: 'router', name: 'Router' }])
    expect(card.left).toEqual(['1 id under "samples" is not a shape of this pack.'])
    expect(packCard(ROW, { samples: ['gone', 'lost'] }, SHAPES).left).toEqual(['2 ids under "samples" are not shapes of this pack.'])
  })

  it('says in the app\'s own words, outside quotation marks, that a folder has no small file', () => {
    expect(cardLines(packCard({ ...ROW, about: NO_MANIFEST }, {}, []))[1]).toBe('  No superglass-pack.json here: read as a folder of pictures.')
  })

  it('says that letters can look like others where a name or an author mixes a letter outside ASCII with one of ASCII', () => {
    const note = 'The name or the author has letters that can look like other letters. Check where the pack comes from.'
    expect(packCard({ ...ROW, name: `P${CYRILLIC_A}ck` }, {}, SHAPES).notes).toEqual([note])
    expect(packCard(ROW, { author: `${CYRILLIC_A}da 1` }, SHAPES).notes).toEqual([note])
    expect(packCard({ ...ROW, name: CYRILLIC_A.repeat(3) }, {}, SHAPES).notes).toEqual([])
    expect(packCard({ ...ROW, name: 'Hello - pack!' }, { author: 'Ada' }, SHAPES).notes).toEqual([])
  })

  it('says so too where a mark that combines with a letter stands in the name, whether or not the two have one form together', () => {
    const note = 'The name or the author has letters that can look like other letters. Check where the pack comes from.'
    for (const mark of [0x0301, 0x0307, 0x0323].map((code) => String.fromCodePoint(code))) {
      expect(packCard({ ...ROW, name: `Pa${mark}ck` }, {}, SHAPES).notes).toEqual([note])
      expect(packCard({ ...ROW, name: `Pq${mark}ck` }, {}, SHAPES).notes).toEqual([note])
    }
    expect(packCard({ ...ROW, name: `Hello ${String.fromCodePoint(0x1f44b, 0xfe0f)}` }, {}, SHAPES).notes).toEqual([])
  })

  it('says why no pack is written under a folder\'s name: no name at all, a sign that a disk refuses, a dot or a blank at its end', () => {
    expect(notWrittenAs('')).toBe('This folder has no name of its own, so it cannot be a pack.')
    for (const id of ['a<b', 'a>b', 'a:b', 'a"b', 'a/b', 'a\\b', 'a|b', 'a?b', 'a*b']) {
      expect(notWrittenAs(id), id).toBe('This folder\'s name holds one of < > : " / \\ | ? *, which not every disk can keep, so a pack cannot have it.')
    }
    for (const id of ['p.', 'p ']) expect(notWrittenAs(id), id).toBe('This folder\'s name ends in a dot or a blank, which not every disk can keep, so a pack cannot have it.')
    for (const id of ['hello', 'My Pack', 'a.b', 'caf\u00e9']) expect(notWrittenAs(id), id).toBeNull()
  })

  it('refuses by its names alone a folder named as a device of Windows, and a pack that goes by the app\'s own name', () => {
    for (const id of ['aux', 'con', 'nul', 'prn', 'com1', 'lpt9', 'AUX']) {
      expect(refusedByName(id, 'Hello pack')).toEqual(['Windows keeps this folder\'s name for a device, so a pack cannot have it.'])
    }
    expect(refusedByName('hello', ` ${NAME.display.toUpperCase().split('').join(' ')} `)).toEqual([`${NAME.display} is the app's own name. Give your pack another name.`])
    expect(refusedByName('hello', `${NAME.display} extras`)).toEqual([])
  })

  it('refuses by its folder\'s name a folder that begins with a dot, that cannot be said on one line or that has more than 80 characters', () => {
    expect(refusedByName('.hidden', 'Hello pack')).toEqual(['A folder whose name begins with a dot is not read as a pack.'])
    for (const code of [0x0a, 0x1b, 0x200b, 0x202e]) {
      const id = `fine${String.fromCodePoint(code)}name`
      expect(refusedByName(id, 'Hello pack'), JSON.stringify(id)).toEqual(['This folder\'s name holds a character that is not seen or that breaks a line, so it is not read as a pack.'])
      expect(passedOver(id)).not.toBeNull()
    }
    expect(refusedByName('x'.repeat(81), 'Hello pack')).toEqual(['This folder\'s name has 81 characters; 80 is the most a pack\'s folder may have.'])
    expect(refusedByName('x'.repeat(80), 'Hello pack')).toEqual([])
    expect(passedOver('x'.repeat(81))).toBeNull()
  })

  it('refuses the app\'s name written with a mark that nobody sees, a sign between its letters or letters of another form, and takes a name that only looks like it', () => {
    const head = NAME.display.slice(0, 5)
    const tail = NAME.display.slice(5)
    const mark = (code: number): string => String.fromCodePoint(code)
    const between = (sign: string): string => head + sign + tail
    /** The name in letters of another block: its capital from `capital` on, its small letters from `small` on. */
    const inBlock = (capital: number, small: number): string => [...NAME.display].map((letter) => mark((letter.codePointAt(0) ?? 0) + (letter < 'a' ? capital - 65 : small - 97))).join('')
    const refused = [
      NAME.display,
      NAME.display.toLowerCase(),
      between(' ').toUpperCase(),
      `  ${head.toLowerCase()}   ${tail} `,
      between('\t'),
      between('-'),
      `${NAME.display}.`,
      ...[0x200b, 0x200d, 0x00a0, 0x2800, 0x034f].map((code) => between(mark(code))),
      inBlock(0xff21, 0xff41),
      inBlock(0x1d5a0, 0x1d5ba),
      mark(0x017f) + NAME.display.slice(1),
    ]
    for (const name of refused) expect(refusedByName('hello', name), JSON.stringify(name)).toEqual([CARD_SAYS.appsName])
    const taken = [mark(0x0405) + NAME.display.slice(1), NAME.display.replace('e', mark(0x0435)), between(mark(0x3164)), `${NAME.display} Official`]
    for (const name of taken) expect(refusedByName('hello', name), JSON.stringify(name)).toEqual([])
  })

  it('of a pack with a fault says the faults and what was left out, and no sample that is missing: nothing of it is taken', () => {
    expect(cardLines(packCard({ ...ROW, faults: ['A fault.'] }, { author: NAME.display, samples: ['crate'] }, []))).toEqual(['"hello": "Hello pack", release "1.0.0"', '  Fault: A fault.'])
    expect(cardLines(packCard({ ...ROW, left: ['A shape was left.'], faults: ['A fault.'] }, {}, [])).slice(1)).toEqual(['  Fault: A fault.', '  Left out: A shape was left.'])
  })

  it('writes by their numbers the four marks that a terminal draws as nothing or as a blank', () => {
    const [joiner, blank, selector, nonJoiner] = [0x200d, 0x2800, 0xfe0f, 0x200c].map((code) => String.fromCodePoint(code))
    const lines = cardLines(packCard({ ...ROW, name: `Hello${joiner}pack`, about: `Two${blank}shapes${selector}` }, { author: `A${joiner}da`, license: `M${nonJoiner}IT` }, SHAPES))
    expect(lines.slice(0, 4)).toEqual(['"hello": "Hello\\u200dpack", release "1.0.0"', '  About: "Two\\u2800shapes\\ufe0f"', '  Says its author is "A\\u200dda".', '  Says its license is "M\\u200cIT".'])
  })

  it('writes the non-joiner of a name by its number, between two Latin letters and between the two parts of a Persian word', () => {
    const [first, second, nonJoiner] = [String.fromCodePoint(0x06a9, 0x062a, 0x0627, 0x0628), String.fromCodePoint(0x0647, 0x0627), String.fromCodePoint(0x200c)]
    const head = (name: string): string => cardLines(packCard({ ...ROW, name }, {}, SHAPES))[0]
    expect([head(`Kiln${nonJoiner}yard`), head(`${first}${nonJoiner}${second}`)]).toEqual(['"hello": "Kiln\\u200cyard", release "1.0.0"', `"hello": "${first}\\u200c${second}", release "1.0.0"`])
  })

  it('keeps a pack\'s words inside quotation marks that they cannot close', () => {
    const closing = `x". ${NAME.display} takes this pack. "`
    const lines = cardLines(packCard({ ...ROW, name: closing, about: closing }, { author: closing, use: `” » ＂` }, [{ id: 'a', name: closing }]))
    for (const line of lines.slice(0, 4)) expect(line.match(/"/g)).toHaveLength(line.startsWith('"hello"') ? 6 : 2)
    expect(lines.at(-1)).toBe(`  Samples: "x'. ${NAME.display} takes this pack. '".`)
  })
})

describe('the card of a pack that brings an icon set', () => {
  const SET = '12 pictures of its own, 178 from its grammar.'

  it('says that the pack brings an icon set, and in a line of its own what the set holds', () => {
    const card = packCard({ ...ROW, iconSet: SET }, {}, SHAPES)
    expect(card.iconSet).toBe(SET)
    expect(cardLines(card).slice(2, 4)).toEqual(['  Brings 2 shapes, 3 pictures and an icon set.', `  Icon set: ${SET}`])
    expect(cardLines({ ...card, ownPictures: 1 })[2]).toBe('  Brings 2 shapes, 1 with its own picture, 3 more pictures and an icon set.')
  })

  it('says what became of the words of the set first in the line of the set, from a field of its own', () => {
    const words = '2 words were laid as paths.'
    const card = packCard({ ...ROW, iconSet: SET, iconSetWords: words }, {}, SHAPES)
    expect([card.iconSet, card.iconSetWords]).toEqual([SET, words])
    expect(cardLines(card)[3]).toBe(`  Icon set: ${words} ${SET}`)
    expect(Object.hasOwn(packCard({ ...ROW, iconSet: SET }, {}, SHAPES), 'iconSetWords')).toBe(false)
  })

  it('has no word of an icon set on the card of a pack that brings none', () => {
    const card = packCard(ROW, {}, SHAPES)
    expect(Object.hasOwn(card, 'iconSet')).toBe(false)
    expect(cardLines(card).join('\n')).not.toMatch(/icon set/i)
  })
})
