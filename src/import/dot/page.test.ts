import { describe, expect, it } from 'vitest'
import { onOneLine, partUnder, read, tableRowsOf } from '../../testing/pages'
import { IMPORT_LIMITS } from '../limits'
import { dot } from './format'
import { DOT_LIMITS } from './limits'

/** What the pages say of a DOT file, held against the bounds of its reader. */

const counted = (figure: number): string => figure.toLocaleString('en-US')
const figuresIn = (words: string): string[] => words.match(/\b[0-9][0-9,]*\b/g) ?? []
const rowOf = (part: string): string[] => tableRowsOf(part).find(([name]) => name === dot.name) ?? []

const megabytes = String(DOT_LIMITS.fileBytes / IMPORT_LIMITS.megabyte)
const most = counted(IMPORT_LIMITS.laidOfEach)
const kept = counted(DOT_LIMITS.labelCharacters)
const readOfOne = counted(DOT_LIMITS.labelCharacters * DOT_LIMITS.labelRead)
const keptInAll = counted(IMPORT_LIMITS.labelCharactersInAll)
const listed = partUnder(read('docs/import.md'), 'Formats that open')

describe('what the pages say of a DOT file', () => {
  it('docs/import.md says in its table that a graph stands as in the file or is laid out by the app, and the bounds of a file as the reader holds them', () => {
    const [, , layout, largest] = rowOf(listed)
    expect(layout).toBe('As in the file, or laid out by Superglass')
    expect(largest).toBe(`${megabytes} MB, with ${most} shapes and zones and ${most} connectors`)
  })

  it('docs/import.md says in its section what a graph becomes, and names no figure there', () => {
    const section = onOneLine(listed.slice(listed.indexOf(`### ${dot.name}`)))
    for (const said of ['Each node is a shape', 'each cluster is a zone', 'one field or row to a line', 'Only the first graph of a file opens.', 'When every node says its place', 'the shapes stand where the file puts them', 'Superglass draws the connectors between them', 'A cluster is then a zone at its own box in the file', 'a cluster that has no box of its own is left out', 'A size that cannot be used (zero, a negative number, a word, a number that is too long to read) is left to Superglass', 'the shape gets its usual size, and the message after opening counts it', 'Superglass lays the file out itself, and the message after opening says that the places were left out, in four cases', 'a node lies very far from the rest', 'the box of a cluster lies very far from the rest', 'all nodes say the same place', 'a place is written too long to be read', 'In the first three, a file that is too wide to lay out opens at the places of the file', 'Any other graph Superglass lays out itself', 'with each cluster as a zone around its nodes']) expect(section).toContain(said)
    expect(figuresIn(section)).toEqual([])
  })

  it('SECURITY.md says every bound of the reader in its row, and no other figure', () => {
    const [, said] = rowOf(partUnder(read('SECURITY.md'), 'What Superglass reads from a file of another diagram tool'))
    expect(said).toContain(`A file over ${megabytes} MB is refused before it is read.`)
    expect(said).toContain(`more than ${most} nodes and clusters together, more than ${most} edges, or more than ${IMPORT_LIMITS.depth} groups inside one another`)
    expect(said).toContain(`A label is cut at ${kept} characters and only its first ${readOfOne} are read; the labels of one file are kept up to ${keptInAll} characters in all.`)
    expect(said).toContain('No picture, font or address that the file names is opened, and none is kept except as the plain words of a name or a label that spells one out.')
    expect([...new Set(figuresIn(said))]).toEqual([megabytes, most, String(IMPORT_LIMITS.depth), kept, readOfOne, keptInAll])
  })
})
