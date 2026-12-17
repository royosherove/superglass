import { describe, expect, it } from 'vitest'
import { box, drawn } from '../drawio/testing/file'
import type { Lists } from '../drop/tell'
import { endsAsListed, endsSaid, roadOf } from './door'
import { drawio } from './drawio/format'
import { chart, chartOf, oldChart } from './testing/chart'

/**
 * What the two doors that are handed a path hold whatever a row of the lists says: which endings open a path,
 * which names tell a format, and who reads a file whose first bytes tell nothing.
 */

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
const road = (text: string, name: string, lists: Lists) => roadOf(bytesOf(text), bytesOf(text).length, name, lists)
const OWN: Lists = { formats: [drawio, chart], neverRead: [oldChart] }

/** Lists whose rows hold, beside their own endings, endings that any text of a machine has, an empty one and ones with no dot before them. */
const WIDE: Lists = {
  formats: [drawio, { ...chart, endings: ['.chart', '.txt', '.md', '.JSON', '', '.', 'up', 'like'] }],
  neverRead: [{ ...oldChart, endings: ['.cht', '.xml', '.env', ''] }],
}

describe('the endings that open a path at a door', () => {
  it('are the rows\' own: a general ending of text, an empty one and one with no dot before it open nothing, whatever a row holds', () => {
    for (const taken of ['plan.chart', 'plan.cht', 'plan.drawio', 'PLAN.CHART']) expect(endsAsListed(taken, WIDE), taken).toBe(true)
    for (const refused of ['notes.txt', 'NOTES.TXT', 'readme.md', 'config.json', 'settings.xml', '.env', 'prod.env', 'id_made_up', '.envlike', 'plan.', 'plan', '.chart']) {
      expect(endsAsListed(refused, WIDE), refused).toBe(false)
    }
  })

  it('open a path only where the name of the file is longer than the ending, in whichever folder the file stands', () => {
    for (const refused of ['/srv/plans/.chart', 'plans\\.drawio', 'c:.cht', '/srv/plans/.DRAWIO ', 'plan.chart/', 'plan.chart/.']) expect(endsAsListed(refused, WIDE), refused).toBe(false)
    for (const taken of ['/srv/.plans/a.chart', 'plans\\a.drawio', '.a.cht']) expect(endsAsListed(taken, WIDE), taken).toBe(true)
  })

  it('are said without the others: the sentence of the ending names only what opens a path', () => {
    expect(endsSaid(WIDE)).toBe('.drawio, .dio, .chart or .cht')
  })
})

describe('the name of a file at a door', () => {
  const byText: Lists = { formats: [drawio, { ...chart, endings: ['.txt'] }], neverRead: [] }

  it('tells no format where it ends as any text does: the head alone speaks', () => {
    expect(road('some words', 'notes.txt', byText)).toEqual({ to: 'nowhere', named: undefined })
    expect(road(chartOf('box A'), 'notes.txt', byText)).toEqual({ to: 'reader', format: byText.formats[1] })
  })

  it('tells no row by an ending that is not the row\'s own: a row with an empty ending is told by no name', () => {
    const byAnyName: Lists = { formats: [drawio, { ...chart, endings: ['', '.chart'] }, { ...chart, word: 'second', endings: ['.second'], toldAlso: ['', '.txt'] }], neverRead: [] }
    for (const name of ['notes', 'notes.txt', 'id_made_up', 'plan.', '']) expect(road('some words', name, byAnyName), name).toEqual({ to: 'nowhere', named: undefined })
    expect(road('some words', 'plan.chart', byAnyName)).toEqual({ to: 'reader', format: byAnyName.formats[1] })
    expect(road('some words', 'plan.second', byAnyName)).toEqual({ to: 'reader', format: byAnyName.formats[2] })
  })

  it('finds no row to name in a refusal by an ending that is not the row\'s own', () => {
    const empty: Lists = { formats: [{ ...chart, endings: [''], nameTells: false }], neverRead: [] }
    expect(road('some words', 'notes', empty)).toEqual({ to: 'nowhere', named: undefined })
  })
})

describe('a file whose first bytes tell nothing', () => {
  const ONE = drawn(box('a', 'Alpha', 0, 0))
  /** Five draw.io files whose first element begins after the bytes that the teller is handed. */
  const LONG_HEADS: ReadonlyArray<[string, string]> = [
    ['a comment of 1,100 letters', `<!--${'c'.repeat(1100)}-->${ONE}`],
    ['2,000 blanks', `${' '.repeat(2000)}${ONE}`],
    ['a declaration and a comment of 1,500 letters', `<?xml version="1.0" encoding="UTF-8"?><!--${'c'.repeat(1500)}-->${ONE}`],
    ['a byte order mark and 1,030 line feeds', `${String.fromCodePoint(0xfeff)}${'\n'.repeat(1030)}${ONE}`],
    ['a processing instruction of 1,100 letters', `<?note ${'p'.repeat(1100)}?>${ONE}`],
  ]

  it.each(LONG_HEADS)('goes to the reader of the one row whose ending its name has: %s before the first element of a draw.io file', (_, text) => {
    expect(road(text, 'plan.drawio', OWN)).toEqual({ to: 'reader', format: drawio })
    expect(road(text, 'PLAN.DIO', OWN)).toEqual({ to: 'reader', format: drawio })
  })

  it('goes to that reader also where it is no file of the format: the reader says that it is none', () => {
    expect(road('some words', 'plan.drawio', OWN)).toEqual({ to: 'reader', format: drawio })
  })

  it('goes nowhere under a name that no row ends as, under a name that two rows end as, and where the bytes tell another kind of file', () => {
    expect(road('some words', 'plan.other', OWN)).toEqual({ to: 'nowhere', named: undefined })
    const twice: Lists = { formats: [drawio, { ...chart, endings: ['.drawio'], nameTells: false }], neverRead: [] }
    expect(road('some words', 'plan.drawio', twice)).toEqual({ to: 'nowhere', named: drawio })
    expect(road('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'plan.drawio', OWN)).toEqual({ to: 'nowhere', named: drawio })
    expect(roadOf(new Uint8Array(0), 0, 'plan.drawio', OWN)).toEqual({ to: 'nowhere', named: drawio })
  })
})
