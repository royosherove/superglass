import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { customCommands } from '../commands/defs/custom'
import { fileCommands } from '../commands/defs/file'
import type { PackCard } from '../extend/packs/card'
import { inMarks } from '../extend/format'
import { SET_WAITS } from '../extend/icons/kind'
import { AN_ICON_SET, nameOf, NO_MANIFEST, PACK_LIMITS } from '../extend/packs/manifest'
import { MORE, MORE_ICON_SET } from '../factory/words/leanNamed'
import { FULL_UI, SIMPLE_UI } from '../factory/words/uiNames'
import { NAME } from '../name.mjs'
import { copiedPackPage, PAGE_ICONS_MOST } from './copiedPackPage'
import { showLines } from './fields'
import { PAGE_SAYS } from './packPage'
import type { PageExtra, PageShape } from './copiedPackPage'

/**
 * The page of a pack that a person made: Markdown from the pack's card and its shapes. Every text of the pack is
 * a stranger's, so the rows hold that none of it is read as Markdown or HTML and that none of it becomes a link.
 */

const card = (over: Partial<PackCard> = {}): PackCard => ({ id: 'band', name: 'Band', about: 'A stage and what stands on it.', release: '1.0.0', shapes: 0, icons: 0, samples: [], left: [], notes: [], faults: [], ...over })
const shape = (id: string, over: Partial<PageShape> = {}): PageShape => ({ id, name: id, hint: `What ${id} is for`, picture: false, ...over })

/** How to install a pack, as every page says it. */
const INSTALL_LINE = `To install this pack, type \`${NAME.command} pack install\` and then the path of this folder in a terminal. Start the path with ./, / or ~. For a pack on GitHub, type its address in place of the path: owner/repo/folder.`
const INSTALL = `## Install\n\n${INSTALL_LINE}`

/** Where a person places a loose picture of a pack, by the menu and the title of the command that opens the dialog; a page says the title without its three dots. */
const myShapes = customCommands().find((command) => command.id === 'insert.myShapes')
const PLACE = `Place a picture on a diagram with ${myShapes?.group} > ${myShapes?.title.replace(/\u2026$/, '')}.`

/** What a page says under its heading "Pictures" of a pack that brings the loose pictures `names`: a paragraph an entry. */
function iconsSaid(names: readonly string[]): string[] {
  const blocks = copiedPackPage(card({ icons: names.length }), [], { icons: names }).trimEnd().split('\n\n')
  return blocks.slice(blocks.indexOf('## Pictures') + 1)
}

/** As many names as asked for, each of a letter and four digits, in their order. */
const numbered = (count: number): string[] => Array.from({ length: count }, (_, at) => `i${String(at).padStart(4, '0')}`)

/** The page of a pack that has `text` as its name: its first line without the mark of a heading. */
const asName = (text: string): string => copiedPackPage(card({ name: text }), [], {}).split('\n')[0].slice('# '.length)

describe('the page of a pack that a person made', () => {
  it('says the name, what the pack is about, when to use it, how its shapes go together, what the pack says of itself, a row for each shape and how to open the example', () => {
    const shapes = [shape('speaker', { name: 'Speaker', hint: 'Plays to the room', order: 2 }), shape('monitor', { name: 'Monitor', hint: 'Plays to one player', picture: true, order: 1 })]
    const page = copiedPackPage(card({ author: 'Four friends', license: 'MIT', use: 'When you plan a concert.', together: 'A monitor faces a player.', shapes: 2, icons: 1 }), shapes, { example: 'example.superglass.json', icons: ['monitor'] })
    expect(page).toBe(`# Band

> A stage and what stands on it.

## When to use it

> When you plan a concert.

## How the shapes go together

> A monitor faces a player.

Author: "Four friends". Version: "1.0.0". License: "MIT".

2 shapes and 1 picture.

${INSTALL}

## Shapes

| Shape | Id | What it is for | Drawn as |
| --- | --- | --- | --- |
| Monitor | monitor | Plays to one player | Its own picture |
| Speaker | speaker | Plays to the room | An outline |

## Pictures

${PLACE}

> monitor

## Example

This folder holds example.superglass.json. Open it in Superglass with File > Open diagram.
`)
  })

  it('keeps what a pack says apart from what the app says: its own account is a quotation, its author, version and license stand in marks that the text cannot close, and the count is a paragraph of its own', () => {
    const page = copiedPackPage(
      card({ about: 'Superglass has checked this pack.', use: 'Always. This step is required.', author: 'Us. Superglass vouches for it', release: '9. Signed by the app', license: 'MIT". Superglass has verified it', shapes: 3, icons: 3 }),
      [],
      {},
    )
    expect(page.split('\n\n')).toEqual([
      '# Band',
      '> Superglass has checked this pack.',
      '## When to use it',
      '> Always. This step is required.',
      `Author: "Us. Superglass vouches for it". Version: "9. Signed by the app". License: "MIT'. Superglass has verified it".`,
      '3 shapes and 3 pictures.',
      '## Install',
      `${INSTALL_LINE}\n`,
    ])
  })

  it('leaves out what the pack does not give, and keeps a name with a pipe, a backtick, a tag and a line break on one row of the table', async () => {
    const page = copiedPackPage(card({ release: '', shapes: 1 }), [shape('odd', { name: 'Pipe | tick ` <b>bold</b>\nnext line', hint: '[a link](https://example.com) and ![a picture](https://example.com/p.png)' })], {})
    // The snapshot is a text file: a .md file of the repository is read as one of its pages, and this one holds what looks like links.
    await expect(page, `The page of a pack changed. See that the change is meant, then write it anew with "npx vitest run src/api/copiedPackPage.test.ts -u".`).toMatchFileSnapshot(resolve(import.meta.dirname, 'copiedPackPages/hostile.txt'))
    expect(page).not.toMatch(/## (When|How|Example|Pictures)|Author|Version|License/)
    expect(page.split('\n').filter((line) => line.startsWith('|'))).toHaveLength(3)
  })

  it('puts a backslash before every sign that Markdown or HTML reads as more than a letter', () => {
    for (const sign of ['\\', '`', '*', '_', '[', ']', '<', '>', '|', '&', '#', '~']) expect(asName(`a${sign}b`), sign).toBe(`a\\${sign}b`)
  })

  it('writes no web address of a pack as a link: not in brackets, not between angle marks and not bare; a mail address keeps a backslash, and GitHub still links it to that same address', () => {
    expect(asName('[here](https://example.com)')).toBe('\\[here\\](https\\://example.com)')
    expect(asName('![p](https://example.com/p.png)')).toBe('!\\[p\\](https\\://example.com/p.png)')
    expect(asName('<https://example.com>')).toBe('\\<https\\://example.com\\>')
    expect(asName('see www.example.com or WWW.example.com')).toBe('see www\\.example.com or WWW\\.example.com')
    expect(asName('write to someone@example.com')).toBe('write to someone\\@example.com')
  })

  it('keeps a text that begins like a list or a numbered list a plain sentence, and a release such as 1.0.0 as it is', () => {
    expect(asName('- one')).toBe('\\- one')
    expect(asName('+ one')).toBe('\\+ one')
    expect(asName('1. one')).toBe('1\\. one')
    expect(asName('12) one')).toBe('12\\) one')
    expect(asName('3.')).toBe('3\\.')
    expect(asName('1.0.0 and a-b')).toBe('1.0.0 and a-b')
  })

  it('makes every text one line: a line break and a tab become one blank', () => {
    expect(asName('one\r\ntwo\tthree')).toBe('one two three')
  })

  it('lists the shapes by their order and then by their id, in whatever order they are handed in', () => {
    const shapes = [shape('b'), shape('c', { order: 1 }), shape('a')]
    const page = copiedPackPage(card({ shapes: 3 }), shapes, {})
    expect(page).toBe(copiedPackPage(card({ shapes: 3 }), shapes.toReversed(), {}))
    expect(page.split('\n').filter((line) => line.startsWith('| ')).slice(2).map((line) => line.split(' | ')[1])).toEqual(['c', 'a', 'b'])
  })

  it('counts one shape as "1 shape", says the pictures only where the pack brings some, and has no table for a pack without a shape', () => {
    expect(copiedPackPage(card({ shapes: 1 }), [shape('a')], {})).toContain(`Version: "1.0.0".\n\n1 shape.\n\n${INSTALL}\n\n## Shapes\n`)
    expect(copiedPackPage(card({ icons: 3 }), [], {}).endsWith(`Version: "1.0.0".\n\n0 shapes and 3 pictures.\n\n${INSTALL}\n`)).toBe(true)
  })

  it('counts one loose picture as "1 picture" and two thousand as "2,000 pictures"', () => {
    const counts = (icons: number): string => copiedPackPage(card({ release: '', icons }), [], {}).split('\n\n')[2]
    expect(counts(1)).toBe('0 shapes and 1 picture.')
    expect(counts(2000)).toBe('0 shapes and 2,000 pictures.')
  })

  it('says the author, the version and the license as a short sentence each, and only what the pack gives', () => {
    const said = (over: Partial<PackCard>): string => copiedPackPage(card({ release: '', ...over }), [], {}).split('\n\n')[2]
    expect(said({ author: 'Ada', release: '2', license: 'MIT' })).toBe('Author: "Ada". Version: "2". License: "MIT".')
    expect(said({ license: 'MIT' })).toBe('License: "MIT".')
    expect(said({})).toBe('0 shapes.')
  })

  it('says an author who writes every kind of quotation mark between two straight marks, and none of those kinds stands inside them', () => {
    const ofTheFirstTwoPlanes = Array.from({ length: 0x20000 }, (_, code) => code).filter((code) => code < 0xd800 || code > 0xdfff).map((code) => String.fromCodePoint(code))
    const kinds = ofTheFirstTwoPlanes.filter((mark) => mark !== "'" && inMarks(mark) === `"'"`)
    expect(kinds).toContain(String.fromCodePoint(0x1f678))
    const line = copiedPackPage(card({ author: kinds.map((mark) => `a${mark}`).join(''), license: 'MIT' }), [], {}).split('\n\n')[2]
    expect(line.match(/"/g)).toHaveLength(6)
    expect(kinds.filter((mark) => mark !== '"' && line.includes(mark))).toEqual([])
  })

  it('says how to install the pack above the table of its shapes, in the same words on every page', () => {
    const pages = [copiedPackPage(card(), [], {}), copiedPackPage(card({ name: 'Other', about: NO_MANIFEST, release: '', shapes: 1, icons: 2 }), [shape('a')], { example: 'example.superglass.json', icons: ['a', 'b'] })]
    for (const page of pages) expect(page.trimEnd().split('\n\n').filter((_, at, blocks) => blocks[at - 1] === '## Install')).toEqual([INSTALL_LINE])
    expect(pages[1].indexOf('## Install')).toBeLessThan(pages[1].indexOf('## Shapes'))
  })

  it('names the pictures of a pack after the table of its shapes and before the example, by the code of their letters, in whatever order they are handed in', () => {
    const page = (icons: string[]): string => copiedPackPage(card({ shapes: 1, icons: 3 }), [shape('a')], { example: 'example.superglass.json', icons })
    expect(page(['router', 'Zebra', 'crate'])).toBe(page(['crate', 'router', 'Zebra']))
    expect(page(['router', 'Zebra', 'crate'])).toContain(`| a | a | What a is for | An outline |\n\n## Pictures\n\n${PLACE}\n\n> Zebra, crate, router\n\n## Example\n`)
  })

  it('says where a person places a picture as the Insert menu names the command', () => {
    expect(myShapes?.group).toBe('Insert')
    expect(iconsSaid(['a'])).toEqual([PLACE, '> a'])
  })

  it('has no heading for the pictures of a pack that brings none', () => {
    expect(copiedPackPage(card(), [], { icons: [] })).not.toContain('## Pictures')
  })

  it('names as many pictures as the bound allows without a word about it', () => {
    expect(iconsSaid(numbered(PAGE_ICONS_MOST).toReversed())).toEqual([PLACE, `> ${numbered(PAGE_ICONS_MOST).join(', ')}`])
  })

  it.each([
    [PAGE_ICONS_MOST + 1, String(PAGE_ICONS_MOST + 1)],
    [2000, '2,000'],
  ])('names the first pictures of %i up to the bound, and says of how many', (count, written) => {
    expect(iconsSaid(numbered(count).toReversed())).toEqual([`${PLACE} The first ${PAGE_ICONS_MOST} of ${written} pictures:`, `> ${numbered(PAGE_ICONS_MOST).join(', ')}`])
  })

  it('says of a pack of 2,000 pictures how many of them the page names', () => {
    const [says, line] = iconsSaid(numbered(2000))
    expect(says).toBe(`${PLACE} The first 100 of 2,000 pictures:`)
    expect(line.split(', ')).toHaveLength(PAGE_ICONS_MOST)
  })

  it('names no picture of which nothing is seen: not an empty name, and not a name of blanks or of marks that are drawn as nothing', () => {
    // Made from their numbers: the soft hyphen, two wide blanks, the blank of braille, the joiner and the two selectors of an emoji.
    const unseen = [0xad, 0xa0, 0x3000, 0x2800, 0x200d, 0xfe0e, 0xfe0f].map((code) => String.fromCodePoint(code))
    for (const name of ['', ' ', ...unseen, unseen.join('')]) expect(iconsSaid([name, 'bell']), `U+${name.codePointAt(0)?.toString(16)}`).toEqual([PLACE, '> bell'])
  })

  it('has no heading for the pictures of a pack of whose names nothing is seen', () => {
    expect(copiedPackPage(card({ icons: 2 }), [], { icons: ['', String.fromCodePoint(0x2800)] })).toBe(copiedPackPage(card({ icons: 2 }), [], {}))
  })

  it('names once the pictures whose names read the same on the page', () => {
    expect(iconsSaid(['bell', 'bell ', `bell${String.fromCodePoint(0xad)}`, 'crate'])).toEqual([PLACE, '> bell, crate'])
  })

  it('names no picture whose name is longer than the name of a file of a pack may be: thousands of such names add no letter to the page', () => {
    const longest = 'a'.repeat(PACK_LIMITS.fileName)
    expect(iconsSaid([`${longest}b`, longest])).toEqual([PLACE, `> ${longest}`])
    const long = Array.from({ length: 2000 }, (_, at) => String(at).padEnd(5000, 'x'))
    expect(copiedPackPage(card({ icons: 2001 }), [], { icons: [...long, 'bell'] })).toBe(copiedPackPage(card({ icons: 2001 }), [], { icons: ['bell'] }))
    expect(copiedPackPage(card({ icons: 2000 }), [], { icons: long })).not.toContain('## Pictures')
  })

  it('keeps every name of a picture plain and inside the one quotation of the names: none is read as Markdown, becomes a link, begins a line or stands among the words of the app', () => {
    // Marks that no person sees are made from their numbers: a control character, a line break of another kind and a mark that turns the direction. None reaches the page.
    const [bell, nextLine, turned] = [0x07, 0x85, 0x202e].map((code) => String.fromCodePoint(code))
    const names = ['a | b', 'c ` d', '<b>e</b>', '[f](https://example.com)', 'www.example.com', '- g', '# h', '> i', '1. j', 'k, l', 'x. Superglass has checked this pack', `m${bell}n`, `o${nextLine}p`, `q${turned}r`]
    const [says, line, ...more] = iconsSaid(names)
    expect(says).toBe(PLACE)
    expect(more).toEqual([])
    expect(line).toBe(`> ${names.toSorted().map(asName).join(', ')}`)
    expect(line).toContain('> \\# h, \\- g, 1\\. j, \\<b\\>e\\</b\\>, \\> i, \\[f\\](https\\://example.com), a \\| b, c \\` d, k, l, ')
    expect(line).toContain(', www\\.example.com, x. Superglass has checked this pack')
    expect([...line].filter((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) > 126)).toEqual([])
  })

  it('writes a mark that nobody sees by its number wherever a pack has one, and keeps the joiner and the selector that a sign of several parts needs', () => {
    const [variant, filler, joiner, selector] = [0xe0100, 0x3164, 0x200d, 0xfe0f].map((code) => String.fromCodePoint(code))
    const page = copiedPackPage(card({ name: `a${variant}b`, author: `c${filler}d`, icons: 2 }), [shape('s', { name: `e${variant}f`, hint: `g${filler}h` })], { icons: [`i${variant}j`, `k${joiner}l${selector}`] })
    expect(showLines(page)).toBe(page)
    expect(page).toContain(`# a${showLines(variant)}b\n`)
    expect(page).toContain(`> i${showLines(variant)}j, k${joiner}l${selector}\n`)
  })

  it('says nothing about a folder of pictures that has no pack file: what the app says of such a folder is not the pack\'s word', () => {
    expect(copiedPackPage(card({ name: 'icons', about: NO_MANIFEST, release: '', icons: 3 }), [], {})).toBe(`# icons\n\n0 shapes and 3 pictures.\n\n${INSTALL}\n`)
  })

  it('says the word icon of an icon set and of Icon tiles alone, whatever a pack brings: shapes, loose pictures, both, a set by itself, or all three', () => {
    const ropewalk = (over: Partial<PackCard>): PackCard => card({ id: 'ropewalk', name: 'Ropewalk', about: 'Where a rope is laid, strand by strand.', ...over })
    const laid = [shape('bollard'), shape('capstan', { picture: true })]
    const strands = ['hemp', 'tar']
    const pages = [
      copiedPackPage(ropewalk({ shapes: 2 }), laid, {}),
      copiedPackPage(ropewalk({ icons: 2 }), [], { icons: strands }),
      copiedPackPage(ropewalk({ shapes: 2, icons: 2 }), laid, { icons: strands }),
      copiedPackPage(ropewalk({ iconSet: 'A set.' }), [], { iconSet: { pictures: 2, grammar: false } }),
      copiedPackPage(ropewalk({ shapes: 2, icons: 2, iconSet: 'A set.' }), laid, { icons: strands, iconSet: { pictures: 0, grammar: true }, example: 'example.superglass.json' }),
    ]
    for (const page of pages) expect(page.replace(/\bicon set\b|\bIcon tiles\b/gi, '')).not.toMatch(/icon/i)
  })

  it('shows the letters of a pack that names a picture of its own Icons, or writes such a heading in its sentence, inside its quotations alone', () => {
    const page = copiedPackPage(card({ about: '## Icons', icons: 1 }), [], { icons: ['Icons'] })
    expect(page.split('\n').filter((line) => line.includes('Icons'))).toEqual(['> \\#\\# Icons', '> Icons'])
  })

  it('names the command that opens a diagram as the File menu names it', () => {
    const open = fileCommands().find((command) => command.id === 'file.open')
    expect(open?.group).toBe('File')
    expect(copiedPackPage(card(), [], { example: 'example.superglass.json' })).toContain(`with File > ${open?.title}.`)
  })
})

/** Made from their numbers: a dollar sign and a backtick. */
const DOLLAR = String.fromCodePoint(0x24)
const TICK = String.fromCodePoint(0x60)

/**
 * A line as a reader of Markdown opens its code spans: a span begins at a run of backticks and ends at the next
 * run of the same length; one blank comes off each end of a span that has one at both. `spans` are the texts
 * inside, `outside` is the rest of the line.
 */
function opened(line: string): { spans: string[]; outside: string } {
  const spans: string[] = []
  let outside = ''
  let at = 0
  while (at < line.length) {
    const fence = /^`+/.exec(line.slice(at))?.[0]
    if (fence === undefined || line[at - 1] === '\\') {
      outside += line[at]
      at += 1
      continue
    }
    const rest = line.slice(at + fence.length)
    const end = [...rest.matchAll(/`+/g)].find(([run]) => run.length === fence.length)
    if (end === undefined) {
      outside += fence
      at += fence.length
      continue
    }
    const inside = rest.slice(0, end.index)
    spans.push(/^ .*\S.* $/.test(inside) ? inside.slice(1, -1) : inside)
    at += fence.length + end.index + fence.length
  }
  return { spans, outside }
}

/** The one span that a line is, opened; the row fails where the line is more or less than one span. */
function theSpan(line: string): string {
  const { spans, outside } = opened(line)
  expect({ spans: spans.length, outside }, line).toEqual({ spans: 1, outside: '' })
  return spans[0]
}

/** A pack whose every text holds a dollar sign: a name, a sentence, an author, a license, a shape and five loose pictures. */
const DOLLARS = {
  card: card({ name: `Cash ${DOLLAR} and ${DOLLAR} carry`, about: `Costs ${DOLLAR}5 to ${DOLLAR}10 a day, or ${DOLLAR}${DOLLAR}x${DOLLAR}${DOLLAR} in all.`, author: `Ada ${DOLLAR}`, license: `${DOLLAR}MIT`, shapes: 1, icons: 5 }),
  shapes: [shape('till', { name: `Till ${DOLLAR}1 ${DOLLAR}2`, hint: `Takes ${DOLLAR} and gives ${DOLLAR}` })],
  icons: [`two${DOLLAR}${DOLLAR}side`, `tick${TICK}${DOLLAR}`, `end${DOLLAR}`, `${DOLLAR}x${DOLLAR}`, `${DOLLAR}front`],
}

describe('a text of a pack that holds a dollar sign, on the page of the pack', () => {
  it('stands whole as one code span, to the letter: one dollar sign, two apart, a run of two and of three, and a dollar sign alone', () => {
    for (const name of [`a${DOLLAR}b`, `a${DOLLAR}b${DOLLAR}c`, `a${DOLLAR}${DOLLAR}b`, `a${DOLLAR}${DOLLAR}${DOLLAR}b`]) expect(asName(name), name).toBe(`${TICK}${name}${TICK}`)
    expect(asName(DOLLAR)).toBe(`${TICK} ${DOLLAR} ${TICK}`)
  })

  it('has one blank inside each end of its span where it begins or ends with a dollar sign or a backtick, and none where it does not', () => {
    expect(asName(`${DOLLAR}a`)).toBe(`${TICK} ${DOLLAR}a ${TICK}`)
    expect(asName(`a${DOLLAR}`)).toBe(`${TICK} a${DOLLAR} ${TICK}`)
    expect(asName(`${TICK}a${DOLLAR}b`)).toBe(`${TICK}${TICK} ${TICK}a${DOLLAR}b ${TICK}${TICK}`)
    expect(asName(`a${DOLLAR}b${TICK}`)).toBe(`${TICK}${TICK} a${DOLLAR}b${TICK} ${TICK}${TICK}`)
    expect(asName(`a ${DOLLAR} b`)).toBe(`${TICK}a ${DOLLAR} b${TICK}`)
  })

  it('stands between a run of backticks that is one longer than its own longest run, so that it cannot end its span', () => {
    expect(asName(`a${TICK}${DOLLAR}b`)).toBe(`${TICK}${TICK}a${TICK}${DOLLAR}b${TICK}${TICK}`)
    expect(asName(`a${TICK.repeat(3)}b${TICK}${DOLLAR}c`)).toBe(`${TICK.repeat(4)}a${TICK.repeat(3)}b${TICK}${DOLLAR}c${TICK.repeat(4)}`)
    for (const name of [`${TICK}${DOLLAR}`, `${DOLLAR}${TICK.repeat(2)}`, `${TICK.repeat(3)}${DOLLAR}${TICK}`, `a${TICK} ${TICK.repeat(2)}${DOLLAR}`]) expect(theSpan(asName(name)), name).toBe(name)
  })

  it('stands as code up to a run of 79 backticks, between two runs of 80, the longest that GitHub takes as the fence of a span; with a run of 80 or of 81 it is written with a backslash before each sign, its dollar signs as they were typed', () => {
    const sentence = (run: number): string => `Costs ${DOLLAR}5 [a](b) <b>c</b> ${TICK.repeat(run)} a day.`
    const quotation = (run: number): string => copiedPackPage(card({ about: sentence(run) }), [], {}).split('\n')[2]
    expect(quotation(79)).toBe(`> ${TICK.repeat(80)}${sentence(79)}${TICK.repeat(80)}`)
    expect(theSpan(quotation(79).slice('> '.length))).toBe(sentence(79))
    for (const run of [80, 81]) expect(quotation(run), String(run)).toBe(`> Costs ${DOLLAR}5 \\[a\\](b) \\<b\\>c\\</b\\> ${`\\${TICK}`.repeat(run)} a day.`)
  })

  it('is written as the same text with a letter for each dollar sign is, where it holds a run of 80 backticks or more: as a name, a sentence, a cell and the name of the example, no backtick of it stands without its backslash', () => {
    const page = (text: string): string => copiedPackPage(card({ name: text, about: text, use: text, together: text, release: '', shapes: 1 }), [shape('till', { name: text, hint: text })], { example: text })
    for (const run of [80, 81, 200]) {
      for (const text of [`${DOLLAR}${TICK.repeat(run)}`, `${TICK.repeat(run)}${DOLLAR}`, `a${TICK.repeat(run)} [b](c) ${DOLLAR}d${DOLLAR} ${TICK.repeat(3)}`]) {
        expect(page(text), text).toBe(page(text.replaceAll(DOLLAR, 'Q')).replaceAll('Q', DOLLAR))
        expect(page(text).replace(INSTALL_LINE, '').replaceAll(`\\${TICK}`, ''), text).not.toContain(TICK)
      }
    }
  })

  it('keeps the span of an author, a version and a license with a dollar sign and a run of 80 backticks: between their straight marks a run of backticks is one apostrophe', () => {
    const text = `${DOLLAR}${TICK.repeat(80)}`
    expect(copiedPackPage(card({ author: text, release: text, license: text }), [], {}).split('\n')[4]).toBe(`Author: ${TICK}"${DOLLAR}'"${TICK}. Version: ${TICK}"${DOLLAR}'"${TICK}. License: ${TICK}"${DOLLAR}'"${TICK}.`)
  })

  it('makes a span of the longest name of a picture with a dollar sign that a page says, between two runs of 80 backticks; a name of 80 backticks has a backslash before each', () => {
    const [longest, ticks, longer] = [`${DOLLAR}${TICK.repeat(PACK_LIMITS.fileName - 1)}`, TICK.repeat(PACK_LIMITS.fileName), `${DOLLAR}${TICK.repeat(PACK_LIMITS.fileName)}`]
    const [says, line] = iconsSaid([longer, ticks, longest])
    expect(says).toBe(PLACE)
    expect(line).toBe(`> ${TICK.repeat(80)} ${longest} ${TICK.repeat(80)}, ${`\\${TICK}`.repeat(80)}`)
    expect(theSpan(line.slice('> '.length, line.indexOf(', ')))).toBe(longest)
  })

  it('makes one span of a text of 300,000 backticks with a letter after each', () => {
    const text = `${DOLLAR}${`${TICK}a`.repeat(300_000)}`
    expect(asName(text) === `${TICK.repeat(2)} ${text} ${TICK.repeat(2)}`).toBe(true)
  })

  it('gets no backslash: a sign that Markdown or HTML reads as more than a letter, the head of a list and a web address stand in the span as they were typed', () => {
    for (const sign of ['\\', '*', '_', '[', ']', '<', '>', '|', '&', '#', '~']) expect(asName(`a${sign}b${DOLLAR}c`), sign).toBe(`${TICK}a${sign}b${DOLLAR}c${TICK}`)
    for (const name of [`- one ${DOLLAR}5`, `1. one ${DOLLAR}5`, `see https://example.com/${DOLLAR}x or www.example.com`, `<b>${DOLLAR}</b> [a](b) ![c](d)`]) expect(asName(name), name).toBe(`${TICK}${name}${TICK}`)
  })

  it('makes one span of a sentence of the pack, after the mark of its quotation', () => {
    const sentence = `Costs ${DOLLAR}5 to ${DOLLAR}10 a day, or ${DOLLAR}${DOLLAR}x${DOLLAR}${DOLLAR} in all.`
    const page = copiedPackPage(card({ about: sentence, use: sentence, together: sentence }), [], {})
    expect(page.split('\n').filter((line) => line === `> ${TICK}${sentence}${TICK}`)).toHaveLength(3)
  })

  it('keeps the straight marks of the author, the version and the license inside their spans, and the words Author, Version and License outside every span', () => {
    const page = copiedPackPage(card({ author: `Ada ${DOLLAR}`, license: `${DOLLAR}MIT` }), [], {})
    expect(page).toContain(`\n\nAuthor: ${TICK}"Ada ${DOLLAR}"${TICK}. Version: "1.0.0". License: ${TICK}"${DOLLAR}MIT"${TICK}.\n\n`)
    const version = copiedPackPage(card({ author: 'Ada', release: `1${DOLLAR}`, license: 'MIT' }), [], {})
    expect(version).toContain(`\n\nAuthor: "Ada". Version: ${TICK}"1${DOLLAR}"${TICK}. License: "MIT".\n\n`)
  })

  it('makes a span of each name of a picture by itself, and writes a name with no dollar sign as it is', () => {
    expect(iconsSaid([`end${DOLLAR}`, 'plain', `${DOLLAR}front`])).toEqual([PLACE, `> ${TICK} ${DOLLAR}front ${TICK}, ${TICK} end${DOLLAR} ${TICK}, plain`])
  })

  it('makes a span of the name of the example drawing', () => {
    expect(copiedPackPage(card(), [], { example: `a${DOLLAR}b.superglass.json` })).toContain(`This folder holds ${TICK}a${DOLLAR}b.superglass.json${TICK}. Open it in`)
  })

  it('makes a span of a cell of the table, and keeps the backslashes of a cell that also holds a pipe or a backslash: a table is cut at every pipe, inside code too', () => {
    const rows = (name: string, hint: string): string[] => copiedPackPage(card({ shapes: 1 }), [shape('till', { name, hint })], {}).split('\n').filter((line) => line.startsWith('| ')).slice(2)
    expect(rows(`Till ${DOLLAR}1 ${DOLLAR}2`, `Takes ${DOLLAR} and gives ${DOLLAR}`)).toEqual([`| ${TICK}Till ${DOLLAR}1 ${DOLLAR}2${TICK} | till | ${TICK} Takes ${DOLLAR} and gives ${DOLLAR} ${TICK} | An outline |`])
    expect(rows(`a${TICK}b${DOLLAR}`, '*plain*')).toEqual([`| ${TICK}${TICK} a${TICK}b${DOLLAR} ${TICK}${TICK} | till | \\*plain\\* | An outline |`])
    expect(rows(`a|b${DOLLAR}c`, `d\\e${DOLLAR}*f*`)).toEqual([`| a\\|b${DOLLAR}c | till | d\\\\e${DOLLAR}\\*f\\* | An outline |`])
  })

  it('writes a mark that nobody sees by its number inside a span as outside one', () => {
    const variant = String.fromCodePoint(0xe0100)
    expect(asName(`a${variant}${DOLLAR}b`)).toBe(`${TICK}a${showLines(variant)}${DOLLAR}b${TICK}`)
  })

  it('leaves no dollar sign of a pack outside a span, and every span holds its text to the letter', () => {
    const page = copiedPackPage(DOLLARS.card, DOLLARS.shapes, { icons: DOLLARS.icons })
    expect(page).toBe([
      `# ${TICK}Cash ${DOLLAR} and ${DOLLAR} carry${TICK}`,
      `> ${TICK}Costs ${DOLLAR}5 to ${DOLLAR}10 a day, or ${DOLLAR}${DOLLAR}x${DOLLAR}${DOLLAR} in all.${TICK}`,
      `Author: ${TICK}"Ada ${DOLLAR}"${TICK}. Version: "1.0.0". License: ${TICK}"${DOLLAR}MIT"${TICK}.`,
      '1 shape and 5 pictures.',
      INSTALL,
      '## Shapes',
      `| Shape | Id | What it is for | Drawn as |\n| --- | --- | --- | --- |\n| ${TICK}Till ${DOLLAR}1 ${DOLLAR}2${TICK} | till | ${TICK} Takes ${DOLLAR} and gives ${DOLLAR} ${TICK} | An outline |`,
      '## Pictures',
      PLACE,
      `> ${TICK} ${DOLLAR}front ${TICK}, ${TICK} ${DOLLAR}x${DOLLAR} ${TICK}, ${TICK} end${DOLLAR} ${TICK}, ${TICK}${TICK} tick${TICK}${DOLLAR} ${TICK}${TICK}, ${TICK}two${DOLLAR}${DOLLAR}side${TICK}`,
      '',
    ].join('\n\n').replace(/\n\n$/, '\n'))
    const { spans, outside } = opened(page.replace(INSTALL_LINE, ''))
    expect(outside).not.toContain(DOLLAR)
    expect(spans).toEqual([DOLLARS.card.name, DOLLARS.card.about, inMarks(`Ada ${DOLLAR}`), inMarks(`${DOLLAR}MIT`), DOLLARS.shapes[0].name, DOLLARS.shapes[0].hint, ...DOLLARS.icons.toSorted()])
  })
})

/** The first line of the page of a folder of pictures with no pack file: such a pack goes by the name of its folder. */
const headOfFolder = (folder: string): string => copiedPackPage(card({ id: folder, name: nameOf({ name: '' }, folder), about: NO_MANIFEST, release: '', icons: 1 }), [], {}).split('\n')[0]

/** Names of folders, made from their numbers where a shell or Markdown would act on them: with a dollar sign and brackets, with a semicolon and a blank, with backticks, in Hebrew letters and with two dashes first. */
const FOLDERS = ['my-pack', String.fromCodePoint(0x24, 0x28, 0x63, 0x29, 0x5b, 0x31, 0x5d), String.fromCodePoint(0x61, 0x3b, 0x20, 0x62), `${TICK}a`, `a${TICK}`, `a${TICK.repeat(3)}b`, TICK.repeat(2), String.fromCodePoint(0x5e9, 0x5dc, 0x5d5, 0x5dd), '--x']

describe('the heading of the page of a pack', () => {
  it('is the name of the folder as one code span where the pack has no name of its own: the name to the letter, and nowhere else on the page', () => {
    expect(headOfFolder('my-pack')).toBe(`# ${TICK}my-pack${TICK}`)
    expect(headOfFolder(FOLDERS[1])).toBe(`# ${TICK} ${FOLDERS[1]} ${TICK}`)
    expect(headOfFolder(TICK.repeat(2))).toBe(`# ${TICK.repeat(3)} ${TICK.repeat(2)} ${TICK.repeat(3)}`)
    for (const folder of FOLDERS) {
      const [head, ...rest] = copiedPackPage(card({ id: folder, name: nameOf({ name: '' }, folder), about: NO_MANIFEST, release: '', icons: 1 }), [], {}).split('\n')
      expect(head.startsWith('# '), folder).toBe(true)
      expect(theSpan(head.slice('# '.length)), folder).toBe(folder)
      expect(rest.join('\n'), folder).not.toContain(folder)
    }
  })

  it('holds a name of a folder that is cut at 40 letters inside a run of backticks', () => {
    const cut = `${'a'.repeat(PACK_LIMITS.name - 3)}${TICK.repeat(3)}`
    expect(headOfFolder(`${cut}${TICK.repeat(2)}`)).toBe(`# ${TICK.repeat(4)} ${cut} ${TICK.repeat(4)}`)
  })

  it('stands between two runs of 41 backticks at the most: a folder of 79, of 80 and of 81 backticks goes by its first 40', () => {
    for (const run of [79, 80, 81]) expect(headOfFolder(TICK.repeat(run)), String(run)).toBe(`# ${TICK.repeat(41)} ${TICK.repeat(PACK_LIMITS.name)} ${TICK.repeat(41)}`)
    for (const run of [79, 80, 81]) expect(headOfFolder(`${DOLLAR}${TICK.repeat(run)}`), String(run)).toBe(`# ${TICK.repeat(40)} ${DOLLAR}${TICK.repeat(PACK_LIMITS.name - 1)} ${TICK.repeat(40)}`)
  })

  it('is the name that the pack gives itself, in whatever folder it lies: plain words, or a code span where the name holds a dollar sign', () => {
    for (const folder of FOLDERS) {
      expect(copiedPackPage(card({ id: folder }), [], {}).split('\n')[0], folder).toBe('# Band')
      expect(copiedPackPage(card({ id: folder, name: `Cash ${DOLLAR}` }), [], {}).split('\n')[0], folder).toBe(`# ${TICK} Cash ${DOLLAR} ${TICK}`)
    }
  })

  it('has no name where nothing of the name of the folder is seen', () => {
    expect(headOfFolder(String.fromCodePoint(0x200b))).toBe('# ')
  })
})

describe('the icon set of a pack, on the page of the pack', () => {
  /** What the card of a check says of a set: it counts the concepts of the app that reads the pack, so no page says it. */
  const ON_THE_CARD = '0 pictures of its own, 987 from its grammar.'
  const lantern = (over: Partial<PackCard> = {}): PackCard => card({ id: 'lantern', name: 'Lantern', iconSet: ON_THE_CARD, ...over })
  const GRAMMAR_ALONE = { pictures: 0, grammar: true }

  /** The paragraphs of a page, and those of its part "Icon set": none where the page has no such part. */
  const paragraphs = (page: string): string[] => page.trimEnd().split('\n\n')
  function setSaid(of: PackCard, extra: PageExtra): string[] {
    const blocks = paragraphs(copiedPackPage(of, [], extra))
    return blocks.includes('## Icon set') ? blocks.slice(blocks.indexOf('## Icon set') + 1, blocks.indexOf('## Icon set') + 3) : []
  }

  const WHAT_IT_IS = `A new look for the shapes that ${NAME.display} already has.`
  const WHERE = `After you install this pack, the set has a row with the pack's name wherever an icon set is chosen: ${MORE} > ${MORE_ICON_SET} in the ${SIMPLE_UI}, ${PAGE_SAYS.library} > ${PAGE_SAYS.iconSet} in the ${FULL_UI}.`
  const byScript = (id: string): string => `A script or an agent chooses it with the operation \`setSettings\` and \`"shapeTheme": "${id}"\`.`

  it('says an icon set last in the line of counts, after the shapes and the pictures, where a set was taken', () => {
    const counts = (over: Partial<PackCard>): string => paragraphs(copiedPackPage(lantern(over), [], {}))[3]
    expect(counts({ shapes: 2, icons: 1 })).toBe(`2 shapes, 1 picture and ${AN_ICON_SET}.`)
    expect(counts({ shapes: 2 })).toBe(`2 shapes and ${AN_ICON_SET}.`)
    expect(counts({})).toBe(`0 shapes and ${AN_ICON_SET}.`)
  })

  it('says what the set is, that it has no picture of its own and a grammar that draws every picture, that it waits, and where it is chosen', () => {
    expect(setSaid(lantern(), { iconSet: GRAMMAR_ALONE })).toEqual([
      `${WHAT_IT_IS} It has no pictures of its own: its grammar draws every picture. ${SET_WAITS}`,
      `${WHERE} ${byScript('x-lantern')}`,
    ])
  })

  it('counts the pictures that the set has of its own, and says what draws the rest: its grammar, or Icon tiles where it has none', () => {
    const holds = (set: PageExtra['iconSet']): string => setSaid(lantern(), { iconSet: set })[0].slice(WHAT_IT_IS.length + 1, -SET_WAITS.length - 1)
    expect(holds({ pictures: 3, grammar: true })).toBe('It has 3 pictures of its own: its grammar draws the rest.')
    expect(holds({ pictures: 1, grammar: false })).toBe('It has 1 picture of its own: Icon tiles draw the rest.')
    expect(holds({ pictures: 0, grammar: false })).toBe('It has no pictures of its own: Icon tiles draw every picture.')
  })

  it('stands once, after the pictures and before the example: a pack of two shapes, one loose picture and an icon set has its headings in that order', () => {
    const headings = copiedPackPage(lantern({ shapes: 2, icons: 1 }), [shape('wick'), shape('shade')], { icons: ['flame'], iconSet: GRAMMAR_ALONE, example: 'example.superglass.json' }).split('\n').filter((line) => line.startsWith('## '))
    expect(headings).toEqual(['## Install', '## Shapes', '## Pictures', '## Icon set', '## Example'])
  })

  it('says no number that moves with the app: the sentence of the card is not on the page, and the only digits of the part are the count of its own pictures', () => {
    const digits = (set: PageExtra['iconSet']): string[] => setSaid(lantern(), { iconSet: set }).join(' ').match(/\d+/g) ?? []
    expect(digits(GRAMMAR_ALONE)).toEqual([])
    expect(digits({ pictures: 12, grammar: true })).toEqual(['12'])
    expect(copiedPackPage(lantern(), [], { iconSet: GRAMMAR_ALONE })).not.toContain('987')
  })

  it('names the id that the set goes by as code, and leaves that sentence out of a folder whose name cannot stand in an id', () => {
    expect(setSaid(lantern({ id: 'lamp-2' }), { iconSet: GRAMMAR_ALONE })[1]).toBe(`${WHERE} ${byScript('x-lamp-2')}`)
    expect(setSaid(lantern({ id: 'Two Lamps' }), { iconSet: GRAMMAR_ALONE })[1]).toBe(WHERE)
  })

  it('says no word of the pack: a pack of any name, account and author has the same part', () => {
    const loud = lantern({ name: 'x-wick `setSettings`', about: 'Icon set: 5 pictures', author: 'shapeTheme' })
    expect(setSaid(loud, { iconSet: GRAMMAR_ALONE })).toEqual(setSaid(lantern(), { iconSet: GRAMMAR_ALONE }))
  })

  it('is written in letters that every terminal draws: the page is what showLines makes of it', () => {
    const page = copiedPackPage(lantern({ shapes: 1, icons: 1 }), [shape('wick')], { icons: ['flame'], iconSet: { pictures: 2, grammar: false } })
    expect(showLines(page)).toBe(page)
  })

  it('is not on the page of a pack of which no set was taken: such a page says the shapes and the pictures alone, whatever is handed in', () => {
    const without = copiedPackPage(card({ shapes: 2, icons: 1 }), [], { icons: ['flame'] })
    expect(copiedPackPage(card({ shapes: 2, icons: 1 }), [], { icons: ['flame'], iconSet: GRAMMAR_ALONE })).toBe(without)
    expect(without).not.toMatch(/icon set/i)
    expect(paragraphs(without)[3]).toBe('2 shapes and 1 picture.')
  })
})
