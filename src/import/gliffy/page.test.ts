import { describe, expect, it } from 'vitest'
import { onOneLine, partUnder, read, tableRowsOf } from '../../testing/pages'
import { IMPORT_LIMITS } from '../limits'
import { gliffy } from './format'
import { GLIFFY_LIMITS } from './limits'

/* What the pages say of a Gliffy file, held against the bounds of its reader. */

const megabytes = (bytes: number): string => `${bytes / IMPORT_LIMITS.megabyte} MB`
const counted = (figure: number): string => figure.toLocaleString('en-US')
const figuresIn = (words: string): string[] => words.match(/\b[0-9][0-9,]*\b/g) ?? []

const ofEach = counted(IMPORT_LIMITS.ofEach)
const listed = partUnder(read('docs/import.md'), 'Formats that open')
const security = partUnder(read('SECURITY.md'), 'What Superglass reads from a file of another diagram tool')
/** The row of a table that begins with the name of the format: its other cells. */
const rowOf = (text: string): string[] => (tableRowsOf(text).find(([name]) => name === gliffy.name) ?? []).slice(1)
/** The section of the format on the page of the formats, on one line. */
const section = onOneLine(listed.split(`\n### ${gliffy.name}\n`)[1]?.split('\n### ')[0] ?? '')

describe('what docs/import.md says of a Gliffy file', () => {
  it('names its ending, that its shapes stand as in the file, and the most that opens, as the reader holds them', () => {
    expect(rowOf(listed)).toEqual(['`.gliffy`', 'As in the file', `${megabytes(GLIFFY_LIMITS.fileBytes)}, with ${ofEach} shapes and ${ofEach} connectors`])
  })

  it('says in its section what opens, and of a file with no ending that it is dropped on the drawing', () => {
    expect(section).toContain('A Gliffy file opens with its shapes where they stood, on the layers of the file, with the connectors between them.')
    expect(section).toContain('A class or an entity becomes one box with its rows as lines of text.')
    expect(section).toContain('A box that holds other shapes becomes a zone.')
    expect(section).toContain('may have no file ending: drop it on the drawing.')
    expect(section).not.toMatch(/all files/i)
  })

  it('says that the tool of an agent takes the ending of the format, and names no figure and no other ending', () => {
    expect(section).toContain(`An agent's tool takes a file whose name ends in \`${gliffy.endings[0]}\`.`)
    expect(section.match(/`\.[a-z]+`/g)).toEqual(gliffy.endings.map((ending) => `\`${ending}\``))
    expect(figuresIn(section)).toEqual([])
  })
})

describe('what SECURITY.md says of a Gliffy file', () => {
  const [said = ''] = rowOf(security)

  it('names the bound of a file, of its shapes and connectors and of what is read of it, each as the reader holds it', () => {
    expect(said).toContain(`A file of up to ${megabytes(GLIFFY_LIMITS.fileBytes)} with up to ${ofEach} shapes and ${ofEach} connectors.`)
    expect(said).toContain(`up to ${megabytes(IMPORT_LIMITS.jsonParsedBytes)} of the rest is read.`)
    expect(figuresIn(said)).toEqual(['32', ofEach, ofEach, '8'])
  })

  it('says that the part of the file that carries its pictures and drawings is never parsed and that no address is opened or kept', () => {
    expect(said).toContain('The part of the file that carries its pictures and drawings is skipped and never parsed')
    expect(said).toContain('The address of a picture or of a link is not opened and not kept.')
  })
})
