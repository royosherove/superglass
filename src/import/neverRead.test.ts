import { describe, expect, it } from 'vitest'
import { TELL_BYTES } from '../drop/tell'
import { NAME } from '../name.mjs'
import { partUnder, read, tableRowsOf } from '../testing/pages'
import { endsNeverRead, isNeverRead, NEVER_READ } from './neverRead'
import type { NeverRead } from './neverRead'
import { BLANKS } from './testing/unread'

describe('the list of the files that are told and never read', () => {
  it('holds five rows, each told by one thing alone: a Visio drawing by its bytes, an old Visio file by its bytes or its first element, a Lucid file by its bytes or its name', () => {
    const tells = (row: NeverRead): string[] => (['bytes', 'head', 'name'] as const).filter((by) => row[by] !== undefined)
    expect(NEVER_READ.map((row) => [row.word, tells(row), row.endings])).toEqual([
      ['visioDrawing', ['bytes'], ['.vsdx', '.vsdm', '.vstx', '.vstm']],
      ['visioOld', ['bytes'], ['.vsd', '.vst', '.vss']],
      ['visioOldXml', ['head'], ['.vdx']],
      ['lucidImport', ['bytes'], ['.lucid']],
      ['lucidBackup', ['name'], ['.laf']],
    ])
    expect(NEVER_READ.map((row) => isNeverRead(row.word))).toEqual([true, true, true, true, true])
    for (const word of ['drawio', 'unknown', 'visio', 'constructor', '__proto__']) expect(isNeverRead(word)).toBe(false)
  })

  it('says of each row what the file is and that it is not opened, and the way that works of a Visio drawing and of both files of Lucid', () => {
    const oldVisio = `is in Visio's old file format, which ${NAME.display} does not open`
    expect(NEVER_READ.map((row) => row.why)).toEqual([`is a Visio drawing, which ${NAME.display} does not open`, oldVisio, oldVisio, `is a Lucid import file, which ${NAME.display} does not open`, `is a Lucid backup, which ${NAME.display} does not open`])
    const byPaste = 'copy the diagram in Lucidchart, paste it into draw.io, save it there as a .drawio file and open that'
    expect(NEVER_READ.map((row: NeverRead) => row.advice)).toEqual([`draw.io opens .vsdx files, and a .drawio file saved there opens in ${NAME.display}`, undefined, undefined, byPaste, byPaste])
  })

  it('answers no where a row is handed nothing: no byte, no letter, no name', () => {
    const none = new Uint8Array(0)
    expect(NEVER_READ.map((row: NeverRead) => [row.bytes?.(none, ''), row.head?.(''), row.name?.('')].some((yes) => yes === true))).toEqual([false, false, false, false, false])
  })

  it('knows the words of the rows that it is handed, and no word that every object answers to', () => {
    const rows: NeverRead[] = [{ word: 'oldPack', name: (lowerName) => lowerName.endsWith('.old'), endings: ['.old'], why: 'is a file that is not read' }]
    expect(['oldPack', 'drawio', 'constructor', 'toString'].map((word) => isNeverRead(word, rows))).toEqual([true, false, false, false])
  })
})

describe('whether a name ends as a file that is told and never read ends', () => {
  it.each(BLANKS)('a name that ends in an ending and $point ends so, as a path that ends so is taken at a door', ({ mark }) => {
    for (const ending of NEVER_READ.flatMap((row) => [...row.endings])) expect(endsNeverRead(`plan${ending}${mark}`)).toBe(true)
    expect(endsNeverRead(`plan.mmd${mark}`)).toBe(false)
  })

  it('a name with a letter or a dot after the ending does not end so', () => {
    for (const name of ['plan.vssx', 'plan.vsdx.zip', 'vsdx', 'plan.vsd.', 'plan.vsd.mmd', 'plan.vsd x']) expect(endsNeverRead(name)).toBe(false)
  })
})

describe('docs/import.md, of the files that do not open', () => {
  const part = partUnder(read('docs/import.md'), 'Files that do not open')

  it('names in its table every ending of the list, in the order of the list, and no other', () => {
    const endings = tableRowsOf(part).flatMap(([, cell]) => cell.split(', ').map((ending) => ending.replaceAll('`', '')))
    expect(endings).toEqual(NEVER_READ.flatMap((row) => [...row.endings]))
  })

  it('says what each door does with such a file, and that a link counts by both of its names', () => {
    const words = part.replace(/\s+/g, ' ')
    expect(words).toContain(`looks only at the first ${TELL_BYTES.toLocaleString('en-US')} bytes`)
    expect(words).toContain('If you drop such a file on the drawing, it is kept as a file. "Open diagram", the command line and an agent\'s tool make no diagram.')
    expect(words).toContain('its own name or the name of the file it leads to')
  })

  it('says the way that works for a Visio drawing', () => {
    expect(part.replace(/\s+/g, ' ')).toContain(`draw.io opens \`.vsdx\` files, and a \`.drawio\` file saved there opens in ${NAME.display}`)
  })

  it('says the way that works for a Lucid import file and a Lucid backup', () => {
    expect(part.replace(/\s+/g, ' ')).toContain('For a Lucid import file or a Lucid backup it tells you this way: copy the diagram in Lucidchart, paste it into draw.io, save it there as a `.drawio` file and open that.')
  })
})
