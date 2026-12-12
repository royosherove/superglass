import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fileCommands } from '../commands/defs/file'
import type { PackCard } from '../extend/packs/card'
import { NO_MANIFEST } from '../extend/packs/manifest'
import { copiedPackPage } from './copiedPackPage'
import type { PageShape } from './copiedPackPage'

/**
 * The page of a pack that a person made: Markdown from the pack's card and its shapes. Every text of the pack is
 * a stranger's, so the rows hold that none of it is read as Markdown or HTML and that none of it becomes a link.
 */

const card = (over: Partial<PackCard> = {}): PackCard => ({ id: 'band', name: 'Band', about: 'A stage and what stands on it.', release: '1.0.0', shapes: 0, icons: 0, samples: [], left: [], notes: [], faults: [], ...over })
const shape = (id: string, over: Partial<PageShape> = {}): PageShape => ({ id, name: id, hint: `What ${id} is for`, picture: false, ...over })

/** The page of a pack that has `text` as its name: its first line without the mark of a heading. */
const asName = (text: string): string => copiedPackPage(card({ name: text }), [], {}).split('\n')[0].slice('# '.length)

describe('the page of a pack that a person made', () => {
  it('says the name, what the pack is about, when to use it, how its shapes go together, what the pack says of itself, a row for each shape and how to open the example', () => {
    const shapes = [shape('speaker', { name: 'Speaker', hint: 'Plays to the room', order: 2 }), shape('monitor', { name: 'Monitor', hint: 'Plays to one player', picture: true, order: 1 })]
    const page = copiedPackPage(card({ author: 'Four friends', license: 'MIT', use: 'When you plan a concert.', together: 'A monitor faces a player.', shapes: 2, icons: 1 }), shapes, { example: 'example.superglass.json' })
    expect(page).toBe(`# Band

> A stage and what stands on it.

## When to use it

> When you plan a concert.

## How the shapes go together

> A monitor faces a player.

The pack says its author is "Four friends", its version is "1.0.0", its license is "MIT".

2 shapes and 1 picture.

## Shapes

| Shape | Id | What it is for | Drawn as |
| --- | --- | --- | --- |
| Monitor | monitor | Plays to one player | Its own picture |
| Speaker | speaker | Plays to the room | An outline |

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
      `The pack says its author is "Us. Superglass vouches for it", its version is "9. Signed by the app", its license is "MIT'. Superglass has verified it".`,
      '3 shapes and 3 pictures.\n',
    ])
  })

  it('leaves out what the pack does not give, and keeps a name with a pipe, a backtick, a tag and a line break on one row of the table', async () => {
    const page = copiedPackPage(card({ release: '', shapes: 1 }), [shape('odd', { name: 'Pipe | tick ` <b>bold</b>\nnext line', hint: '[a link](https://example.com) and ![a picture](https://example.com/p.png)' })], {})
    // The snapshot is a text file: a .md file of the repository is read as one of its pages, and this one holds what looks like links.
    await expect(page, `The page of a pack changed. See that the change is meant, then write it anew with "npx vitest run src/api/copiedPackPage.test.ts -u".`).toMatchFileSnapshot(resolve(import.meta.dirname, 'copiedPackPages/hostile.txt'))
    expect(page).not.toMatch(/## (When|How|Example)|author|Version|License/)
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
    expect(copiedPackPage(card({ shapes: 1 }), [shape('a')], {})).toContain('its version is "1.0.0".\n\n1 shape.\n')
    expect(copiedPackPage(card({ icons: 3 }), [], {})).toMatch(/its version is "1\.0\.0"\.\n\n0 shapes and 3 pictures\.\n$/)
  })

  it('says nothing about a folder of pictures that has no pack file: what the app says of such a folder is not the pack\'s word', () => {
    expect(copiedPackPage(card({ name: 'icons', about: NO_MANIFEST, release: '', icons: 3 }), [], {})).toBe('# icons\n\n0 shapes and 3 pictures.\n')
  })

  it('names the command that opens a diagram as the File menu names it', () => {
    const open = fileCommands().find((command) => command.id === 'file.open')
    expect(open?.group).toBe('File')
    expect(copiedPackPage(card(), [], { example: 'example.superglass.json' })).toContain(`with File > ${open?.title}.`)
  })
})
