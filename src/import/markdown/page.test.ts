import { describe, expect, it } from 'vitest'
import { onOneLine, partUnder, read, tableRowsOf } from '../../testing/pages'
import type { ImportFormat } from '../format'
import { FORMATS } from '../formats'
import { IMPORT_LIMITS } from '../limits'
import { markdown } from './format'
import { MARKDOWN_LIMITS } from './limits'

const counted = (figure: number): string => figure.toLocaleString('en-US')
const megabytes = `${MARKDOWN_LIMITS.fileBytes / IMPORT_LIMITS.megabyte} MB`
const ofEach = counted(IMPORT_LIMITS.laidOfEach)
const figuresIn = (words: string): string[] => words.match(/\b[0-9][0-9,]*\b/g) ?? []

/** The tags of a fenced block that the formats of the list name, as a page lists them. */
const TAGS = (FORMATS as readonly ImportFormat[]).flatMap((row) => row.fences ?? []).map((tag) => `\`${tag}\``)
const tagsSaid = `${TAGS.slice(0, -1).join(', ')} or ${TAGS.at(-1)}`

/** The cells of Markdown's row of the first table of a text. */
const rowOf = (text: string): string[] => tableRowsOf(text).find(([name]) => name === markdown.name) ?? []

const listed = partUnder(read('docs/import.md'), 'Formats that open')
/** Markdown's own section of the page: from its heading to the next heading of a format, or to the end. */
const section = onOneLine(listed.slice(listed.indexOf(`\n### ${markdown.name}\n`)).split('\n### ')[1] ?? '')

describe('what the pages say of a Markdown file', () => {
  it('docs/import.md says in its table the two endings, that the app lays the diagram out, and the bounds as the limits hold them', () => {
    const [, endings, layout, most] = rowOf(listed)
    expect(endings).toBe('`.md`, `.markdown`')
    expect(layout).toBe('Laid out by Superglass')
    expect(most).toBe(`${megabytes}, with ${ofEach} shapes and ${ofEach} connectors`)
  })

  it('docs/import.md says in its section every tag that the list names, which block opens, the two ways, what stays a kept file, and no figure', () => {
    expect(section).toContain(`A Markdown file opens when one of its fenced code blocks holds a diagram: a block tagged ${tagsSaid}.`)
    expect(section).toContain('Superglass tries the first eight such blocks in their order. The first of them that opens becomes the diagram')
    expect(MARKDOWN_LIMITS.blocksTried).toBe(8)
    expect(section).toContain('Choose the file in "Open diagram", or drop it on the drawing by itself.')
    expect(section).toContain('A Markdown file that you drop with no diagram that opens, or one that you drop together with pictures or other files, is kept as a file. Together with diagrams it opens too, if it holds one.')
    expect(section).toContain('If you choose a file with no diagram that opens in "Open diagram", nothing is opened.')
    expect(section).toContain("The command line and an agent's tool do not look for fenced blocks.")
    expect(section).toContain("The agent's tool takes no path that ends so.")
    expect(figuresIn(section.replaceAll('`d2`', ''))).toEqual([])
  })

  it('SECURITY.md says the bound of the file, how many blocks are counted and tried, and that a block is read within the limits of its own format', () => {
    const [, said] = rowOf(partUnder(read('SECURITY.md'), 'What Superglass reads from a file of another diagram tool'))
    expect(said).toContain(`A file of ${megabytes} at the most is searched for fenced code blocks`)
    expect(said).toContain(`Up to ${counted(MARKDOWN_LIMITS.blocksCounted)} such blocks are counted, and the first ${MARKDOWN_LIMITS.blocksTried} are tried in their order until one opens.`)
    expect(said).toContain('A block is read as a file of its own format is, within the limits of that format.')
    expect(said).toContain("The command line and an agent's tool do not look for fenced blocks: the command line reads a file that ends in `.md` or `.markdown` only where its first bytes are a diagram of a format in this table, as that diagram, and the tool takes no path that ends so.")
    expect(figuresIn(said)).toEqual([megabytes.split(' ')[0], counted(MARKDOWN_LIMITS.blocksCounted), String(MARKDOWN_LIMITS.blocksTried)])
  })
})
