import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { customCommands } from '../commands/defs/custom'
import { fileCommands } from '../commands/defs/file'
import type { PackCard } from '../extend/packs/card'
import { inMarks } from '../extend/format'
import { NO_MANIFEST, PACK_LIMITS } from '../extend/packs/manifest'
import { NAME } from '../name.mjs'
import { copiedPackPage, PAGE_ICONS_MOST } from './copiedPackPage'
import { showLines } from './fields'
import type { PageShape } from './copiedPackPage'

/**
 * The page of a pack that a person made: Markdown from the pack's card and its shapes. Every text of the pack is
 * a stranger's, so the rows hold that none of it is read as Markdown or HTML and that none of it becomes a link.
 */

const card = (over: Partial<PackCard> = {}): PackCard => ({ id: 'band', name: 'Band', about: 'A stage and what stands on it.', release: '1.0.0', shapes: 0, icons: 0, samples: [], left: [], notes: [], faults: [], ...over })
const shape = (id: string, over: Partial<PageShape> = {}): PageShape => ({ id, name: id, hint: `What ${id} is for`, picture: false, ...over })

/** How to install a pack, as every page says it. */
const INSTALL_LINE = `To install this pack, type \`${NAME.command} pack install\` and then the path of this folder in a terminal. Start the path with ./, / or ~. For a pack on GitHub, type its address in place of the path: owner/repo/folder.`
const INSTALL = `## Install\n\n${INSTALL_LINE}`

/** Where a person places an icon, by the menu and the title of the command that opens the dialog; a page says the title without its three dots. */
const myShapes = customCommands().find((command) => command.id === 'insert.myShapes')
const PLACE = `Place an icon on a diagram with ${myShapes?.group} > ${myShapes?.title.replace(/\u2026$/, '')}.`

/** What a page says under its heading "Icons" of a pack that brings the icons `names`: a paragraph an entry. */
function iconsSaid(names: readonly string[]): string[] {
  const blocks = copiedPackPage(card({ icons: names.length }), [], { icons: names }).trimEnd().split('\n\n')
  return blocks.slice(blocks.indexOf('## Icons') + 1)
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

2 shapes and 1 icon.

${INSTALL}

## Shapes

| Shape | Id | What it is for | Drawn as |
| --- | --- | --- | --- |
| Monitor | monitor | Plays to one player | Its own picture |
| Speaker | speaker | Plays to the room | An outline |

## Icons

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
      '3 shapes and 3 icons.',
      '## Install',
      `${INSTALL_LINE}\n`,
    ])
  })

  it('leaves out what the pack does not give, and keeps a name with a pipe, a backtick, a tag and a line break on one row of the table', async () => {
    const page = copiedPackPage(card({ release: '', shapes: 1 }), [shape('odd', { name: 'Pipe | tick ` <b>bold</b>\nnext line', hint: '[a link](https://example.com) and ![a picture](https://example.com/p.png)' })], {})
    // The snapshot is a text file: a .md file of the repository is read as one of its pages, and this one holds what looks like links.
    await expect(page, `The page of a pack changed. See that the change is meant, then write it anew with "npx vitest run src/api/copiedPackPage.test.ts -u".`).toMatchFileSnapshot(resolve(import.meta.dirname, 'copiedPackPages/hostile.txt'))
    expect(page).not.toMatch(/## (When|How|Example|Icons)|Author|Version|License/)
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

  it('counts one shape as "1 shape", says the icons only where the pack brings some, and has no table for a pack without a shape', () => {
    expect(copiedPackPage(card({ shapes: 1 }), [shape('a')], {})).toContain(`Version: "1.0.0".\n\n1 shape.\n\n${INSTALL}\n\n## Shapes\n`)
    expect(copiedPackPage(card({ icons: 3 }), [], {}).endsWith(`Version: "1.0.0".\n\n0 shapes and 3 icons.\n\n${INSTALL}\n`)).toBe(true)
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

  it('names the icons of a pack after the table of its shapes and before the example, by the code of their letters, in whatever order they are handed in', () => {
    const page = (icons: string[]): string => copiedPackPage(card({ shapes: 1, icons: 3 }), [shape('a')], { example: 'example.superglass.json', icons })
    expect(page(['router', 'Zebra', 'crate'])).toBe(page(['crate', 'router', 'Zebra']))
    expect(page(['router', 'Zebra', 'crate'])).toContain(`| a | a | What a is for | An outline |\n\n## Icons\n\n${PLACE}\n\n> Zebra, crate, router\n\n## Example\n`)
  })

  it('says where a person places an icon as the Insert menu names the command', () => {
    expect(myShapes?.group).toBe('Insert')
    expect(iconsSaid(['a'])).toEqual([PLACE, '> a'])
  })

  it('has no heading for the icons of a pack that brings none', () => {
    expect(copiedPackPage(card(), [], { icons: [] })).not.toContain('## Icons')
  })

  it('names as many icons as the bound allows without a word about it', () => {
    expect(iconsSaid(numbered(PAGE_ICONS_MOST).toReversed())).toEqual([PLACE, `> ${numbered(PAGE_ICONS_MOST).join(', ')}`])
  })

  it.each([
    [PAGE_ICONS_MOST + 1, String(PAGE_ICONS_MOST + 1)],
    [2000, '2,000'],
  ])('names the first icons of %i up to the bound, and says of how many', (count, written) => {
    expect(iconsSaid(numbered(count).toReversed())).toEqual([`${PLACE} The first ${PAGE_ICONS_MOST} of ${written} icons:`, `> ${numbered(PAGE_ICONS_MOST).join(', ')}`])
  })

  it('says of a pack of 2,000 icons how many of them the page names', () => {
    const [says, line] = iconsSaid(numbered(2000))
    expect(says).toBe(`${PLACE} The first 100 of 2,000 icons:`)
    expect(line.split(', ')).toHaveLength(PAGE_ICONS_MOST)
  })

  it('names no icon of which nothing is seen: not an empty name, and not a name of blanks or of marks that are drawn as nothing', () => {
    // Made from their numbers: the soft hyphen, two wide blanks, the blank of braille, the joiner and the two selectors of an emoji.
    const unseen = [0xad, 0xa0, 0x3000, 0x2800, 0x200d, 0xfe0e, 0xfe0f].map((code) => String.fromCodePoint(code))
    for (const name of ['', ' ', ...unseen, unseen.join('')]) expect(iconsSaid([name, 'bell']), `U+${name.codePointAt(0)?.toString(16)}`).toEqual([PLACE, '> bell'])
  })

  it('has no heading for the icons of a pack of whose names nothing is seen', () => {
    expect(copiedPackPage(card({ icons: 2 }), [], { icons: ['', String.fromCodePoint(0x2800)] })).toBe(copiedPackPage(card({ icons: 2 }), [], {}))
  })

  it('names once the icons whose names read the same on the page', () => {
    expect(iconsSaid(['bell', 'bell ', `bell${String.fromCodePoint(0xad)}`, 'crate'])).toEqual([PLACE, '> bell, crate'])
  })

  it('names no icon whose name is longer than the name of a file of a pack may be: thousands of such names add no letter to the page', () => {
    const longest = 'a'.repeat(PACK_LIMITS.fileName)
    expect(iconsSaid([`${longest}b`, longest])).toEqual([PLACE, `> ${longest}`])
    const long = Array.from({ length: 2000 }, (_, at) => String(at).padEnd(5000, 'x'))
    expect(copiedPackPage(card({ icons: 2001 }), [], { icons: [...long, 'bell'] })).toBe(copiedPackPage(card({ icons: 2001 }), [], { icons: ['bell'] }))
    expect(copiedPackPage(card({ icons: 2000 }), [], { icons: long })).not.toContain('## Icons')
  })

  it('keeps every name of an icon plain and inside the one quotation of the names: none is read as Markdown, becomes a link, begins a line or stands among the words of the app', () => {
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
    const [tag, filler, joiner, selector] = [0xe0041, 0x3164, 0x200d, 0xfe0f].map((code) => String.fromCodePoint(code))
    const page = copiedPackPage(card({ name: `a${tag}b`, author: `c${filler}d`, icons: 2 }), [shape('s', { name: `e${tag}f`, hint: `g${filler}h` })], { icons: [`i${tag}j`, `k${joiner}l${selector}`] })
    expect(showLines(page)).toBe(page)
    expect(page).toContain(`# a${showLines(tag)}b\n`)
    expect(page).toContain(`> i${showLines(tag)}j, k${joiner}l${selector}\n`)
  })

  it('says nothing about a folder of pictures that has no pack file: what the app says of such a folder is not the pack\'s word', () => {
    expect(copiedPackPage(card({ name: 'icons', about: NO_MANIFEST, release: '', icons: 3 }), [], {})).toBe(`# icons\n\n0 shapes and 3 icons.\n\n${INSTALL}\n`)
  })

  it('names the command that opens a diagram as the File menu names it', () => {
    const open = fileCommands().find((command) => command.id === 'file.open')
    expect(open?.group).toBe('File')
    expect(copiedPackPage(card(), [], { example: 'example.superglass.json' })).toContain(`with File > ${open?.title}.`)
  })
})
