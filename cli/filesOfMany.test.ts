import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { LONGEST_FILE_NAME } from '../src/api/namesOfMany'
import { EXIT } from './errors'
import { fileNameOf, inFolderOf, isReadWhole, MOST_FILES, namesTaken, refuseTooMany } from './filesOfMany'
import { isReadAsInstructions } from './readAsInstructions'

/** What the files of one command over several diagrams are called. Marks that a reader does not see are made from their numbers. */

const mark = (number: number): string => String.fromCodePoint(number)
const RIGHT_TO_LEFT = mark(0x202e)
const NO_WIDTH = mark(0x200b)
const ESCAPE = mark(0x1b)

describe('the name of a file', () => {
  it.each([
    ['shop', null, 'shop.png'],
    ['Bike_shop-2', null, 'Bike_shop-2.png'],
    ['Bäckerei am Markt', null, 'Bäckerei am Markt.png'],
    ['shop', { id: 'g1', name: 'Inside the till' }, 'shop--g1-inside-the-till.png'],
    ['shop', { id: 'g2', name: 'קופה ראשית' }, 'shop--g2-קופה-ראשית.png'],
    ['shop', { id: 'g3', name: '…' }, 'shop--g3.png'],
    ['shop', { id: 'g4', name: `${'long '.repeat(30)}` }, `shop--g4-${'long-'.repeat(8).slice(0, 39)}.png`],
  ])('of %j and %j is %j', (drawing, inside, name) => {
    expect(fileNameOf(drawing, inside, 'png')).toBe(name)
  })

  it.each([
    ['../../etc/passwd'],
    ['..'],
    ['/opt/shop'],
    ['C:\\shop'],
    ['-rf'],
    ['.hidden'],
    ['shop '],
    ['shop.'],
    [`shop${RIGHT_TO_LEFT}gnp.exe`],
    [`shop${ESCAPE}[2J`],
    [`sh${NO_WIDTH}op`],
    ['a:b*c?d"e<f>g|h'],
    [`line${mark(10)}break`],
    ['é'.repeat(119)],
    [mark(0x20000).repeat(200)],
    [''],
  ])('keeps no path, no mark that nobody sees and no more than a disk takes of %j, as a drawing, as an id and as a name', (text) => {
    for (const name of [fileNameOf(text, null, 'png'), fileNameOf(text, { id: 'g1', name: text }, 'png'), fileNameOf('shop', { id: text, name: text }, 'png')]) {
      expect(path.basename(name), name).toBe(name)
      expect(isReadWhole(name), name).toBe(true)
      expect(name).not.toMatch(/^[.\s-]|[<>:"/\\|?*]|\.\./)
      expect(Buffer.byteLength(name)).toBeLessThanOrEqual(LONGEST_FILE_NAME)
      expect(path.dirname(inFolderOf('/srv/pics', name))).toBe('/srv/pics')
    }
  })

  it.each(['con', 'NUL', 'Com1', 'lpt9', 'aux.v2', `com${mark(0xb9)}`, 'CONIN$'])('is none that a system keeps for a device: %s', (id) => {
    expect(fileNameOf(id, null, 'png')).not.toMatch(/^(con|nul|aux|com.|lpt.|conin\$)(\.|$)/i)
  })

  it.each(['agents', 'CLAUDE', 'claude.local', 'skill'])('is none that agent programs read as their instructions: %s', (id) => {
    expect(isReadAsInstructions(fileNameOf(id, null, 'md'))).toBe(false)
    expect(fileNameOf(id, null, 'md')).toBe(`${id}-diagram.md`)
  })
})

describe('the names of one run', () => {
  it.each([
    ['shop.png', 'Shop.PNG'],
    ['caf\u00e9.png', 'cafe\u0301.png'],
    ['stra\u00dfe.png', 'STRASSE.png'],
  ])('%s and %s are one name', (one, other) => {
    const names = namesTaken()
    expect(names.take(one, 'the first')).toBeUndefined()
    expect(names.take(other, 'the second')).toBe('the first')
    expect(names.take('mill.png', 'the third')).toBeUndefined()
  })

  it('are 500 at the most', () => {
    expect(() => refuseTooMany(MOST_FILES)).not.toThrow()
    expect(() => refuseTooMany(1240)).toThrow(expect.objectContaining({ exit: EXIT.refused, message: 'That is 1240 files, and one run makes 500 at the most. Name fewer diagrams.' }))
  })
})
