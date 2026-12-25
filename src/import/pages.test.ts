import { describe, expect, it } from 'vitest'
import { fileCommands } from '../commands/defs/file'
import { formatChord, keyWord } from '../commands/registry'
import { anchorOf, bulletsOf, deadLinksOf, onOneLine, partUnder, read, tableRowsOf } from '../testing/pages'
import type { ImportFormat } from './format'
import { FORMATS } from './formats'
import { IMPORT_LIMITS } from './limits'

/** The page that lists every format that opens, from the root of the repository. */
const PAGE = 'docs/import.md'
/** The heading of that page under which the table and a section of each format stand. */
const LISTED = 'Formats that open'
/** The heading of SECURITY.md's part on such files. */
const SECURITY = 'What Superglass reads from a file of another diagram tool'

const ROWS: readonly ImportFormat[] = FORMATS

/** The row of every format that has a folder, also of one that is no row of the list yet. */
const FOUND = import.meta.glob<Record<string, ImportFormat>>('./*/format.ts', { eager: true })
/** The names of the formats that have a folder and do not open yet: no page may name one. */
const NOT_YET = Object.values(FOUND)
  .flatMap((file) => Object.values(file))
  .map((row) => row.name)
  .filter((name) => !ROWS.some((row) => row.name === name))

/** Whether a text names a format: its name as a word of its own, in the letters of the list. */
const names = (text: string, name: string): boolean =>
  new RegExp(`(?<![A-Za-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`).test(text)

const counted = (figure: number): string => figure.toLocaleString('en-US')
const figuresIn = (words: string): string[] => words.match(/\b[0-9][0-9,]*\b/g) ?? []

/** The layout of an opened file, as a cell of the table says it: the file says where its shapes stand, it says no places, or some of its files say them. */
const LAYOUTS = ['As in the file', 'Laid out by Superglass', 'As in the file, or laid out by Superglass']

/** The command that opens a diagram from a file, as the app declares it. */
const open = fileCommands().find((command) => command.id === 'file.open')
const keys = open?.keys?.[0] ?? ''

const page = read(PAGE)
const listed = partUnder(page, LISTED)
const security = partUnder(read('SECURITY.md'), SECURITY)
/** The one bullet of the README that says which files of other diagram tools open. */
const bullets = bulletsOf(read('README.md')).filter((bullet) => bullet.includes(`(${PAGE})`))

describe('docs/import.md, the page of the files of other diagram tools', () => {
  it('names the two ways of the app as the app names them, and each of its links leads to a file and a heading', () => {
    const said = onOneLine(page)
    expect(said).toContain(`- **${open?.group} menu**: choose "${open?.title}", or press ${formatChord(keys, 'other')} (${keys.replace('Mod', keyWord('Mod', 'mac'))} on a Mac), and pick the file.`)
    expect(said).toContain('- **Drop**: drop the file on the drawing.')
    expect(deadLinksOf(PAGE)).toEqual([])
    expect(page).toContain(`(../SECURITY.md#${anchorOf(SECURITY)})`)
  })

  it('has a row of its table for each format of the list, in the order of the list, and for nothing else', () => {
    expect(tableRowsOf(listed).map(([name]) => name)).toEqual(ROWS.map((row) => row.name))
  })

  it.each(ROWS)('says of $name the endings of the list, one of the two layouts, and the bound of its file as the list holds it', (row) => {
    const [, endings, layout, most] = tableRowsOf(listed).find(([name]) => name === row.name) ?? []
    expect(endings).toBe([...row.endings, ...(row.alsoOffered ?? [])].map((ending) => `\`${ending}\``).join(', '))
    expect(LAYOUTS).toContain(layout)
    const megabytes = String(row.fileBytes / IMPORT_LIMITS.megabyte)
    expect(most.startsWith(`${megabytes} MB`)).toBe(true)
    const shared = [IMPORT_LIMITS.ofEach, IMPORT_LIMITS.laidOfEach].map(counted)
    expect(figuresIn(most).filter((figure) => figure !== megabytes && !shared.includes(figure))).toEqual([])
  })

  it('has a section for each format of the list, under its name, in the order of the list, and no other', () => {
    expect((listed.match(/^### .*$/gm) ?? []).map((heading) => heading.slice(4))).toEqual(ROWS.map((row) => row.name))
  })

  it('goes with a release, and the list of the pages names it', () => {
    expect((JSON.parse(read('package.json')) as { files: string[] }).files).toContain(PAGE)
    expect(read('docs/README.md')).toContain('| [import.md](import.md) |')
  })
})

describe('what SECURITY.md says of a file of another diagram tool', () => {
  it.each([
    "The app reads the file in your browser. A command or an agent's tool reads it on the computer where it runs. The file is sent nowhere.",
    'Nothing in the file is run, and no link or address in it is opened.',
    'The file is never changed. What opens is a new diagram.',
    "An agent's tool reports how many shapes and connectors were made, how many steps a story has that came with the file, what was left out and the name of the file. Its report holds no text from inside the file.",
    "An agent's tool takes only a file whose name ends as one of these formats, and follows no link to a file that ends otherwise. The diagram that it makes holds the file's words as labels, what a factory definition file says of its head, of a slot and of a standing check as the facts of their shapes, and the messages of a sequence diagram as the captions of its story, with the notes and the heads of the blocks of a Mermaid or PlantUML file and the dividers of a PlantUML file, so an agent that may use the tool can read such files on this computer.",
  ])('says what holds for every format: "%s"', (said) => {
    expect(onOneLine(security)).toContain(`- ${said}`)
  })

  it('has a row for each format of the list, in the order of the list, and for nothing else', () => {
    expect(tableRowsOf(security).map(([name]) => name)).toEqual(ROWS.map((row) => row.name))
  })

  it('sends draw.io to the part of its own, which stands on the page', () => {
    const [, said] = tableRowsOf(security).find(([name]) => name === 'draw.io') ?? []
    const own = 'What Superglass reads from a draw.io file'
    expect(said).toBe(`[${own}](#${anchorOf(own)})`)
    expect(partUnder(read('SECURITY.md'), own)).not.toBe('')
  })

  it('names no figure outside its table: a figure of a format stands in the row of the format', () => {
    expect(figuresIn(security.replace(/^\|.*\|$/gm, ''))).toEqual([])
  })
})

describe('the formats that the pages name', () => {
  it('finds every format that has a folder, also one that is no row yet, so that the next row means something', () => {
    expect(Object.keys(FOUND).length).toBeGreaterThanOrEqual(ROWS.length)
    expect(NOT_YET.length).toBe(Object.keys(FOUND).length - ROWS.length)
    expect(names('a D2 file', 'D2')).toBe(true)
    expect(names('a .d2 file of DOTS', 'DOT')).toBe(false)
  })

  it.each([
    [PAGE, page],
    ['the part of SECURITY.md', security],
    ['the bullet of README.md', bullets.join('\n')],
  ])('%s names no format that does not open yet', (_where, text) => {
    expect(NOT_YET.filter((name) => names(text, name))).toEqual([])
  })

  it('README.md says in one bullet of its features that the page lists every format that opens, and names draw.io alone or every format of the list', () => {
    expect(bullets).toHaveLength(1)
    const readme = read('README.md')
    expect(readme.slice(readme.indexOf('\n## Features\n')).split('\n## ')[1]).toContain(bullets[0])
    const bullet = onOneLine(bullets[0])
    expect(bullet).toContain(`[Every format that opens](${PAGE}).`)
    const named = ROWS.filter((row) => names(bullet, row.name)).map((row) => row.name)
    expect([['draw.io'], ROWS.map((row) => row.name)]).toContainEqual(named)
  })
})
