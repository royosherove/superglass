import { describe, expect, it } from 'vitest'
import { onOneLine, partUnder, read, tableRowsOf } from '../../testing/pages'
import { IMPORT_LIMITS } from '../limits'
import { d2 } from './format'
import { D2_LIMITS } from './limits'

const counted = (figure: number): string => figure.toLocaleString('en-US')
const figuresIn = (words: string): string[] => words.match(/\b[0-9][0-9,]*\b/g) ?? []

const megabytes = String(D2_LIMITS.fileBytes / IMPORT_LIMITS.megabyte)
const opened = counted(IMPORT_LIMITS.laidOfEach)
const named = counted(D2_LIMITS.named)
const touched = counted(D2_LIMITS.touched)

const listed = partUnder(read('docs/import.md'), 'Formats that open')
const security = partUnder(read('SECURITY.md'), 'What Superglass reads from a file of another diagram tool')
const rowOf = (part: string): string[] => tableRowsOf(part).find(([name]) => name === d2.name) ?? []
/** The section of D2 on the page of formats, on one line. */
const section = onOneLine(listed.split(`\n### ${d2.name}\n`)[1]?.split('\n### ')[0] ?? '')

describe('what the pages say of a D2 file, against the bounds of its reader', () => {
  it('docs/import.md says in the row of D2 that Superglass lays the file out, and the most that opens', () => {
    const [, , layout, most] = rowOf(listed)
    expect(layout).toBe('Laid out by Superglass')
    expect(most).toBe(`${megabytes} MB, with ${opened} shapes and ${opened} connectors`)
  })

  it('the section of D2 says that the ending of its name tells such a file and what a table opens as, and names no figure', () => {
    for (const ending of d2.endings) expect(section).toContain(`A file is D2 when its name ends in \`${ending}\``)
    expect(section).toContain('so text from a pipe is not read as D2.')
    expect(section).toContain('any text file named `.d2` is read as D2, and its lines can become the labels of shapes.')
    expect(section).toContain('A file with a zero byte in its first kilobyte is not text, and is not read as D2.')
    expect(section).toContain('Superglass lays the diagram out')
    expect(section).toContain('A table or a class opens as one box, with its rows or its fields and methods as lines under its name')
    expect(section).toContain('the rows of a long table past its first lines')
    expect(figuresIn(section)).toEqual([])
  })

  it('SECURITY.md says in the row of D2 the bounds of the reader, that no import is opened and no picture fetched, and no other figure', () => {
    const [, said = ''] = rowOf(security)
    expect(said).toContain(`Text of up to ${megabytes} MB.`)
    expect(said).toContain('A file that it imports is never opened, and an icon or a picture that it names is never fetched.')
    expect(said).toContain(`At most ${named} keys and ${named} connections are read`)
    expect(said).toContain(`at most ${opened} shapes and ${opened} connectors open`)
    expect(said).toContain(`Neither is a file whose maps set something on its connections more than ${touched} times.`)
    expect(said).toContain('A file is taken for D2 by the ending of its name alone: any text named `.d2` is read, and its lines can become labels.')
    expect(said).toContain('A file with a zero byte in its first kilobyte is not read as D2.')
    expect(figuresIn(said).filter((figure) => ![megabytes, named, opened, touched].includes(figure))).toEqual([])
  })
})
