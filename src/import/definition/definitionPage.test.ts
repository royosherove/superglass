import { describe, expect, it } from 'vitest'
import { READ_BOUNDS } from '../../definition/definitionText'
import { onOneLine, partUnder, read, tableRowsOf } from '../../testing/pages'
import { SAVE_TITLE } from '../../ui/definition/saveWords'
import { IMPORT_LIMITS } from '../limits'
import { DEFINITION_BOUNDS, ENDING } from './definitionBounds'
import { definition } from './format'

/* What the pages say of a definition file, held against the bounds of its reader and the row. */

const megabytes = (bytes: number): string => `${bytes / IMPORT_LIMITS.megabyte} MB`
const counted = (figure: number): string => figure.toLocaleString('en-US')
const figuresIn = (words: string): string[] => words.match(/\b[0-9][0-9,]*\b/g) ?? []

const page = read('docs/import.md')
const listed = partUnder(page, 'Formats that open')
const security = partUnder(read('SECURITY.md'), 'What Superglass reads from a file of another diagram tool')
/** The row of a table that begins with the name of the format: its other cells. */
const rowOf = (text: string): string[] => (tableRowsOf(text).find(([name]) => name === definition.name) ?? []).slice(1)
/** The section of the format on the page of the formats, on one line. */
const section = onOneLine(listed.split(`\n### ${definition.name}\n`)[1]?.split('\n### ')[0] ?? '')
const shapes = counted(READ_BOUNDS.shapes)

describe('what docs/import.md says of a definition file', () => {
  it('says before its first heading that such a file is the own file of Superglass, by the title of the command that saves it', () => {
    expect(onOneLine(page.split('\n## ')[0])).toContain(`A factory definition file is Superglass's own file, saved by the command "${SAVE_TITLE}".`)
  })

  it('names its endings, that its shapes stand as in the file, and the most that opens, as the row and the reader hold them', () => {
    expect(rowOf(listed)).toEqual([`\`${ENDING}\`, \`.yaml\``, 'As in the file', `${megabytes(DEFINITION_BOUNDS.fileBytes)}, with ${shapes} shapes and ${counted(READ_BOUNDS.connectors)} connectors`])
    expect([READ_BOUNDS.shapes, READ_BOUNDS.connectors]).toEqual([IMPORT_LIMITS.ofEach, IMPORT_LIMITS.ofEach])
  })

  it('stands last, and says how to try it from end to end by the four ways, that a drop opens it alone and with other diagrams, and that Alt keeps it as a file', () => {
    expect(listed.split('\n### ').at(-1)?.startsWith(`${definition.name}\n`)).toBe(true)
    expect(section).toContain(`To try it, open a drawing of a factory and run "${SAVE_TITLE}".`)
    expect(section).toContain('choose it in "Open diagram", drop it on the drawing by itself, run `superglass new --from` with it, or let your agent call `create_diagram` with `fromFile`.')
    expect(section).toContain(`An agent's tool takes a file whose name ends in \`${ENDING}\`.`)
    expect(section).toContain('A file that you drop together with pictures or other files is kept as a file; together with diagrams it opens too. A file that you drop while you hold Alt is kept as a file.')
    expect(section.match(/`\.[a-z.]+`/g)).toEqual([`\`${ENDING}\``, `\`${ENDING}\``])
  })

  it('says what comes back when the drawing is saved again, what a file that was changed by hand is held to, and where the bound of the shapes stands', () => {
    expect(section).toContain('Saving the opened drawing again writes the file as it was, where Superglass wrote the file and nothing was left out.')
    expect(section).toContain('If the file had no `name` line, the drawing is named after the file, and the file saved again gains that line.')
    expect(section).toContain('The constraints, the preferences and the values of the scopes of a file open as facts of the card, and what a slot states differently for one of those values opens as a fact of that slot.')
    expect(section).toContain('Each standing check opens as a shape of its own on a layer named Standing checks, below the others. A file saved again holds them.')
    expect(section).toContain('A part that could not be drawn is counted in the message after opening.')
    expect(section).toContain('blanks and no tabs before a line, two blanks for each level, each key once in its place, each text on one line, and no anchor, alias or tag of YAML.')
    expect(section).toContain('A file that breaks one of these is not opened, and the message names what is wrong and the line where it stands.')
    // The sections of the page name no figure: the bound stands in the table.
    expect(section).toContain('The table above says how many shapes open at the most, counting the card, the slots and the forms: a larger drawing saves a file that does not open again.')
    expect(figuresIn(section)).toEqual([])
  })
})

describe('what SECURITY.md says of a definition file', () => {
  const [said = ''] = rowOf(security)

  it('stands last in the table, and names every bound of the file as the row and the reader hold it', () => {
    expect(tableRowsOf(security).at(-1)?.[0]).toBe(definition.name)
    expect(said).toContain(
      `A file of up to ${megabytes(DEFINITION_BOUNDS.fileBytes)} is read as text, line by line: up to ${counted(READ_BOUNDS.letters)} letters, ${counted(READ_BOUNDS.lines)} lines, ${counted(READ_BOUNDS.entries)} entries in one place and ${counted(READ_BOUNDS.levels)} levels inside one another.`,
    )
    expect(said).toContain(`Up to ${shapes} shapes and ${counted(READ_BOUNDS.connectors)} connectors open; a file with more slots and forms, or with more connectors, is not opened, and a standing check that finds no room is left out and counted.`)
    expect(said).toContain(
      `A shape keeps a label of up to ${counted(READ_BOUNDS.label)} letters and up to ${counted(READ_BOUNDS.facts)} facts, each with a name of up to ${counted(READ_BOUNDS.factName)} letters and a text of up to ${counted(READ_BOUNDS.factValue)}.`,
    )
    expect(figuresIn(said)).toEqual(['6', '2,000,000', '50,000', '10,000', '16', '1,000', '1,000', '10,000', '24', '40', '200'])
  })

  it('says that nothing of the file is run or opened, and what the command line and the tool of an agent take', () => {
    expect(said).toContain('An anchor, an alias or a tag of YAML is refused, nothing in the file is run, and no file or address that it names is opened.')
    expect(said).toContain(`The command line reads a file under any name whose first line says that it is a definition; an agent's tool takes only a path that ends in \`${ENDING}\`.`)
  })

  it('says before the table that such a file is the own file of Superglass and is held to the same', () => {
    expect(onOneLine(security.split('\n- ')[0])).toContain("A factory definition file is Superglass's own file; one that comes from somebody else is held to the same.")
  })
})
