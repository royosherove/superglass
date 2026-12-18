import { describe, expect, it } from 'vitest'
import { SHIPPED_SETS } from '../../art/shippedSets'
import { freehandSet } from '../../freehand/on'
import { onOneLine, partUnder, read, tableRowsOf } from '../../testing/pages'
import { IMPORT_LIMITS } from '../limits'
import { excalidraw } from './format'
import { CUTS, EXCALIDRAW_LIMITS } from './limits'

/** What the pages say of an Excalidraw file, held against the bounds of its reader. */

const counted = (figure: number): string => figure.toLocaleString('en-US')
const megabytes = (bytes: number): string => `${bytes / IMPORT_LIMITS.megabyte} MB`
const figuresIn = (words: string): string[] => words.match(/\b[0-9][0-9,]*\b/g) ?? []
const most = counted(IMPORT_LIMITS.ofEach)

/** The cells of the row of Excalidraw in the first table of a part of a page. */
const rowOf = (part: string): string[] => tableRowsOf(part).find(([name]) => name === excalidraw.name) ?? []

const listed = partUnder(read('docs/import.md'), 'Formats that open')
const section = onOneLine(listed.split(`\n### ${excalidraw.name}\n`)[1]?.split('\n### ')[0] ?? '')
const [, security = ''] = rowOf(partUnder(read('SECURITY.md'), 'What Superglass reads from a file of another diagram tool'))

describe('what the pages say of an Excalidraw file', () => {
  it('docs/import.md says the largest file and the most shapes and connectors that open, as the reader holds them', () => {
    expect(rowOf(listed).at(-1)).toBe(`${megabytes(EXCALIDRAW_LIMITS.fileBytes)}, with ${most} shapes and ${most} connectors`)
  })

  it('docs/import.md says in its section what opens and what is left out, and no figure', () => {
    expect(section).toContain('Lines, drawings by hand and arrows that end on no shape are left out')
    expect(figuresIn(section)).toEqual([])
  })

  it('docs/import.md says which drawing opens in the set whose lines are drawn by hand, by the name of that set, and that colours are not kept', () => {
    const byHand = SHIPPED_SETS.find((set) => set.id === freehandSet())?.name
    expect(section).toContain(`Where more than half of its shapes and arrows have rough lines, the drawing opens in the icon set ${byHand},`)
    expect(section).toContain('Colours are not kept')
  })

  it('SECURITY.md says every bound of the reader, and no other figure', () => {
    expect(security).toContain(`A file of up to ${megabytes(EXCALIDRAW_LIMITS.fileBytes)}.`)
    expect(security).toContain(`a line of more than ${EXCALIDRAW_LIMITS.points} points`)
    expect(security).toContain(`What is left may be ${megabytes(IMPORT_LIMITS.jsonParsedBytes)} and may hold ${most} shapes and ${most} connectors.`)
    expect(figuresIn(security)).toHaveLength(5)
  })

  it('SECURITY.md says that the pictures of a file are never unpacked, and the reader cuts them out before it parses the file', () => {
    expect(security).toContain('Pictures inside the file are never unpacked')
    expect(CUTS).toContainEqual({ key: 'files', depth: 1 })
  })
})
